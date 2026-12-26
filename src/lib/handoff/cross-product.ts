const SHENGTIAN_ORIGIN = "https://shengtian.singseq.com";
const ASSESSMENT_ORIGIN = "https://assessment.singseq.com";

// Strips C0 control chars (preserving \n for multiline text), DEL, C1 controls,
// Unicode BiDi override/isolate spoofing controls, and zero-width/BOM markers.
const CONTROL_AND_BIDI_RE =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const SCRIPT_BLOCK_RE = /<\s*(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const HTML_TAG_RE = /<\/?[a-z][^>]*>/gi;
const DANGEROUS_SCHEME_RE = /\b(?:javascript|vbscript|data)\s*:/gi;
const ASSESSMENT_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;

function resolveSafeOrigin(candidate: string | undefined, fallback: string): string {
  if (!candidate) return fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.origin;
    }
  } catch {
    /* fall through */
  }
  return fallback;
}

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

export const sanitizeHandoffText = (
  value: string | null | undefined,
  maxLength: number,
  options?: { singleLine?: boolean },
): string => {
  if (!value) return "";
  let cleaned = value
    .replace(CONTROL_AND_BIDI_RE, "")
    .replace(SCRIPT_BLOCK_RE, "")
    .replace(HTML_TAG_RE, "")
    .replace(/[<>]/g, "")
    .replace(DANGEROUS_SCHEME_RE, "");
  if (options?.singleLine) {
    cleaned = cleaned.replace(/[\r\n\t]+/g, " ");
  } else {
    cleaned = cleaned.replace(/\r\n?/g, "\n").replace(/\t/g, " ");
  }
  cleaned = cleaned.trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
};

export function buildShengtianHandoffUrl(input: ShengtianHandoffInput): string {
  const url = new URL("/", resolveSafeOrigin(input.origin, SHENGTIAN_ORIGIN));
  url.searchParams.set("from", "zhiji");

  const mode = sanitizeHandoffText(input.mode, 40, { singleLine: true });
  if (mode) {
    url.searchParams.set("mode", mode);
  }

  const topic = sanitizeHandoffText(input.topic, 120, { singleLine: true });
  if (topic) {
    url.searchParams.set("topic", topic);
  }

  const chart = sanitizeHandoffText(input.chart, 240, { singleLine: true });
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
  const url = new URL("/", resolveSafeOrigin(input.origin, ASSESSMENT_ORIGIN));
  url.searchParams.set("from", "zhiji");

  const mode = sanitizeHandoffText(input.mode, 40, { singleLine: true });
  if (mode) {
    url.searchParams.set("mode", mode);
  }

  const focus = sanitizeHandoffText(input.focus, 32, { singleLine: true });
  if (focus) {
    url.searchParams.set("focus", focus);
  }

  const rawAssessmentId = sanitizeHandoffText(input.assessmentId, 48, { singleLine: true });
  if (rawAssessmentId && ASSESSMENT_ID_RE.test(rawAssessmentId)) {
    url.searchParams.set("assessment", rawAssessmentId);
  }

  const topic = sanitizeHandoffText(input.topic, 140, { singleLine: true });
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
  const topic = sanitizeHandoffText(params.get("topic"), 300, { singleLine: true });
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

  const rawAssessmentId = sanitizeHandoffText(params.get("assessment"), 48, { singleLine: true });
  const assessmentId = rawAssessmentId && ASSESSMENT_ID_RE.test(rawAssessmentId) ? rawAssessmentId : "";
  const profile = sanitizeHandoffText(params.get("profile"), 60, { singleLine: true });
  const summary = sanitizeHandoffText(params.get("summary"), 400);
  let topic = sanitizeHandoffText(params.get("topic"), 360, { singleLine: true });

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
