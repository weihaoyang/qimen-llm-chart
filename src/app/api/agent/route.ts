import { noStore } from "@/lib/http";
import { errorResponse, UserFacingError } from "@/lib/api-error";
import { createAgentEventStreamResponse, requestAgentAnalysis, streamAgentAnalysis } from "@/lib/agent/chat";
import {
  GUEST_CBT_COOKIE_NAME,
  allowGuestCbtByIp,
  buildGuestCbtCookieHeader,
} from "@/lib/agent/guest-cbt";
import {
  commitPlatformUsage,
  readBearerToken,
  releasePlatformUsage,
  reservePlatformUsage,
  readCookieValue,
  AGENT_USAGE_METRIC,
  KLINE_USAGE_METRIC,
} from "@/lib/platform/server";
import { settledCommit, type SettledUsage } from "@/lib/platform/settled-commit";
import { sanitizeTrinityContextPayload } from "@/lib/trinity-context";
import { buildCrisisSupportMessage, detectCrisisSignal } from "@/lib/wellbeing/daily-pulse";
import type { WorkbenchMode } from "@/lib/workbench/types";

const WORKBENCH_MODES: WorkbenchMode[] = ["qimen", "bazi", "ziwei", "combined", "research", "astro", "human-design", "tarot", "fourth-way", "harmonic", "huangji", "qizheng", "sacred-geometry", "runes", "uranian", "maya", "vedic", "qabalah", "taiyi-shenshu", "akasha", "ziwei-flying", "bazi-tcm"];
const MAX_HISTORY_MESSAGES = 18;
// These caps exist to bound the prompt — and therefore the token bill — per
// charged analysis. The workbench only ever sends the *active* chart (a
// sequence is never posted), and the largest legitimate payload measured is
// ~15 KB of structured text plus ~24 KB of JSON for a combined three-chart
// reading. The previous 180 KB / 260 KB limits were ~12x that and allowed a
// single request to carry ~110k tokens of attacker-controlled context.
const MAX_STRUCTURED_TEXT_LENGTH = 60_000;
const MAX_JSON_LENGTH = 80_000;
const MAX_TOTAL_PAYLOAD_LENGTH = 120_000;
const GUEST_FREE_MODES: ReadonlySet<WorkbenchMode> = new Set(["qimen", "bazi", "ziwei"]);
// Measured single-chart sizes: qimen ~18.5k text + ~8.6k JSON (~27.1k total);
// bazi ~2.3k + ~6.4k; ziwei ~3.0k + ~9.6k. Bound guest payloads tightly above
// the real single-chart ceiling while cutting >68% off the 120k paid cap.
const GUEST_MAX_STRUCTURED_TEXT_LENGTH = 26_000;
const GUEST_MAX_JSON_LENGTH = 16_000;
const GUEST_MAX_TOTAL_PAYLOAD_LENGTH = 38_000;
const GUEST_MAX_TOKENS = 900;

const extractIncomingUserText = (body: {
  question?: unknown;
  messages?: unknown;
  history?: unknown;
}): string => {
  if (typeof body.question === "string" && body.question.trim()) {
    return body.question.trim().slice(0, 2000);
  }
  const readLastUser = (list: unknown): string => {
    if (!Array.isArray(list)) return "";
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const item = list[i];
      if (!item || typeof item !== "object" || (item as { role?: unknown }).role !== "user") {
        continue;
      }
      const parts = (item as { parts?: unknown }).parts;
      if (Array.isArray(parts)) {
        const joined = parts
          .filter(
            (part): part is { type: "text"; text: string } =>
              Boolean(part) &&
              typeof part === "object" &&
              (part as { type?: unknown }).type === "text" &&
              typeof (part as { text?: unknown }).text === "string",
          )
          .map((part) => part.text)
          .join("")
          .trim();
        if (joined) return joined.slice(0, 2000);
      }
      if (typeof (item as { content?: unknown }).content === "string") {
        const text = (item as { content: string }).content.trim();
        if (text) return text.slice(0, 2000);
      }
    }
    return "";
  };
  return readLastUser(body.messages) || readLastUser(body.history);
};

