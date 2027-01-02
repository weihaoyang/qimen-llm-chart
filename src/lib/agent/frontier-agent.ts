import { Solar } from "lunar-typescript";
import { UserFacingError } from "@/lib/user-facing-error";
import { normalizeProfileInput, type ProfileInput } from "@/lib/profile";
import { buildBaziChartFromProfile } from "@/lib/bazi/chart";
import {
  buildBaziRelationSummary,
  serializeBaziToCompactJson,
  serializeBaziToStructuredText,
} from "@/lib/bazi/serializer";
import {
  branchRelations,
  formatDayMasterStrength,
  stemRelations,
  stemsControlEachOther,
} from "@/lib/bazi/relations-analysis";
import { buildQimenChartFromProfile } from "@/lib/qimen/chart";
import {
  serializeChartToCompactJson,
  serializeChartToStructuredText,
} from "@/lib/qimen/serializer";
import { buildZiweiChartFromProfile } from "@/lib/ziwei/chart";
import {
  serializeZiweiToCompactJson,
  serializeZiweiToStructuredText,
} from "@/lib/ziwei/serializer";
import {
  CRISIS_HOTLINES,
  CRISIS_HOTLINE_FOOTER,
  MOOD_OPTIONS,
  buildCrisisSupportMessage,
  detectCrisisSignal,
  type MoodLevel,
} from "@/lib/wellbeing/daily-pulse";
import {
  BAZI_CLASSIC_SUMMARIES,
  selectBaziClassicsContext,
  type BaziClassicSummary,
} from "./bazi-classics";
import {
  AGENT_REQUEST_TIMEOUT_MS,
  buildAgentMessages,
  extractAssistantText,
  getAgentConfig,
  type AgentChartUpdate,
  type AgentRequestPayload,
} from "./chat";

export const MAX_AGENT_STEPS = 4;

const MAX_TOOL_OUTPUT_CHARS = 5_500;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;
const CLOCK_TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

export type FrontierToolName =
  | "recalculate_chart"
  | "calibrate_birth_time"
  | "cross_verify_systems"
  | "search_classical_canons"
  | "analyze_timeline_window"
  | "cbt_safety_triage";

export type OpenAIToolDefinition = {
  type: "function";
  function: {
    name: FrontierToolName;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type FrontierStreamPart =
  | { type: "text-delta"; textDelta: string }
  | {
      type: "tool_start";
      toolName: string;
      inputSummary: string;
      input?: unknown;
    }
  | {
      type: "tool_result";
      toolName: string;
      inputSummary: string;
      status: "success" | "error";
      summary: string;
    }
  | AgentChartUpdate;

export type FrontierAgentStreamOptions = {
  env?: Partial<NodeJS.ProcessEnv>;
  fetchImpl?: typeof fetch;
  abortSignal?: AbortSignal;
  maxSteps?: number;
  maxTokens?: number;
  stepTimeoutMs?: number;
  onChunk?: () => void;
  onResetDelivery?: () => void;
  onFinish?: (text: string, usage?: unknown, model?: string) => Promise<void> | void;
  onError?: (error: unknown) => Promise<void> | void;
  onAbort?: () => Promise<void> | void;
};

type ToolExecutionResult = {
  llmContent: string;
  summary: string;
  chartUpdate?: AgentChartUpdate;
};

type OpenAIMessage =
  | { role: "system" | "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: Array<{
        id: string;
        type: "function";
        function: { name: string; arguments: string };
      }>;
    }
  | {
      role: "tool";
      tool_call_id: string;
      name: string;
      content: string;
    };

type AccumulatedToolCall = {
  id: string;
  name: string;
  arguments: string;
};

type StreamStepOutcome = {
  text: string;
  toolCalls: AccumulatedToolCall[];
  model?: string;
  usage?: unknown;
};

export const FRONTIER_TOOL_DEFINITIONS: Record<FrontierToolName, OpenAIToolDefinition> = {
  recalculate_chart: {
    type: "function",
    function: {
      name: "recalculate_chart",
      description:
        "根据用户已明确确认的公历出生时间、时区、性别重新计算奇门、八字或紫微命盘，并将结果推送给工作台。缺少日期、时刻、性别或时区时必须先向用户确认，不可自行猜测。",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          mode: {
            type: "string",
            enum: ["qimen", "bazi", "ziwei"],
            description: "要重新排盘的体系：qimen / bazi / ziwei",
          },
          datetime: {
            type: "string",
            description: "公历当地墙钟时间，格式 YYYY-MM-DDTHH:mm",
          },
          timeZone: {
            type: "string",
            description: "IANA 时区名，如 Asia/Shanghai",
          },
          gender: {
            type: "string",
            enum: ["male", "female"],
            description: "性别：male 或 female",
          },
          timeBasis: {
            type: "string",
            enum: ["civil", "true-solar"],
            description: "时间基准：civil（民用钟表时，默认）或 true-solar（真太阳时）",
          },
          longitude: {
            type: "number",
            description: "可选：出生地经度（东经为正），真太阳时换算使用",
          },
        },
        required: ["mode", "datetime", "timeZone", "gender"],
      },
    },
  },
  calibrate_birth_time: {
    type: "function",
    function: {
      name: "calibrate_birth_time",
      description:
        "校准出生时辰：对用户给出的 2 至 4 个候选时辰分别起八字盘，对比时柱、十神、日主旺衰与时间边界，供用户点击切换并逐轮用前事核验。",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          date: {
            type: "string",
            description: "公历出生日期 YYYY-MM-DD",
          },
          candidateTimes: {
            type: "array",
            minItems: 2,
            maxItems: 4,
            items: {
              type: "string",
              description: "候选时刻 HH:mm，如 09:30",
            },
            description: "2 至 4 个用户提供的候选出生时刻",
          },
          timeZone: {
            type: "string",
            description: "IANA 时区名，如 Asia/Shanghai",
          },
          gender: {
            type: "string",
            enum: ["male", "female"],
            description: "性别",
          },
          evidence: {
            type: "string",
            description: "用户已确认的前事、性格或关键年份事实；没有则留空",
          },
        },
        required: ["date", "candidateTimes", "timeZone", "gender"],
      },
    },
  },
  cross_verify_systems: {
    type: "function",
    function: {
      name: "cross_verify_systems",
      description:
        "对同一公历出生时间执行确定性跨体系校核：同步计算八字（含结构审计与时间边界审计）、紫微斗数（命宫/身宫/三方四正/四化/格局）与奇门遁甲，返回结构化三盘事实与共振/张力对照，杜绝跨体系幻觉。",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          datetime: {
            type: "string",
            description: "公历当地墙钟时间 YYYY-MM-DDTHH:mm",
          },
          timeZone: {
            type: "string",
            description: "IANA 时区名，如 Asia/Shanghai",
          },
          gender: {
            type: "string",
            enum: ["male", "female"],
            description: "性别",
          },
          timeBasis: {
            type: "string",
            enum: ["civil", "true-solar"],
            description: "可选时间基准，默认 civil",
          },
          longitude: {
            type: "number",
            description: "可选经度，真太阳时使用",
          },
          topic: {
            type: "string",
            description: "可选关注议题（如 事业/情感/财务/转折）",
          },
        },
        required: ["datetime", "timeZone", "gender"],
      },
    },
  },
  search_classical_canons: {
    type: "function",
    function: {
      name: "search_classical_canons",
      description:
        "检索站内五部结构化传统典籍概述（《渊海子平》《三命通会》《子平真诠》《滴天髓》《穷通宝鉴》），按主题关键词排序返回书名、篇目、概述与可读出处链接。",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: {
            type: "string",
            description: "检索关键词或议题，如 调候、官杀、从格、大运、财星、流年太岁",
          },
          books: {
            type: "array",
            items: { type: "string" },
            description: "可选书名过滤，如 [\"子平真诠\", \"穷通宝鉴\"]",
          },
          limit: {
            type: "integer",
            minimum: 1,
            maximum: 5,
            description: "返回条目数（1 至 5，默认 3）",
          },
        },
        required: ["query"],
      },
    },
  },
  analyze_timeline_window: {
    type: "function",
    function: {
      name: "analyze_timeline_window",
      description:
        "确定性精算连续 7 年（startYear 至 startYear+6）的流年精确干支、所属大运与原局冲合提示。涉及近几年或未来年份运势时务必调用此工具，绝不凭记忆口算流年干支。",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          datetime: {
            type: "string",
            description: "公历出生时间 YYYY-MM-DDTHH:mm",
          },
          timeZone: {
            type: "string",
            description: "IANA 时区名，如 Asia/Shanghai",
          },
          gender: {
            type: "string",
            enum: ["male", "female"],
            description: "性别",
          },
          startYear: {
            type: "integer",
            minimum: 1900,
            maximum: 2100,
            description: "可选起始年份，默认当年减 2（前 2 年 + 当年 + 后 4 年，共精算连续 7 年）",
          },
          timeBasis: {
            type: "string",
            enum: ["civil", "true-solar"],
            description: "可选时间基准，默认 civil",
          },
          longitude: {
            type: "number",
            description: "可选：出生地经度（东经为正，-180 至 180），timeBasis 为 true-solar 时用于真太阳时换算",
          },
        },
        required: ["datetime", "timeZone", "gender"],
      },
    },
  },
  cbt_safety_triage: {
    type: "function",
    function: {
      name: "cbt_safety_triage",
      description:
        "心理倾诉与情绪困扰分诊工具：确定性检测常见认知偏差（灾难化/非黑即白/过度概括/读心术/应该句式）与危机风险信号，返回 CBT 三栏重构支架、今晚 1 个微行动、建议测评量表（WHO-5/GAD-7/PHQ-9），触发危机时强制置顶 12356 / 400-161-9995 援助热线。",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          userText: {
            type: "string",
            description: "用户表达的情绪、困扰或自动化想法原文",
          },
          mood: {
            type: "string",
            enum: ["calm", "focused", "tense", "anxious", "low"],
            description: "可选当前心境状态",
          },
          recentContext: {
            type: "string",
            description: "可选补充上下文",
          },
        },
        required: ["userText"],
      },
    },
  },
};

