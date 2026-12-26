const SHENGTIAN_ORIGIN = "https://shengtian.singseq.com";
const ASSESSMENT_ORIGIN = "https://assessment.singseq.com";
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export type ShengtianHandoffInput = {
  topic?: string | null;
  seed?: string | null;
  mode?: string | null;
  chart?: string | null;
  aiSummary?: string | null;
  origin?: string;
};

export type AssessmentHandoffInput = {
  mode?: string | null;
  focus?: "mood" | "personality" | "bazi" | "relationship" | "stress" | string | null;
  assessmentId?: string | null;
  topic?: string | null;
  summary?: string | null;
  origin?: string;
};

export type ShengtianInboundHandoff = {
  from: "shengtian";
  topic: string;
};

export type TrinityInboundHandoff = {
  from: "shengtian" | "assessment";
  topic: string;
  assessmentId?: string;
  profile?: string;
  summary?: string;
  conversation?: "counseling" | "free" | "interview";
};

export const sanitizeHandoffText = (value: string | null | undefined, maxLength: number): string => {
  if (!value) return "";
  const cleaned = value.replace(CONTROL_CHARS_RE, "").trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
};

export function buildShengtianHandoffUrl(input: ShengtianHandoffInput): string {
  const url = new URL("/", input.origin || SHENGTIAN_ORIGIN);
  url.searchParams.set("from", "zhiji");

  const mode = sanitizeHandoffText(input.mode, 40);
  if (mode) {
    url.searchParams.set("mode", mode);
  }

  const topic = sanitizeHandoffText(input.topic, 120);
  if (topic) {
    url.searchParams.set("topic", topic);
  }

  const chart = sanitizeHandoffText(input.chart, 240);
  if (chart) {
    url.searchParams.set("chart", chart);
  }

  const aiSummary = sanitizeHandoffText(input.aiSummary, 600);
  const explicitSeed = sanitizeHandoffText(input.seed, 1600);
  const composedParts = [
    topic ? `议题：${topic}` : "",
    chart ? `盘面摘要：${chart}` : "",
    aiSummary ? `参考解读：${aiSummary}` : "",
  ].filter(Boolean);

  const seed = explicitSeed || sanitizeHandoffText(composedParts.join("\n"), 1600);
  if (seed) {
    url.searchParams.set("seed", seed);
  }

  return url.toString();
}

export function buildAssessmentHandoffUrl(input: AssessmentHandoffInput = {}): string {
  const url = new URL("/", input.origin || ASSESSMENT_ORIGIN);
  url.searchParams.set("from", "zhiji");

  const mode = sanitizeHandoffText(input.mode, 40);
  if (mode) {
    url.searchParams.set("mode", mode);
  }

  const focus = sanitizeHandoffText(input.focus, 32);
  if (focus) {
    url.searchParams.set("focus", focus);
  }

  const assessmentId = sanitizeHandoffText(input.assessmentId, 48);
  if (assessmentId) {
    url.searchParams.set("assessment", assessmentId);
  }

  const topic = sanitizeHandoffText(input.topic, 140);
  if (topic) {
    url.searchParams.set("topic", topic);
  }

  const summary = sanitizeHandoffText(input.summary, 280);
  if (summary) {
    url.searchParams.set("summary", summary);
  }

  return url.toString();
}

export function parseShengtianInboundHandoff(search: string): ShengtianInboundHandoff | null {
  const query = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(query);
  if (params.get("from") !== "shengtian") {
    return null;
  }
  const topic = sanitizeHandoffText(params.get("topic"), 300);
  return {
    from: "shengtian",
    topic,
  };
}

export function parseTrinityInboundHandoff(search: string): TrinityInboundHandoff | null {
  const query = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(query);
  const from = params.get("from");
  if (from !== "shengtian" && from !== "assessment") {
    return null;
  }

  const rawConv = params.get("conversation");
  const conversation =
    rawConv === "counseling" || rawConv === "free" || rawConv === "interview"
      ? rawConv
      : undefined;

  const assessmentId = sanitizeHandoffText(params.get("assessment"), 48);
  const profile = sanitizeHandoffText(params.get("profile"), 60);
  const summary = sanitizeHandoffText(params.get("summary"), 400);
  let topic = sanitizeHandoffText(params.get("topic"), 360);

  if (!topic && from === "assessment") {
    const pieces = [
      profile ? `我的测评结果是「${profile}」` : "",
      summary ? `核心线索：${summary}` : "",
    ].filter(Boolean);
    topic = pieces.length
      ? `${pieces.join("；")}。请结合当前盘面（或用温和的 CBT 视角）帮我交叉对照并梳理现实建议。`
      : "我刚在奇点序列测评中心完成了自我观察量表，想结合当前盘面或心理倾诉做进一步梳理。";
  }

  return {
    from,
    topic,
    ...(assessmentId ? { assessmentId } : {}),
    ...(profile ? { profile } : {}),
    ...(summary ? { summary } : {}),
    ...(conversation ? { conversation } : {}),
  };
}

const HANDOFF_QUERY_KEYS = [
  "from",
  "topic",
  "seed",
  "mode",
  "chart",
  "assessment",
  "profile",
  "summary",
  "conversation",
] as const;

export function stripInboundHandoffParams(pathname: string, search: string, hash = ""): string {
  const query = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(query);
  for (const key of HANDOFF_QUERY_KEYS) {
    params.delete(key);
  }
  const nextQuery = params.toString();
  return `${pathname}${nextQuery ? `?${nextQuery}` : ""}${hash}`;
}
