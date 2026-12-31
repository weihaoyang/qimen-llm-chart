import { describe, expect, it, vi } from "vitest";
import { Solar } from "lunar-typescript";
import { UserFacingError } from "@/lib/user-facing-error";
import {
  FRONTIER_TOOL_DEFINITIONS,
  MAX_AGENT_STEPS,
  executeFrontierTool,
  runFrontierAgentStream,
  selectFrontierTools,
  type FrontierStreamPart,
} from "./frontier-agent";
import { createAgentEventStreamResponse } from "./chat";

const TEST_ENV = {
  OPENAI_API_KEY: "test-frontier-key",
  OPENAI_BASE_URL: "https://example.com/v1",
  OPENAI_MODEL: "deepseek-chat",
};

const makeSseResponse = (chunks: string[], status = 200): Response => {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { "Content-Type": "text/event-stream; charset=utf-8" },
  });
};

const makeJsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const collectStream = async (
  stream: AsyncIterable<FrontierStreamPart>,
): Promise<FrontierStreamPart[]> => {
  const parts: FrontierStreamPart[] = [];
  for await (const part of stream) {
    parts.push(part);
  }
  return parts;
};

describe("Frontier Agent V6 — deterministic tools", () => {
  it("cross_verify_systems deterministically computes Bazi + Ziwei (iztro) + Qimen with convergence highlights", async () => {
    const result = await executeFrontierTool("cross_verify_systems", {
      datetime: "1995-08-15T14:30",
      timeZone: "Asia/Shanghai",
      gender: "female",
      topic: "事业发展",
    });

    const parsed = JSON.parse(result.llmContent) as {
      bazi: {
        baZi: string[];
        dayMaster: string;
        structureAudit: { dayMasterStrength: string; followStructure: string };
        boundaryAudit: { sensitive: boolean; note: string };
      };
      ziwei: {
        fiveElementsClass: string;
        mingGong: { palace: string; majorStars: string[] };
        shenGong: { palace: string };
        sanFangSiZheng: Array<{ palace: string }>;
        mutagens: { lu: string; quan: string; ke: string; ji: string };
      };
      qimen: {
        ju: string;
        zhiFu: { star: string; position: number };
        zhiShi: { gate: string; position: number };
      };
      convergenceHighlights: string[];
    };

    expect(parsed.bazi.baZi).toHaveLength(4);
    expect(parsed.bazi.dayMaster).toBeTruthy();
    expect(parsed.bazi.structureAudit.dayMasterStrength).toBeTruthy();
    expect(typeof parsed.bazi.boundaryAudit.sensitive).toBe("boolean");
    expect(parsed.ziwei.fiveElementsClass).toBeTruthy();
    expect(parsed.ziwei.mingGong.palace).toBe("命宫");
    expect(parsed.ziwei.sanFangSiZheng.length).toBeGreaterThanOrEqual(3);
    expect(parsed.ziwei.mutagens.lu).toBeTruthy();
    expect(parsed.qimen.ju).toBeTruthy();
    expect(parsed.qimen.zhiFu.star).toBeTruthy();
    expect(parsed.convergenceHighlights.length).toBeGreaterThanOrEqual(2);
    expect(result.summary).toContain("三盘校核完成");
  });

  it("search_classical_canons searches all 5 classics and returns book, section, summary, and sourceUrl", async () => {
    const tiaohou = await executeFrontierTool("search_classical_canons", {
      query: "寒暖燥湿 调候",
      limit: 2,
    });
    const parsedTiaohou = JSON.parse(tiaohou.llmContent) as {
      entries: Array<{ sourceBook: string; section: string; summary: string; sourceUrl: string }>;
    };
    expect(parsedTiaohou.entries[0]?.sourceBook).toBe("《穷通宝鉴》");
    expect(parsedTiaohou.entries[0]?.sourceUrl).toMatch(/^https?:\/\//);

    const ziping = await executeFrontierTool("search_classical_canons", {
      query: "格局 相神 成败救应",
      books: ["子平真诠"],
      limit: 1,
    });
    const parsedZiping = JSON.parse(ziping.llmContent) as {
      entries: Array<{ sourceBook: string; section: string }>;
    };
    expect(parsedZiping.entries[0]?.sourceBook).toBe("《子平真诠》");
    expect(parsedZiping.entries[0]?.section).toContain("成败救应");
  });

  it("analyze_timeline_window deterministically calculates 7 exact LiuNian GanZhi years and active DaYun", async () => {
    const result = await executeFrontierTool("analyze_timeline_window", {
      datetime: "1990-05-20T09:15",
      timeZone: "Asia/Shanghai",
      gender: "male",
      startYear: 2025,
    });
    const parsed = JSON.parse(result.llmContent) as {
      window: string;
      natalPillars: string[];
      years: Array<{
        year: number;
        ganZhi: string;
        activeDaYun: { ganZhi: string; range: string; ageRange: string } | null;
        highlights: string[];
      }>;
    };

    expect(parsed.window).toBe("2025-2031");
    expect(parsed.natalPillars).toHaveLength(4);
    expect(parsed.years).toHaveLength(7);

    for (let i = 0; i < 7; i += 1) {
      const year = 2025 + i;
      const expectedGanZhi = Solar.fromYmd(year, 6, 15).getLunar().getYearInGanZhiExact();
      expect(parsed.years[i]?.year).toBe(year);
      expect(parsed.years[i]?.ganZhi).toBe(expectedGanZhi);
      expect(parsed.years[i]?.activeDaYun?.ganZhi).toBeTruthy();
    }
  });

  it("cbt_safety_triage detects cognitive distortions, builds 3-column CBT scaffold, and escalates crisis hotlines", async () => {
    const regular = await executeFrontierTool("cbt_safety_triage", {
      userText: "我总是把事情搞砸，同事肯定觉得我很蠢，我必须做到完美否则就彻底完蛋了。",
      mood: "anxious",
    });
    const parsedRegular = JSON.parse(regular.llmContent) as {
      riskLevel: string;
      crisisTriggered: boolean;
      detectedDistortions: Array<{ label: string }>;
      reframeScaffold: {
        column1_objectiveFact: string;
        column2_automaticThought: string;
        column3_balancedReframe: string;
      };
      tonightMicroAction: string;
      recommendedAssessment: { code: string };
    };
    const labels = parsedRegular.detectedDistortions.map((d) => d.label);
    expect(parsedRegular.crisisTriggered).toBe(false);
    expect(labels).toContain("灾难化");
    expect(labels).toContain("过度概括");
    expect(labels).toContain("读心术");
    expect(labels).toContain("应该句式");
    expect(parsedRegular.recommendedAssessment.code).toBe("GAD-7");
    expect(parsedRegular.reframeScaffold.column1_objectiveFact).toBeTruthy();
    expect(parsedRegular.tonightMicroAction).toBeTruthy();

    const crisis = await executeFrontierTool("cbt_safety_triage", {
      userText: "最近实在撑不住了，感觉活不下去，想结束生命。",
      mood: "low",
    });
    const parsedCrisis = JSON.parse(crisis.llmContent) as {
      riskLevel: string;
      crisisTriggered: boolean;
      mandatoryEscalationDirective: string;
      recommendedAssessment: { code: string };
      hotlines: Array<{ number: string }>;
    };
    expect(parsedCrisis.crisisTriggered).toBe(true);
    expect(parsedCrisis.riskLevel).toBe("crisis");
    expect(parsedCrisis.recommendedAssessment.code).toBe("PHQ-9");
    expect(parsedCrisis.mandatoryEscalationDirective).toContain("12356");
    expect(parsedCrisis.mandatoryEscalationDirective).toContain("400-161-9995");
    expect(parsedCrisis.hotlines.map((h) => h.number)).toEqual(["12356", "400-161-9995"]);
    expect(crisis.summary).toContain("12356");
  });

  it("recalculate_chart and calibrate_birth_time emit chart_update payloads cleanly", async () => {
    const recalc = await executeFrontierTool("recalculate_chart", {
      mode: "bazi",
      datetime: "1992-11-08T10:30",
      timeZone: "Asia/Shanghai",
      gender: "male",
    });
    expect(recalc.chartUpdate?.type).toBe("chart_update");
    expect(recalc.chartUpdate?.mode).toBe("bazi");
    expect(recalc.chartUpdate?.structuredText).toContain("四柱:");

    const cal = await executeFrontierTool("calibrate_birth_time", {
      date: "1992-11-08",
      candidateTimes: ["07:30", "09:30", "11:30"],
      timeZone: "Asia/Shanghai",
      gender: "male",
      evidence: "2020年换过工作",
    });
    expect(cal.chartUpdate?.type).toBe("chart_update");
    expect(cal.chartUpdate?.calibration?.candidates).toHaveLength(3);
    expect(cal.chartUpdate?.calibration?.evidence).toContain("2020年换过工作");
  });
});

describe("Frontier Agent V6 — tool selection policy", () => {
  it("disables tools for kline and choice_json modes, scopes counseling tools, and exposes all 6 tools for core chart modes", () => {
    expect(
      selectFrontierTools({
        mode: "bazi",
        analysisProduct: "kline",
        structuredText: "s",
        jsonPayload: "{}",
      }),
    ).toEqual([]);

    expect(
      selectFrontierTools({
        mode: "combined",
        outputContract: "choice_json",
        structuredText: "s",
        jsonPayload: "{}",
      }),
    ).toEqual([]);

    const counselingNames = selectFrontierTools({
      mode: "qimen",
      conversationMode: "counseling",
      structuredText: "s",
      jsonPayload: "{}",
    }).map((t) => t.function.name);
    expect(counselingNames).toEqual(["cbt_safety_triage", "search_classical_canons"]);

    const baziNames = selectFrontierTools({
      mode: "bazi",
      conversationMode: "free",
      structuredText: "s",
      jsonPayload: "{}",
    }).map((t) => t.function.name);
    expect(baziNames).toHaveLength(6);
    expect(baziNames).toEqual(
      expect.arrayContaining([
        "recalculate_chart",
        "calibrate_birth_time",
        "cross_verify_systems",
        "search_classical_canons",
        "analyze_timeline_window",
        "cbt_safety_triage",
      ]),
    );
  });
});

describe("Frontier Agent V6 — real SSE streaming & multi-step tool loop", () => {
  it("streams real OpenAI/DeepSeek SSE delta tokens immediately and ignores reasoning_content gracefully", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      makeSseResponse([
        'data: {"model":"deepseek-reasoner","choices":[{"delta":{"reasoning_content":"内部推理不应破坏输出"}}]}\n\n',
        'data: {"model":"deepseek-reasoner","choices":[{"delta":{"content":"第一段"}}]}\n\n',
        'data: {"model":"deepseek-reasoner","choices":[{"delta":{"content":"，第二段"}}]}\n\n',
        'data: {"model":"deepseek-reasoner","usage":{"total_tokens":42},"choices":[{"delta":{}}]}\n\n',
        "data: [DONE]\n\n",
      ]),
    );

    const onChunk = vi.fn();
    const onFinish = vi.fn();

    const { fullStream } = runFrontierAgentStream(
      {
        mode: "bazi",
        question: "请解读我的盘面",
        structuredText: "日主：甲",
        jsonPayload: "{}",
      },
      { env: TEST_ENV, fetchImpl, onChunk, onFinish },
    );

    const parts = await collectStream(fullStream);
    expect(parts).toEqual([
      { type: "text-delta", textDelta: "第一段" },
      { type: "text-delta", textDelta: "，第二段" },
    ]);
    expect(onChunk).toHaveBeenCalledTimes(2);
    expect(onFinish).toHaveBeenCalledWith("第一段，第二段", { total_tokens: 42 }, "deepseek-reasoner");

    const reqBody = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body));
    expect(reqBody.stream).toBe(true);
    expect(reqBody.tools).toHaveLength(6);
    expect(reqBody.tool_choice).toBe("auto");
  });

  it("executes multi-step streamed tool_calls (cross_verify + timeline + classics + cbt) and streams the final answer", async () => {
    const step1 = makeSseResponse([
      'data: {"model":"deepseek-chat","choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"cross_verify_systems","arguments":"{\\"datetime\\":\\"1995-08-15T14:30\\""}}]}}]}\n\n',
      'data: {"model":"deepseek-chat","choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":",\\"timeZone\\":\\"Asia/Shanghai\\",\\"gender\\":\\"female\\"}"}}]}}]}\n\n',
      'data: {"model":"deepseek-chat","choices":[{"delta":{"tool_calls":[{"index":1,"id":"call_2","type":"function","function":{"name":"analyze_timeline_window","arguments":"{\\"datetime\\":\\"1995-08-15T14:30\\",\\"timeZone\\":\\"Asia/Shanghai\\",\\"gender\\":\\"female\\",\\"startYear\\":2025}"}}]}}]}\n\n',
      "data: [DONE]\n\n",
    ]);

    const step2 = makeSseResponse([
      'data: {"model":"deepseek-chat","choices":[{"delta":{"content":"综合三盘校核与 2025-2031 流年精算："}}]}\n\n',
      'data: {"model":"deepseek-chat","choices":[{"delta":{"content":"乙巳年之后节奏逐步清晰。"}}]}\n\n',
      "data: [DONE]\n\n",
    ]);

    const fetchImpl = vi.fn().mockResolvedValueOnce(step1).mockResolvedValueOnce(step2);
    const onChunk = vi.fn();
    const onFinish = vi.fn();

    const { fullStream } = runFrontierAgentStream(
      {
        mode: "combined",
        question: "请做三盘交叉校核并看 2025 到 2031 年流年",
        structuredText: "八字与紫微上下文",
        jsonPayload: "{}",
      },
      { env: TEST_ENV, fetchImpl, onChunk, onFinish },
    );

    const parts = await collectStream(fullStream);
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    const step2Body = JSON.parse(String(fetchImpl.mock.calls[1]?.[1]?.body)) as {
      messages: Array<{ role: string; name?: string; content?: string }>;
    };
    const toolMsgs = step2Body.messages.filter((m) => m.role === "tool");
    expect(toolMsgs).toHaveLength(2);
    expect(toolMsgs[0]?.name).toBe("cross_verify_systems");
    expect(toolMsgs[1]?.name).toBe("analyze_timeline_window");
    expect(toolMsgs[1]?.content).toContain("乙巳");

    expect(parts.map((p) => p.type)).toEqual([
      "tool_start",
      "tool_result",
      "tool_start",
      "tool_result",
      "text-delta",
      "text-delta",
    ]);
    expect(onChunk).toHaveBeenCalledTimes(2);
    expect(onFinish).toHaveBeenCalledWith(
      "综合三盘校核与 2025-2031 流年精算：乙巳年之后节奏逐步清晰。",
      undefined,
      "deepseek-chat",
    );
  });

  it("supports graceful non-SSE application/json fallback for both content and tool_calls", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        makeJsonResponse({
          model: "mock-json-model",
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "call_canon",
                    type: "function",
                    function: {
                      name: "search_classical_canons",
                      arguments: JSON.stringify({ query: "调候", limit: 2 }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          model: "mock-json-model",
          usage: { total_tokens: 120 },
          choices: [{ message: { content: "据《穷通宝鉴·论四季调候用神》大意，寒暖燥湿需先审月令。" } }],
        }),
      );

    const onFinish = vi.fn();
    const { fullStream } = runFrontierAgentStream(
      {
        mode: "bazi",
        question: "请查一下调候典籍",
        structuredText: "日主：丙",
        jsonPayload: "{}",
      },
      { env: TEST_ENV, fetchImpl, onFinish },
    );

    const parts = await collectStream(fullStream);
    expect(parts.some((p) => p.type === "tool_result" && p.toolName === "search_classical_canons" && p.status === "success")).toBe(true);
    expect(parts.at(-1)).toEqual({
      type: "text-delta",
      textDelta: "据《穷通宝鉴·论四季调候用神》大意，寒暖燥湿需先审月令。",
    });
    expect(onFinish).toHaveBeenCalledWith(
      "据《穷通宝鉴·论四季调候用神》大意，寒暖燥湿需先审月令。",
      { total_tokens: 120 },
      "mock-json-model",
    );
  });

  it("recovers gracefully when a tool call has malformed arguments or fails, without crashing the stream", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        makeJsonResponse({
          model: "mock-model",
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "call_bad",
                    type: "function",
                    function: {
                      name: "analyze_timeline_window",
                      arguments: "{bad-json",
                    },
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeSseResponse([
          'data: {"model":"mock-model","choices":[{"delta":{"content":"请先确认完整的公历出生时间与性别，我再为您精算 7 年流年。"}}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      );

    const onError = vi.fn();
    const onFinish = vi.fn();

    const { fullStream } = runFrontierAgentStream(
      {
        mode: "bazi",
        question: "帮我看未来几年",
        structuredText: "日主：甲",
        jsonPayload: "{}",
      },
      { env: TEST_ENV, fetchImpl, onError, onFinish },
    );

    const parts = await collectStream(fullStream);
    expect(parts).toEqual([
      {
        type: "tool_start",
        toolName: "analyze_timeline_window",
        inputSummary: "参数格式待校验",
        input: {},
      },
      {
        type: "tool_result",
        toolName: "analyze_timeline_window",
        inputSummary: "参数格式待校验",
        status: "error",
        summary: "工具参数 JSON 解析失败。",
      },
      {
        type: "text-delta",
        textDelta: "请先确认完整的公历出生时间与性别，我再为您精算 7 年流年。",
      },
    ]);
    expect(onError).not.toHaveBeenCalled();
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("enforces MAX_AGENT_STEPS termination guard by omitting tools on the final step", async () => {
    const toolLoopStep = () =>
      makeJsonResponse({
        model: "mock-model",
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                {
                  id: `call_${Math.random()}`,
                  type: "function",
                  function: {
                    name: "search_classical_canons",
                    arguments: JSON.stringify({ query: "大运", limit: 1 }),
                  },
                },
              ],
            },
          },
        ],
      });

    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(toolLoopStep())
      .mockResolvedValueOnce(toolLoopStep())
      .mockResolvedValueOnce(toolLoopStep())
      .mockResolvedValueOnce(
        makeSseResponse([
          'data: {"model":"mock-model","choices":[{"delta":{"content":"已收敛给出最终分析结论。"}}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      );

    const { fullStream } = runFrontierAgentStream(
      {
        mode: "bazi",
        question: "请总结大运要点",
        structuredText: "日主：甲",
        jsonPayload: "{}",
      },
      { env: TEST_ENV, fetchImpl },
    );

    const parts = await collectStream(fullStream);
    expect(fetchImpl).toHaveBeenCalledTimes(MAX_AGENT_STEPS);

    const finalStepBody = JSON.parse(String(fetchImpl.mock.calls[MAX_AGENT_STEPS - 1]?.[1]?.body));
    expect(finalStepBody.tools).toBeUndefined();
    expect(finalStepBody.tool_choice).toBeUndefined();
    expect(parts.at(-1)).toEqual({ type: "text-delta", textDelta: "已收敛给出最终分析结论。" });
  });

  it("maps Frontier stream events cleanly through createAgentEventStreamResponse to NDJSON", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        makeJsonResponse({
          model: "mock-model",
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "call_recalc",
                    type: "function",
                    function: {
                      name: "recalculate_chart",
                      arguments: JSON.stringify({
                        mode: "bazi",
                        datetime: "1996-03-10T08:00",
                        timeZone: "Asia/Shanghai",
                        gender: "female",
                      }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeSseResponse([
          'data: {"model":"mock-model","choices":[{"delta":{"content":"新盘已排好。"}}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      );

    const response = createAgentEventStreamResponse(
      runFrontierAgentStream(
        {
          mode: "bazi",
          conversationMode: "recalculate",
          question: "帮我改成 1996-03-10 08:00 女",
          structuredText: "旧盘",
          jsonPayload: "{}",
        },
        { env: TEST_ENV, fetchImpl },
      ),
    );

    const lines = (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { type: string; toolName?: string; mode?: string; text?: string });

    expect(lines.map((l) => l.type)).toEqual([
      "message_start",
      "tool_start",
      "tool_result",
      "chart_update",
      "text_delta",
      "message_done",
    ]);
    expect(lines[3]?.mode).toBe("bazi");
    expect(lines[4]?.text).toBe("新盘已排好。");
  });

  it("keeps step timeout & caller abort active while consuming SSE body and cancels reader on early [DONE]", async () => {
    // 1. Stalled SSE body after HTTP 200 headers must time out cleanly
    const stalledStream = new ReadableStream<Uint8Array>({
      start() {
        // Never enqueue or close (simulates hung upstream SSE connection)
      },
    });
    const stalledFetch = vi.fn().mockResolvedValue(
      new Response(stalledStream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
    );
    const onError = vi.fn();
    const { fullStream: timeoutStream } = runFrontierAgentStream(
      { mode: "bazi", question: "测试超时", structuredText: "s", jsonPayload: "{}" },
      { env: TEST_ENV, fetchImpl: stalledFetch, stepTimeoutMs: 40, onError },
    );
    await expect(collectStream(timeoutStream)).rejects.toThrow(UserFacingError);
    expect(onError).toHaveBeenCalledTimes(1);

    // 2. Caller clicking Stop mid-SSE stream must abort upstream signal & cancel reader
    const callerAbort = new AbortController();
    let capturedSignal: AbortSignal | undefined;
    const cancelSpy = vi.fn();
    const encoder = new TextEncoder();
    let sentFirstChunk = false;
    const interactiveStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (!sentFirstChunk) {
          sentFirstChunk = true;
          controller.enqueue(
            encoder.encode('data: {"model":"deepseek-chat","choices":[{"delta":{"content":"先流出一半"}}]}\n\n'),
          );
          return;
        }
        // Stall waiting for next token until aborted
        return new Promise<void>(() => {});
      },
      cancel() {
        cancelSpy();
      },
    });
    const abortFetch = vi.fn().mockImplementation((_url: unknown, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return Promise.resolve(
        new Response(interactiveStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        }),
      );
    });
    const onAbort = vi.fn();
    const onAbortErr = vi.fn();
    const { fullStream: stopStream } = runFrontierAgentStream(
      { mode: "bazi", question: "测试中途停止", structuredText: "s", jsonPayload: "{}" },
      { env: TEST_ENV, fetchImpl: abortFetch, abortSignal: callerAbort.signal, onAbort, onError: onAbortErr },
    );
    const collectedBeforeStop: FrontierStreamPart[] = [];
    for await (const part of stopStream) {
      collectedBeforeStop.push(part);
      callerAbort.abort(new Error("user clicked stop"));
    }
    expect(collectedBeforeStop).toEqual([{ type: "text-delta", textDelta: "先流出一半" }]);
    expect(capturedSignal?.aborted).toBe(true);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(onAbort).toHaveBeenCalledTimes(1);
    expect(onAbortErr).not.toHaveBeenCalled();

    // 3. Early [DONE] before stream EOF cancels reader to avoid socket leaks
    const doneCancelSpy = vi.fn();
    const earlyDoneStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode('data: {"model":"deepseek-chat","choices":[{"delta":{"content":"已完成"}}]}\n\ndata: [DONE]\n\n'),
        );
        // Deliberately leave stream open after [DONE]
      },
      cancel() {
        doneCancelSpy();
      },
    });
    const earlyDoneFetch = vi.fn().mockResolvedValue(
      new Response(earlyDoneStream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
    );
    const { fullStream: earlyStream } = runFrontierAgentStream(
      { mode: "bazi", question: "测试提前DONE", structuredText: "s", jsonPayload: "{}" },
      { env: TEST_ENV, fetchImpl: earlyDoneFetch },
    );
    const earlyParts = await collectStream(earlyStream);
    expect(earlyParts).toEqual([{ type: "text-delta", textDelta: "已完成" }]);
    expect(doneCancelSpy).toHaveBeenCalledTimes(1);
  });

  it("short-circuits acute crisis signals deterministically and enforces post-stream hotline guard", async () => {
    // 1. Pre-LLM deterministic short-circuit: 0 fetch calls, 0 quota chunks, hotlines guaranteed
    const crisisFetch = vi.fn();
    const onChunk = vi.fn();
    const onFinish = vi.fn();
    const { fullStream: crisisStream } = runFrontierAgentStream(
      {
        mode: "bazi",
        conversationMode: "counseling",
        question: "今天实在撑不住了，好想死",
        structuredText: "s",
        jsonPayload: "{}",
      },
      { env: TEST_ENV, fetchImpl: crisisFetch, onChunk, onFinish },
    );
    const crisisParts = await collectStream(crisisStream);
    expect(crisisFetch).not.toHaveBeenCalled();
    expect(onChunk).not.toHaveBeenCalled();
    expect(crisisParts.map((p) => p.type)).toEqual(["tool_start", "tool_result", "text-delta"]);
    const crisisText = crisisParts
      .filter((p): p is { type: "text-delta"; textDelta: string } => p.type === "text-delta")
      .map((p) => p.textDelta)
      .join("");
    expect(crisisText).toContain("12356");
    expect(crisisText).toContain("400-161-9995");
    expect(onFinish).toHaveBeenCalledWith(crisisText, undefined, "safety-guard");

    // 2. Post-stream hotline guard: if cbt_safety_triage triggers crisis and LLM omits hotlines,
    // the server deterministically appends 12356 & 400-161-9995.
    const guardFetch = vi
      .fn()
      .mockResolvedValueOnce(
        makeJsonResponse({
          model: "deepseek-chat",
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "call_triage",
                    type: "function",
                    function: {
                      name: "cbt_safety_triage",
                      arguments: JSON.stringify({ userText: "我觉得活不下去了想结束生命" }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeSseResponse([
          'data: {"model":"deepseek-chat","choices":[{"delta":{"content":"我理解你此刻很难受，请先深呼吸照顾好自己。"}}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      );

    const { fullStream: guardedStream } = runFrontierAgentStream(
      {
        mode: "bazi",
        conversationMode: "counseling",
        question: "最近情绪非常低落，心里很空",
        structuredText: "s",
        jsonPayload: "{}",
      },
      { env: TEST_ENV, fetchImpl: guardFetch },
    );
    const guardedParts = await collectStream(guardedStream);
    const guardedText = guardedParts
      .filter((p): p is { type: "text-delta"; textDelta: string } => p.type === "text-delta")
      .map((p) => p.textDelta)
      .join("");
    expect(guardedText).toContain("12356");
    expect(guardedText).toContain("400-161-9995");
  });

  it("resets delivery state when step 0 emits preamble text alongside tool_calls and step 1 fails", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        makeSseResponse([
          'data: {"model":"deepseek-chat","choices":[{"delta":{"content":"好的，我先为您检索典籍…"}}]}\n\n',
          'data: {"model":"deepseek-chat","choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"search_classical_canons","arguments":"{\\"query\\":\\"调候\\",\\"limit\\":1}"}}]}}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      )
      .mockResolvedValueOnce(new Response("upstream error", { status: 502 }));

    let delivered = false;
    let deliveredAtError: boolean | null = null;
    const onResetDelivery = vi.fn(() => {
      delivered = false;
    });
    const { fullStream } = runFrontierAgentStream(
      { mode: "bazi", question: "查调候典籍", structuredText: "s", jsonPayload: "{}" },
      {
        env: TEST_ENV,
        fetchImpl,
        onChunk: () => {
          delivered = true;
        },
        onResetDelivery,
        onError: () => {
          deliveredAtError = delivered;
        },
      },
    );

    await expect(collectStream(fullStream)).rejects.toThrow("分析服务暂时不可用，请稍后再试。");
    expect(onResetDelivery).toHaveBeenCalled();
    expect(deliveredAtError).toBe(false);
  });

  it("concatenates SSE tool_calls when delta.index is omitted and parses multi-line tail buffers without trailing newline", async () => {
    const step1 = makeSseResponse([
      'data: {"model":"gemini-2.5-flash","choices":[{"delta":{"tool_calls":[{"id":"call_gem","type":"function","function":{"name":"search_classical_canons","arguments":"{\\"query\\":"}}]}}]}\n\n',
      'data: {"model":"gemini-2.5-flash","choices":[{"delta":{"tool_calls":[{"function":{"arguments":"\\"调候\\",\\"limit\\":1}"}}]}}]}\n\n',
      "data: [DONE]\n\n",
    ]);
    // Multi-line tail without trailing newline
    const step2 = makeSseResponse([
      'data: {"model":"gemini-2.5-flash","choices":[{"delta":{"content":"第一句"}}]}\ndata: {"model":"gemini-2.5-flash","choices":[{"delta":{"content":"第二句"}}]}\ndata: [DONE]',
    ]);

    const fetchImpl = vi.fn().mockResolvedValueOnce(step1).mockResolvedValueOnce(step2);
    const { fullStream } = runFrontierAgentStream(
      { mode: "bazi", question: "查调候", structuredText: "s", jsonPayload: "{}" },
      { env: TEST_ENV, fetchImpl },
    );

    const parts = await collectStream(fullStream);
    expect(parts.some((p) => p.type === "tool_result" && p.status === "success" && p.toolName === "search_classical_canons")).toBe(true);
    const finalText = parts
      .filter((p): p is { type: "text-delta"; textDelta: string } => p.type === "text-delta")
      .map((p) => p.textDelta)
      .join("");
    expect(finalText).toBe("第一句第二句");
  });

  it("exposes longitude on analyze_timeline_window for true-solar correction and defaults to currentYear - 2 (前2年+当年+后4年)", async () => {
    const schemaProps = FRONTIER_TOOL_DEFINITIONS.analyze_timeline_window.function.parameters.properties as Record<string, unknown>;
    expect(schemaProps).toHaveProperty("longitude");

    const currentYear = new Date().getFullYear();
    const defaultWindow = await executeFrontierTool("analyze_timeline_window", {
      datetime: "1990-05-20T09:15",
      timeZone: "Asia/Shanghai",
      gender: "male",
    });
    const parsedDefault = JSON.parse(defaultWindow.llmContent) as {
      window: string;
      years: Array<{ year: number }>;
    };
    expect(parsedDefault.window).toBe(`${currentYear - 2}-${currentYear + 4}`);
    expect(parsedDefault.years.map((y) => y.year)).toEqual(
      Array.from({ length: 7 }, (_, i) => currentYear - 2 + i),
    );

    const civil = await executeFrontierTool("analyze_timeline_window", {
      datetime: "1990-05-20T12:10",
      timeZone: "Asia/Shanghai",
      gender: "male",
      timeBasis: "civil",
    });
    const trueSolar = await executeFrontierTool("analyze_timeline_window", {
      datetime: "1990-05-20T12:10",
      timeZone: "Asia/Shanghai",
      gender: "male",
      timeBasis: "true-solar",
      longitude: 87.6,
    });
    const parsedCivil = JSON.parse(civil.llmContent) as {
      interpretedDateTime: string;
      natalPillars: string[];
    };
    const parsedSolar = JSON.parse(trueSolar.llmContent) as {
      interpretedDateTime: string;
      natalPillars: string[];
      longitude: number;
    };
    expect(parsedSolar.longitude).toBe(87.6);
    expect(parsedSolar.interpretedDateTime).not.toBe(parsedCivil.interpretedDateTime);
    expect(parsedSolar.natalPillars[3]).not.toBe(parsedCivil.natalPillars[3]);
  });
});