const MODE_LABELS_ZH: Record<"qimen" | "bazi" | "ziwei", string> = {
  qimen: "奇门遁甲",
  bazi: "八字",
  ziwei: "紫微斗数",
};

const PILLAR_LABELS_ZH: Record<"year" | "month" | "day" | "time", string> = {
  year: "年柱",
  month: "月柱",
  day: "日柱",
  time: "时柱",
};

const BOUNDARY_LIMIT = (text: string, limit = MAX_TOOL_OUTPUT_CHARS) =>
  text.length <= limit ? text : `${text.slice(0, Math.max(0, limit - 24))}\n…[已截断以控制上下文长度]`;

const summarizeToolInput = (input: unknown): string => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "参数已校验";
  const entries = Object.entries(input as Record<string, unknown>).filter(
    ([, value]) => value !== undefined && value !== "" && value !== null,
  );
  return (
    entries
      .slice(0, 5)
      .map(([key, value]) => `${key}=${Array.isArray(value) ? value.join("、") : String(value).slice(0, 40)}`)
      .join(" · ")
      .slice(0, 220) || "参数已校验"
  );
};

const asRecord = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("工具参数必须是 JSON 对象。");
  }
  return value as Record<string, unknown>;
};

const requireString = (obj: Record<string, unknown>, key: string, label: string): string => {
  const value = obj[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`缺少有效参数 ${label}（${key}）。`);
  }
  return value.trim();
};

const requireGender = (obj: Record<string, unknown>): "male" | "female" => {
  const gender = obj.gender;
  if (gender !== "male" && gender !== "female") {
    throw new Error("参数 gender 必须是 male 或 female。");
  }
  return gender;
};

const optionalTimeBasis = (obj: Record<string, unknown>): "civil" | "true-solar" => {
  if (obj.timeBasis === undefined || obj.timeBasis === "") return "civil";
  if (obj.timeBasis === "civil" || obj.timeBasis === "true-solar") return obj.timeBasis;
  throw new Error("参数 timeBasis 必须是 civil 或 true-solar。");
};

const buildValidatedProfile = (input: {
  datetime: string;
  timeZone: string;
  gender: "male" | "female";
  timeBasis?: "civil" | "true-solar";
  longitude?: unknown;
}): ProfileInput => {
  if (!ISO_DATETIME_RE.test(input.datetime)) {
    throw new Error(`时间格式无效（需 YYYY-MM-DDTHH:mm）：${input.datetime}`);
  }
  const longitude =
    typeof input.longitude === "number" && Number.isFinite(input.longitude) && Math.abs(input.longitude) <= 180
      ? input.longitude
      : undefined;
  return {
    calendarMode: "solar",
    datetime: input.datetime,
    timeZone: input.timeZone,
    gender: input.gender,
    timeBasis: input.timeBasis ?? "civil",
    ...(longitude !== undefined ? { location: { longitude, timeZone: input.timeZone } } : {}),
  };
};

// ---------------------------------------------------------------------------
// Deterministic Tool Implementations
// ---------------------------------------------------------------------------

const executeRecalculateChart = (rawInput: unknown): ToolExecutionResult => {
  const input = asRecord(rawInput);
  const mode = input.mode;
  if (mode !== "qimen" && mode !== "bazi" && mode !== "ziwei") {
    throw new Error("参数 mode 必须是 qimen、bazi 或 ziwei。");
  }
  const datetime = requireString(input, "datetime", "公历时间");
  const timeZone = requireString(input, "timeZone", "时区");
  const gender = requireGender(input);
  const timeBasis = optionalTimeBasis(input);
  const profile = buildValidatedProfile({
    datetime,
    timeZone,
    gender,
    timeBasis,
    longitude: input.longitude,
  });
  const normalized = normalizeProfileInput(profile);

  let structuredText: string;
  let jsonPayload: string;
  let headline = "";

  if (mode === "bazi") {
    const chart = buildBaziChartFromProfile(normalized);
    structuredText = serializeBaziToStructuredText(chart);
    jsonPayload = serializeBaziToCompactJson(chart);
    headline = `四柱 ${chart.raw.baZi.join(" ")} · 日主 ${chart.raw.dayMaster}`;
  } else if (mode === "ziwei") {
    const chart = buildZiweiChartFromProfile(normalized);
    structuredText = serializeZiweiToStructuredText(chart);
    jsonPayload = serializeZiweiToCompactJson(chart);
    headline = `${chart.raw.fiveElementsClass} · 命主 ${chart.raw.mingZhu} · 命宫(${chart.raw.earthlyBranchOfSoulPalace})`;
  } else {
    const chart = buildQimenChartFromProfile(normalized);
    structuredText = serializeChartToStructuredText(chart);
    jsonPayload = serializeChartToCompactJson(chart);
    headline = `${chart.raw.ju} · 值符${chart.raw.zhiFu.star} · 值使${chart.raw.zhiShi.gate}`;
  }

  const summary = `已重排${MODE_LABELS_ZH[mode]}（${headline}），可应用到当前工作台。`;
  const chartUpdate: AgentChartUpdate = {
    type: "chart_update",
    mode,
    profile,
    structuredText,
    jsonPayload,
    summary,
  };

  const llmContent = BOUNDARY_LIMIT(
    JSON.stringify(
      {
        tool: "recalculate_chart",
        mode,
        summary,
        interpretedDateTime: normalized.normalized.datetime,
        structuredText: structuredText.slice(0, 4200),
      },
      null,
      0,
    ),
  );

  return { llmContent, summary, chartUpdate };
};

