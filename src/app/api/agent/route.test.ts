import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  readBearerTokenMock,
  readCookieValueMock,
  reservePlatformUsageMock,
  commitPlatformUsageMock,
  releasePlatformUsageMock,
  requestAgentAnalysisMock,
  streamAgentAnalysisMock,
  createAgentEventStreamResponseMock,
  agentPlanCode,
  klinePlanCode,
} = vi.hoisted(() => {
  const reservePlatformUsageMock = vi.fn();
  const commitPlatformUsageMock = vi.fn();
  const releasePlatformUsageMock = vi.fn();
  const readCookieValueMock = vi.fn<(header: string | null, name: string) => string>(() => "");
  return {
  readBearerTokenMock: vi.fn(),
  readCookieValueMock,
  reservePlatformUsageMock,
  commitPlatformUsageMock,
  releasePlatformUsageMock,
  requestAgentAnalysisMock: vi.fn(),
  streamAgentAnalysisMock: vi.fn(),
  createAgentEventStreamResponseMock: vi.fn(() => new Response("stream-events", { headers: { "Content-Type": "application/x-ndjson" } })),
  agentPlanCode: "analysis_turn",
  klinePlanCode: "kline_report",
  };
});

// `PlatformServerRequestError` is passed through from the real module rather than
// stubbed: `settledCommit` distinguishes a reservation the platform already settled
// (a terminal 409) from a transient failure with `instanceof`, so a mock that omits
// the class makes the route throw "no such export" instead of exercising the branch.
vi.mock("@/lib/platform/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/platform/server")>("@/lib/platform/server");
  return {
  PlatformServerRequestError: actual.PlatformServerRequestError,
  readBearerToken: readBearerTokenMock,
  readCookieValue: readCookieValueMock,
  reservePlatformUsage: reservePlatformUsageMock,
  commitPlatformUsage: commitPlatformUsageMock,
  releasePlatformUsage: releasePlatformUsageMock,
  AGENT_USAGE_METRIC: agentPlanCode,
  KLINE_USAGE_METRIC: klinePlanCode,
  };
});

vi.mock("@/lib/agent/chat", () => ({
  requestAgentAnalysis: requestAgentAnalysisMock,
  streamAgentAnalysis: streamAgentAnalysisMock,
  createAgentEventStreamResponse: createAgentEventStreamResponseMock,
}));

import { POST } from "./route";
import { resetGuestCbtRateLimiterForTest } from "@/lib/agent/guest-cbt";
import { PlatformServerRequestError } from "@/lib/platform/server";
import { UserFacingError } from "@/lib/user-facing-error";

const validRequest = () =>
  new Request("http://localhost/api/agent", {
    method: "POST",
    headers: { Authorization: "Bearer token-1" },
    body: JSON.stringify({ mode: "qimen", structuredText: "structured", jsonPayload: "{}" }),
  });

const validAccountRequest = () =>
  new Request("http://localhost/api/agent", {
    method: "POST",
    headers: { Authorization: "Bearer account-token" },
    body: JSON.stringify({ mode: "qimen", structuredText: "structured", jsonPayload: "{}" }),
  });

