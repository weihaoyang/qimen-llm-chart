const SHENGTIAN_ORIGIN = "https://shengtian.singseq.com";
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export type ShengtianHandoffInput = {
  topic?: string | null;
  seed?: string | null;
  mode?: string | null;
  chart?: string | null;
  aiSummary?: string | null;
  origin?: string;
};

export type ShengtianInboundHandoff = {
  from: "shengtian";
  topic: string;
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

const HANDOFF_QUERY_KEYS = ["from", "topic", "seed", "mode", "chart"] as const;

export function stripInboundHandoffParams(pathname: string, search: string, hash = ""): string {
  const query = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(query);
  for (const key of HANDOFF_QUERY_KEYS) {
    params.delete(key);
  }
  const nextQuery = params.toString();
  return `${pathname}${nextQuery ? `?${nextQuery}` : ""}${hash}`;
}