const executeCalibrateBirthTime = (rawInput: unknown): ToolExecutionResult => {
  const input = asRecord(rawInput);
  const date = requireString(input, "date", "公历日期");
  if (!ISO_DATE_RE.test(date)) {
    throw new Error("日期格式无效，需要 YYYY-MM-DD。");
  }
  const timeZone = requireString(input, "timeZone", "时区");
  const gender = requireGender(input);
  const rawCandidates = input.candidateTimes;
  if (!Array.isArray(rawCandidates) || rawCandidates.length < 2 || rawCandidates.length > 4) {
    throw new Error("校时需要 2 至 4 个候选时辰。");
  }
  const uniqueTimes = [
    ...new Set(
      rawCandidates
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter((item) => CLOCK_TIME_RE.test(item))
        .map((item) => {
          const [hh, mm] = item.split(":");
          return `${hh.padStart(2, "0")}:${mm.padStart(2, "0")}`;
        }),
    ),
  ];
  if (uniqueTimes.length < 2) {
    throw new Error("至少需要 2 个有效的不同候选时刻（HH:mm）。");
  }

  const evidence =
    typeof input.evidence === "string" && input.evidence.trim()
      ? input.evidence.trim().slice(0, 400)
      : "尚无已确认事实，请先询问一个可核验的前事或稳定性格特征。";
  const instruction =
    "请基于以下候选盘，结合用户已确认事实继续只问一个最能区分候选的前事或性格问题。不能把候选排序写成已确定时辰。";

  const candidates = uniqueTimes.map((time) => {
    const profile: ProfileInput = {
      calendarMode: "solar",
      datetime: `${date}T${time}`,
      timeZone,
      gender,
      timeBasis: "civil",
    };
    const chart = buildBaziChartFromProfile(normalizeProfileInput(profile));
    const timePillar = chart.raw.pillars.find((p) => p.key === "time");
    return {
      time,
      profile,
      structuredText: serializeBaziToStructuredText(chart).slice(0, 14_000),
      jsonPayload: serializeBaziToCompactJson(chart).slice(0, 18_000),
      digest: {
        time,
        baZi: chart.raw.baZi.join(" "),
        timePillar: timePillar?.pillar ?? "",
        timeShiShenGan: timePillar?.shiShenGan ?? "",
        timeHiddenStems: timePillar?.hiddenStems ?? [],
        dayMasterStrength: formatDayMasterStrength(chart.raw.structureAudit.dayMasterStrength),
        followStructure: chart.raw.structureAudit.followStructure,
        boundarySensitive: chart.raw.boundaryAudit.sensitive,
      },
    };
  });

  const summary = `已生成 ${candidates.length} 个候选时辰盘（${uniqueTimes.join(" / ")}），等待逐轮核验。`;
  const first = candidates[0];
  const chartUpdate: AgentChartUpdate = {
    type: "chart_update",
    mode: "bazi",
    profile: first.profile,
    structuredText: first.structuredText,
    jsonPayload: first.jsonPayload,
    summary,
    calibration: {
      candidates: candidates.map(({ time, profile, structuredText, jsonPayload }) => ({
        time,
        profile,
        structuredText,
        jsonPayload,
      })),
      evidence,
      instruction,
    },
  };

  const llmContent = BOUNDARY_LIMIT(
    JSON.stringify({
      tool: "calibrate_birth_time",
      date,
      gender,
      timeZone,
      evidence,
      instruction,
      candidates: candidates.map((c) => c.digest),
    }),
  );

  return { llmContent, summary, chartUpdate };
};

const executeCrossVerifySystems = (rawInput: unknown): ToolExecutionResult => {
  const input = asRecord(rawInput);
  const datetime = requireString(input, "datetime", "公历时间");
  const timeZone = requireString(input, "timeZone", "时区");
  const gender = requireGender(input);
  const timeBasis = optionalTimeBasis(input);
  const topic = typeof input.topic === "string" ? input.topic.trim().slice(0, 60) : undefined;

  const profile = buildValidatedProfile({
    datetime,
    timeZone,
    gender,
    timeBasis,
    longitude: input.longitude,
  });
  const normalized = normalizeProfileInput(profile);

  const baziChart = buildBaziChartFromProfile(normalized);
  const baziRelations = buildBaziRelationSummary(baziChart, { referenceTimeZone: timeZone });
  const ziweiChart = buildZiweiChartFromProfile(normalized);
  const qimenChart = buildQimenChartFromProfile(normalized);

  const mingPalace =
    ziweiChart.raw.palaces.find((p) => p.name === "命宫") ??
    ziweiChart.raw.palaces.find((p) => p.earthlyBranch === ziweiChart.raw.earthlyBranchOfSoulPalace);
  const shenPalace = ziweiChart.raw.palaces.find((p) => p.isBodyPalace);

  const formatPalaceStars = (palace: (typeof ziweiChart.raw.palaces)[number] | undefined) => {
    if (!palace) return null;
    const major = palace.majorStars.map(
      (s) => `${s.name}${s.brightness ? `(${s.brightness})` : ""}${s.mutagen ? `[化${s.mutagen}]` : ""}`,
    );
    const minor = palace.minorStars.slice(0, 6).map((s) => s.name);
    return {
      palace: palace.name,
      stemBranch: `${palace.heavenlyStem}${palace.earthlyBranch}`,
      majorStars: major.length > 0 ? major : ["空宫"],
      borrowedStars: palace.isEmpty ? palace.borrowedStars : [],
      minorStars: minor,
    };
  };

  const sanFangPalaces = (mingPalace?.sanFangSiZheng ?? [])
    .map((name) => ziweiChart.raw.palaces.find((p) => p.name === name))
    .map(formatPalaceStars)
    .filter(Boolean);

  const ziweiPatterns = ziweiChart.raw.patterns.slice(0, 6).map((p) => ({
    name: p.name,
    level: p.level,
    summary: p.summary.slice(0, 80),
  }));

  const qimenAuspicious = (qimenChart.raw.specialPatterns.auspiciousPatterns ?? [])
    .slice(0, 5)
    .map((p) => `${p.name}(${p.position}宫)`);
  const qimenInauspicious = (qimenChart.raw.specialPatterns.inauspiciousPatterns ?? [])
    .slice(0, 5)
    .map((p) => `${p.name}(${p.position}宫)`);

  // Deterministic convergence & tension highlights (strictly grounded in computed facts)
  const convergenceHighlights: string[] = [];
  if (baziChart.raw.boundaryAudit.sensitive) {
    convergenceHighlights.push(
      `时间边界提醒：前后 30 分钟会改变八字 ${baziChart.raw.boundaryAudit.changedPillars.join("/")} 柱，跨体系解读前需确认精确分钟。`,
    );
  }
  const mingStarNames = (mingPalace?.majorStars.length
    ? mingPalace.majorStars.map((s) => s.name)
    : mingPalace?.borrowedStars ?? []
  ).join("、");
  const isActiveZiwei = /七杀|破军|贪狼|天机|太阳/.test(mingStarNames);
  const baziHasClash = baziRelations.earthlyBranchRelations.liuChong.length > 0;
  if (isActiveZiwei && baziHasClash) {
    convergenceHighlights.push(
      `变动动能共振：八字原局见地支六冲（${baziRelations.earthlyBranchRelations.liuChong.map((c) => c.branches).join("、")}），紫微命宫见动星（${mingStarNames}），倾向在变化与突破中寻找出路。`,
    );
  } else if (!isActiveZiwei && !baziHasClash) {
    convergenceHighlights.push(
      `稳态结构共振：八字原局无地支六冲，紫微命宫主星（${mingStarNames || "空宫借星"}）偏重秩序与积累。`,
    );
  } else {
    convergenceHighlights.push(
      `内外张力提示：八字冲合结构与紫微命宫（${mingStarNames || "空宫借星"}）动静节奏存在差异，建议在具体议题下分别核验。`,
    );
  }
  const fiveElMatch = ziweiChart.raw.fiveElementsClass.slice(0, 1);
  if (fiveElMatch && baziChart.raw.structureAudit.dayMasterElement) {
    convergenceHighlights.push(
      `五行锚点对照：八字日主${baziChart.raw.dayMaster}（${baziChart.raw.structureAudit.dayMasterElement}，月令${baziChart.raw.structureAudit.monthCommandElement}，旺衰候选：${formatDayMasterStrength(baziChart.raw.structureAudit.dayMasterStrength)}）× 紫微${ziweiChart.raw.fiveElementsClass}。`,
    );
  }
  convergenceHighlights.push(
    `时间层级边界：八字与紫微反映本命结构，奇门（${qimenChart.raw.ju}，值符${qimenChart.raw.zhiFu.star}落${qimenChart.raw.zhiFu.position}宫，值使${qimenChart.raw.zhiShi.gate}落${qimenChart.raw.zhiShi.position}宫）反映该时刻时空态势，不可混为一谈。`,
  );

  const payload = {
    tool: "cross_verify_systems",
    interpretedDateTime: normalized.normalized.datetime,
    timeZone,
    gender,
    ...(topic ? { topic } : {}),
    bazi: {
      baZi: baziChart.raw.baZi,
      dayMaster: baziChart.raw.dayMaster,
      structureAudit: {
        dayMasterStrength: formatDayMasterStrength(baziChart.raw.structureAudit.dayMasterStrength),
        followStructure: baziChart.raw.structureAudit.followStructure,
        confidence: baziChart.raw.structureAudit.confidence,
        supportingEvidence: baziChart.raw.structureAudit.supportingEvidence.slice(0, 4),
        contradictingEvidence: baziChart.raw.structureAudit.contradictingEvidence.slice(0, 3),
        luMingFeatures: baziChart.raw.structureAudit.luMingFeatures.slice(0, 3).map((f) => f.evidence),
      },
      boundaryAudit: {
        sensitive: baziChart.raw.boundaryAudit.sensitive,
        changedPillars: baziChart.raw.boundaryAudit.changedPillars,
        note: baziChart.raw.boundaryAudit.note,
      },
      relations: {
        liuHe: baziRelations.earthlyBranchRelations.liuHe.map((r) => `${r.branches}(${r.positions.join("/")})`),
        liuChong: baziRelations.earthlyBranchRelations.liuChong.map((r) => `${r.branches}(${r.positions.join("/")})`),
        sanHe: baziRelations.earthlyBranchRelations.sanHe.map((r) => `${r.branches}(${r.pattern})`),
        missingElements: baziRelations.missingElements,
      },
    },
    ziwei: {
      fiveElementsClass: ziweiChart.raw.fiveElementsClass,
      mingZhu: ziweiChart.raw.mingZhu,
      shenZhu: ziweiChart.raw.shenZhu,
      mingGong: formatPalaceStars(mingPalace),
      shenGong: formatPalaceStars(shenPalace),
      sanFangSiZheng: sanFangPalaces,
      mutagens: ziweiChart.raw.mutagens,
      patterns: ziweiPatterns,
    },
    qimen: {
      ju: qimenChart.raw.ju,
      yuan: qimenChart.raw.yuan,
      season: qimenChart.raw.season,
      zhiFu: qimenChart.raw.zhiFu,
      zhiShi: qimenChart.raw.zhiShi,
      postHorse: qimenChart.raw.postHorse,
      auspiciousPatterns: qimenAuspicious,
      inauspiciousPatterns: qimenInauspicious,
    },
    convergenceHighlights,
  };

  const summary = `三盘校核完成：八字 ${baziChart.raw.baZi.join(" ")} × 紫微命宫${mingStarNames || "空宫"} × 奇门${qimenChart.raw.ju}`;
  return {
    llmContent: BOUNDARY_LIMIT(JSON.stringify(payload), 4_800),
    summary,
  };
};