describe("POST /api/agent", () => {
  beforeEach(() => {
    resetGuestCbtRateLimiterForTest();
    readBearerTokenMock.mockReset();
    readBearerTokenMock.mockReturnValue("token-1");
    readCookieValueMock.mockReset();
    readCookieValueMock.mockReturnValue("");
    reservePlatformUsageMock.mockReset();
    commitPlatformUsageMock.mockReset();
    releasePlatformUsageMock.mockReset();
    requestAgentAnalysisMock.mockReset();
    streamAgentAnalysisMock.mockReset();
  });

  it("returns 402 when the platform bearer token is missing", async () => {
    readBearerTokenMock.mockReturnValue(null);

    const response = await POST(new Request("http://localhost/api/agent", { method: "POST", body: "{}" }));

    expect(response.status).toBe(401);
    expect(reservePlatformUsageMock).not.toHaveBeenCalled();
  });

  it("preserves a rejected usage reservation status", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockRejectedValue({
      status: 403,
      reasonCode: "usage_credit_unavailable",
      message: "没有可用分析次数。",
    });

    const response = await POST(validRequest());

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: "没有可用分析次数。",
      reasonCode: "usage_credit_unavailable",
    });
    expect(requestAgentAnalysisMock).not.toHaveBeenCalled();
  });

  it("reserves one credit, runs the model, then commits it", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-1" });
    requestAgentAnalysisMock.mockResolvedValue({ content: "分析完成", model: "mock-model" });
    commitPlatformUsageMock.mockResolvedValue({
      product_code: "qimen",
      available: 0,
      reserved: 0,
      consumed: 1,
    });

    const response = await POST(validRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      content: "分析完成",
      model: "mock-model",
      usage: {
        product_code: "qimen",
        available: 0,
        reserved: 0,
        consumed: 1,
      },
    });
    expect(reservePlatformUsageMock).toHaveBeenCalledWith("token-1", { metric: agentPlanCode });
    expect(commitPlatformUsageMock).toHaveBeenCalledWith("token-1", "reservation-1", { metric: agentPlanCode });
    expect(releasePlatformUsageMock).not.toHaveBeenCalled();
  });

  // The platform's commit is a compare-and-set, so a credit the earlier attempt
  // already consumed answers a terminal 409 — not a retryable failure. Treating it
  // as retryable meant the analysis had already been produced (`delivered` is set
  // before the commit runs) yet the response was an error, so a user who *had* been
  // charged could never open what they paid for, and every retry reproduced the 409.
  it("delivers the analysis when the platform reports the reservation already settled", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-1" });
    requestAgentAnalysisMock.mockResolvedValue({ content: "分析完成", model: "mock-model" });
    commitPlatformUsageMock.mockRejectedValue(new PlatformServerRequestError(409, "usage_reservation_expired", "本次分析预留已过期，请重新发起。"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await POST(validRequest());

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        content: "分析完成",
        model: "mock-model",
        usage: { reconciled: "already_settled", reason_code: "usage_reservation_expired" },
      });
      // Terminal means terminal: not retried, and a settled reservation is never
      // refunded.
      expect(commitPlatformUsageMock).toHaveBeenCalledTimes(1);
      expect(releasePlatformUsageMock).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("lets the platform reservation authorize and charge an authenticated account", async () => {
    readBearerTokenMock.mockReturnValue("account-token");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "account-reservation" });
    requestAgentAnalysisMock.mockResolvedValue({ content: "账户分析完成", model: "mock-model" });
    commitPlatformUsageMock.mockResolvedValue({ product_code: "qimen", available: 9, reserved: 0, consumed: 1 });

    const response = await POST(validAccountRequest());

    expect(response.status).toBe(200);
    expect(reservePlatformUsageMock).toHaveBeenCalledWith("account-token", { metric: agentPlanCode });
    expect(commitPlatformUsageMock).toHaveBeenCalledWith("account-token", "account-reservation", { metric: agentPlanCode });
    expect(releasePlatformUsageMock).not.toHaveBeenCalled();
  });

  it("accepts the restored paid conversation and forwards it before committing the next turn", async () => {
    readBearerTokenMock.mockReturnValue("account-token");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "follow-up-reservation" });
    requestAgentAnalysisMock.mockResolvedValue({ content: "基于上一轮继续分析", model: "mock-model" });
    commitPlatformUsageMock.mockResolvedValue({ product_code: "qimen", available: 8, reserved: 0, consumed: 2 });
    const history = [
      { role: "user", content: "第一轮问题" },
      { role: "assistant", content: "第一轮结果" },
    ];
    const response = await POST(new Request("http://localhost/api/agent", {
      method: "POST",
      headers: { Authorization: "Bearer account-token" },
      body: JSON.stringify({
        mode: "bazi",
        question: "追问：下一步怎么做？",
        history,
        structuredText: "同一份已锁定盘面证据",
        jsonPayload: "{}",
      }),
    }));

    expect(response.status).toBe(200);
    expect(requestAgentAnalysisMock).toHaveBeenCalledWith(expect.objectContaining({ history }));
    expect(commitPlatformUsageMock).toHaveBeenCalledWith("account-token", "follow-up-reservation", { metric: agentPlanCode });
  });

  it("blocks an authenticated account when the platform denies a reservation", async () => {
    readBearerTokenMock.mockReturnValue("account-token");
    reservePlatformUsageMock.mockRejectedValue(new PlatformServerRequestError(402, "usage_credit_unavailable", "没有可用分析次数。"));

    const response = await POST(validAccountRequest());

    expect(response.status).toBe(402);
    await expect(response.json()).resolves.toMatchObject({ reasonCode: "usage_credit_unavailable" });
    expect(reservePlatformUsageMock).toHaveBeenCalledTimes(1);
  });

  it("rejects an oversized question before reserving usage", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    const request = new Request("http://localhost/api/agent", {
      method: "POST",
      headers: { Authorization: "Bearer token-1" },
      body: JSON.stringify({
        mode: "qimen",
        question: "问".repeat(2001),
        structuredText: "structured",
        jsonPayload: "{}",
      }),
    });

    const response = await POST(request);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "分析问题不能超过 2000 字。" });
    expect(reservePlatformUsageMock).not.toHaveBeenCalled();
  });

  it("rejects an unknown analysis product before reserving usage", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    const request = new Request("http://localhost/api/agent", {
      method: "POST",
      headers: { Authorization: "Bearer token-1" },
      body: JSON.stringify({
        mode: "qimen",
        analysisProduct: "wrong-product",
        structuredText: "structured",
        jsonPayload: "{}",
      }),
    });

    const response = await POST(request);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "无效的分析产品。" });
    expect(reservePlatformUsageMock).not.toHaveBeenCalled();
  });

  it("accepts a Bazi life K line and reserves the dedicated K line entitlement", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "kline-reservation" });
    requestAgentAnalysisMock.mockResolvedValue({ content: "人生 K 线深度报告", model: "mock-model" });
    commitPlatformUsageMock.mockResolvedValue({ product_code: "qimen", available: 0, reserved: 0, consumed: 1 });

    const response = await POST(new Request("http://localhost/api/agent", {
      method: "POST",
      headers: { Authorization: "Bearer token-1" },
      body: JSON.stringify({
        mode: "bazi",
        analysisProduct: "kline",
        structuredText: "八字大运与流年结构化材料",
        jsonPayload: "{}",
      }),
    }));

    expect(response.status).toBe(200);
    expect(reservePlatformUsageMock).toHaveBeenCalledWith("token-1", { metric: klinePlanCode });
    expect(commitPlatformUsageMock).toHaveBeenCalledWith("token-1", "kline-reservation", { metric: klinePlanCode });
    expect(requestAgentAnalysisMock).toHaveBeenCalledWith(expect.objectContaining({ mode: "bazi", analysisProduct: "kline" }));
  });

  it("releases the reserved credit when the model fails", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-1" });
    // `requestAgentAnalysis` marks its deliberate messages as user-facing; the
    // route must forward them verbatim.
    requestAgentAnalysisMock.mockRejectedValue(new UserFacingError("分析服务暂时不可用，请稍后再试。"));
    releasePlatformUsageMock.mockResolvedValue({ available: 1, reserved: 0, consumed: 0 });

    const response = await POST(validRequest());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "分析服务暂时不可用，请稍后再试。" });
    expect(releasePlatformUsageMock).toHaveBeenCalledWith("token-1", "reservation-1", { metric: agentPlanCode });
    expect(commitPlatformUsageMock).not.toHaveBeenCalled();
  });

  it("never echoes an internal failure to the browser", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-1" });
    requestAgentAnalysisMock.mockRejectedValue(
      new Error('relation "agent_usage_ledger" does not exist (SQLSTATE 42P01) at 127.0.0.1:5432'),
    );
    releasePlatformUsageMock.mockResolvedValue({ available: 1, reserved: 0, consumed: 0 });

    const response = await POST(validRequest());
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({ error: "AI 分析请求失败。" });
    // The reservation still has to be returned when nothing was delivered.
    expect(releasePlatformUsageMock).toHaveBeenCalledWith("token-1", "reservation-1", { metric: agentPlanCode });
  });

  it("does not echo an unconfigured-provider message", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-1" });
    requestAgentAnalysisMock.mockRejectedValue(
      new Error("未配置 OPENAI_API_KEY、AI_API_KEY、GEMINI_API_KEY 或 GOOGLE_GENERATIVE_AI_API_KEY。"),
    );
    releasePlatformUsageMock.mockResolvedValue({ available: 1, reserved: 0, consumed: 0 });

    const response = await POST(validRequest());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "AI 分析请求失败。" });
  });
});