const createDeterministicCrisisResponse = (request: Request): Response => {
  const crisisMessage = buildCrisisSupportMessage();
  if (request.headers.get("x-agent-stream") === "1") {
    async function* crisisParts() {
      yield {
        type: "tool_start",
        toolName: "cbt_safety_triage",
        inputSummary: "急性危机安全分诊",
      };
      yield {
        type: "tool_result",
        toolName: "cbt_safety_triage",
        inputSummary: "急性危机安全分诊",
        status: "success",
        summary: "已触发危机安全分诊 · 置顶 12356 / 400-161-9995 援助热线",
      };
      yield { type: "text-delta", textDelta: crisisMessage };
    }
    return createAgentEventStreamResponse({ fullStream: crisisParts() });
  }
  return noStore({
    content: crisisMessage,
    model: "safety-guard",
    usage: null,
    crisisGuard: true,
  });
};

const isWorkbenchMode = (value: unknown): value is WorkbenchMode =>
  typeof value === "string" && WORKBENCH_MODES.includes(value as WorkbenchMode);

export async function POST(request: Request) {
  let reservationId = "";
  let accessToken = "";
  let reservationMetric = AGENT_USAGE_METRIC;
  let isGuestCbtTrial = false;
  // Set once the model has produced output. From that moment the reservation
  // must never be released: releasing refunds a user who already holds the
  // analysis, so a platform hiccup would become a free analysis.
  let delivered = false;
  try {
    accessToken = readBearerToken(request.headers.get("authorization")) ?? "";
    if (!accessToken) accessToken = readCookieValue(request.headers.get("cookie"), "qmdj_platform_access");

    let body: {
      mode?: unknown;
      question?: unknown;
      focus?: unknown;
      researchTool?: unknown;
      history?: unknown;
      messages?: unknown;
      structuredText?: unknown;
      jsonPayload?: unknown;
      analysisProduct?: unknown;
      conversationMode?: unknown;
      trinityContext?: unknown;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      if (!accessToken) {
        return noStore(
          { error: "请先登录平台账户并开通 AI 分析。", reasonCode: "analysis_access_required" },
          { status: 401 },
        );
      }
      return noStore({ error: "请求体格式无效。" }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      if (!accessToken) {
        return noStore(
          { error: "请先登录平台账户并开通 AI 分析。", reasonCode: "analysis_access_required" },
          { status: 401 },
        );
      }
      return noStore({ error: "请求体格式无效。" }, { status: 400 });
    }

    // Clinical safety short-circuit: acute crisis messages must ALWAYS receive
    // immediate 24h hotline guidance without being blocked by auth/guest-trial
    // 401 gates, without consuming guest or paid quota, and without relying on an LLM.
    if (detectCrisisSignal(extractIncomingUserText(body))) {
      return createDeterministicCrisisResponse(request);
    }

    if (!accessToken) {
      const isGuestFreeCoreMode =
        body.conversationMode === "free" &&
        isWorkbenchMode(body.mode) &&
        GUEST_FREE_MODES.has(body.mode);
      const isGuestTrialEligibleMode =
        (body.conversationMode === "counseling" || isGuestFreeCoreMode) &&
        (body.analysisProduct === undefined || body.analysisProduct === "agent");
      const hasPriorHistory =
        (Array.isArray(body.history) && body.history.length > 0) ||
        (Array.isArray(body.messages) && body.messages.length > 1);
      if (!isGuestTrialEligibleMode || hasPriorHistory) {
        return noStore(
          { error: "请先登录平台账户并开通 AI 分析。", reasonCode: "analysis_access_required" },
          { status: 401 },
        );
      }
      const guestCookieUsed =
        readCookieValue(request.headers.get("cookie"), GUEST_CBT_COOKIE_NAME) === "1";
      if (guestCookieUsed || !allowGuestCbtByIp(request)) {
        return noStore(
          {
            error:
              body.conversationMode === "counseling"
                ? "免费 1 轮 CBT 情绪引导已体验，登录后可继续深度对话并保存记录。"
                : "免费 1 轮 AI 深度解盘已体验，登录奇点序列账户即可继续多轮推演并云端存档。",
            reasonCode: "guest_cbt_trial_exhausted",
          },
          { status: 401 },
        );
      }
      isGuestCbtTrial = true;
    }

    const analysisProduct = body.analysisProduct === undefined || body.analysisProduct === "agent"
      ? "agent"
      : body.analysisProduct === "kline"
        ? "kline"
        : null;
    if (!analysisProduct) {
      return noStore({ error: "无效的分析产品。" }, { status: 400 });
    }
    const conversationMode = body.conversationMode === undefined || ["free", "interview", "calibration", "recalculate", "counseling"].includes(String(body.conversationMode))
      ? body.conversationMode as "free" | "interview" | "calibration" | "recalculate" | "counseling" | undefined
      : null;
    if (conversationMode === null) return noStore({ error: "Agent 工作模式无效。" }, { status: 400 });
    // Life K lines are derived from Bazi dayun/liunian, while relationship
    // K lines are derived from Qimen sequences. Keep this boundary explicit
    // so the model can never receive the wrong source contract.
    if (analysisProduct === "kline" && body.mode !== "qimen" && body.mode !== "bazi") {
      return noStore({ error: "K 线 AI 仅支持八字人生线或奇门感情线。" }, { status: 400 });
    }

    if (!isWorkbenchMode(body.mode)) {
      return noStore({ error: "无效的分析模式。" }, { status: 400 });
    }

    if (typeof body.structuredText !== "string" || !body.structuredText.trim()) {
      return noStore({ error: "缺少结构化文本。" }, { status: 400 });
    }
    const maxStructuredLen = isGuestCbtTrial ? GUEST_MAX_STRUCTURED_TEXT_LENGTH : MAX_STRUCTURED_TEXT_LENGTH;
    const maxJsonLen = isGuestCbtTrial ? GUEST_MAX_JSON_LENGTH : MAX_JSON_LENGTH;
    const maxTotalLen = isGuestCbtTrial ? GUEST_MAX_TOTAL_PAYLOAD_LENGTH : MAX_TOTAL_PAYLOAD_LENGTH;
    if (body.structuredText.length > maxStructuredLen) {
      return noStore({ error: "结构化盘面过大，请缩小序列范围后再分析。" }, { status: 413 });
    }

    if (typeof body.jsonPayload !== "string" || !body.jsonPayload.trim()) {
      return noStore({ error: "缺少 JSON 载荷。" }, { status: 400 });
    }
    if (body.jsonPayload.length > maxJsonLen) {
      return noStore({ error: "JSON 盘面过大，请缩小序列范围后再分析。" }, { status: 413 });
    }
    // Bound the prompt as a whole, not just each field independently: the two
    // limits above could otherwise be combined into one oversized request.
    if (body.structuredText.length + body.jsonPayload.length > maxTotalLen) {
      return noStore({ error: "盘面上下文总量过大，请缩小序列范围后再分析。" }, { status: 413 });
    }
    try {
      JSON.parse(body.jsonPayload);
    } catch {
      return noStore({ error: "JSON 载荷格式无效，请重新生成盘面。" }, { status: 400 });
    }

    if (body.question !== undefined && (typeof body.question !== "string" || body.question.length > 2000)) {
      return noStore({ error: "分析问题不能超过 2000 字。" }, { status: 400 });
    }

    if (body.focus !== undefined && (typeof body.focus !== "string" || body.focus.length > 80)) {
      return noStore({ error: "分析方向无效。" }, { status: 400 });
    }

    if (body.researchTool !== undefined && (typeof body.researchTool !== "string" || body.researchTool.length > 40)) {
      return noStore({ error: "研究工具无效。" }, { status: 400 });
    }

    if (body.trinityContext !== undefined && body.trinityContext !== null) {
      if (typeof body.trinityContext !== "object" || Array.isArray(body.trinityContext)) {
        return noStore({ error: "跨端上下文格式无效。" }, { status: 400 });
      }
    }
    const sanitizedTrinityContext = sanitizeTrinityContextPayload(body.trinityContext);

    if (body.history !== undefined) {
      if (!Array.isArray(body.history) || body.history.length > MAX_HISTORY_MESSAGES) {
        return noStore({ error: "对话上下文过长，请从当前问题重新开始。" }, { status: 400 });
      }
      const invalidHistory = body.history.some(
        (item) =>
          !item ||
          typeof item !== "object" ||
          !(["user", "assistant"] as unknown[]).includes((item as { role?: unknown }).role) ||
          typeof (item as { content?: unknown }).content !== "string" ||
          ((item as { content: string }).content.length > 4000),
      );
      if (invalidHistory) {
        return noStore({ error: "对话上下文格式无效。" }, { status: 400 });
      }
    }

    // AI SDK UI transports send the complete message list. Normalize it to
    // the product's compact conversation contract.
    let transportHistory: Array<{ role: "user" | "assistant"; content: string }> | undefined;
    if (body.messages !== undefined) {
      if (!Array.isArray(body.messages) || body.messages.length > MAX_HISTORY_MESSAGES) {
        return noStore({ error: "对话上下文过长，请从当前问题重新开始。" }, { status: 400 });
      }
      transportHistory = [];
      for (const item of body.messages) {
        if (!item || typeof item !== "object") return noStore({ error: "对话上下文格式无效。" }, { status: 400 });
        const role = (item as { role?: unknown }).role;
        if (role !== "user" && role !== "assistant") return noStore({ error: "对话上下文格式无效。" }, { status: 400 });
        const parts = (item as { parts?: unknown }).parts;
        const content = Array.isArray(parts)
          ? parts.filter((part): part is { type: "text"; text: string } => Boolean(part) && typeof part === "object" && (part as { type?: unknown }).type === "text" && typeof (part as { text?: unknown }).text === "string").map((part) => part.text).join("")
          : typeof (item as { content?: unknown }).content === "string" ? (item as { content: string }).content : "";
        if (!content || content.length > 4000) return noStore({ error: "对话上下文格式无效。" }, { status: 400 });
        transportHistory.push({ role, content });
      }
    }

    reservationMetric = analysisProduct === "kline" ? KLINE_USAGE_METRIC : AGENT_USAGE_METRIC;
    if (!isGuestCbtTrial) {
      const reservation: { reservation_id: string } = await reservePlatformUsage(accessToken, { metric: reservationMetric });
      reservationId = reservation.reservation_id;
      if (!reservationId) {
        throw new UserFacingError("无法预留本次分析。请刷新后重试。");
      }
    }

    const normalizedHistory = isGuestCbtTrial
      ? undefined
      : transportHistory ?? (Array.isArray(body.history)
        ? body.history.map((item) => ({
            role: (item as { role: "user" | "assistant" }).role,
            content: (item as { content: string }).content,
          }))
        : undefined);
    const latestUserQuestion = (transportHistory ?? normalizedHistory)?.filter((item) => item.role === "user").at(-1)?.content;
    const rawQuestion = typeof body.question === "string" ? body.question : latestUserQuestion;
    const analysisPayload = {
      mode: body.mode,
      question: isGuestCbtTrial && rawQuestion ? rawQuestion.slice(0, 1000) : rawQuestion,
      focus: typeof body.focus === "string" ? body.focus : undefined,
      researchTool: typeof body.researchTool === "string" ? body.researchTool : undefined,
      history: normalizedHistory,
      structuredText: body.structuredText,
      jsonPayload: body.jsonPayload,
      analysisProduct,
      conversationMode,
      ...(sanitizedTrinityContext ? { trinityContext: sanitizedTrinityContext } : {}),
    } as const;

    if (request.headers.get("x-agent-stream") === "1" && analysisProduct === "agent") {
      let settleDonePromise: Promise<void> | null = null;
      const streamAbortController = new AbortController();
      const onRequestAbort = () => {
        streamAbortController.abort();
      };
      if (request.signal.aborted) {
        streamAbortController.abort();
      } else {
        request.signal.addEventListener("abort", onRequestAbort, { once: true });
      }
      const cleanupAbortListener = () => {
        request.signal.removeEventListener("abort", onRequestAbort);
      };
      // One decision point for the whole stream. Concurrent callers await the
      // same in-flight settlement (preventing premature serverless freeze), while
      // only the primary caller surfaces a rejection so a later callback never
      // re-throws or retries a failed commit.
      const settle = (): Promise<void> => {
        cleanupAbortListener();
        if (settleDonePromise) return settleDonePromise;
        if (!reservationId) return Promise.resolve();
        const deliveredToClient = delivered;
        const activeReservationId = reservationId;
        reservationId = "";
        const activePromise = (async () => {
          if (deliveredToClient) {
            // A settled reservation is not a failure to retry — see `settled-commit.ts`.
            await settledCommit("agent", `reservation ${activeReservationId}`, () =>
              commitPlatformUsage(accessToken, activeReservationId, { metric: reservationMetric }),
            );
          } else {
            await releasePlatformUsage(accessToken, activeReservationId, { metric: reservationMetric });
          }
        })();
        settleDonePromise = activePromise.catch(() => undefined);
        return activePromise;
      };
      const result = streamAgentAnalysis(analysisPayload, {
        abortSignal: streamAbortController.signal,
        ...(isGuestCbtTrial ? { maxSteps: 1, maxTokens: GUEST_MAX_TOKENS } : {}),
        onChunk: () => { delivered = true; },
        onResetDelivery: () => { delivered = false; },
        onFinish: async () => settle(),
        onError: async () => { await settle(); },
        onAbort: async () => { await settle(); },
      });
      const streamResponse = createAgentEventStreamResponse(
        result as { fullStream: AsyncIterable<unknown> },
        {
          onCancel: async () => {
            streamAbortController.abort();
            await settle();
          },
        },
      );
      if (isGuestCbtTrial) {
        streamResponse.headers.append("Set-Cookie", buildGuestCbtCookieHeader(request));
      }
      return streamResponse;
    }

    const result = isGuestCbtTrial
      ? await requestAgentAnalysis(analysisPayload, { maxTokens: GUEST_MAX_TOKENS })
      : await requestAgentAnalysis(analysisPayload);
    // The analysis now exists, so the reservation is no longer releasable.
    delivered = true;

    if (isGuestCbtTrial) {
      const response = noStore({ ...result, usage: null, guestTrial: true });
      response.headers.append("Set-Cookie", buildGuestCbtCookieHeader(request));
      return response;
    }

    const commitUsage = () => commitPlatformUsage(accessToken, reservationId, { metric: reservationMetric });

    // A transient commit failure must not be converted into a refund. Retry
    // briefly, and if it still fails let the error surface while leaving the
    // reservation in place for platform-side reconciliation.
    // `SettledUsage` is in the union because a reservation the platform already
    // settled resolves to a reconciliation marker rather than a usage summary.
    let usage: Awaited<ReturnType<typeof commitUsage>> | SettledUsage | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        // `settledCommit` resolves the platform's terminal 409 instead of throwing,
        // so an already-settled reservation neither retries three times nor fails.
        usage = await settledCommit("agent", `reservation ${reservationId}`, commitUsage);
        break;
      } catch (error) {
        if (attempt === 2) throw error;
        await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
      }
    }
    reservationId = "";

    return noStore({ ...result, usage });
  } catch (error) {
    // Only release when the analysis was never produced. Releasing after
    // delivery would refund a user who already received the content.
    if (reservationId && !delivered) {
      if (accessToken) {
        try {
          await releasePlatformUsage(accessToken, reservationId, { metric: reservationMetric });
        } catch {
          // Preserve the original failure; the platform will release stale reservations.
        }
      }
    }
    return errorResponse(error, "AI 分析请求失败。");
  }
}