const scoreCanonEntry = (entry: BaziClassicSummary, query: string): number => {
  const normalizedQuery = query.toLocaleLowerCase().trim();
  if (!normalizedQuery) return 0;
  let score = 0;

  for (const kw of entry.keywords) {
    const k = kw.toLocaleLowerCase();
    if (normalizedQuery.includes(k)) score += 12;
  }
  if (entry.section.toLocaleLowerCase().includes(normalizedQuery)) score += 15;
  if (entry.sourceBook.toLocaleLowerCase().includes(normalizedQuery)) score += 10;
  if (entry.summary.toLocaleLowerCase().includes(normalizedQuery)) score += 8;

  // Token & Chinese bigram matching for multi-word queries
  const tokens = normalizedQuery
    .split(/[\s,，、。；;：:/|+]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  for (const token of tokens) {
    if (entry.keywords.some((kw) => kw.toLocaleLowerCase().includes(token) || token.includes(kw.toLocaleLowerCase()))) {
      score += 6;
    }
    if (entry.section.toLocaleLowerCase().includes(token)) score += 5;
    if (entry.summary.toLocaleLowerCase().includes(token)) score += 3;
  }
  return score;
};

const executeSearchClassicalCanons = (rawInput: unknown): ToolExecutionResult => {
  const input = asRecord(rawInput);
  const query = requireString(input, "query", "检索关键词");
  const rawLimit = typeof input.limit === "number" && Number.isFinite(input.limit) ? input.limit : 3;
  const limit = Math.max(1, Math.min(5, Math.floor(rawLimit)));

  const bookFilters = Array.isArray(input.books)
    ? input.books
        .filter((b): b is string => typeof b === "string" && Boolean(b.trim()))
        .map((b) => b.replace(/[《》]/g, "").trim())
    : [];

  const pool =
    bookFilters.length > 0
      ? BAZI_CLASSIC_SUMMARIES.filter((entry) =>
          bookFilters.some((f) => entry.sourceBook.replace(/[《》]/g, "").includes(f)),
        )
      : [...BAZI_CLASSIC_SUMMARIES];

  const effectivePool = pool.length > 0 ? pool : [...BAZI_CLASSIC_SUMMARIES];
  const ranked = effectivePool
    .map((entry, index) => ({
      entry,
      score: scoreCanonEntry(entry, query),
      index,
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit);

  const entries = ranked.map(({ entry, score }) => ({
    id: entry.id,
    sourceBook: entry.sourceBook,
    section: entry.section,
    summary: entry.summary,
    sourceUrl: entry.sourceUrl,
    ...(entry.editorial
      ? { editorialNote: `（本仓现代说明，禁止作为古籍原文引用）${entry.editorial}` }
      : {}),
    relevanceScore: score,
  }));

  const contextExcerpt = selectBaziClassicsContext({
    question: query,
    structuredText: "",
    jsonPayload: "{}",
    limit,
  });

  const titles = entries.map((e) => `${e.sourceBook}${e.section}`).join("、");
  const summary = `检索命中 ${entries.length} 条典籍：${titles.slice(0, 90)}`;

  return {
    llmContent: BOUNDARY_LIMIT(
      JSON.stringify({
        tool: "search_classical_canons",
        query,
        citationRule: "引用时只能表述为「据《书名·篇目》大意」，禁止当作逐字原文引用；编者按不可挂古籍书名。",
        entries,
        formattedReference: contextExcerpt.slice(0, 1400),
      }),
      3_600,
    ),
    summary,
  };
};

const executeAnalyzeTimelineWindow = (rawInput: unknown): ToolExecutionResult => {
  const input = asRecord(rawInput);
  const datetime = requireString(input, "datetime", "公历出生时间");
  const timeZone = requireString(input, "timeZone", "时区");
  const gender = requireGender(input);
  const timeBasis = optionalTimeBasis(input);

  const currentYear = new Date().getFullYear();
  const rawStart =
    typeof input.startYear === "number" && Number.isFinite(input.startYear)
      ? Math.floor(input.startYear)
      : currentYear - 2;
  const startYear = Math.max(1900, Math.min(2094, rawStart));
  const endYear = startYear + 6;

  const profile = buildValidatedProfile({
    datetime,
    timeZone,
    gender,
    timeBasis,
    longitude: input.longitude,
  });
  const normalized = normalizeProfileInput(profile);
  const chart = buildBaziChartFromProfile(normalized);

  const dayPillar = chart.raw.pillars.find((p) => p.key === "day");
  const dayXunKong = dayPillar?.xunKong ?? "";

  const years = Array.from({ length: 7 }, (_, offset) => {
    const year = startYear + offset;
    // Use mid-year civil date (June 15) so立春 transition ambiguity never obscures the year's primary GanZhi.
    const refDate = new Date(year, 5, 15, 12);
    const relationSummary = buildBaziRelationSummary(chart, {
      referenceDate: refDate,
      referenceTimeZone: timeZone,
    });
    const fallbackLunar = Solar.fromYmd(year, 6, 15).getLunar();
    const ganZhi =
      relationSummary.timing.liuNian.ganZhi ?? fallbackLunar.getYearInGanZhiExact();
    const yearStem = ganZhi.slice(0, 1);
    const yearBranch = ganZhi.slice(1, 2);

    const activeDaYun =
      relationSummary.timing.currentDaYun ??
      chart.raw.yun.daYun.find((d) => year >= d.startYear && year <= d.endYear) ??
      null;

    const highlights: string[] = [];
    for (const pillar of chart.raw.pillars) {
      const label = PILLAR_LABELS_ZH[pillar.key];
      const sRels = stemRelations(yearStem, pillar.heavenlyStem);
      const bRels = branchRelations(yearBranch, pillar.earthlyBranch);

      if (ganZhi === pillar.pillar) {
        highlights.push(`与${label}(${pillar.pillar})伏吟`);
      }
      if (
        stemsControlEachOther(yearStem, pillar.heavenlyStem) &&
        bRels.some((r) => r.kind === "地支六冲")
      ) {
        highlights.push(`与${label}(${pillar.pillar})天克地冲`);
      } else {
        for (const r of sRels) {
          if (r.kind === "天干五合" || r.kind === "天干相冲") {
            highlights.push(`流年天干${yearStem}与${label}${pillar.heavenlyStem}${r.kind}`);
          }
        }
        for (const r of bRels) {
          if (
            r.kind === "地支六冲" ||
            r.kind === "地支六合" ||
            r.kind === "地支相刑" ||
            r.kind === "地支自刑"
          ) {
            highlights.push(`流年地支${yearBranch}与${label}${pillar.earthlyBranch}${r.kind}`);
          }
        }
      }
    }

    if (activeDaYun) {
      const dyStem = activeDaYun.ganZhi.slice(0, 1);
      const dyBranch = activeDaYun.ganZhi.slice(1, 2);
      if (ganZhi === activeDaYun.ganZhi) {
        highlights.push(`岁运并临(${ganZhi})`);
      } else if (branchRelations(yearBranch, dyBranch).some((r) => r.kind === "地支六冲")) {
        highlights.push(`流年${yearBranch}冲大运${dyBranch}`);
      } else if (
        stemRelations(yearStem, dyStem).some((r) => r.kind === "天干五合") ||
        branchRelations(yearBranch, dyBranch).some((r) => r.kind === "地支六合")
      ) {
        highlights.push(`流年与大运(${activeDaYun.ganZhi})有合`);
      }
      if (year === activeDaYun.startYear) {
        highlights.push(`进入${activeDaYun.ganZhi}大运起始年`);
      }
    }

    if (dayXunKong && dayXunKong.includes(yearBranch)) {
      highlights.push(`流年支${yearBranch}落日柱旬空(${dayXunKong})`);
    }

    return {
      year,
      ganZhi,
      xunKong: relationSummary.timing.liuNian.xunKong ?? fallbackLunar.getYearXunKongExact(),
      activeDaYun: activeDaYun
        ? {
            ganZhi: activeDaYun.ganZhi,
            range: `${activeDaYun.startYear}-${activeDaYun.endYear}`,
            ageRange: `${activeDaYun.startAge}-${activeDaYun.endAge}岁`,
          }
        : null,
      highlights: highlights.slice(0, 5),
    };
  });

  const summary = `已精算 ${startYear}–${endYear} 连续 7 年流年干支与大运交接`;
  return {
    llmContent: BOUNDARY_LIMIT(
      JSON.stringify({
        tool: "analyze_timeline_window",
        window: `${startYear}-${endYear}`,
        timeBasis,
        interpretedDateTime: normalized.normalized.datetime,
        ...(profile.location?.longitude !== undefined ? { longitude: profile.location.longitude } : {}),
        ...(timeBasis === "true-solar" && profile.location?.longitude === undefined
          ? { trueSolarFallbackNote: "未提供有效出生地经度，已按民用钟表时计算。" }
          : {}),
        natalPillars: chart.raw.baZi,
        dayMaster: chart.raw.dayMaster,
        dayMasterStrength: formatDayMasterStrength(chart.raw.structureAudit.dayMasterStrength),
        yunDirection: chart.raw.yun.direction,
        yunStartSolar: chart.raw.yun.startSolar,
        conventionNote:
          "流年干支按各公历年中（立春后）确定性计算；若问题涉及当年 1–2 月初，须另行核对立春交节时刻。",
        years,
      }),
      4_200,
    ),
    summary,
  };
};

type CbtDistortionRule = {
  id: string;
  label: string;
  pattern: RegExp;
  gentleReframeQuestion: string;
};

const CBT_DISTORTION_RULES: readonly CbtDistortionRule[] = [
  {
    id: "catastrophizing",
    label: "灾难化",
    pattern: /最坏|完蛋|毁了|彻底失败|不可挽回|天塌|崩溃|全完了|后果不堪设想|撑不下去|没救了/i,
    gentleReframeQuestion: "如果把最坏结果拆成「最坏 / 最可能 / 可补救」三档，最可能发生的现实版本是什么？",
  },
  {
    id: "all_or_nothing",
    label: "非黑即白",
    pattern: /非黑即白|要么.{0,8}要么|完全没用|彻底废了|一无是处|一点都不|绝对不行|全错|非此即彼|不是.{0,6}就是/i,
    gentleReframeQuestion: "在 0 分和 100 分之间，这件事目前大概在多少分？有哪些部分其实是正常运转的？",
  },
  {
    id: "overgeneralization",
    label: "过度概括",
    pattern: /总是|永远|从来都|每次都|所有人|一辈子|注定|一直这样|根本不可能|永远不会/i,
    gentleReframeQuestion: "过去有没有哪怕一两次例外情况，说明「这一次」并不等同于「永远如此」？",
  },
  {
    id: "mind_reading",
    label: "读心术",
    pattern: /肯定觉得我|一定看不起|讨厌我|冷落我|怪罪我|心里一定在想|觉得我蠢|觉得我不行|都在议论|肯定嫌弃/i,
    gentleReframeQuestion: "这个猜测有哪些直接事实证据？有没有可能是对方自己正忙或疲惫，而不是针对你？",
  },
  {
    id: "should_statements",
    label: "应该句式",
    pattern: /必须|应该|绝不能|不可以失败|一定要完美|不能让人失望|本来就该|非得/i,
    gentleReframeQuestion: "如果把「我必须……」换成「我希望……，即使暂时没做到也可以调整」，紧绷感会下降多少？",
  },
] as const;

const executeCbtSafetyTriage = (rawInput: unknown): ToolExecutionResult => {
  const input = asRecord(rawInput);
  const userText = requireString(input, "userText", "用户情绪或想法文本").slice(0, 1500);
  const recentContext =
    typeof input.recentContext === "string" ? input.recentContext.trim().slice(0, 500) : "";
  const rawMood = typeof input.mood === "string" ? input.mood.trim() : undefined;
  const mood: MoodLevel | undefined = MOOD_OPTIONS.some((m) => m.id === rawMood)
    ? (rawMood as MoodLevel)
    : undefined;

  const combinedText = `${userText} ${recentContext}`.trim();
  const crisisTriggered = detectCrisisSignal(combinedText);
  const matchedDistortions = CBT_DISTORTION_RULES.filter((rule) => rule.pattern.test(combinedText));

  const depressionCues = /提不起劲|失眠|睡不着|低落|疲惫|无力|没意义|麻木|哭|孤独|撑不住/i.test(combinedText);
  const anxietyCues = /焦虑|心慌|紧张|停不下来|担忧|害怕|失控|喘不过气|内耗|反复想/i.test(combinedText);

  let recommendedScale: { code: "WHO-5" | "GAD-7" | "PHQ-9"; name: string; reason: string };
  if (crisisTriggered || mood === "low" || depressionCues) {
    recommendedScale = {
      code: "PHQ-9",
      name: "PHQ-9 情绪健康自评",
      reason: "适合温和量化近期情绪低落、睡眠与精力负荷（仅作自我觉察，非医学诊断）。",
    };
  } else if (mood === "anxious" || mood === "tense" || anxietyCues) {
    recommendedScale = {
      code: "GAD-7",
      name: "GAD-7 焦虑负荷自评",
      reason: "适合快速评估近两周担忧频率与神经紧绷度，帮助制定减压节奏。",
    };
  } else {
    recommendedScale = {
      code: "WHO-5",
      name: "WHO-5 身心福祉自评",
      reason: "适合 2 分钟了解当下整体身心能量与日常恢复状态。",
    };
  }

  const riskLevel: "crisis" | "elevated" | "standard" = crisisTriggered
    ? "crisis"
    : mood === "low" || mood === "anxious" || matchedDistortions.length >= 2 || depressionCues
      ? "elevated"
      : "standard";

  const reframeScaffold = {
    column1_objectiveFact: "先写下 1–2 句「像摄像机拍到一样」的纯事实，去掉猜测与形容词。",
    column2_automaticThought:
      matchedDistortions.length > 0
        ? `识别到可能的思维习惯：${matchedDistortions.map((d) => d.label).join("、")}。先把它当作「大脑在压力下弹出的假设」，而不是既定事实。`
        : "写下脑海里最刺痛你的那句自动化念头，并给此刻的情绪强度打分（0–10）。",
    column3_balancedReframe:
      matchedDistortions[0]?.gentleReframeQuestion ??
      "如果最好的朋友正经历同样的事，你会用哪一句更温和、更贴近现实的话安慰他？",
  };

  const tonightMicroAction = crisisTriggered
    ? "此刻先不做任何复杂分析或重大决定：立即拨打 12356 或 400-161-9995，或给身边信任的人发一条消息请对方陪你待一会儿。"
    : anxietyCues || mood === "anxious" || mood === "tense"
      ? "今晚做 3 轮「4-7-8 呼吸」（吸气 4 秒、屏息 7 秒、慢呼 8 秒），然后把脑海里最担心的 1 件事写成「今晚可控 / 明天再看」两行后合上本子。"
      : "今晚挑一件 10 分钟内能完成的低负担自我照顾小事（喝一杯温水、洗个热水澡或提前 20 分钟放下手机），完成后给自己一个小肯定。";

  const resultPayload = {
    tool: "cbt_safety_triage",
    riskLevel,
    crisisTriggered,
    detectedDistortions: matchedDistortions.map((d) => ({
      id: d.id,
      label: d.label,
      reframePrompt: d.gentleReframeQuestion,
    })),
    reframeScaffold,
    tonightMicroAction,
    recommendedAssessment: recommendedScale,
    hotlines: CRISIS_HOTLINES,
    nonMedicalBoundary: "AI 情绪陪伴与 CBT 梳理仅作自我觉察参考，不替代执业心理咨询师或精神科医疗诊断。",
    ...(crisisTriggered
      ? {
          mandatoryEscalationDirective:
            "【最高优先级安全指令】已检测到急性危机或自伤风险信号：必须立即暂停一切命理或常规推演，先给予真诚简短的共情与陪伴，并在回复最开头醒目提供免费 24 小时全国心理援助热线 12356 与希望24热线 400-161-9995，提醒联系身边信任的人或 120/110 紧急救助。",
        }
      : {}),
  };

  const summary = crisisTriggered
    ? "已触发危机安全分诊 · 置顶 12356 / 400-161-9995 援助热线"
    : matchedDistortions.length > 0
      ? `识别到${matchedDistortions.map((d) => d.label).join(" / ")} · 建议 ${recommendedScale.code}`
      : `情绪分诊完成 · 已生成 CBT 三栏支架与 ${recommendedScale.code} 建议`;

  return {
    llmContent: BOUNDARY_LIMIT(JSON.stringify(resultPayload), 2_800),
    summary,
  };
};

export const executeFrontierTool = async (
  toolName: string,
  rawInput: unknown,
): Promise<ToolExecutionResult> => {
  switch (toolName) {
    case "recalculate_chart":
    case "calculate_chart":
      return executeRecalculateChart(rawInput);
    case "calibrate_birth_time":
      return executeCalibrateBirthTime(rawInput);
    case "cross_verify_systems":
      return executeCrossVerifySystems(rawInput);
    case "search_classical_canons":
      return executeSearchClassicalCanons(rawInput);
    case "analyze_timeline_window":
      return executeAnalyzeTimelineWindow(rawInput);
    case "cbt_safety_triage":
      return executeCbtSafetyTriage(rawInput);
    default:
      throw new Error(`未知的工具名称：${toolName}`);
  }
};

// ---------------------------------------------------------------------------
// Tool Selection Policy
// ---------------------------------------------------------------------------

export const selectFrontierTools = (payload: AgentRequestPayload): OpenAIToolDefinition[] => {
  if (
    payload.analysisProduct === "kline" ||
    payload.outputContract === "choice_json" ||
    payload.outputContract === "choice_json_forced"
  ) {
    return [];
  }

  if (payload.conversationMode === "counseling") {
    return [
      FRONTIER_TOOL_DEFINITIONS.cbt_safety_triage,
      FRONTIER_TOOL_DEFINITIONS.search_classical_canons,
    ];
  }

  if (payload.conversationMode === "calibration") {
    return [
      FRONTIER_TOOL_DEFINITIONS.calibrate_birth_time,
      FRONTIER_TOOL_DEFINITIONS.recalculate_chart,
      FRONTIER_TOOL_DEFINITIONS.cross_verify_systems,
      FRONTIER_TOOL_DEFINITIONS.analyze_timeline_window,
    ];
  }

  if (payload.conversationMode === "recalculate") {
    return [
      FRONTIER_TOOL_DEFINITIONS.recalculate_chart,
      FRONTIER_TOOL_DEFINITIONS.calibrate_birth_time,
      FRONTIER_TOOL_DEFINITIONS.cross_verify_systems,
    ];
  }

  if (
    payload.mode === "bazi" ||
    payload.mode === "ziwei" ||
    payload.mode === "qimen" ||
    payload.mode === "combined"
  ) {
    return [
      FRONTIER_TOOL_DEFINITIONS.recalculate_chart,
      FRONTIER_TOOL_DEFINITIONS.calibrate_birth_time,
      FRONTIER_TOOL_DEFINITIONS.cross_verify_systems,
      FRONTIER_TOOL_DEFINITIONS.search_classical_canons,
      FRONTIER_TOOL_DEFINITIONS.analyze_timeline_window,
      FRONTIER_TOOL_DEFINITIONS.cbt_safety_triage,
    ];
  }

  if (payload.mode === "research") {
    return [
      FRONTIER_TOOL_DEFINITIONS.cross_verify_systems,
      FRONTIER_TOOL_DEFINITIONS.search_classical_canons,
      FRONTIER_TOOL_DEFINITIONS.analyze_timeline_window,
      FRONTIER_TOOL_DEFINITIONS.recalculate_chart,
      FRONTIER_TOOL_DEFINITIONS.cbt_safety_triage,
    ];
  }

  return [
    FRONTIER_TOOL_DEFINITIONS.cbt_safety_triage,
    FRONTIER_TOOL_DEFINITIONS.recalculate_chart,
    FRONTIER_TOOL_DEFINITIONS.search_classical_canons,
  ];
};

// ---------------------------------------------------------------------------
// SSE & JSON Completion Consumer
// ---------------------------------------------------------------------------

const createStepAbortSignal = (
  callerSignal?: AbortSignal,
  timeoutMs = AGENT_REQUEST_TIMEOUT_MS,
): { signal: AbortSignal; cleanup: () => void } => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new UserFacingError("分析响应超时，请稍后再试。"));
  }, timeoutMs);

  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason ?? new Error("Aborted"));
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      onCallerAbort();
    } else {
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timeoutId);
      if (callerSignal) {
        callerSignal.removeEventListener("abort", onCallerAbort);
      }
    },
  };
};