describe("POST /api/agent (streaming settle)", () => {
  type StreamCallbacks = {
    onChunk: () => void;
    onResetDelivery?: () => void;
    onFinish: () => Promise<void> | void;
    onError: () => Promise<void> | void;
    onAbort: () => Promise<void> | void;
  };

  const streamRequest = () =>
    new Request("http://localhost/api/agent", {
      method: "POST",
      headers: { Authorization: "Bearer token-1", "x-agent-stream": "1" },
      body: JSON.stringify({ mode: "qimen", structuredText: "structured", jsonPayload: "{}" }),
    });

  const startStream = async () => {
    let callbacks: StreamCallbacks | null = null;
    streamAgentAnalysisMock.mockImplementation((_payload: unknown, options: StreamCallbacks) => {
      callbacks = options;
      return { toTextStreamResponse: () => new Response("stream") };
    });

    const response = await POST(streamRequest());
    expect(response.status).toBe(200);
    if (!callbacks) throw new Error("streamAgentAnalysis was not called");
    return callbacks as StreamCallbacks;
  };

  beforeEach(() => {
    resetGuestCbtRateLimiterForTest();
    readBearerTokenMock.mockReset();
    readBearerTokenMock.mockReturnValue("token-1");
    readCookieValueMock.mockReset();
    readCookieValueMock.mockReturnValue("");
    reservePlatformUsageMock.mockReset();
    commitPlatformUsageMock.mockReset();
    releasePlatformUsageMock.mockReset();
    requestAgentAnalysisMock.mockReset();
    streamAgentAnalysisMock.mockReset();
    createAgentEventStreamResponseMock.mockClear();
  });

  it("commits a delivered analysis even when the client aborts before finish", async () => {
    // The abort arrives after text reached the client but before `onFinish`
    // settles. The old split callbacks marked the stream settled in `release`,
    // noticed the delivery, and returned — leaving the reservation dangling and
    // `commit` permanently blocked, so the platform decided whether it was paid.
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-1" });
    commitPlatformUsageMock.mockResolvedValue({ available: 0, reserved: 0, consumed: 1 });

    const callbacks = await startStream();
    callbacks.onChunk();
    await callbacks.onAbort();
    await callbacks.onFinish();

    expect(commitPlatformUsageMock).toHaveBeenCalledTimes(1);
    expect(commitPlatformUsageMock).toHaveBeenCalledWith("token-1", "reservation-1", { metric: "analysis_turn" });
    expect(releasePlatformUsageMock).not.toHaveBeenCalled();
  });

  it("releases the reservation when the client aborts before any text", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-1" });
    releasePlatformUsageMock.mockResolvedValue({ available: 1, reserved: 0, consumed: 0 });

    const callbacks = await startStream();
    await callbacks.onAbort();
    await callbacks.onFinish();

    expect(releasePlatformUsageMock).toHaveBeenCalledTimes(1);
    expect(commitPlatformUsageMock).not.toHaveBeenCalled();
  });

  it("settles exactly once no matter how many callbacks fire", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-1" });
    commitPlatformUsageMock.mockResolvedValue({ available: 0, reserved: 0, consumed: 1 });

    const callbacks = await startStream();
    callbacks.onChunk();
    await callbacks.onFinish();
    await callbacks.onAbort();
    await callbacks.onError();

    expect(commitPlatformUsageMock).toHaveBeenCalledTimes(1);
    expect(releasePlatformUsageMock).not.toHaveBeenCalled();
  });

  it("does not retry a failed commit, which would double-charge", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-1" });
    commitPlatformUsageMock.mockRejectedValue(new Error("network lost after commit"));

    const callbacks = await startStream();
    callbacks.onChunk();
    await expect(callbacks.onFinish()).rejects.toThrow("network lost after commit");
    // A later callback must not pick the same reservation up again.
    await callbacks.onAbort();

    expect(commitPlatformUsageMock).toHaveBeenCalledTimes(1);
    expect(releasePlatformUsageMock).not.toHaveBeenCalled();
  });

  // The same defect on the streaming path. The text is already on the wire when the
  // commit runs, so a terminal 409 must not surface as a stream error after the user
  // has the analysis: the reservation is settled, nothing needs retrying, and the
  // settlement must not be mistaken for a reason to refund.
  it("does not raise a stream error when the platform reports the reservation already settled", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-1" });
    commitPlatformUsageMock.mockRejectedValue(new PlatformServerRequestError(409, "usage_reservation_expired", "本次分析预留已过期，请重新发起。"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const callbacks = await startStream();
      callbacks.onChunk();

      await expect(callbacks.onFinish()).resolves.toBeUndefined();
      // A later callback must not pick the same reservation up again.
      await callbacks.onAbort();

      expect(commitPlatformUsageMock).toHaveBeenCalledTimes(1);
      expect(releasePlatformUsageMock).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("allows 1 free guest CBT grounding reflection turn without auth and sets the guest-used cookie", async () => {
    readBearerTokenMock.mockReturnValue(null);
    readCookieValueMock.mockReturnValue("");
    requestAgentAnalysisMock.mockResolvedValue({ content: "先陪你慢下来，做一次深呼吸。", model: "mock-model" });

    const response = await POST(
      new Request("http://localhost/api/agent", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.10" },
        body: JSON.stringify({
          mode: "qimen",
          conversationMode: "counseling",
          question: "今天有点焦虑",
          structuredText: "structured",
          jsonPayload: "{}",
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(reservePlatformUsageMock).not.toHaveBeenCalled();
    expect(commitPlatformUsageMock).not.toHaveBeenCalled();
    expect(response.headers.get("set-cookie")).toContain("qmdj_cbt_guest_used=1");
    await expect(response.json()).resolves.toMatchObject({
      content: "先陪你慢下来，做一次深呼吸。",
      guestTrial: true,
    });
  });

  it("rejects a second guest CBT turn once the guest-used cookie is set or history is non-empty", async () => {
    readBearerTokenMock.mockReturnValue(null);
    readCookieValueMock.mockImplementation((_header: string | null, name: string) =>
      name === "qmdj_cbt_guest_used" ? "1" : "",
    );

    const exhausted = await POST(
      new Request("http://localhost/api/agent", {
        method: "POST",
        headers: { Cookie: "qmdj_cbt_guest_used=1" },
        body: JSON.stringify({
          mode: "qimen",
          conversationMode: "counseling",
          question: "再来一轮",
          structuredText: "structured",
          jsonPayload: "{}",
        }),
      }),
    );
    expect(exhausted.status).toBe(401);
    await expect(exhausted.json()).resolves.toMatchObject({
      reasonCode: "guest_cbt_trial_exhausted",
    });

    readCookieValueMock.mockReturnValue("");
    const multiTurn = await POST(
      new Request("http://localhost/api/agent", {
        method: "POST",
        body: JSON.stringify({
          mode: "qimen",
          conversationMode: "counseling",
          question: "追问",
          history: [{ role: "user", content: "第一轮" }],
          structuredText: "structured",
          jsonPayload: "{}",
        }),
      }),
    );
    expect(multiTurn.status).toBe(401);
    expect(reservePlatformUsageMock).not.toHaveBeenCalled();
  });

  it("validates, sanitizes, and forwards trinityContext to the agent for guest CBT and authenticated requests", async () => {
    readBearerTokenMock.mockReturnValue(null);
    readCookieValueMock.mockReturnValue("");
    requestAgentAnalysisMock.mockResolvedValue({ content: "已了解你的状态，先一起慢下来。", model: "mock-model" });

    const guestResponse = await POST(
      new Request("http://localhost/api/agent", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.55" },
        body: JSON.stringify({
          mode: "qimen",
          conversationMode: "counseling",
          question: "我很焦虑",
          structuredText: "structured",
          jsonPayload: "{}",
          trinityContext: {
            from: "assessment",
            mood: "anxious",
            scale: "gad7",
            score: "14/21",
            profileNote: "<script>evil()</script>易过度推演最坏情况",
          },
        }),
      }),
    );

    expect(guestResponse.status).toBe(200);
    expect(requestAgentAnalysisMock).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationMode: "counseling",
        trinityContext: {
          from: "assessment",
          mood: "anxious",
          scale: "gad7",
          score: "14/21",
          profileNote: "易过度推演最坏情况",
        },
      }),
      { maxTokens: 900 },
    );

    readBearerTokenMock.mockReturnValue("token-1");
    const malformed = await POST(
      new Request("http://localhost/api/agent", {
        method: "POST",
        headers: { Authorization: "Bearer token-1" },
        body: JSON.stringify({
          mode: "qimen",
          structuredText: "structured",
          jsonPayload: "{}",
          trinityContext: ["not-an-object"],
        }),
      }),
    );
    expect(malformed.status).toBe(400);
    expect(reservePlatformUsageMock).not.toHaveBeenCalled();
  });

  it("adds Secure cookie attribute over HTTPS/x-forwarded-proto and blocks rotated leftmost XFF guest abuse", async () => {
    readBearerTokenMock.mockReturnValue(null);
    readCookieValueMock.mockReturnValue("");
    requestAgentAnalysisMock.mockResolvedValue({ content: "温和陪伴回应。", model: "mock-model" });

    // Send 5 requests with rotated leftmost spoofed XFF but same rightmost ingress IP
    for (let i = 0; i < 5; i += 1) {
      const res = await POST(
        new Request("http://127.0.0.1:3000/api/agent", {
          method: "POST",
          headers: {
            "x-forwarded-for": `192.0.2.${i + 1}, 203.0.113.99`,
            "x-forwarded-proto": "https",
          },
          body: JSON.stringify({
            mode: "qimen",
            conversationMode: "counseling",
            question: "最近有些压力",
            structuredText: "structured",
            jsonPayload: "{}",
          }),
        }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("set-cookie")).toContain("; Secure");
    }

    // 6th request with yet another spoofed leftmost IP is blocked by the rightmost real IP limit
    const blocked = await POST(
      new Request("http://127.0.0.1:3000/api/agent", {
        method: "POST",
        headers: {
          "x-forwarded-for": "192.0.2.250, 203.0.113.99",
          "x-forwarded-proto": "https",
        },
        body: JSON.stringify({
          mode: "qimen",
          conversationMode: "counseling",
          question: "继续免费刷",
          structuredText: "structured",
          jsonPayload: "{}",
        }),
      }),
    );
    expect(blocked.status).toBe(401);
    await expect(blocked.json()).resolves.toMatchObject({
      reasonCode: "guest_cbt_trial_exhausted",
    });
  });

  it("releases paid reservation when tool-step preamble triggers onResetDelivery and step 2 fails", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-preamble" });
    releasePlatformUsageMock.mockResolvedValue({ available: 1, reserved: 0, consumed: 0 });

    const callbacks = await startStream();
    callbacks.onChunk(); // Step 0 brief preamble
    callbacks.onResetDelivery?.(); // Step 0 emitted tool_calls
    await callbacks.onError(); // Step 1 upstream 502

    expect(releasePlatformUsageMock).toHaveBeenCalledTimes(1);
    expect(releasePlatformUsageMock).toHaveBeenCalledWith("token-1", "reservation-preamble", { metric: "analysis_turn" });
    expect(commitPlatformUsageMock).not.toHaveBeenCalled();
  });

  it("aborts upstream stream signal and settles reservation when stream response is cancelled mid-flight", async () => {
    readBearerTokenMock.mockReturnValue("token-1");
    reservePlatformUsageMock.mockResolvedValue({ reservation_id: "reservation-cancel" });
    releasePlatformUsageMock.mockResolvedValue({ available: 1, reserved: 0, consumed: 0 });

    let capturedSignal: AbortSignal | undefined;
    streamAgentAnalysisMock.mockImplementation(
      (_payload: unknown, options: { abortSignal?: AbortSignal }) => {
        capturedSignal = options.abortSignal;
        return { fullStream: (async function* () {})() };
      },
    );

    const response = await POST(streamRequest());
    expect(response.status).toBe(200);
    expect(capturedSignal?.aborted).toBe(false);

    const streamCall = createAgentEventStreamResponseMock.mock.calls.at(-1) as unknown as [
      unknown,
      { onCancel?: () => Promise<void> } | undefined,
    ];
    expect(typeof streamCall?.[1]?.onCancel).toBe("function");

    await streamCall[1]!.onCancel!();

    expect(capturedSignal?.aborted).toBe(true);
    expect(releasePlatformUsageMock).toHaveBeenCalledTimes(1);
    expect(releasePlatformUsageMock).toHaveBeenCalledWith("token-1", "reservation-cancel", {
      metric: "analysis_turn",
    });
    expect(commitPlatformUsageMock).not.toHaveBeenCalled();
  });

  it("allows 1 free guest chart reading turn in free mode and blocks a second turn via HttpOnly cookie", async () => {
    readBearerTokenMock.mockReturnValue(null);
    streamAgentAnalysisMock.mockReturnValue({ fullStream: (async function* () {})() });

    const first = await POST(
      new Request("https://qmdj.singseq.com/api/agent", {
        method: "POST",
        headers: { "x-agent-stream": "1", "x-real-ip": "198.51.100.88" },
        body: JSON.stringify({
          mode: "qimen",
          conversationMode: "free",
          question: "请做当前奇门盘总览",
          structuredText: "structured",
          jsonPayload: "{}",
        }),
      }),
    );
    expect(first.status).toBe(200);
    expect(first.headers.get("set-cookie")).toContain("qmdj_cbt_guest_used=1");
    expect(reservePlatformUsageMock).not.toHaveBeenCalled();
    expect(streamAgentAnalysisMock).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "qimen", conversationMode: "free" }),
      expect.objectContaining({ maxSteps: 1, maxTokens: 900 }),
    );

    // Non-core heavy modes (e.g. combined) remain auth-gated in guest free mode
    const heavyModeDenied = await POST(
      new Request("https://qmdj.singseq.com/api/agent", {
        method: "POST",
        headers: { "x-agent-stream": "1", "x-real-ip": "198.51.100.89" },
        body: JSON.stringify({
          mode: "combined",
          conversationMode: "free",
          question: "三盘联合",
          structuredText: "structured",
          jsonPayload: "{}",
        }),
      }),
    );
    expect(heavyModeDenied.status).toBe(401);

    // Oversized guest payload is rejected with 413 to prevent unauthenticated cost amplification
    const oversizedGuest = await POST(
      new Request("https://qmdj.singseq.com/api/agent", {
        method: "POST",
        headers: { "x-agent-stream": "1", "x-real-ip": "198.51.100.90" },
        body: JSON.stringify({
          mode: "qimen",
          conversationMode: "free",
          question: "超大载荷测试",
          structuredText: "x".repeat(13_000),
          jsonPayload: "{}",
        }),
      }),
    );
    expect(oversizedGuest.status).toBe(413);

    readCookieValueMock.mockImplementation((_header: string | null, name: string) =>
      name === "qmdj_cbt_guest_used" ? "1" : "",
    );
    const second = await POST(
      new Request("https://qmdj.singseq.com/api/agent", {
        method: "POST",
        headers: { "x-agent-stream": "1", Cookie: "qmdj_cbt_guest_used=1", "x-real-ip": "198.51.100.88" },
        body: JSON.stringify({
          mode: "qimen",
          conversationMode: "free",
          question: "再看第二轮",
          structuredText: "structured",
          jsonPayload: "{}",
        }),
      }),
    );
    expect(second.status).toBe(401);
    await expect(second.json()).resolves.toMatchObject({ reasonCode: "guest_cbt_trial_exhausted" });
  });

  it("bypasses guest CBT 401 gate for acute crisis messages and delivers 24h hotlines without consuming quota", async () => {
    readBearerTokenMock.mockReturnValue(null);
    readCookieValueMock.mockImplementation((_header: string | null, name: string) =>
      name === "qmdj_cbt_guest_used" ? "1" : "",
    );

    const jsonCrisis = await POST(
      new Request("http://localhost/api/agent", {
        method: "POST",
        headers: { Cookie: "qmdj_cbt_guest_used=1" },
        body: JSON.stringify({
          mode: "qimen",
          conversationMode: "counseling",
          question: "实在活不下去了，好想死",
          history: [{ role: "user", content: "第一轮" }],
          structuredText: "structured",
          jsonPayload: "{}",
        }),
      }),
    );

    expect(jsonCrisis.status).toBe(200);
    expect(jsonCrisis.headers.get("set-cookie")).toBeNull();
    expect(reservePlatformUsageMock).not.toHaveBeenCalled();
    expect(requestAgentAnalysisMock).not.toHaveBeenCalled();
    const jsonBody = (await jsonCrisis.json()) as { content: string; crisisGuard: boolean };
    expect(jsonBody.crisisGuard).toBe(true);
    expect(jsonBody.content).toContain("12356");
    expect(jsonBody.content).toContain("400-161-9995");

    // Streaming crisis request also bypasses 401 cleanly
    const streamCrisis = await POST(
      new Request("http://localhost/api/agent", {
        method: "POST",
        headers: { Cookie: "qmdj_cbt_guest_used=1", "x-agent-stream": "1" },
        body: JSON.stringify({
          mode: "qimen",
          conversationMode: "counseling",
          question: "I want to kill myself tonight",
          structuredText: "structured",
          jsonPayload: "{}",
        }),
      }),
    );
    expect(streamCrisis.status).toBe(200);
    expect(createAgentEventStreamResponseMock).toHaveBeenCalled();
    expect(reservePlatformUsageMock).not.toHaveBeenCalled();
  });
});
