import type { WorkbenchMode } from "@/lib/workbench/types";
import type { AgentConversationMessage } from "@/lib/agent/chat";
import type { KlineKind, KlineSeries } from "@/lib/qimen/kline";

const ACTIVE_KEY = "qmdj.account-agent-session.v2";
const KLINE_RESULT_KEY = "qmdj.account-kline-result.v2";
export const AGENT_SESSION_TURNS = 10;

const VALID_WORKBENCH_MODES = new Set<string>([
  "qimen",
  "bazi",
  "ziwei",
  "combined",
  "research",
  "astro",
  "human-design",
  "tarot",
  "fourth-way",
  "harmonic",
  "huangji",
  "qizheng",
  "sacred-geometry",
  "runes",
  "uranian",
  "maya",
  "vedic",
  "qabalah",
  "taiyi-shenshu",
  "akasha",
  "ziwei-flying",
  "bazi-tcm",
]);

export type ActiveAgentSession = {
  mode: WorkbenchMode;
  focus: string;
  structuredText: string;
  jsonPayload: string;
  messages: AgentConversationMessage[];
  usageAvailable: number;
  usageConsumed: number;
  totalTurns: number;
  updatedAt: number;
};

export type KlineAiResult = {
  content: string;
  model: string | null;
  klineKind?: KlineKind;
  klineSeries?: KlineSeries;
};

const storage = () => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
};

const read = <T,>(key: string): T | null => {
  try {
    const value = storage()?.getItem(key);
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
};

const write = (key: string, value: unknown) => {
  try {
    storage()?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

export const saveActiveAgentSession = (value: ActiveAgentSession) => write(ACTIVE_KEY, value);

export const loadActiveAgentSession = (): ActiveAgentSession | null => {
  const value = read<Partial<ActiveAgentSession>>(ACTIVE_KEY);
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    typeof value.mode !== "string" ||
    !VALID_WORKBENCH_MODES.has(value.mode) ||
    typeof value.focus !== "string" ||
    typeof value.structuredText !== "string" ||
    typeof value.jsonPayload !== "string" ||
    !Array.isArray(value.messages) ||
    typeof value.usageAvailable !== "number" ||
    !Number.isFinite(value.usageAvailable) ||
    typeof value.usageConsumed !== "number" ||
    !Number.isFinite(value.usageConsumed) ||
    typeof value.totalTurns !== "number" ||
    !Number.isFinite(value.totalTurns) ||
    typeof value.updatedAt !== "number" ||
    !Number.isFinite(value.updatedAt)
  ) {
    return null;
  }
  const safeMessages = value.messages.filter(
    (m): m is AgentConversationMessage =>
      Boolean(m) &&
      typeof m === "object" &&
      (m.role === "user" || m.role === "assistant") &&
      typeof m.content === "string",
  );
  return {
    ...(value as ActiveAgentSession),
    mode: value.mode as WorkbenchMode,
    messages: safeMessages,
  };
};

export const clearActiveAgentSession = () => {
  try {
    storage()?.removeItem(ACTIVE_KEY);
  } catch {
    // Best effort cleanup on logout.
  }
};

export const saveKlineAiResult = (value: KlineAiResult) => write(KLINE_RESULT_KEY, value);

export const loadKlineAiResult = (): KlineAiResult | null => {
  const value = read<Partial<KlineAiResult>>(KLINE_RESULT_KEY);
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.content !== "string") {
    return null;
  }
  return {
    content: value.content,
    model: typeof value.model === "string" ? value.model : null,
    ...(value.klineKind === "life" || value.klineKind === "relationship" ? { klineKind: value.klineKind } : {}),
    ...(value.klineSeries && typeof value.klineSeries === "object" ? { klineSeries: value.klineSeries } : {}),
  };
};