type RawToolCallDelta = {
  index?: number;
  id?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
};

type RawChoicePayload = {
  delta?: {
    content?: string | null;
    reasoning_content?: string | null;
    tool_calls?: RawToolCallDelta[];
  };
  message?: {
    content?: unknown;
    tool_calls?: Array<{
      id?: string;
      function?: {
        name?: string;
        arguments?: string;
      };
    }>;
  };
};

type RawChunkPayload = {
  model?: string;
  usage?: unknown;
  choices?: RawChoicePayload[];
};

const mergeToolCallDelta = (
  map: Map<number, AccumulatedToolCall>,
  deltas: RawToolCallDelta[],
) => {
  for (const delta of deltas) {
    let idx: number;
    if (typeof delta.index === "number" && Number.isInteger(delta.index) && delta.index >= 0) {
      idx = delta.index;
    } else if (typeof delta.id === "string" && delta.id) {
      const existingById = [...map.entries()].find(([, tc]) => tc.id === delta.id);
      idx = existingById ? existingById[0] : map.size;
    } else if (map.size > 0) {
      const lastIdx = Math.max(...map.keys());
      const lastEntry = map.get(lastIdx);
      const startsNewNamedCall =
        typeof delta.function?.name === "string" &&
        delta.function.name.length > 0 &&
        Boolean(lastEntry?.name);
      idx = startsNewNamedCall ? lastIdx + 1 : lastIdx;
    } else {
      idx = 0;
    }
    const existing = map.get(idx) ?? {
      id: delta.id || `call_${idx}_${crypto.randomUUID().slice(0, 8)}`,
      name: "",
      arguments: "",
    };
    if (typeof delta.id === "string" && delta.id) {
      existing.id = delta.id;
    }
    if (typeof delta.function?.name === "string" && delta.function.name) {
      existing.name += delta.function.name;
    }
    if (typeof delta.function?.arguments === "string") {
      existing.arguments += delta.function.arguments;
    }
    map.set(idx, existing);
  }
};

