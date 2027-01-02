"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AssistantRuntimeProvider, useLocalRuntime, ThreadPrimitive, MessagePrimitive, ComposerPrimitive, ActionBarPrimitive, ErrorPrimitive, type AssistantRuntime, type ChatModelAdapter, type TextMessagePartProps } from "@assistant-ui/react";
import { AgentMarkdown } from "./agent-markdown";
import { BreathingRing } from "./breathing-ring";
import type { InspectorPanelProps } from "./inspector-panel";
import { hasActiveDialog } from "@/lib/a11y/dialog";
import type { AgentChartUpdate, AgentConversationMessage, AgentConversationMode, AgentStreamEvent, AgentToolEvent } from "@/lib/agent/chat";
import {
  buildAssessmentBaziUrl,
  buildAssessmentMoodUrl,
  buildCbtReceptionBanner,
  buildShengtianDecisionUrl,
} from "@/lib/trinity-context";
import {
  CRISIS_HOTLINES,
  GROUNDING_54321_STEPS,
  MOOD_OPTIONS,
  buildThoughtRecordPrompt,
  detectCrisisSignal,
  formatLocalDateKey,
  getServerMoodHistory,
  getServerThoughtRecords,
  loadMoodHistory,
  loadThoughtRecords,
  saveMoodEntry,
  saveThoughtRecord,
  subscribeWellbeingStorage,
  type MoodLevel,
} from "@/lib/wellbeing/daily-pulse";
import {
  SOUNDSCAPE_PRESETS,
  getActiveSoundscapePreset,
  registerActiveSoundscape,
  startSoundscape,
  stopActiveSoundscape,
  subscribeActiveSoundscape,
  type SoundscapePresetId,
} from "@/lib/wellbeing/soundscape";
import styles from "./agent-conversation.module.css";

type CalmToolTab = "breathing" | "grounding" | "thought" | "soundscape";

const CALM_TOOL_TABS: ReadonlyArray<{ id: CalmToolTab; label: string }> = [
  { id: "breathing", label: "4-7-8 呼吸" },
  { id: "grounding", label: "5-4-3-2-1 着陆" },
  { id: "thought", label: "CBT 思维记录" },
  { id: "soundscape", label: "减压声景" },
];

const CONVERSATION_MODE_TABS: ReadonlyArray<readonly [AgentConversationMode, string]> = [
  ["free", "自由对话"],
  ["counseling", "心理倾诉"],
  ["interview", "人生访谈"],
  ["calibration", "出生校时"],
  ["recalculate", "重新排盘"],
];

const TOOL_DISPLAY_LABELS: Record<string, string> = {
  cross_verify_systems: "跨体系校核 · 八字×紫微×奇门",
  search_classical_canons: "五部典籍检索",
  analyze_timeline_window: "7年流年时间窗精算",
  cbt_safety_triage: "CBT 认知重构与安全分诊",
  recalculate_chart: "重新排盘",
  calibrate_birth_time: "多时辰校时",
  calculate_chart: "重新排盘",
};

const PALACE_TRIGRAM_MAP: Record<number, string> = {
  1: "坎",
  2: "坤",
  3: "震",
  4: "巽",
  5: "中",
  6: "乾",
  7: "兑",
  8: "艮",
  9: "离",
};

function extractMentionedPalaces(text: string): Array<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9> {
  const found = new Set<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9>();
  const trigramMap: Record<string, 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9> = {
    坎: 1, 坤: 2, 震: 3, 巽: 4, 中: 5, 乾: 6, 兑: 7, 艮: 8, 离: 9,
  };
  for (const m of text.matchAll(/(?:第\s*)?([1-9])\s*宫/g)) {
    const n = Number(m[1]) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
    if (n >= 1 && n <= 9) found.add(n);
  }
  for (const m of text.matchAll(/([坎坤震巽中乾兑艮离])(?:[一二三四五六七八九])?宫/g)) {
    const n = trigramMap[m[1]];
    if (n) found.add(n);
  }
  return [...found].slice(0, 5);
}

function buildGuidedFollowUps(mode: string, conversationMode: AgentConversationMode): string[] {
  if (conversationMode === "counseling") {
    return [
      "用 CBT 三栏表把刚才这个担忧拆成客观事实与替代视角",
      "给我一个今晚 5 分钟内可执行的低负担减压动作",
    ];
  }
  if (mode === "qimen") {
    return [
      "调用跨体系工具，核验八字与紫微对同一议题是否共振",
      "列出最需要防范的阻滞宫位与现实可验证的时间窗口",
    ];
  }
  if (mode === "bazi") {
    return [
      "检索五部典籍原文印证这个格局，并标明古籍适用边界",
      "精算未来 7 年流年大运的关键转折窗口与风险提示",
    ];
  }
  if (mode === "ziwei") {
    return [
      "调用三盘交叉校核工具，比对紫微命宫与八字日主是否一致",
      "拆解当前运限三方四正与四化飞星的现实触发信号",
    ];
  }
  return [
    "把上述判断压缩成 3 条可验证的现实观察信号与止损边界",
    "针对当前盘面最容易被忽略的盲区做一次反向复核",
  ];
}

function getToolDisplayLabel(toolName: string): string {
  return TOOL_DISPLAY_LABELS[toolName] ?? toolName;
}

type ToolTraceStep = {
  key: string;
  toolName: string;
  label: string;
  status: "running" | "success" | "error";
  summary: string;
  chartUpdate?: AgentChartUpdate;
};

function buildToolTraceSteps(events: readonly AgentToolEvent[]): ToolTraceStep[] {
  const steps: ToolTraceStep[] = [];
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    if (event.type === "tool_start") {
      steps.push({
        key: `${event.toolName}-${i}`,
        toolName: event.toolName,
        label: getToolDisplayLabel(event.toolName),
        status: "running",
        summary: event.inputSummary ? `已校验参数（${event.inputSummary}）` : "正在推演…",
      });
    } else if (event.type === "tool_result") {
      const matchIdx = [...steps]
        .reverse()
        .findIndex((s) => s.toolName === event.toolName && s.status === "running");
      if (matchIdx >= 0) {
        const target = steps[steps.length - 1 - matchIdx];
        target.status = event.status;
        target.summary = event.summary;
      } else {
        steps.push({
          key: `${event.toolName}-${i}`,
          toolName: event.toolName,
          label: getToolDisplayLabel(event.toolName),
          status: event.status,
          summary: event.summary,
        });
      }
    } else if (event.type === "chart_update") {
      const targetName = event.calibration ? "calibrate_birth_time" : "recalculate_chart";
      const matchIdx = [...steps]
        .reverse()
        .findIndex(
          (s) =>
            (s.toolName === targetName || s.toolName === "calculate_chart") &&
            !s.chartUpdate,
        );
      if (matchIdx >= 0) {
        const target = steps[steps.length - 1 - matchIdx];
        target.status = "success";
        target.summary = event.summary;
        target.chartUpdate = event;
      } else {
        steps.push({
          key: `chart-update-${i}`,
          toolName: targetName,
          label: event.calibration ? "多时辰校时" : "盘面已更新",
          status: "success",
          summary: event.summary,
          chartUpdate: event,
        });
      }
    }
  }
  return steps.slice(-8);
}

type SavedAgentSession = {
  id: string;
  title: string;
  messages: AgentConversationMessage[];
  updatedAt: number;
  status?: "active" | "decided" | "archived";
};

const EMPTY_SAVED_SESSIONS: SavedAgentSession[] = [];
const AGENT_SESSIONS_EVENT = "qmdj-agent-sessions-change";
const GUEST_CBT_TRIAL_STORAGE_KEY = "zhiji.cbt.guest-trial-used.v1";
const GUEST_CBT_TRIAL_EVENT = "zhiji-cbt-guest-trial-change";
const sessionSnapshotCache = new Map<string, { raw: string | null; value: SavedAgentSession[] }>();

function getGuestCbtTrialUsedSnapshot(): boolean {
  return safeStorageGet(GUEST_CBT_TRIAL_STORAGE_KEY) === "1";
}

function markGuestCbtTrialUsed(): void {
  safeStorageSet(GUEST_CBT_TRIAL_STORAGE_KEY, "1");
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new Event(GUEST_CBT_TRIAL_EVENT));
    } catch {
      /* ignore */
    }
  }
}

function subscribeGuestCbtTrial(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(GUEST_CBT_TRIAL_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(GUEST_CBT_TRIAL_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function safeStorageGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignore quota or restricted storage */
  }
}

function parseSavedSessions(raw: string | null): SavedAgentSession[] {
  if (!raw) return EMPTY_SAVED_SESSIONS;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_SAVED_SESSIONS;
    const valid: SavedAgentSession[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.id !== "string" || !rec.id || typeof rec.title !== "string" || !Array.isArray(rec.messages)) {
        continue;
      }
      const messages = rec.messages.filter(
        (m): m is AgentConversationMessage =>
          Boolean(m) &&
          typeof m === "object" &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string",
      );
      if (!messages.length) continue;
      const status =
        rec.status === "active" || rec.status === "decided" || rec.status === "archived"
          ? rec.status
          : undefined;
      valid.push({
        id: rec.id,
        title: rec.title,
        messages,
        updatedAt: typeof rec.updatedAt === "number" && Number.isFinite(rec.updatedAt) ? rec.updatedAt : 0,
        ...(status ? { status } : {}),
      });
      if (valid.length >= 20) break;
    }
    return valid;
  } catch {
    return EMPTY_SAVED_SESSIONS;
  }
}