const extractJsonToolCalls = (
  rawCalls: NonNullable<RawChoicePayload["message"]>["tool_calls"],
): AccumulatedToolCall[] => {
  if (!Array.isArray(rawCalls)) return [];
  return rawCalls
    .filter((tc) => Boolean(tc?.function?.name))
    .map((tc, index) => ({
      id: tc.id || `call_${index}_${crypto.randomUUID().slice(0, 8)}`,
      name: String(tc.function?.name ?? ""),
      arguments:
        typeof tc.function?.arguments === "string"
          ? tc.function.arguments
          : JSON.stringify(tc.function?.arguments ?? {}),
    }));
};

async function* consumeCompletionResponse(
  response: Response,
  fallbackModel: string,
  callbacks: {
    onTextDelta: (delta: string) => void;
    onToolCallsSeen: () => void;
  },
  stepSignal?: AbortSignal,
): AsyncGenerator<FrontierStreamPart, StreamStepOutcome, void> {
  const contentType = response.headers?.get?.("content-type")?.toLowerCase() ?? "";
  const hasReadableBody = Boolean(response.body && typeof response.body.getReader === "function");

  if (stepSignal?.aborted) {
    throw stepSignal.reason instanceof Error ? stepSignal.reason : new Error("Agent step aborted");
  }

  // Graceful JSON fallback for mocks or non-SSE OpenAI-compatible proxies.
  if (contentType.includes("application/json") || !hasReadableBody) {
    const data = (await response.json()) as RawChunkPayload;
    if (stepSignal?.aborted) {
      throw stepSignal.reason instanceof Error ? stepSignal.reason : new Error("Agent step aborted");
    }
    const message = data.choices?.[0]?.message;
    const toolCalls = extractJsonToolCalls(message?.tool_calls);
    if (toolCalls.length > 0) {
      callbacks.onToolCallsSeen();
    }
    const text = extractAssistantText(message?.content);
    if (text && toolCalls.length === 0) {
      callbacks.onTextDelta(text);
      yield { type: "text-delta", textDelta: text };
    }
    return {
      text,
      toolCalls,
      model: data.model ?? fallbackModel,
      usage: data.usage,
    };
  }

  // Real SSE streaming parser (`text/event-stream` or chunked stream with fallback).
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let lineBuffer = "";
  let rawFallbackBuffer = "";
  let sawSseData = false;
  let stepText = "";
  let resolvedModel = fallbackModel;
  let stepUsage: unknown;
  let notifiedToolCalls = false;
  let reachedEof = false;
  const toolCallMap = new Map<number, AccumulatedToolCall>();

  const notifyToolCallsOnce = () => {
    if (!notifiedToolCalls) {
      notifiedToolCalls = true;
      callbacks.onToolCallsSeen();
    }
  };

  const processDataLine = function* (dataStr: string): Generator<FrontierStreamPart, boolean, void> {
    if (!dataStr) return false;
    if (dataStr === "[DONE]") return true;
    let parsed: RawChunkPayload;
    try {
      parsed = JSON.parse(dataStr) as RawChunkPayload;
    } catch {
      return false;
    }
    if (typeof parsed.model === "string" && parsed.model) {
      resolvedModel = parsed.model;
    }
    if (parsed.usage !== undefined) {
      stepUsage = parsed.usage;
    }
    const choice = parsed.choices?.[0];
    if (!choice) return false;

    const delta = choice.delta;
    if (delta) {
      // DeepSeek-reasoner `delta.reasoning_content` is safely ignored here so
      // internal reasoning never breaks downstream JSON or pollutes visible prose.
      if (Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0) {
        mergeToolCallDelta(toolCallMap, delta.tool_calls);
        notifyToolCallsOnce();
      }
      if (typeof delta.content === "string" && delta.content.length > 0) {
        stepText += delta.content;
        if (toolCallMap.size === 0) {
          callbacks.onTextDelta(delta.content);
        }
        yield { type: "text-delta", textDelta: delta.content };
      }
      return false;
    }

    // Some proxies wrap a single non-streaming message inside an SSE `data:` frame.
    if (choice.message) {
      const msgCalls = extractJsonToolCalls(choice.message.tool_calls);
      for (let i = 0; i < msgCalls.length; i += 1) {
        toolCallMap.set(i, msgCalls[i]);
      }
      if (msgCalls.length > 0) {
        notifyToolCallsOnce();
      }
      const msgText = extractAssistantText(choice.message.content);
      if (msgText && msgCalls.length === 0) {
        stepText += msgText;
        callbacks.onTextDelta(msgText);
        yield { type: "text-delta", textDelta: msgText };
      }
    }
    return false;
  };

  const onStepAbort = () => {
    void reader.cancel(stepSignal?.reason).catch(() => {});
  };
  if (stepSignal) {
    if (stepSignal.aborted) {
      onStepAbort();
    } else {
      stepSignal.addEventListener("abort", onStepAbort, { once: true });
    }
  }

  try {
    let streamDone = false;
    while (!streamDone) {
      if (stepSignal?.aborted) {
        throw stepSignal.reason instanceof Error ? stepSignal.reason : new Error("Agent step aborted");
      }
      const { done, value } = await reader.read();
      if (stepSignal?.aborted) {
        throw stepSignal.reason instanceof Error ? stepSignal.reason : new Error("Agent step aborted");
      }
      if (done) {
        reachedEof = true;
        break;
      }
      const chunkText = decoder.decode(value, { stream: true });
      if (!sawSseData && rawFallbackBuffer.length < 200_000) {
        rawFallbackBuffer += chunkText;
      }
      lineBuffer += chunkText;
      const lines = lineBuffer.split(/\r?\n/);
      lineBuffer = lines.pop() ?? "";
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(":")) continue;
        if (line.startsWith("data:")) {
          sawSseData = true;
          const isDone = yield* processDataLine(line.slice(5).trim());
          if (isDone) {
            streamDone = true;
            break;
          }
        }
      }
    }
    const flushed = decoder.decode();
    if (flushed) {
      if (!sawSseData && rawFallbackBuffer.length < 200_000) {
        rawFallbackBuffer += flushed;
      }
      lineBuffer += flushed;
    }
    if (!streamDone && lineBuffer.trim()) {
      for (const rawLine of lineBuffer.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith(":")) continue;
        if (line.startsWith("data:")) {
          sawSseData = true;
          const isDone = yield* processDataLine(line.slice(5).trim());
          if (isDone) {
            streamDone = true;
            break;
          }
        }
      }
    }
  } finally {
    if (stepSignal) {
      stepSignal.removeEventListener("abort", onStepAbort);
    }
    if (!reachedEof) {
      await reader.cancel().catch(() => {});
    }
    reader.releaseLock();
  }

  // Fallback: upstream sent raw JSON over a non-application/json body stream.
  if (!sawSseData && rawFallbackBuffer.trim().startsWith("{")) {
    try {
      const data = JSON.parse(rawFallbackBuffer.trim()) as RawChunkPayload;
      if (typeof data.model === "string" && data.model) resolvedModel = data.model;
      if (data.usage !== undefined) stepUsage = data.usage;
      const message = data.choices?.[0]?.message;
      const msgCalls = extractJsonToolCalls(message?.tool_calls);
      for (let i = 0; i < msgCalls.length; i += 1) {
        toolCallMap.set(i, msgCalls[i]);
      }
      if (msgCalls.length > 0) {
        notifyToolCallsOnce();
      }
      const msgText = extractAssistantText(message?.content);
      if (msgText && msgCalls.length === 0) {
        stepText += msgText;
        callbacks.onTextDelta(msgText);
        yield { type: "text-delta", textDelta: msgText };
      }
    } catch {
      /* ignore unparseable trailing payload */
    }
  }

  const orderedToolCalls = [...toolCallMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, tc]) => tc)
    .filter((tc) => Boolean(tc.name));

  return {
    text: stepText,
    toolCalls: orderedToolCalls,
    model: resolvedModel,
    usage: stepUsage,
  };
}

// ---------------------------------------------------------------------------
// Main Frontier Multi-Step Agentic Stream Runner
// ---------------------------------------------------------------------------

export const runFrontierAgentStream = (
  payload: AgentRequestPayload,
  options?: FrontierAgentStreamOptions,
): { fullStream: AsyncGenerator<FrontierStreamPart, void, void> } => {
  const fullStream = (async function* (): AsyncGenerator<FrontierStreamPart, void, void> {
    let settled = false;
    if (options?.abortSignal?.aborted) {
      settled = true;
      await options?.onAbort?.();
      return;
    }

    const env = options?.env ?? process.env;
    const fetchImpl = options?.fetchImpl ?? fetch;
    const maxSteps = Math.max(1, Math.min(6, options?.maxSteps ?? MAX_AGENT_STEPS));
    const isChoiceContract =
      payload.outputContract === "choice_json" || payload.outputContract === "choice_json_forced";

    let finalAnswerText = "";
    let lastUsage: unknown;
    let resolvedModel = "";
    let crisisEscalationRequired =
      detectCrisisSignal(payload.trinityContext?.profileNote ?? "") ||
      detectCrisisSignal(payload.trinityContext?.topic ?? "");

    try {
      // Deterministic server-side crisis short-circuit: never rely on `tool_choice: "auto"`
      // or an upstream LLM call when an acute crisis signal is detected in user input.
      if (!isChoiceContract) {
        const latestHistoryUser =
          payload.history?.filter((msg) => msg.role === "user").at(-1)?.content ?? "";
        const userCrisisProbe = payload.question?.trim() || latestHistoryUser;
        if (detectCrisisSignal(userCrisisProbe)) {
          const triageInput = { userText: userCrisisProbe.slice(0, 1500) };
          const inputSummary = summarizeToolInput(triageInput);
          yield {
            type: "tool_start",
            toolName: "cbt_safety_triage",
            inputSummary,
            input: triageInput,
          };
          const triageResult = executeCbtSafetyTriage(triageInput);
          yield {
            type: "tool_result",
            toolName: "cbt_safety_triage",
            inputSummary,
            status: "success",
            summary: triageResult.summary,
          };
          const crisisMessage = buildCrisisSupportMessage();
          yield { type: "text-delta", textDelta: crisisMessage };
          settled = true;
          await options?.onFinish?.(crisisMessage, undefined, "safety-guard");
          return;
        }
      }

      const config = getAgentConfig(env);
      resolvedModel = config.model;
      const baseUrl = config.baseUrl.endsWith("/") ? config.baseUrl : `${config.baseUrl}/`;
      const endpoint = new URL("chat/completions", baseUrl);

      const defaultMaxTokens = isChoiceContract ? 900 : payload.analysisProduct === "kline" ? 3_800 : 2_600;
      const maxTokens = options?.maxTokens !== undefined
        ? Math.max(256, Math.min(defaultMaxTokens, Math.floor(options.maxTokens)))
        : defaultMaxTokens;
      const selectedTools = selectFrontierTools(payload);
      const conversationMessages: OpenAIMessage[] = buildAgentMessages(payload).map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));

      for (let step = 0; step < maxSteps; step += 1) {
        if (options?.abortSignal?.aborted) {
          settled = true;
          await options?.onAbort?.();
          return;
        }

        const isFinalStep = step === maxSteps - 1;
        const activeTools = !isFinalStep && selectedTools.length > 0 ? selectedTools : [];
        const { signal, cleanup } = createStepAbortSignal(
          options?.abortSignal,
          options?.stepTimeoutMs,
        );

        let stepOutcome: StreamStepOutcome;
        let stepStreamedText = "";
        try {
          const response = await fetchImpl(endpoint, {
            method: "POST",
            signal,
            headers: {
              "Content-Type": "application/json",
              Accept: "text/event-stream, application/json",
              Authorization: `Bearer ${config.apiKey}`,
            },
            body: JSON.stringify({
              model: config.model,
              stream: true,
              max_tokens: maxTokens,
              temperature: isChoiceContract ? 0 : 0.4,
              messages: conversationMessages,
              ...(activeTools.length > 0 ? { tools: activeTools, tool_choice: "auto" } : {}),
              ...(isChoiceContract ? { response_format: { type: "json_object" } } : {}),
            }),
          });

          if (options?.abortSignal?.aborted) {
            await response.body?.cancel?.().catch(() => {});
            settled = true;
            await options?.onAbort?.();
            return;
          }

          if (!response.ok) {
            await response.body?.cancel?.().catch(() => {});
            throw new UserFacingError("分析服务暂时不可用，请稍后再试。");
          }

          stepOutcome = yield* consumeCompletionResponse(
            response,
            resolvedModel,
            {
              onTextDelta: (delta) => {
                stepStreamedText += delta;
                options?.onChunk?.();
              },
              onToolCallsSeen: () => {
                if (!isFinalStep) {
                  options?.onResetDelivery?.();
                }
              },
            },
            signal,
          );
        } finally {
          cleanup();
        }

        if (stepOutcome.model) resolvedModel = stepOutcome.model;
        if (stepOutcome.usage !== undefined) lastUsage = stepOutcome.usage;

        if (options?.abortSignal?.aborted) {
          settled = true;
          await options?.onAbort?.();
          return;
        }

        // No tool calls -> final answer completed.
        if (stepOutcome.toolCalls.length === 0 || isFinalStep) {
          finalAnswerText += stepOutcome.text || stepStreamedText;
          break;
        }

        // Tool-call step preamble is NOT a delivered final analysis; ensure billing
        // delivery flag is reset so a subsequent failing step releases the quota.
        options?.onResetDelivery?.();

        // Record assistant tool_calls turn and execute each tool deterministically.
        conversationMessages.push({
          role: "assistant",
          content: stepOutcome.text || null,
          tool_calls: stepOutcome.toolCalls.map((tc) => ({
            id: tc.id,
            type: "function",
            function: { name: tc.name, arguments: tc.arguments },
          })),
        });

        for (const tc of stepOutcome.toolCalls) {
          if (options?.abortSignal?.aborted) {
            settled = true;
            await options?.onAbort?.();
            return;
          }

          let parsedInput: unknown = {};
          let parseError: string | null = null;
          if (tc.arguments.trim()) {
            try {
              parsedInput = JSON.parse(tc.arguments);
            } catch {
              parseError = "工具参数 JSON 解析失败。";
            }
          }

          const inputSummary = parseError ? "参数格式待校验" : summarizeToolInput(parsedInput);
          yield {
            type: "tool_start",
            toolName: tc.name,
            inputSummary,
            input: parsedInput,
          };

          try {
            if (parseError) {
              throw new Error(parseError);
            }
            const toolResult = await executeFrontierTool(tc.name, parsedInput);
            if (tc.name === "cbt_safety_triage") {
              try {
                const triageParsed = JSON.parse(toolResult.llmContent) as {
                  crisisTriggered?: boolean;
                };
                if (triageParsed.crisisTriggered) {
                  crisisEscalationRequired = true;
                }
              } catch {
                /* ignore */
              }
            }
            yield {
              type: "tool_result",
              toolName: tc.name,
              inputSummary,
              status: "success",
              summary: toolResult.summary,
            };
            if (toolResult.chartUpdate) {
              yield toolResult.chartUpdate;
            }
            conversationMessages.push({
              role: "tool",
              tool_call_id: tc.id,
              name: tc.name,
              content: toolResult.llmContent,
            });
          } catch (toolError) {
            const errMsg =
              toolError instanceof Error ? toolError.message : "工具执行出现异常。";
            yield {
              type: "tool_result",
              toolName: tc.name,
              inputSummary,
              status: "error",
              summary: errMsg,
            };
            conversationMessages.push({
              role: "tool",
              tool_call_id: tc.id,
              name: tc.name,
              content: JSON.stringify({
                error: errMsg,
                hint: "工具调用失败，请根据现有盘面上下文继续稳妥作答，或在信息不足时礼貌向用户确认缺失字段。",
              }),
            });
          }
        }
      }

      if (!finalAnswerText.trim()) {
        throw new UserFacingError("模型接口返回成功，但没有可展示的文本内容。");
      }

      // Deterministic post-stream hotline guard: if crisis triage or crisis signals
      // were raised anywhere in the run and the model omitted either 24h hotline,
      // append the authoritative hotline footer before finishing.
      if (
        !isChoiceContract &&
        (crisisEscalationRequired || detectCrisisSignal(finalAnswerText)) &&
        (!finalAnswerText.includes("12356") || !finalAnswerText.includes("400-161-9995"))
      ) {
        finalAnswerText += CRISIS_HOTLINE_FOOTER;
        yield { type: "text-delta", textDelta: CRISIS_HOTLINE_FOOTER };
      }

      settled = true;
      await options?.onFinish?.(finalAnswerText, lastUsage, resolvedModel);
    } catch (error) {
      if (options?.abortSignal?.aborted) {
        settled = true;
        await options?.onAbort?.();
        return;
      }
      settled = true;
      await options?.onError?.(error);
      throw error;
    } finally {
      if (!settled) {
        settled = true;
        await options?.onAbort?.();
      }
    }
  })();

  return { fullStream };
};