function getSavedSessionsSnapshot(storageKey: string): SavedAgentSession[] {
  const raw = safeStorageGet(storageKey);
  const cached = sessionSnapshotCache.get(storageKey);
  if (cached && cached.raw === raw) return cached.value;
  const parsed = parseSavedSessions(raw);
  sessionSnapshotCache.set(storageKey, { raw, value: parsed });
  return parsed;
}

function writeSavedSessions(storageKey: string, next: SavedAgentSession[]): void {
  const serialized = JSON.stringify(next);
  safeStorageSet(storageKey, serialized);
  sessionSnapshotCache.set(storageKey, { raw: serialized, value: next });
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new Event(AGENT_SESSIONS_EVENT));
    } catch {
      /* ignore */
    }
  }
}

function subscribeSavedSessions(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(AGENT_SESSIONS_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(AGENT_SESSIONS_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function TextPart({ text }: TextMessagePartProps) { return <AgentMarkdown content={text} />; }
function UserMessage() { return <MessagePrimitive.Root className={styles.user}><small>你</small><MessagePrimitive.Parts components={{Text:TextPart}} /></MessagePrimitive.Root>; }
function AssistantMessage() { return <MessagePrimitive.Root className={styles.answer}><small>知几</small><MessagePrimitive.Parts components={{Text:TextPart}} /><MessagePrimitive.Error><ErrorPrimitive.Root className={styles.error}><ErrorPrimitive.Message /></ErrorPrimitive.Root></MessagePrimitive.Error><ActionBarPrimitive.Root className={styles.messageActions}><ActionBarPrimitive.Copy>复制</ActionBarPrimitive.Copy><ActionBarPrimitive.Reload>重新生成 ↻</ActionBarPrimitive.Reload></ActionBarPrimitive.Root></MessagePrimitive.Root>; }

export function parseAgentNdjsonLines(raw: string): AgentStreamEvent[] {
  const events: AgentStreamEvent[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === "object" && typeof (parsed as { type?: unknown }).type === "string") {
        events.push(parsed as AgentStreamEvent);
      }
    } catch {
      // Ignore malformed/partial NDJSON lines rather than aborting a healthy stream.
    }
  }
  return events;
}

export function runWhenThreadReady(runtime: AssistantRuntime, callback: () => void) {
  let active = true;
  let completed = false;
  let unsubscribe = () => {};
  const run = () => {
    if (!active || completed) return true;
    if (runtime.thread.getState().isLoading) return false;
    completed = true;
    callback();
    return true;
  };

  if (run()) return () => { active = false; };

  unsubscribe = runtime.threads.subscribe(() => {
    if (run()) unsubscribe();
  });
  if (run()) unsubscribe();

  return () => {
    active = false;
    unsubscribe();
  };
}

export function AgentConversation(props: InspectorPanelProps) {
  const latest = useRef(props);
  useEffect(() => { latest.current = props; }, [props]);
  const storageKey = `qmdj-agent-history:${props.mode}`;
  const activeSessionRef = useRef<{ mode: string; id: string } | null>(null);
  const [activeSessionState, setActiveSessionState] = useState<{ mode: string; id: string } | null>(null);
  const activeSessionIdState = activeSessionState?.mode === props.mode ? activeSessionState.id : null;
  const [historyOpen, setHistoryOpen] = useState(false);
  const savedSessions = useSyncExternalStore(
    subscribeSavedSessions,
    () => getSavedSessionsSnapshot(storageKey),
    () => EMPTY_SAVED_SESSIONS,
  );
  const [localConversationMode, setLocalConversationMode] = useState<AgentConversationMode>(props.conversationMode ?? "free");
  const conversationMode: AgentConversationMode =
    props.onConversationModeChange && props.conversationMode
      ? props.conversationMode
      : localConversationMode;
  const conversationModeRef = useRef(conversationMode);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { conversationModeRef.current = conversationMode; }, [conversationMode]);
  const moodHistory = useSyncExternalStore(
    subscribeWellbeingStorage,
    loadMoodHistory,
    getServerMoodHistory,
  );
  const thoughtRecords = useSyncExternalStore(
    subscribeWellbeingStorage,
    loadThoughtRecords,
    getServerThoughtRecords,
  );
  const todayDateKey = formatLocalDateKey(new Date());
  const selectedMood: MoodLevel | null =
    moodHistory.find((entry) => entry.dateKey === todayDateKey)?.mood ?? null;
  const selectedMoodRef = useRef<MoodLevel | null>(selectedMood);
  useEffect(() => { selectedMoodRef.current = selectedMood; }, [selectedMood]);
  const thoughtRecordCount = thoughtRecords.length;
  const [calmToolsOpen, setCalmToolsOpen] = useState(
    () => Boolean(props.autoExpandBreathingToken && props.autoExpandBreathingToken > 0),
  );
  const [calmTab, setCalmTab] = useState<CalmToolTab>("breathing");
  const lastBreathingTokenRef = useRef<number>(props.autoExpandBreathingToken ?? 0);
  useEffect(() => {
    const token = props.autoExpandBreathingToken ?? 0;
    if (token > 0 && token !== lastBreathingTokenRef.current) {
      lastBreathingTokenRef.current = token;
      setCalmToolsOpen(true);
      setCalmTab("breathing");
    }
  }, [props.autoExpandBreathingToken]);
  const [crisisGuideOpen, setCrisisGuideOpen] = useState(false);
  const [groundingStep, setGroundingStep] = useState(0);
  const [groundingDone, setGroundingDone] = useState(false);
  const [thoughtFact, setThoughtFact] = useState("");
  const [thoughtAuto, setThoughtAuto] = useState("");
  const [thoughtReframe, setThoughtReframe] = useState("");
  const [sanctuaryNotice, setSanctuaryNotice] = useState("");
  const [composerDraftState, setComposerDraftState] = useState<{ mode: string; text: string }>({
    mode: props.mode,
    text: "",
  });
  const composerDraft = composerDraftState.mode === props.mode ? composerDraftState.text : "";
  const setComposerDraft = (text: string) =>
    setComposerDraftState({ mode: latest.current.mode, text });
  const [shareState, setShareState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const shareTimerRef = useRef<number | null>(null);
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameSessionDraft, setRenameSessionDraft] = useState("");
  const activeSound = useSyncExternalStore(
    subscribeActiveSoundscape,
    getActiveSoundscapePreset,
    () => null,
  );
  const guestCbtTrialUsed = useSyncExternalStore(
    subscribeGuestCbtTrial,
    getGuestCbtTrialUsedSnapshot,
    () => false,
  );

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
        shareTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!historyOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !renamingSessionId && !hasActiveDialog()) {
        event.stopPropagation();
        setHistoryOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [historyOpen, renamingSessionId]);

  useEffect(() => {
    if (!sanctuaryNotice) return;
    const timer = window.setTimeout(() => setSanctuaryNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [sanctuaryNotice]);

  const toggleSoundscape = (preset: SoundscapePresetId) => {
    if (activeSound === preset) {
      stopActiveSoundscape();
      return;
    }
    stopActiveSoundscape();
    const handle = startSoundscape(preset);
    if (!handle) {
      setSanctuaryNotice("当前浏览器环境暂不支持本地声景合成");
      return;
    }
    registerActiveSoundscape(preset, handle);
  };

  const stopSoundscape = () => {
    stopActiveSoundscape();
  };

  const currentMoodOption = selectedMood ? MOOD_OPTIONS.find((item) => item.id === selectedMood) ?? null : null;
  const handleSelectMood = (mood: MoodLevel) => {
    saveMoodEntry({ dateKey: formatLocalDateKey(new Date()), mood });
    const picked = MOOD_OPTIONS.find((item) => item.id === mood);
    if (picked) setSanctuaryNotice(`已记录今日心境「${picked.label}」`);
  };

  const handleShareCardClick = async () => {
    if (!props.onShareCard || shareState === "busy") return;
    if (shareTimerRef.current !== null) {
      window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = null;
    }
    setShareState("busy");
    try {
      const result = await props.onShareCard();
      setShareState(result === false ? "error" : "done");
    } catch {
      setShareState("error");
    }
    shareTimerRef.current = window.setTimeout(() => {
      shareTimerRef.current = null;
      setShareState("idle");
    }, 2200);
  };
  const [toolStatus, setToolStatus] = useState("");
  const [toolEvents, setToolEvents] = useState<AgentToolEvent[]>(() => [...(props.toolEvents ?? [])]);
  const [traceOpen, setTraceOpen] = useState<boolean>(() =>
    Boolean(props.toolEvents?.some((e) => e.type === "tool_start" || e.type === "chart_update")),
  );
  const prevModePairRef = useRef<{ mode: string; conversationMode: AgentConversationMode }>({
    mode: props.mode,
    conversationMode,
  });
  useEffect(() => {
    if (
      prevModePairRef.current.mode !== props.mode ||
      prevModePairRef.current.conversationMode !== conversationMode
    ) {
      prevModePairRef.current = { mode: props.mode, conversationMode };
      setToolEvents([]);
      setToolStatus("");
      setTraceOpen(false);
    }
  }, [props.mode, conversationMode]);
  const loadedCloudKeys = useRef(new Set<string>());
  useEffect(() => {
    if (props.platformStatus !== "authenticated" || !props.agentStreamConfig || loadedCloudKeys.current.has(storageKey)) return;
    let cancelled = false;
    loadedCloudKeys.current.add(storageKey);
    void (async () => {
      try {
        const headers = await props.agentStreamConfig?.requestHeaders();
        const response = await fetch("/api/agent/cases", { headers });
        if (!response.ok || cancelled) return;
        const result = await response.json() as { cases?: Array<{ id: string; title: string; updatedAt: string; status?: "active" | "decided" | "archived" }> };
        const cases = result.cases ?? [];
        const cloud = await Promise.all(cases.slice(0, 20).map(async (item) => {
          try {
            const turnsResponse = await fetch(`/api/agent/cases/${item.id}/turns`, { headers });
            if (!turnsResponse.ok) return null;
            const turnsResult = await turnsResponse.json() as { turns?: Array<{ role: "user" | "assistant"; content: string }> };
            const messages = (turnsResult.turns ?? []).map(({ role, content }) => ({ role, content }));
            const parsedTime = new Date(item.updatedAt).getTime();
            const updatedAt = Number.isFinite(parsedTime) ? parsedTime : Date.now();
            return messages.length ? { id: item.id, title: item.title, messages, updatedAt, status: item.status } : null;
          } catch {
            return null;
          }
        }));
        if (cancelled) return;
        const current = getSavedSessionsSnapshot(storageKey);
        const merged = [...(cloud.filter(Boolean) as SavedAgentSession[]), ...current]
          .filter((item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index)
          .slice(0, 20);
        writeSavedSessions(storageKey, merged);
      } catch {
        loadedCloudKeys.current.delete(storageKey);
        /* local sessions remain available when cloud recovery fails */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [props.platformStatus, props.agentStreamConfig, storageKey]);
  const updateCloudCase = async (id: string, input: { title?: string; status?: "active" | "decided" | "archived" }) => {
    const config = latest.current.agentStreamConfig;
    if (latest.current.platformStatus !== "authenticated" || !config) return;
    const caseKey = `${storageKey}:case:${id}`;
    const caseId = safeStorageGet(caseKey) ?? id;
    try {
      const response = await fetch(`/api/agent/cases/${caseId}`, { method: "PATCH", headers: { ...(await config.requestHeaders()), "Content-Type": "application/json" }, body: JSON.stringify(input) });
      if (!response.ok) throw new Error("case update failed");
    } catch { /* local state remains usable when the session expires */ }
  };
  const startRenameSession = (session: { id: string; title: string }) => {
    setRenamingSessionId(session.id);
    setRenameSessionDraft(session.title);
  };
  const cancelRenameSession = () => {
    setRenamingSessionId(null);
    setRenameSessionDraft("");
  };
  const commitRenameSession = (session: { id: string; title: string }) => {
    const title = renameSessionDraft.trim();
    cancelRenameSession();
    if (!title || title === session.title) return;
    const next = getSavedSessionsSnapshot(storageKey).map((item) => item.id === session.id ? { ...item, title } : item);
    writeSavedSessions(storageKey, next);
    void updateCloudCase(session.id, { title });
  };
  const archiveSession = (session: { id: string }) => {
    const next = getSavedSessionsSnapshot(storageKey).map((item) => item.id === session.id ? { ...item, status: "archived" as const } : item);
    writeSavedSessions(storageKey, next);
    void updateCloudCase(session.id, { status: "archived" });
  };
  const deleteSession = async (session: { id: string }) => {
    const next = getSavedSessionsSnapshot(storageKey).filter((item) => item.id !== session.id);
    writeSavedSessions(storageKey, next);
    try {
      const config = latest.current.agentStreamConfig;
      const caseId = safeStorageGet(`${storageKey}:case:${session.id}`) ?? session.id;
      if (latest.current.platformStatus === "authenticated" && config) await fetch(`/api/agent/cases/${caseId}`, { method: "DELETE", headers: await config.requestHeaders() });
    } catch { /* local deletion still applies */ }
  };
  const saveSession = async (messages: AgentConversationMessage[]) => {
    if (!messages.length) return;
    const title = messages.find((m) => m.role === "user")?.content.slice(0, 32) || "新会话";
    const key = messages.find((m) => m.role === "user")?.content ?? "";
    const currentMode = latest.current.mode;
    const modeStorageKey = `qmdj-agent-history:${currentMode}`;
    const sessionId =
      activeSessionRef.current?.mode === currentMode
        ? activeSessionRef.current.id
        : crypto.randomUUID();
    activeSessionRef.current = { mode: currentMode, id: sessionId };
    setActiveSessionState({ mode: currentMode, id: sessionId });
    const current = getSavedSessionsSnapshot(modeStorageKey);
    const next: SavedAgentSession[] = [{ id: sessionId, title, messages, updatedAt: Date.now(), status: "active" as const }, ...current.filter((session) => session.id !== sessionId)].slice(0, 20);
    writeSavedSessions(modeStorageKey, next);
    const config = latest.current.agentStreamConfig;
    if (latest.current.platformStatus !== "authenticated" || !config) return;
    try {
      const headers = { ...(await config.requestHeaders()), "Content-Type": "application/json" };
      const caseKey = `${modeStorageKey}:case:${next[0].id}`;
      let caseId = safeStorageGet(caseKey);
      if (!caseId) {
        const response = await fetch("/api/agent/cases", { method: "POST", headers, body: JSON.stringify({ title: title || "盘面会话", question: key || "盘面分析会话" }) });
        if (!response.ok) return;
        const result = await response.json();
        caseId = result.case?.id;
        if (!caseId) return;
        safeStorageSet(caseKey, caseId);
      }
      const cursorKey = `${caseKey}:turns`;
      const rawCursor = Number(safeStorageGet(cursorKey) || "0");
      const cursor = Number.isFinite(rawCursor) && rawCursor >= 0 ? Math.floor(rawCursor) : 0;
      for (const message of messages.slice(cursor)) {
        const response = await fetch(`/api/agent/cases/${caseId}/turns`, { method: "POST", headers, body: JSON.stringify({ role: message.role, content: message.content, phase: "issue" }) });
        if (!response.ok) break;
        const currentCursor = Number(safeStorageGet(cursorKey) || "0");
        safeStorageSet(cursorKey, String((Number.isFinite(currentCursor) && currentCursor >= 0 ? Math.floor(currentCursor) : 0) + 1));
      }
      const evidenceResponse = await fetch(`/api/agent/cases/${caseId}/evidence`, { method: "POST", headers, body: JSON.stringify({ mode: latest.current.mode, sourceText: latest.current.structuredText, structuredJson: JSON.parse(latest.current.jsonPayload || "{}") }) });
      if (!evidenceResponse.ok) throw new Error("evidence sync failed");
    } catch { /* local history remains available if the platform session expires */ }
  };
  const [adapter] = useState<ChatModelAdapter>(() => ({
    async *run({ messages, abortSignal }) {
      const current = latest.current;
      const isCurrentUnauthenticated =
        current.platformStatus === "unauthenticated" || current.platformStatus === "error";
      const isCurrentGuestFreeMode =
        conversationModeRef.current === "free" &&
        (current.mode === "qimen" || current.mode === "bazi" || current.mode === "ziwei");
      const isGuestTrialEligible =
        isCurrentUnauthenticated &&
        !current.agentStreamConfig &&
        (conversationModeRef.current === "counseling" || isCurrentGuestFreeMode) &&
        !getGuestCbtTrialUsedSnapshot() &&
        Boolean(current.guestCbtStreamConfig);
      const config = current.agentStreamConfig ?? (isGuestTrialEligible ? current.guestCbtStreamConfig : undefined);
      const history = messages.filter(m => m.role === "user" || m.role === "assistant").map(m => ({ role: m.role as "user" | "assistant", content: m.content.filter(p => p.type === "text").map(p => p.text).join("") })).filter(m => m.content);
      const question = history.at(-1)?.content ?? "";
      setComposerDraftState({ mode: current.mode, text: "" });
      if (!config) { current.onAgentQuestionChange(question); current.onAgentAnalyze(question); return; }
      config.onStart();
      setToolEvents([]);
      setToolStatus("");
      let text = "";
      let turnHasChartUpdate = false;
      try {
        const requestHistory = isGuestTrialEligible
          ? []
          : history.slice(0, -1).slice(-16).map(m => ({ ...m, content: m.content.slice(-4000) }));
        const outboundTrinityContext = current.trinityContext
          ? {
              ...current.trinityContext,
              ...(conversationModeRef.current === "counseling" && selectedMoodRef.current
                ? { mood: selectedMoodRef.current }
                : {}),
            }
          : undefined;
        const response = await fetch("/api/agent", {
          method: "POST",
          signal: abortSignal,
          headers: {
            ...(await config.requestHeaders()),
            "Content-Type": "application/json",
            "X-Agent-Stream": "1",
          },
          body: JSON.stringify({
            ...config.requestBody,
            ...(outboundTrinityContext ? { trinityContext: outboundTrinityContext } : {}),
            conversationMode: conversationModeRef.current,
            question,
            history: requestHistory,
          }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({})) as { error?: string; reasonCode?: string };
          if (body.reasonCode === "guest_cbt_trial_exhausted") {
            markGuestCbtTrialUsed();
          }
          throw new Error(body.error || "对话请求失败，请重试。");
        }
        if (!response.body) throw new Error("未收到回答流。");
        const reader = response.body.getReader(); const decoder = new TextDecoder(); let pending = "";
        const handleStreamEvent = (event: AgentStreamEvent): boolean => {
          if (event.type === "tool_start" || event.type === "tool_result" || event.type === "chart_update") {
            setToolEvents((prev) => [...prev, event].slice(-16));
            config.onToolEvent?.(event);
            current.onToolEvent?.(event);
          }
          if (event.type === "text_delta") {
            text += event.text;
            return true;
          }
          if (event.type === "tool_start") {
            setTraceOpen(true);
            setToolStatus(`正在执行 ${getToolDisplayLabel(event.toolName)}…`);
          }
          if (event.type === "tool_result") {
            setToolStatus(
              event.status === "error"
                ? `${getToolDisplayLabel(event.toolName)}已降级：${event.summary}`
                : `${getToolDisplayLabel(event.toolName)} · ${event.summary}`,
            );
          }
          if (event.type === "chart_update") {
            turnHasChartUpdate = true;
            setTraceOpen(true);
            setToolStatus(event.summary);
            config.onChartContextUpdate?.(event);
          }
          if (event.type === "message_done") {
            setToolStatus("");
            if (!turnHasChartUpdate) {
              setTraceOpen(false);
            }
          }
          if (event.type === "error") throw new Error(event.message);
          return false;
        };
        let streamCompleted = false;
        try {
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) {
              streamCompleted = true;
              break;
            }
            pending += decoder.decode(chunk.value, { stream: true });
            const lines = pending.split(/\r?\n/); pending = lines.pop() ?? "";
            for (const event of parseAgentNdjsonLines(lines.join("\n"))) {
              if (handleStreamEvent(event)) {
                yield { content: [{ type: "text", text }] };
              }
            }
          }
          pending += decoder.decode();
          if (pending.trim()) {
            for (const event of parseAgentNdjsonLines(pending)) {
              if (handleStreamEvent(event)) {
                yield { content: [{ type: "text", text }] };
              }
            }
          }
        } finally {
          if (!streamCompleted) {
            await reader.cancel().catch(() => {});
          }
          reader.releaseLock();
        }
        if (abortSignal.aborted) return;
        if (!text.trim()) throw new Error("未收到有效回答，请重试。");
        if (isGuestTrialEligible) {
          markGuestCbtTrialUsed();
        }
        yield { content: [{ type: "text", text }] };
        const completed = [...history, { role: "assistant", content: text }] as AgentConversationMessage[];
        config.onFinish(completed);
        void saveSession(completed);
      } catch (error) {
        config.onError(abortSignal.aborted ? "已停止生成，可以继续追问或重新生成。" : error instanceof Error ? error.message : "对话中断");
        if (!abortSignal.aborted) throw error;
      } finally { if (abortSignal.aborted) { config.onFinish(text ? [...history, { role: "assistant", content: text }] : history, false); config.onError("已停止生成，可以继续追问或重新生成。"); } }
    }
  }));
  const runtime = useLocalRuntime(adapter, { initialMessages: props.agentConversation.map(m => ({ role: m.role, content: m.content })) });
  const starterPrompts: Array<{ label: string; question: string; hint?: string }> = [
    ...props.agentAngles.map((angle) => ({ label: angle.label, question: angle.question, hint: angle.description })),
    ...(props.mode === "bazi" ? [{
      label: "开始校时",
      hint: "结合前事与性格特征核对候选出生时辰。",
      question: "我不确定自己的出生时辰，请通过前事和稳定性格帮我校时。我的公历生日、性别和时区是：____。候选时辰是：____、____。请先建立候选盘，再每次只问我一个能区分候选的核验问题。",
    }] : []),
  ].filter((prompt, index, list) => list.findIndex((candidate) => candidate.question === prompt.question) === index).slice(0, 4);
  const modeDisplay: { heading: string; subtitle: string; placeholder: string; prompts: Array<{ label: string; question: string; hint?: string }> } = {
    free: {
      heading: "从当前盘面发问",
      subtitle: "基于当前排盘结构，点选切入点或直接写下你的现实问题。",
      placeholder: "输入你的问题，或点上方切入点…",
      prompts: starterPrompts,
    },
    interview: {
      heading: "人生访谈",
      subtitle: "逐轮聚焦 1 个核心问题，结合盘面帮你梳理阶段主线与现实约束。",
      placeholder: "说说当前面对的阶段问题，逐轮拆解…",
      prompts: [
        { label: "开始 3 轮结构访谈", hint: "每次 1 问，理清阶段主线与边界。", question: "请以人生访谈方式，结合当前盘面分 3 轮向我提问，每次只问 1 个最关键的现实核验问题，帮我梳理当前阶段的主线与边界。" },
        { label: "复盘近三年转折", hint: "以真实事件对照节律与转折节点。", question: "请结合当前盘面，先提出 1 个用于复盘我近三年关键转折的核验问题，再根据我的回答逐步展开。" },
        { label: "梳理今年发力方向", hint: "聚焦工作与生活选择的核心抓手。", question: "请围绕我今年的工作与生活选择展开结构化访谈，每次只问 1 个核心约束问题。" },
        { label: "风险盲区与止损线", hint: "提前识别容易忽略的隐患与底线。", question: "请结合当前盘面，先问我 1 个最容易被忽略的现实盲区问题，帮我明确今年的底线与止损边界。" },
      ],
    },
    calibration: {
      heading: "出生校时",
      subtitle: "通过前事节点与性格特征，逐项比对相邻候选时辰的盘面差异。",
      placeholder: "输入候选时辰与 2–3 个真实节点…",
      prompts: [
        { label: "相邻两时辰对比校时", hint: "对比相邻时辰的关键区分点。", question: "我不确定自己的出生时辰，请帮我对比相邻两个候选时辰的盘面差异，并先问我 1 个最能区分两者的现实前事问题。" },
        { label: "用关键年份反推时辰", hint: "按升学、换岗或迁移年份校对。", question: "我想通过近几年发生的重要节点（升学、换工作、情感或迁移年份）来校对出生时辰，请先告诉我需要补充哪几类信息。" },
        { label: "核对性格与处事节奏", hint: "勾选最贴合本人的内在反应模式。", question: "请列出当前盘面与相邻时辰在性格、处事节奏上的核心差异，逐条让我勾选核验。" },
        { label: "真太阳时与跨日核查", hint: "核查出生地经度与早晚子时换柱。", question: "请帮我核查出生地经度换算真太阳时及晚子时/早子时交界是否会导致换柱，并先向我确认出生城市与分钟。" },
      ],
    },
    recalculate: {
      heading: "对话排盘",
      subtitle: "直接用自然语言说明日期、性别或出生地，自动换算并重排盘面。",
      placeholder: "例：改成 1995-08-15 14:30 女 上海",
      prompts: [
        { label: "换时间重新起盘", hint: "输入新公历时间即时重排。", question: "请帮我用新的公历时间重新排盘：____年____月____日 ____:____，性别：____，出生地：____。" },
        { label: "补录出生地算上升", hint: "补充城市经纬度精算宫位。", question: "请帮我补录出生地（城市：____）并重新计算上升点与宫位。" },
        { label: "按农历日期排盘", hint: "自动换算农历日期与时辰。", question: "请帮我按农历 ____年____月____日 ____时（性别：____）换算并重新排盘。" },
        { label: "双人合盘对比起盘", hint: "加入另一方时间对比互动结构。", question: "请帮我加入另一方的公历出生时间 ____年____月____日 ____:____（性别：____），对比双方盘面互动结构。" },
      ],
    },
    counseling: {
      heading: "心理倾诉 · 情绪整理",
      subtitle: "温和陪伴与 CBT 认知拆解，也可点击上方「静心工具」做 4-7-8 呼吸。",
      placeholder: currentMoodOption
        ? `此刻偏「${currentMoodOption.label}」——写下最放不下的事…`
        : "写下此刻的困扰或情绪，这里只倾听不评判…",
      prompts: [
        {
          label: "情绪命名与接纳",
          hint: "先安放感受，把触发点拆清楚。",
          question: `${currentMoodOption ? `我今天的状态偏向「${currentMoodOption.label}」。` : ""}最近心里很乱，请先陪我把此刻的情绪和触发事件拆清楚，不急着给大道理。`,
        },
        {
          label: "拆解灾难化想法",
          hint: "区分客观事实与自动化担忧。",
          question: "我脑海里一直在循环最坏的结果，停不下来。请用 CBT 的方式帮我区分「客观事实」和「自动化灾难假设」。",
        },
        {
          label: "关系焦虑与边界",
          hint: "厘清内耗来源与健康沟通边界。",
          question: "我在一段重要关系里总是反复内耗、害怕被冷落又不好意思提需求，请帮我理清感受与健康边界。",
        },
        {
          label: "今晚 10 分钟减压",
          hint: "获得一个今晚就能做的低负担行动。",
          question: "我现在精力很低，请结合我当下的感受，给我一个今晚 10 分钟内就能完成的低负担减压行动。",
        },
      ],
    },
  }[conversationMode];
  useEffect(() => runWhenThreadReady(runtime, () => {
    if (props.agentConversation.length && !runtime.thread.getState().messages.length) {
      runtime.thread.reset(props.agentConversation.map(m => ({ role: m.role, content: m.content })));
    }
    // Only populate the composer for explicit user/handoff topics, not verbose technical defaults.
    if (props.agentQuestion && props.agentQuestion.trim() && props.agentQuestion !== props.defaultAgentQuestion) {
      runtime.thread.composer.setText(props.agentQuestion);
    }
  }), [props.agentConversation, props.agentQuestion, props.defaultAgentQuestion, runtime]);
  const isUnauthenticated =
    props.platformStatus === "unauthenticated" || props.platformStatus === "error";
  const isGuestFreeCoreMode =
    conversationMode === "free" &&
    (props.mode === "qimen" || props.mode === "bazi" || props.mode === "ziwei");
  const canUseGuestCbtTrial =
    isUnauthenticated &&
    (conversationMode === "counseling" || isGuestFreeCoreMode) &&
    !guestCbtTrialUsed &&
    Boolean(props.guestCbtStreamConfig);
  const liveTopic =
    props.agentQuestion && props.agentQuestion !== props.defaultAgentQuestion
      ? props.agentQuestion
      : props.trinityContext?.topic;
  const arrivedFromAssessment = props.trinityContext?.from === "assessment";
  const omitUnchartedAssessmentChart =
    conversationMode === "counseling" &&
    arrivedFromAssessment &&
    !props.hasExplicitChart &&
    !props.birthDate;
  const shengtianHandoffUrl = buildShengtianDecisionUrl({
    dayMaster: props.dayMasterSummary,
    birthDate: props.birthDate,
    birthTime: props.birthTime,
    gender: props.gender,
    topic: liveTopic,
    mode: omitUnchartedAssessmentChart ? undefined : props.mode,
    chart: omitUnchartedAssessmentChart ? undefined : props.chartSummary,
    mood: selectedMood,
    scale: props.trinityContext?.scale,
    score: props.trinityContext?.score,
    profileType: props.trinityContext?.profileType,
    profileNote: props.trinityContext?.profileNote,
  });

  const assessmentMoodUrl = buildAssessmentMoodUrl({
    mood: selectedMood,
  });

  const assessmentBaziUrl =
    props.birthDate && props.birthTime && props.gender
      ? buildAssessmentBaziUrl({
          birthDate: props.birthDate,
          birthTime: props.birthTime,
          gender: props.gender,
          dayMaster: props.dayMasterSummary,
        })
      : buildAssessmentBaziUrl({});

  const assessmentHandoffUrl =
    conversationMode === "counseling" ? assessmentMoodUrl : assessmentBaziUrl;

  const isDistressedMood =
    selectedMood === "anxious" || selectedMood === "tense" || selectedMood === "low";
  const isCalmFocusActive = conversationMode === "counseling" && calmToolsOpen;
  const showHandoffAssessment = !(
    conversationMode === "counseling" && (arrivedFromAssessment || isDistressedMood)
  );
  const showHandoffShengtian = !(conversationMode === "counseling" && arrivedFromAssessment);
  const showHandoffBar = showHandoffAssessment || showHandoffShengtian;

  const showCbtReceptionBanner = Boolean(
    props.trinityContext &&
      (props.trinityContext.from === "assessment" ||
        props.trinityContext.tab === "cbt" ||
        props.trinityContext.view === "cbt" ||
        props.trinityContext.mood ||
        props.trinityContext.scale),
  );
  const isFocusedCbtIntake =
    conversationMode === "counseling" && (arrivedFromAssessment || isDistressedMood || showCbtReceptionBanner);
  const visibleModeTabs = isFocusedCbtIntake
    ? CONVERSATION_MODE_TABS.filter(([value]) => value !== "calibration" && value !== "recalculate")
    : CONVERSATION_MODE_TABS;

  const showShengtianTopicBanner = Boolean(
    props.trinityContext?.from === "shengtian" && props.trinityContext.topic,
  );

  const latestUserText =
    [...props.agentConversation].reverse().find((message) => message.role === "user")?.content || "";
  const acuteCrisisDetected =
    detectCrisisSignal(composerDraft) ||
    detectCrisisSignal(thoughtFact) ||
    detectCrisisSignal(thoughtAuto) ||
    detectCrisisSignal(thoughtReframe) ||
    detectCrisisSignal(props.agentQuestion) ||
    detectCrisisSignal(latestUserText);

  const currentGrounding = GROUNDING_54321_STEPS[groundingStep] ?? GROUNDING_54321_STEPS[0];

  useEffect(() => {
    if (props.agentConversation.length > 0) return;
    const resetScroll = () => {
      const el = viewportRef.current;
      if (el && runtime.thread.getState().messages.length === 0) {
        el.scrollTop = 0;
      }
    };
    resetScroll();
    const raf = typeof window !== "undefined" ? window.requestAnimationFrame(resetScroll) : 0;
    const timer = typeof window !== "undefined" ? window.setTimeout(resetScroll, 60) : 0;
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      if (timer) window.clearTimeout(timer);
    };
  }, [conversationMode, props.agentConversation.length, props.mode, runtime]);

  const traceSteps = buildToolTraceSteps(toolEvents);
  const traceRunningStep = [...traceSteps].reverse().find((step) => step.status === "running") ?? null;
  const traceHasError = traceSteps.some((step) => step.status === "error");

  return <AssistantRuntimeProvider runtime={runtime}><ThreadPrimitive.Root className={styles.root} data-agent-conversation="root" data-calm-focus={isCalmFocusActive ? "true" : undefined}>
    <header className={styles.head} data-merged-header={props.onClose ? "true" : undefined}>
      <div><h3>{props.agentTitle ?? "盘面解读"}</h3></div>
      <div className={styles.headActions}>
        {props.onShareCard && conversationMode !== "counseling" ? (
          <button
            type="button"
            disabled={shareState === "busy"}
            onClick={() => void handleShareCardClick()}
            title="生成 3:4 漆墨宣纸风高清盘面分享卡片（PNG）"
          >
            {shareState === "busy" ? "生成中…" : shareState === "done" ? "已保存 ✓" : shareState === "error" ? "导出失败" : (props.onClose ? "分享" : "分享图")}
          </button>
        ) : null}
        <button type="button" onClick={() => setHistoryOpen((value) => !value)} aria-expanded={historyOpen}>历史</button>
        {props.platformStatus === "checking" ? (
          <span className={styles.quotaBadge}>读取中…</span>
        ) : !isUnauthenticated ? (
          props.agentUsageAvailable > 0 ? (
            <span className={styles.quotaBadge}>余 {props.agentUsageAvailable} 轮</span>
          ) : props.onOpenAccount ? (
            <button type="button" className={styles.quotaActionBtn} onClick={props.onOpenAccount}>
              购买额度 ↗
            </button>
          ) : (
            <span className={styles.quotaBadge}>购买额度</span>
          )
        ) : null}
        {props.onClose ? (
          <button
            type="button"
            className={styles.closeBtn}
            onClick={props.onClose}
            aria-label="关闭盘面分析"
          >
            ×
          </button>
        ) : null}
      </div>
    </header>
    {historyOpen ? <aside className={styles.history}><div className={styles.historyHead}><strong>历史会话</strong><button type="button" onClick={() => { activeSessionRef.current = null; setActiveSessionState(null); setComposerDraft(""); cancelRenameSession(); setToolEvents([]); setToolStatus(""); setTraceOpen(false); runtime.thread.reset([]); setHistoryOpen(false); }}>新建</button></div>{savedSessions.length ? savedSessions.map((session) => <div className={`${styles.historyRow} ${activeSessionIdState === session.id ? styles.historyCurrent : ""}`} key={session.id}>{renamingSessionId === session.id ? <div className={styles.historyRenameRow}><input className={styles.historyRenameInput} value={renameSessionDraft} autoFocus aria-label="重命名会话名称" onChange={(event) => setRenameSessionDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commitRenameSession(session); } if (event.key === "Escape") { event.preventDefault(); cancelRenameSession(); } }} /><button type="button" disabled={!renameSessionDraft.trim()} onClick={() => commitRenameSession(session)}>保存</button><button type="button" onClick={cancelRenameSession}>取消</button></div> : <><button type="button" className={styles.historyItem} onClick={() => { activeSessionRef.current = { mode: props.mode, id: session.id }; setActiveSessionState({ mode: props.mode, id: session.id }); setToolEvents([]); setToolStatus(""); setTraceOpen(false); runtime.thread.reset(session.messages.map((m) => ({ role: m.role, content: m.content }))); setHistoryOpen(false); }}><strong>{session.title}</strong><small>{activeSessionIdState === session.id ? "当前会话 · " : ""}{session.status === "archived" ? "已归档 · " : ""}{new Date(session.updatedAt).toLocaleString("zh-CN")}</small></button><div className={styles.historyActions}><button type="button" aria-label="重命名会话" onClick={() => startRenameSession(session)}>改名</button><button type="button" aria-label="归档会话" onClick={() => archiveSession(session)}>归档</button><button type="button" aria-label="删除会话" onClick={() => void deleteSession(session)}>删除</button></div></>}</div>) : <small className={styles.historyEmpty}>暂无历史会话</small>}</aside> : null}
    <div
      className={styles.modeRail}
      data-compact-tabs={visibleModeTabs.length === 3 ? "true" : undefined}
      role="tablist"
      aria-label="对话方式"
      onKeyDown={(event) => {
        const currentIdx = visibleModeTabs.findIndex(([v]) => v === conversationMode);
        if (currentIdx < 0) return;
        let nextIdx = -1;
        if (event.key === "ArrowRight") nextIdx = (currentIdx + 1) % visibleModeTabs.length;
        else if (event.key === "ArrowLeft") nextIdx = (currentIdx - 1 + visibleModeTabs.length) % visibleModeTabs.length;
        else if (event.key === "Home") nextIdx = 0;
        else if (event.key === "End") nextIdx = visibleModeTabs.length - 1;
        if (nextIdx >= 0) {
          event.preventDefault();
          const nextMode = visibleModeTabs[nextIdx][0];
          setLocalConversationMode(nextMode);
          props.onConversationModeChange?.(nextMode);
          const tabs = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
          tabs[nextIdx]?.focus();
        }
      }}
    >
      {visibleModeTabs.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="tab"
          tabIndex={conversationMode === value ? 0 : -1}
          aria-selected={conversationMode === value}
          className={conversationMode === value ? styles.modeTabActive : styles.modeTab}
          onClick={() => {
            setLocalConversationMode(value);
            props.onConversationModeChange?.(value);
          }}
        >
          {label}
        </button>
      ))}
    </div>
    {conversationMode === "counseling" ? (
      <section
        className={`${styles.counselingDeck}${calmToolsOpen ? ` ${styles.counselingDeckCalmFocus}` : ""}`}
        aria-label="静谧疗愈与情绪支持"
      >
        {showCbtReceptionBanner && props.trinityContext ? (
          <div className={styles.trinityReceptionBanner} role="status" aria-label="测评中心状态承接">
            <div className={styles.trinityReceptionBody}>
              <strong>{buildCbtReceptionBanner(props.trinityContext)}</strong>
              {props.trinityContext.profileNote ? (
                <span>{props.trinityContext.profileNote}</span>
              ) : null}
            </div>
            {props.onDismissTrinityContext ? (
              <button
                type="button"
                className={styles.trinityReceptionClose}
                aria-label="关闭状态承接提示"
                onClick={props.onDismissTrinityContext}
              >
                ×
              </button>
            ) : null}
          </div>
        ) : null}
        <div className={styles.sanctuaryRow}>
          <div className={styles.moodPills} role="group" aria-label="选择今日心境">
            {MOOD_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={selectedMood === option.id ? styles.moodPillActive : styles.moodPill}
                aria-pressed={selectedMood === option.id}
                onClick={() => handleSelectMood(option.id)}
              >
                {option.shortLabel}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={calmToolsOpen ? styles.calmToggleActive : styles.calmToggle}
            aria-expanded={calmToolsOpen}
            aria-controls="calm-tools-panel"
            onClick={() => setCalmToolsOpen((open) => !open)}
          >
            {activeSound ? <span className={styles.soundLiveDot} aria-hidden="true" /> : null}
            <span>{calmToolsOpen ? "收起静心工具 · 回到倾诉 ▴" : "静心工具 ✦"}</span>
          </button>
        </div>

        {!arrivedFromAssessment && isDistressedMood ? (
          <a
            className={styles.moodAssessCta}
            href={assessmentMoodUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>3 分钟量化此刻负荷 (WHO-5 / GAD-7) →</span>
          </a>
        ) : null}

        {calmToolsOpen ? (
          <div
            id="calm-tools-panel"
            className={styles.calmPanel}
            role="region"
            aria-label="静心疗愈工具面板"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                setCalmToolsOpen(false);
              }
            }}
          >
            <div
              className={styles.calmTabs}
              role="tablist"
              aria-label="静心工具切换"
              onKeyDown={(event) => {
                const currentIdx = CALM_TOOL_TABS.findIndex((t) => t.id === calmTab);
                if (currentIdx < 0) return;
                let nextIdx = -1;
                if (event.key === "ArrowRight") nextIdx = (currentIdx + 1) % CALM_TOOL_TABS.length;
                else if (event.key === "ArrowLeft") nextIdx = (currentIdx - 1 + CALM_TOOL_TABS.length) % CALM_TOOL_TABS.length;
                else if (event.key === "Home") nextIdx = 0;
                else if (event.key === "End") nextIdx = CALM_TOOL_TABS.length - 1;
                if (nextIdx >= 0) {
                  event.preventDefault();
                  setCalmTab(CALM_TOOL_TABS[nextIdx].id);
                  const tabs = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                  tabs[nextIdx]?.focus();
                }
              }}
            >
              {CALM_TOOL_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  tabIndex={calmTab === tab.id ? 0 : -1}
                  aria-selected={calmTab === tab.id}
                  className={calmTab === tab.id ? styles.calmTabActive : styles.calmTab}
                  onClick={() => setCalmTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {calmTab === "breathing" ? (
              <BreathingRing />
            ) : calmTab === "grounding" ? (
              <div className={styles.groundingCard} role="status" aria-live="polite">
                {groundingDone ? (
                  <>
                    <strong className={styles.groundingTitle}>✦ 已完成 5-4-3-2-1 感官着陆</strong>
                    <p className={styles.groundingPrompt}>
                      你刚刚通过视觉、触觉、听觉、嗅觉与呼吸把自己带回了当下。可以带着这份平稳继续倾诉，或随时再来一轮。
                    </p>
                    <div className={styles.groundingFooter}>
                      <button
                        type="button"
                        className={styles.groundingResetBtn}
                        onClick={() => {
                          setGroundingDone(false);
                          setGroundingStep(0);
                        }}
                      >
                        再来一轮 ↻
                      </button>
                      <button
                        type="button"
                        className={styles.groundingNextBtn}
                        onClick={() => {
                          const text = "我刚完成了一轮 5-4-3-2-1 感官着陆练习，情绪比刚才稳了一些。现在想把困扰我的事情慢慢说给你听：";
                          runtime.thread.composer.setText(text);
                          setComposerDraft(text);
                          setGroundingDone(false);
                          setGroundingStep(0);
                          setCalmToolsOpen(false);
                          setSanctuaryNotice("已将着陆开场填入下方输入框");
                        }}
                      >
                        带入心理倾诉 →
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className={styles.groundingSteps} aria-hidden="true">
                      {GROUNDING_54321_STEPS.map((step, index) => (
                        <span
                          key={step.count}
                          className={
                            index === groundingStep
                              ? styles.groundingDotActive
                              : index < groundingStep
                                ? styles.groundingDotDone
                                : styles.groundingDot
                          }
                        >
                          {step.count}
                        </span>
                      ))}
                    </div>
                    <strong className={styles.groundingTitle}>{currentGrounding.sense}</strong>
                    <p className={styles.groundingPrompt}>{currentGrounding.prompt}</p>
                    <div className={styles.groundingFooter}>
                      <span className={styles.groundingProgress}>
                        第 {groundingStep + 1} / {GROUNDING_54321_STEPS.length} 步
                      </span>
                      <button
                        type="button"
                        className={styles.groundingNextBtn}
                        onClick={() => {
                          if (groundingStep >= GROUNDING_54321_STEPS.length - 1) {
                            setGroundingDone(true);
                          } else {
                            setGroundingStep((step) => step + 1);
                          }
                        }}
                      >
                        {groundingStep >= GROUNDING_54321_STEPS.length - 1 ? "完成本轮 ✓" : `下一步 (${groundingStep + 1}/5)`}
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : calmTab === "thought" ? (
              <div className={styles.thoughtCard} role="region" aria-label="CBT 三栏思维记录">
                <input
                  type="text"
                  value={thoughtFact}
                  onChange={(e) => setThoughtFact(e.target.value)}
                  placeholder="1. 客观发生了什么？（只写事实）"
                  aria-label="客观事实"
                />
                <input
                  type="text"
                  value={thoughtAuto}
                  onChange={(e) => setThoughtAuto(e.target.value)}
                  placeholder="2. 脑海立刻蹦出的担忧/自动想法"
                  aria-label="自动想法"
                />
                <input
                  type="text"
                  value={thoughtReframe}
                  onChange={(e) => setThoughtReframe(e.target.value)}
                  placeholder="3. 如果安慰好朋友，你会怎么看？（选填）"
                  aria-label="替代视角"
                />
                <button
                  type="button"
                  className={styles.thoughtApplyBtn}
                  disabled={!thoughtFact.trim() && !thoughtAuto.trim()}
                  onClick={() => {
                    saveThoughtRecord({ fact: thoughtFact, autoThought: thoughtAuto, reframe: thoughtReframe });
                    const promptText = buildThoughtRecordPrompt({
                      fact: thoughtFact,
                      autoThought: thoughtAuto,
                      reframe: thoughtReframe,
                    });
                    runtime.thread.composer.setText(promptText);
                    setComposerDraft(promptText);
                    setThoughtFact("");
                    setThoughtAuto("");
                    setThoughtReframe("");
                    setCalmToolsOpen(false);
                    setSanctuaryNotice("已保存至思维记录本并填入下方输入框");
                  }}
                >
                  保存并带入拆解 ↑
                </button>
                <span className={styles.thoughtMeta}>
                  {thoughtRecordCount > 0
                    ? `已保存 ${thoughtRecordCount} 条记录（可在顶栏「今日心境」随时回看）`
                    : "仅保存在本机浏览器，不上传云端"}
                </span>
              </div>
            ) : (
              <div className={styles.soundscapeCard} role="group" aria-label="减压声景选择">
                <div className={styles.soundscapeGrid}>
                  {SOUNDSCAPE_PRESETS.map((preset) => {
                    const isPlaying = activeSound === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={isPlaying ? styles.soundBtnActive : styles.soundBtn}
                        aria-pressed={isPlaying}
                        onClick={() => toggleSoundscape(preset.id)}
                      >
                        <strong>{preset.label}</strong>
                        <small>{preset.subtitle}</small>
                      </button>
                    );
                  })}
                </div>
                <div className={styles.soundscapeFoot}>
                  <span>{activeSound ? "正在伴奏 · 收起后持续播放" : "本地合成，离线可用"}</span>
                  {activeSound ? (
                    <button type="button" className={styles.soundStopBtn} onClick={stopSoundscape}>
                      静音停止
                    </button>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        ) : null}

        {sanctuaryNotice ? (
          <p className={styles.sanctuaryNotice} role="status">{sanctuaryNotice}</p>
        ) : null}

        {arrivedFromAssessment ? (
          <a
            className={styles.moodForwardCta}
            href={shengtianHandoffUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>呼吸稳住后 · 带着平稳状态去胜天半子理清现实抉择 →</span>
          </a>
        ) : null}

        <div className={styles.crisisBar} role="note" aria-label="非医疗边界与心理援助热线">
          <button
            type="button"
            className={styles.crisisToggle}
            aria-expanded={crisisGuideOpen}
            onClick={() => setCrisisGuideOpen((open) => !open)}
          >
            <span className={styles.crisisSummary}>
              <span className={styles.crisisLabel}>AI 情绪陪伴非医疗诊断</span>
              <span className={styles.crisisHotlines}>
                24h 援助 <strong>{CRISIS_HOTLINES[0].number}</strong> / <strong>{CRISIS_HOTLINES[1].number}</strong>
              </span>
            </span>
            <span className={styles.crisisMore}>{crisisGuideOpen ? "收起" : "求助指引"}</span>
          </button>
          {crisisGuideOpen ? (
            <div className={styles.crisisDrawer}>
              {CRISIS_HOTLINES.map((hotline) => (
                <div key={hotline.number} className={styles.crisisItem}>
                  <strong>{hotline.name} {hotline.number}</strong>
                  <span>{hotline.note}</span>
                </div>
              ))}
              <a
                className={styles.crisisAssessLink}
                href={assessmentHandoffUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {currentMoodOption ? `科学量表：${currentMoodOption.recommendedAssessmentLabel} ↗` : "科学情绪自评（PHQ-9 / GAD-7）↗"}
              </a>
            </div>
          ) : null}
        </div>
      </section>
    ) : null}
    {conversationMode !== "counseling" && showShengtianTopicBanner && props.trinityContext?.topic ? (
      <div className={styles.trinityTopicBanner} role="region" aria-label="来自胜天半子的现实抉择议题">
        <div className={styles.trinityTopicBody}>
          <small>已承接胜天半子抉择议题</small>
          <strong>「{props.trinityContext.topic}」</strong>
        </div>
        <div className={styles.trinityTopicActions}>
          <button
            type="button"
            className={styles.trinityTopicFill}
            onClick={() => {
              const seeded = props.trinityContext?.topic ?? "";
              if (!seeded) return;
              runtime.thread.composer.setText(seeded);
              setComposerDraft(seeded);
            }}
          >
            带入提问
          </button>
          {props.onDismissTrinityContext ? (
            <button
              type="button"
              className={styles.trinityReceptionClose}
              aria-label="关闭胜天半子议题提示"
              onClick={props.onDismissTrinityContext}
            >
              ×
            </button>
          ) : null}
        </div>
      </div>
    ) : null}
    {traceSteps.length > 0 ? (
      <section className={styles.toolCards} aria-label="Agent 推演轨迹">
        <button
          type="button"
          className={styles.traceHeader}
          aria-expanded={traceOpen}
          onClick={() => setTraceOpen((open) => !open)}
        >
          <span className={styles.traceHeaderMain}>
            <span
              className={
                traceRunningStep
                  ? styles.traceDotRunning
                  : traceHasError
                    ? styles.traceDotError
                    : styles.traceDotDone
              }
              aria-hidden="true"
            />
            <strong>Agent 推演轨迹 · {traceSteps.length} 步</strong>
            <span className={styles.traceHeaderHint}>
              {traceRunningStep
                ? `正在执行：${traceRunningStep.label}`
                : traceSteps.at(-1)?.label ?? "已完成"}
            </span>
          </span>
          <span className={styles.traceChevron}>{traceOpen ? "收起 ▴" : "展开 ▾"}</span>
        </button>
        {traceOpen ? (
          <div className={styles.traceList}>
            {traceSteps.map((step) => (
              <div className={styles.toolCard} key={step.key} data-status={step.status}>
                <div className={styles.toolCardHead}>
                  <strong>{step.label}</strong>
                  <span
                    className={
                      step.status === "running"
                        ? styles.traceBadgeRunning
                        : step.status === "error"
                          ? styles.traceBadgeError
                          : styles.traceBadgeSuccess
                    }
                  >
                    {step.status === "running" ? "推演中" : step.status === "error" ? "已降级" : "已完成"}
                  </span>
                </div>
                <span className={styles.toolCardSummary}>{step.summary}</span>
                {step.chartUpdate?.calibration ? (
                  <>
                    <small>
                      候选时辰：{step.chartUpdate.calibration.candidates.map((candidate) => candidate.time).join("、")}。
                      {step.chartUpdate.calibration.evidence ? `已确认：${step.chartUpdate.calibration.evidence}。` : ""}
                      {step.chartUpdate.calibration.instruction}
                    </small>
                    <div className={styles.toolCardActions}>
                      {step.chartUpdate.calibration.candidates.map((candidate) => (
                        <button
                          type="button"
                          key={candidate.time}
                          onClick={() =>
                            step.chartUpdate &&
                            props.onChartContextUpdate?.({
                              ...step.chartUpdate,
                              profile: candidate.profile,
                              structuredText: candidate.structuredText,
                              jsonPayload: candidate.jsonPayload,
                            })
                          }
                        >
                          应用 {candidate.time}
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}
                {step.chartUpdate ? (
                  <div className={styles.toolCardActions}>
                    <button type="button" onClick={() => step.chartUpdate && props.onChartContextUpdate?.(step.chartUpdate)}>
                      应用到当前盘面
                    </button>
                    <button type="button" onClick={() => props.agentStreamConfig?.onRestoreChartContext?.()}>
                      恢复上一盘面
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </section>
    ) : null}
    <ThreadPrimitive.Viewport
      ref={viewportRef}
      autoScroll={props.agentConversation.length > 0 || Boolean(props.agentLoading) || Boolean(toolStatus)}
      className={`${styles.viewport}${conversationMode === "counseling" && calmToolsOpen ? ` ${styles.viewportCalmFocus}` : ""}`}
      data-agent-conversation="viewport"
    >
      <ThreadPrimitive.If empty>
        {!(conversationMode === "counseling" && calmToolsOpen) ? (
          <div className={styles.welcome}>
            <span>{modeDisplay.heading}</span>
            <p className={styles.welcomeSubtitle}>{modeDisplay.subtitle}</p>
            <div>
              {modeDisplay.prompts.map((prompt) => (
                <button
                  type="button"
                  key={prompt.label}
                  onClick={() => {
                    const hasBlankTemplate = prompt.question.includes("____");
                    const canInstantSend =
                      !hasBlankTemplate &&
                      Boolean(props.structuredText) &&
                      (Boolean(props.agentStreamConfig) || canUseGuestCbtTrial);
                    runtime.thread.composer.setText(prompt.question);
                    setComposerDraft(prompt.question);
                    if (canInstantSend) {
                      runtime.thread.composer.send();
                    }
                  }}
                >
                  <span className={styles.promptTop}>
                    <span className={styles.promptTitle}>{prompt.label}</span>
                    <b aria-hidden="true">↗</b>
                  </span>
                  {prompt.hint ? <small className={styles.promptHint}>{prompt.hint}</small> : null}
                </button>
              ))}
            </div>
            {conversationMode !== "counseling" ? (
              <section className={styles.desktopValueCard} aria-label="盘面速览与免费静心体验">
                <div className={styles.desktopValueHead}>
                  <strong>当前盘面速览</strong>
                  <span className={styles.agentEngineBadge}>
                    <i aria-hidden="true" />
                    {props.chartSummary ? "6 工具引擎 · 实时同步" : "6 工具引擎 · 就绪"}
                  </span>
                </div>
                {props.chartSummary ? (
                  <p className={styles.desktopValueSummary}>{props.chartSummary}</p>
                ) : null}
                <div className={styles.desktopValueCtaRow}>
                  <span>
                    {isUnauthenticated && !guestCbtTrialUsed
                      ? "免登录共享 1 轮 AI 解盘或 CBT 降噪体验"
                      : "情绪紧绷或拿不定主意？先做 19 秒呼吸稳态"}
                  </span>
                  <button
                    type="button"
                    className={styles.desktopValueCtaBtn}
                    onClick={() => {
                      setLocalConversationMode("counseling");
                      props.onConversationModeChange?.("counseling");
                      setCalmToolsOpen(true);
                      setCalmTab("breathing");
                    }}
                  >
                    {isUnauthenticated && !guestCbtTrialUsed ? "免费体验 CBT →" : "进入 CBT 静室 →"}
                  </button>
                </div>
              </section>
            ) : null}
          </div>
        ) : null}
      </ThreadPrimitive.If>
      <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
      <ThreadPrimitive.If running><p className={styles.generating} role="status">● 正在生成回答…</p></ThreadPrimitive.If>
      {toolStatus ? <p className={styles.toolStatus} role="status">◇ {toolStatus}</p> : null}
      {!props.agentLoading && props.agentConversation.length > 0 && props.agentConversation.at(-1)?.role === "assistant" ? (() => {
        const lastReply = props.agentConversation.at(-1)?.content ?? "";
        const mentionedPalaces = props.mode === "qimen" && props.onSelectPalace
          ? extractMentionedPalaces(lastReply)
          : [];
        const guided = buildGuidedFollowUps(props.mode, conversationMode);
        const followUps = (
          conversationMode === "counseling"
            ? guided
            : [...guided, ...props.agentFollowUps].filter((q, idx, arr) => arr.indexOf(q) === idx)
        ).slice(0, 2);
        return (
          <div className={styles.postReplyRail} aria-label="延伸交互与宫位定位">
            {mentionedPalaces.length > 0 ? (
              <div className={styles.palaceJumpStrip}>
                <span className={styles.palaceJumpLabel}>提及宫位</span>
                {mentionedPalaces.map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    aria-pressed={props.selectedPalace === pos}
                    className={`${styles.palaceJumpChip}${props.selectedPalace === pos ? ` ${styles.palaceJumpChipActive}` : ""}`}
                    onClick={() => props.onSelectPalace?.(pos)}
                  >
                    {pos}宫·{PALACE_TRIGRAM_MAP[pos]}
                  </button>
                ))}
              </div>
            ) : null}
            {followUps.length > 0 ? (
              <div className={styles.followUpStrip}>
                {followUps.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className={styles.followUpChip}
                    onClick={() => {
                      runtime.thread.composer.setText(q);
                      setComposerDraft(q);
                      const canInstantFollowUp =
                        Boolean(props.structuredText) &&
                        (Boolean(props.agentStreamConfig) || canUseGuestCbtTrial);
                      if (canInstantFollowUp) {
                        runtime.thread.composer.send();
                      }
                    }}
                  >
                    <span>{q}</span>
                    <em aria-hidden="true">↗</em>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        );
      })() : null}
    </ThreadPrimitive.Viewport>
    {acuteCrisisDetected ? (
      <div className={styles.crisisAlert} role="alert" aria-label="即时心理危机援助提示">
        <strong>如果你此刻非常难受，你不必独自扛过这一刻</strong>
        <p>
          AI 仅能提供日常陪伴，无法替代专业紧急救助。请立刻联系免费 24 小时心理援助：
          <a href={`tel:${CRISIS_HOTLINES[0].number}`}>全国心理援助热线 {CRISIS_HOTLINES[0].number}</a>
          {" · "}
          <a href={`tel:${CRISIS_HOTLINES[1].number}`}>希望24热线 {CRISIS_HOTLINES[1].number}</a>
          ，或联系身边信任的人及 120 / 110。
        </p>
      </div>
    ) : null}
    {isUnauthenticated ? (
      <div
        className={`${styles.loginPrompt}${canUseGuestCbtTrial ? ` ${styles.loginPromptGuestTrial}` : ""}`}
        role="region"
        aria-label="AI 登录提示"
      >
        <span>
          {canUseGuestCbtTrial
            ? conversationMode === "counseling"
              ? "免登录可免费体验 1 轮 CBT 情绪降噪引导"
              : "免登录可免费体验 1 轮 AI 深度解盘"
            : guestCbtTrialUsed && (conversationMode === "counseling" || conversationMode === "free")
              ? conversationMode === "counseling"
                ? "免费 1 轮 CBT 引导已体验 · 登录后继续深度对话"
                : "免费 1 轮 AI 解盘已体验 · 登录后继续多轮推演"
              : "登录后开启 AI 解读"}
        </span>
        {props.onLogin ? (
          <button type="button" className={styles.loginPromptButton} onClick={props.onLogin}>
            {canUseGuestCbtTrial ? "登录保存" : "登录"}
          </button>
        ) : null}
      </div>
    ) : null}
    {props.agentError ? (
      <div className={styles.error} role="status">
        <span>{props.agentError}</span>
        {isUnauthenticated && props.onLogin ? (
          <button type="button" className={styles.errorLoginButton} onClick={props.onLogin}>
            登录
          </button>
        ) : null}
      </div>
    ) : null}
    <ComposerPrimitive.Root className={styles.composer}>
      <ComposerPrimitive.Input
        className={styles.input}
        aria-label="发送给 Agent 的问题"
        placeholder={modeDisplay.placeholder}
        maxLength={2000}
        onChange={(event) => setComposerDraft(event.currentTarget.value)}
      />
      <div className={styles.composerFoot}><small title="Shift + Enter 换行">Enter 发送</small><ThreadPrimitive.If running={false}><ComposerPrimitive.Send disabled={!props.structuredText} className={styles.send}>{canUseGuestCbtTrial ? (conversationMode === "counseling" ? "免费体验 CBT ↑" : "免费体验 AI 解盘 ↑") : "提交分析 ↑"}</ComposerPrimitive.Send></ThreadPrimitive.If><ThreadPrimitive.If running><ComposerPrimitive.Cancel className={styles.send}>停止 ■</ComposerPrimitive.Cancel></ThreadPrimitive.If></div>
    </ComposerPrimitive.Root>
    {showHandoffBar ? (
      <div className={styles.handoffBar} aria-label="奇点序列三位一体联动">
        {showHandoffAssessment ? (
          <a className={styles.handoffLinkSecondary} href={assessmentHandoffUrl} target="_blank" rel="noopener noreferrer">
            {conversationMode === "counseling"
              ? "3 分钟量化此刻负荷 (WHO-5 / GAD-7) →"
              : props.birthDate
                ? "用当前八字盲测 MBTI 命中率 →"
                : "八字盲测 MBTI 命中率 →"}
          </a>
        ) : null}
        {showHandoffShengtian ? (
          <a className={styles.handoffLink} href={shengtianHandoffUrl} target="_blank" rel="noopener noreferrer">
            带此盘局去胜天半子推演现实抉择 →
          </a>
        ) : null}
      </div>
    ) : null}
    <p className={styles.footnote}>
      {conversationMode === "counseling"
        ? "AI 情绪陪伴仅供自我觉察，不替代执业心理咨询或医疗诊断"
        : "术数解读供参考，请结合现实判断"}
    </p>
  </ThreadPrimitive.Root></AssistantRuntimeProvider>;
}
