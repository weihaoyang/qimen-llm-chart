"use client";
import { useEffect, useRef, useState } from "react";
import { AssistantRuntimeProvider, useLocalRuntime, ThreadPrimitive, MessagePrimitive, ComposerPrimitive, ActionBarPrimitive, ErrorPrimitive, type AssistantRuntime, type ChatModelAdapter, type TextMessagePartProps } from "@assistant-ui/react";
import { AgentMarkdown } from "./agent-markdown";
import type { InspectorPanelProps } from "./inspector-panel";
import type { AgentConversationMessage, AgentConversationMode, AgentStreamEvent, AgentToolEvent } from "@/lib/agent/chat";
import { buildAssessmentHandoffUrl, buildShengtianHandoffUrl } from "@/lib/handoff/cross-product";
import {
  BREATHING_PHASES,
  CRISIS_HOTLINES,
  GROUNDING_54321_STEPS,
  MOOD_OPTIONS,
  buildThoughtRecordPrompt,
  formatLocalDateKey,
  loadMoodHistory,
  saveMoodEntry,
  saveThoughtRecord,
  type MoodLevel,
} from "@/lib/wellbeing/daily-pulse";
import styles from "./agent-conversation.module.css";


function TextPart({ text }: TextMessagePartProps) { return <AgentMarkdown content={text} />; }
function UserMessage() { return <MessagePrimitive.Root className={styles.user}><small>你 / QUESTION</small><MessagePrimitive.Parts components={{Text:TextPart}} /></MessagePrimitive.Root>; }
function AssistantMessage() { return <MessagePrimitive.Root className={styles.answer}><small>知几 / ASSISTANT</small><MessagePrimitive.Parts components={{Text:TextPart}} /><MessagePrimitive.Error><ErrorPrimitive.Root className={styles.error}><ErrorPrimitive.Message /></ErrorPrimitive.Root></MessagePrimitive.Error><ActionBarPrimitive.Root className={styles.messageActions}><ActionBarPrimitive.Copy>复制</ActionBarPrimitive.Copy><ActionBarPrimitive.Reload>重新生成 ↻</ActionBarPrimitive.Reload></ActionBarPrimitive.Root></MessagePrimitive.Root>; }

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
  useEffect(() => { latest.current=props; },[props]);
  const storageKey = `qmdj-agent-history:${props.mode}`;
  const activeSessionId = useRef<string | null>(null);
  const [activeSessionIdState, setActiveSessionIdState] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [savedSessions, setSavedSessions] = useState<Array<{ id: string; title: string; messages: AgentConversationMessage[]; updatedAt: number; status?: "active" | "decided" | "archived" }>>(() => {
    if (typeof window === "undefined") return [];
    try { const value = JSON.parse(localStorage.getItem(storageKey) || "[]"); return Array.isArray(value) ? value.slice(0, 20) : []; } catch { return []; }
  });
  const [localConversationMode, setLocalConversationMode] = useState<AgentConversationMode>(props.conversationMode ?? "free");
  const conversationMode: AgentConversationMode =
    props.onConversationModeChange && props.conversationMode
      ? props.conversationMode
      : localConversationMode;
  const conversationModeRef = useRef(conversationMode);
  useEffect(() => { conversationModeRef.current = conversationMode; }, [conversationMode]);
  const [selectedMood, setSelectedMood] = useState<MoodLevel | null>(() => {
    if (typeof window === "undefined") return null;
    const today = formatLocalDateKey(new Date());
    const found = loadMoodHistory().find((entry) => entry.dateKey === today);
    return found?.mood ?? null;
  });
  const [breathingActive, setBreathingActive] = useState(false);
  const [breathingTick, setBreathingTick] = useState(0);
  const [groundingStep, setGroundingStep] = useState<number | null>(null);
  const [thoughtOpen, setThoughtOpen] = useState(false);
  const [thoughtFact, setThoughtFact] = useState("");
  const [thoughtAuto, setThoughtAuto] = useState("");
  const [thoughtReframe, setThoughtReframe] = useState("");
  useEffect(() => {
    if (!breathingActive) return;
    const timer = window.setInterval(() => {
      setBreathingTick((tick) => tick + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [breathingActive]);
  const breathingTotalSeconds = BREATHING_PHASES.reduce((sum, phase) => sum + phase.seconds, 0);
  const breathingCyclePos = breathingTick % breathingTotalSeconds;
  const breathingState = (() => {
    let acc = 0;
    for (const phase of BREATHING_PHASES) {
      if (breathingCyclePos < acc + phase.seconds) {
        return {
          phase,
          remaining: acc + phase.seconds - breathingCyclePos,
          round: Math.floor(breathingTick / breathingTotalSeconds) + 1,
        };
      }
      acc += phase.seconds;
    }
    return { phase: BREATHING_PHASES[0], remaining: BREATHING_PHASES[0].seconds, round: 1 };
  })();
  const currentMoodOption = selectedMood ? MOOD_OPTIONS.find((item) => item.id === selectedMood) ?? null : null;
  const handleSelectMood = (mood: MoodLevel) => {
    setSelectedMood(mood);
    saveMoodEntry({ dateKey: formatLocalDateKey(new Date()), mood });
  };
  const [toolStatus, setToolStatus] = useState("");
  const [toolEvents, setToolEvents] = useState<AgentToolEvent[]>(() => [...(props.toolEvents ?? [])]);
  const cloudLoaded = useRef(false);
  useEffect(() => {
    if (props.platformStatus !== "authenticated" || !props.agentStreamConfig || cloudLoaded.current) return;
    cloudLoaded.current = true;
    void (async () => {
      try {
        const headers = await props.agentStreamConfig?.requestHeaders();
        const response = await fetch("/api/agent/cases", { headers });
        if (!response.ok) return;
        const result = await response.json() as { cases?: Array<{ id: string; title: string; updatedAt: string; status?: "active" | "decided" | "archived" }> };
        const cases = result.cases ?? [];
        const cloud = await Promise.all(cases.slice(0, 20).map(async (item) => {
          const turnsResponse = await fetch(`/api/agent/cases/${item.id}/turns`, { headers });
          if (!turnsResponse.ok) return null;
          const turnsResult = await turnsResponse.json() as { turns?: Array<{ role: "user" | "assistant"; content: string }> };
          const messages = (turnsResult.turns ?? []).map(({ role, content }) => ({ role, content }));
          return messages.length ? { id: item.id, title: item.title, messages, updatedAt: new Date(item.updatedAt).getTime(), status: item.status } : null;
        }));
        setSavedSessions((current) => {
          const merged = [...cloud.filter(Boolean) as Array<{ id: string; title: string; messages: AgentConversationMessage[]; updatedAt: number; status?: "active" | "decided" | "archived" }>, ...current].filter((item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index).slice(0, 20);
          localStorage.setItem(storageKey, JSON.stringify(merged));
          return merged;
        });
      } catch { /* local sessions remain available when cloud recovery fails */ }
    })();
  }, [props.platformStatus, props.agentStreamConfig, storageKey]);
  const updateCloudCase = async (id: string, input: { title?: string; status?: "active" | "decided" | "archived" }) => {
    const config = latest.current.agentStreamConfig;
    if (latest.current.platformStatus !== "authenticated" || !config) return;
    const caseKey = `${storageKey}:case:${id}`;
    const caseId = localStorage.getItem(caseKey) ?? id;
    try {
      const response = await fetch(`/api/agent/cases/${caseId}`, { method: "PATCH", headers: { ...(await config.requestHeaders()), "Content-Type": "application/json" }, body: JSON.stringify(input) });
      if (!response.ok) throw new Error("case update failed");
    } catch { /* local state remains usable when the session expires */ }
  };
  const renameSession = (session: { id: string; title: string }) => {
    const title = window.prompt("会话名称", session.title)?.trim();
    if (!title || title === session.title) return;
    setSavedSessions((items) => { const next = items.map((item) => item.id === session.id ? { ...item, title } : item); localStorage.setItem(storageKey, JSON.stringify(next)); return next; });
    void updateCloudCase(session.id, { title });
  };
  const archiveSession = (session: { id: string }) => {
    setSavedSessions((items) => { const next = items.map((item) => item.id === session.id ? { ...item, status: "archived" as const } : item); localStorage.setItem(storageKey, JSON.stringify(next)); return next; });
    void updateCloudCase(session.id, { status: "archived" });
  };
  const deleteSession = async (session: { id: string }) => {
    setSavedSessions((items) => { const next = items.filter((item) => item.id !== session.id); localStorage.setItem(storageKey, JSON.stringify(next)); return next; });
    try {
      const config = latest.current.agentStreamConfig;
      const caseId = localStorage.getItem(`${storageKey}:case:${session.id}`) ?? session.id;
      if (latest.current.platformStatus === "authenticated" && config) await fetch(`/api/agent/cases/${caseId}`, { method: "DELETE", headers: await config.requestHeaders() });
    } catch { /* local deletion still applies */ }
  };
  const saveSession = async (messages: AgentConversationMessage[]) => {
    if (!messages.length) return;
    const title = messages.find((m) => m.role === "user")?.content.slice(0, 32) || "新会话";
    const key = messages.find((m) => m.role === "user")?.content ?? "";
    const sessionId = activeSessionId.current ?? crypto.randomUUID();
    activeSessionId.current = sessionId;
    setActiveSessionIdState(sessionId);
    const next = [{ id: sessionId, title, messages, updatedAt: Date.now(), status: "active" as const }, ...savedSessions.filter((session) => session.id !== sessionId)].slice(0, 20);
    setSavedSessions(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* optional */ }
    const config = latest.current.agentStreamConfig;
    if (latest.current.platformStatus !== "authenticated" || !config) return;
    try {
      const headers = { ...(await config.requestHeaders()), "Content-Type": "application/json" };
      const caseKey = `${storageKey}:case:${next[0].id}`;
      let caseId = localStorage.getItem(caseKey);
      if (!caseId) {
        const response = await fetch("/api/agent/cases", { method: "POST", headers, body: JSON.stringify({ title: title || "盘面会话", question: key || "盘面分析会话" }) });
        if (!response.ok) return;
        const result = await response.json();
        caseId = result.case?.id;
        if (!caseId) return;
        localStorage.setItem(caseKey, caseId);
      }
      const cursorKey = `${caseKey}:turns`;
      const cursor = Number(localStorage.getItem(cursorKey) || "0");
      for (const message of messages.slice(cursor)) {
        const response = await fetch(`/api/agent/cases/${caseId}/turns`, { method: "POST", headers, body: JSON.stringify({ role: message.role, content: message.content, phase: "issue" }) });
        if (!response.ok) break;
        localStorage.setItem(cursorKey, String(Number(localStorage.getItem(cursorKey) || "0") + 1));
      }
      const evidenceResponse = await fetch(`/api/agent/cases/${caseId}/evidence`, { method: "POST", headers, body: JSON.stringify({ mode: latest.current.mode, sourceText: latest.current.structuredText, structuredJson: JSON.parse(latest.current.jsonPayload || "{}") }) });
      if (!evidenceResponse.ok) throw new Error("evidence sync failed");
    } catch { /* local history remains available if the platform session expires */ }
  };
  const [adapter] = useState<ChatModelAdapter>(() => ({
    async *run({messages,abortSignal}) {
      const current=latest.current;
      const config=current.agentStreamConfig;
      const history=messages.filter(m=>m.role==="user"||m.role==="assistant").map(m=>({role:m.role as "user"|"assistant",content:m.content.filter(p=>p.type==="text").map(p=>p.text).join("")})).filter(m=>m.content);
      const question=history.at(-1)?.content ?? "";
      if(!config) { current.onAgentQuestionChange(question); current.onAgentAnalyze(question); return; }
      config.onStart();
      let text="";
      try {
        const response=await fetch("/api/agent",{method:"POST",signal:abortSignal,headers:{...(await config.requestHeaders()),"Content-Type":"application/json","X-Agent-Stream":"1"},body:JSON.stringify({...config.requestBody,conversationMode:conversationModeRef.current,question,history:history.slice(0,-1).slice(-16).map(m=>({...m,content:m.content.slice(-4000)}))})});
        if(!response.ok) {const body=await response.json().catch(()=>({}));throw new Error(body.error || "对话请求失败，请重试。");}
        if(!response.body) throw new Error("未收到回答流。");
        const reader=response.body.getReader(); const decoder=new TextDecoder(); let pending="";
        try {
          while(true) {
            const chunk=await reader.read();
            if(chunk.done) break;
            pending += decoder.decode(chunk.value,{stream:true});
            const lines=pending.split("\n"); pending=lines.pop() ?? "";
            for(const line of lines) {
              if(!line.trim()) continue;
              const event=JSON.parse(line) as AgentStreamEvent;
              if (event.type === "tool_start" || event.type === "tool_result" || event.type === "chart_update") {
                setToolEvents((current) => [...current, event].slice(-8));
                config.onToolEvent?.(event);
                current.onToolEvent?.(event);
              }
              if(event.type === "text_delta") { text += event.text; yield {content:[{type:"text",text}]}; }
              if(event.type === "tool_start") setToolStatus(`正在调用 ${event.toolName}…`);
              if(event.type === "tool_result") setToolStatus(event.status === "error" ? `工具失败：${event.summary}` : event.summary);
              if(event.type === "chart_update") { setToolStatus(event.summary); config.onChartContextUpdate?.(event); }
              if(event.type === "message_done") setToolStatus("");
              if(event.type === "error") throw new Error(event.message);
            }
          }
          pending += decoder.decode();
          if(pending.trim()) {
            const event=JSON.parse(pending) as AgentStreamEvent;
            if(event.type === "text_delta") { text += event.text; yield {content:[{type:"text",text}]}; }
          }
        } finally { reader.releaseLock(); }
        if(abortSignal.aborted) return;
        if(!text.trim()) throw new Error("未收到有效回答，请重试。");
        yield {content:[{type:"text",text}]};
        const completed = [...history,{role:"assistant",content:text}] as AgentConversationMessage[];
        config.onFinish(completed);
        void saveSession(completed);
      } catch(error) {
        config.onError(abortSignal.aborted ? "已停止生成，可以继续追问或重新生成。" : error instanceof Error ? error.message : "对话中断");
        if(!abortSignal.aborted) throw error;
      } finally { if(abortSignal.aborted) { config.onFinish(text ? [...history,{role:"assistant",content:text}] : history,false); config.onError("已停止生成，可以继续追问或重新生成。"); } }
    }
  }));
  const runtime=useLocalRuntime(adapter,{initialMessages:props.agentConversation.map(m=>({role:m.role,content:m.content}))});
  const starterPrompts = [
    ...props.agentAngles.map((angle) => ({ label: angle.label, question: angle.question })),
    ...(props.mode === "bazi" ? [{
      label: "开始校时",
      question: "我不确定自己的出生时辰，请通过前事和稳定性格帮我校时。我的公历生日、性别和时区是：____。候选时辰是：____、____。请先建立候选盘，再每次只问我一个能区分候选的核验问题。",
    }] : []),
  ].filter((prompt, index, list) => list.findIndex((candidate) => candidate.question === prompt.question) === index).slice(0, 4);
  const modeDisplay = {
    free: {
      heading: "从当前盘面发问",
      placeholder: "输入想问的事，或点上方切入点直接带入…",
      prompts: starterPrompts,
    },
    interview: {
      heading: "人生访谈 · 分轮结构追问",
      placeholder: "描述你正在面对的阶段问题，我将结合盘面逐轮追问…",
      prompts: [
        { label: "开始 3 轮结构访谈", question: "请以人生访谈方式，结合当前盘面分 3 轮向我提问，每次只问 1 个最关键的现实核验问题，帮我梳理当前阶段的主线与边界。" },
        { label: "复盘近三年转折", question: "请结合当前盘面，先提出 1 个用于复盘我近三年关键转折的核验问题，再根据我的回答逐步展开。" },
        { label: "梳理今年发力方向", question: "请围绕我今年的工作与生活选择展开结构化访谈，每次只问 1 个核心约束问题。" },
        { label: "风险盲区与止损线", question: "请结合当前盘面，先问我 1 个最容易被忽略的现实盲区问题，帮我明确今年的底线与止损边界。" },
      ],
    },
    calibration: {
      heading: "出生校时 · 反推精确时辰",
      placeholder: "输入候选时辰与 2–3 个真实人生节点，开始逐项校时…",
      prompts: [
        { label: "相邻两时辰对比校时", question: "我不确定自己的出生时辰，请帮我对比相邻两个候选时辰的盘面差异，并先问我 1 个最能区分两者的现实前事问题。" },
        { label: "用关键年份反推时辰", question: "我想通过近几年发生的重要节点（升学、换工作、情感或迁移年份）来校对出生时辰，请先告诉我需要补充哪几类信息。" },
        { label: "核对性格与处事节奏", question: "请列出当前盘面与相邻时辰在性格、处事节奏上的核心差异，逐条让我勾选核验。" },
        { label: "真太阳时与跨日核查", question: "请帮我核查出生地经度换算真太阳时及晚子时/早子时交界是否会导致换柱，并先向我确认出生城市与分钟。" },
      ],
    },
    recalculate: {
      heading: "对话排盘 · 自然语言改盘",
      placeholder: "例如：改成 1995年8月15日 14:30 女 上海 重新排盘…",
      prompts: [
        { label: "换时间重新起盘", question: "请帮我用新的公历时间重新排盘：____年____月____日 ____:____，性别：____，出生地：____。" },
        { label: "补录出生地算上升", question: "请帮我补录出生地（城市：____）并重新计算上升点与宫位。" },
        { label: "按农历日期排盘", question: "请帮我按农历 ____年____月____日 ____时（性别：____）换算并重新排盘。" },
        { label: "双人合盘对比起盘", question: "请帮我加入另一方的公历出生时间 ____年____月____日 ____:____（性别：____），对比双方盘面互动结构。" },
      ],
    },
    counseling: {
      heading: "AI 心理倾诉 · CBT 情绪疏导室",
      placeholder: currentMoodOption
        ? `此刻偏「${currentMoodOption.label}」——说说让你心里发沉或放不下的事…`
        : "说说让你心里发沉、焦虑或纠结的事，这里只倾听不评判…",
      prompts: [
        {
          label: "情绪命名与接纳",
          question: `${currentMoodOption ? `我今天的状态偏向「${currentMoodOption.label}」。` : ""}最近心里很乱，请先陪我把此刻的情绪和触发事件拆清楚，不急着给大道理。`,
        },
        {
          label: "拆解灾难化想法",
          question: "我脑海里一直在循环最坏的结果，停不下来。请用 CBT 的方式帮我区分「客观事实」和「自动化灾难假设」。",
        },
        {
          label: "关系焦虑与边界",
          question: "我在一段重要关系里总是反复内耗、害怕被冷落又不好意思提需求，请帮我理清感受与健康边界。",
        },
        {
          label: "今晚 10 分钟减压",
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
  const latestAssistantContent =
    props.agentResult ||
    [...props.agentConversation].reverse().find((message) => message.role === "assistant")?.content ||
    "";
  const isUnauthenticated =
    props.platformStatus === "unauthenticated" || props.platformStatus === "error";
  const shengtianHandoffUrl = buildShengtianHandoffUrl({
    mode: props.mode,
    topic: props.agentQuestion || props.defaultAgentQuestion,
    chart: props.structuredText.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 3).join(" · "),
    aiSummary: latestAssistantContent,
    seed: [
      props.agentQuestion ? `问题：${props.agentQuestion}` : "",
      props.structuredText ? `盘面摘要：\n${props.structuredText.slice(0, 600)}` : "",
      latestAssistantContent ? `知几参考：\n${latestAssistantContent.slice(0, 600)}` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
  });

  const assessmentHandoffUrl = buildAssessmentHandoffUrl({
    mode: props.mode,
    focus: conversationMode === "counseling" ? "mood" : props.mode === "bazi" ? "bazi" : "personality",
    assessmentId: conversationMode === "counseling" ? currentMoodOption?.recommendedAssessmentId ?? "gad-7" : undefined,
    topic: props.agentQuestion && props.agentQuestion !== props.defaultAgentQuestion ? props.agentQuestion : undefined,
    summary: props.structuredText.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 2).join(" · "),
  });

  return <AssistantRuntimeProvider runtime={runtime}><ThreadPrimitive.Root className={styles.root} data-agent-conversation="root">
    <header className={styles.head}>
      <div><h3>{props.agentTitle ?? "盘面解读"}</h3></div>
      <div className={styles.headActions}>
        {props.onShareCard ? (
          <button type="button" onClick={props.onShareCard} title="生成 3:4 漆墨宣纸风高清盘面分享卡片（PNG）">分享图</button>
        ) : null}
        <button type="button" onClick={() => setHistoryOpen((value) => !value)} aria-expanded={historyOpen}>历史</button>
        {props.platformStatus === "checking" ? (
          <span className={styles.quotaBadge}>读取中…</span>
        ) : !isUnauthenticated ? (
          <span className={styles.quotaBadge}>
            {props.agentUsageAvailable > 0 ? `余 ${props.agentUsageAvailable} 轮` : "购买额度"}
          </span>
        ) : null}
      </div>
    </header>
    {historyOpen ? <aside className={styles.history}><div className={styles.historyHead}><strong>历史会话</strong><button type="button" onClick={() => { activeSessionId.current = null; setActiveSessionIdState(null); runtime.thread.reset([]); setHistoryOpen(false); }}>新建</button></div>{savedSessions.length ? savedSessions.map((session) => <div className={`${styles.historyRow} ${activeSessionIdState === session.id ? styles.historyCurrent : ""}`} key={session.id}><button type="button" className={styles.historyItem} onClick={() => { activeSessionId.current = session.id; setActiveSessionIdState(session.id); runtime.thread.reset(session.messages.map((m) => ({ role: m.role, content: m.content }))); setHistoryOpen(false); }}><strong>{session.title}</strong><small>{activeSessionIdState === session.id ? "当前会话 · " : ""}{session.status === "archived" ? "已归档 · " : ""}{new Date(session.updatedAt).toLocaleString("zh-CN")}</small></button><div className={styles.historyActions}><button type="button" aria-label="重命名会话" onClick={() => renameSession(session)}>改名</button><button type="button" aria-label="归档会话" onClick={() => archiveSession(session)}>归档</button><button type="button" aria-label="删除会话" onClick={() => void deleteSession(session)}>删除</button></div></div>) : <small className={styles.historyEmpty}>暂无历史会话</small>}</aside> : null}
    <div className={styles.modeRail} role="tablist" aria-label="对话方式">
      {([
        ["free", "自由对话"],
        ["counseling", "心理倾诉"],
        ["interview", "人生访谈"],
        ["calibration", "出生校时"],
        ["recalculate", "重新排盘"],
      ] as const).map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="tab"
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
      <section className={styles.counselingDeck} aria-label="情绪温度计与呼吸着陆练习">
        <div className={styles.moodRow}>
          <span className={styles.moodLabel}>此刻心境</span>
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
        </div>
        <div className={styles.cbtToolRow} role="group" aria-label="CBT 情绪急救工具">
          <button
            type="button"
            className={breathingActive ? styles.breathBtnActive : styles.breathBtn}
            onClick={() => {
              setBreathingTick(0);
              setGroundingStep(null);
              setThoughtOpen(false);
              setBreathingActive((active) => !active);
            }}
          >
            {breathingActive ? "停止呼吸" : "4-7-8 呼吸"}
          </button>
          <button
            type="button"
            className={groundingStep !== null ? styles.breathBtnActive : styles.breathBtn}
            onClick={() => {
              setBreathingActive(false);
              setThoughtOpen(false);
              setGroundingStep((step) => (step === null ? 0 : null));
            }}
          >
            {groundingStep !== null ? "收起着陆" : "5-4-3-2-1 着陆"}
          </button>
          <button
            type="button"
            className={thoughtOpen ? styles.breathBtnActive : styles.breathBtn}
            onClick={() => {
              setBreathingActive(false);
              setGroundingStep(null);
              setThoughtOpen((open) => !open);
            }}
          >
            {thoughtOpen ? "收起记录" : "CBT 思维记录"}
          </button>
        </div>
        {breathingActive ? (
          <div className={styles.breathBar} role="status" aria-live="polite">
            <strong>{breathingState.phase.label} · {breathingState.remaining}s</strong>
            <span>{breathingState.phase.cue}（第 {breathingState.round} 轮）</span>
          </div>
        ) : groundingStep !== null ? (
          <div className={styles.groundingBar} role="status" aria-live="polite">
            <div>
              <strong>{GROUNDING_54321_STEPS[groundingStep].sense}</strong>
              <span>{GROUNDING_54321_STEPS[groundingStep].prompt}</span>
            </div>
            <button
              type="button"
              className={styles.groundingNextBtn}
              onClick={() =>
                setGroundingStep((step) =>
                  step === null || step >= GROUNDING_54321_STEPS.length - 1 ? null : step + 1,
                )
              }
            >
              {groundingStep >= GROUNDING_54321_STEPS.length - 1 ? "完成 ✓" : `下一步 (${groundingStep + 1}/5)`}
            </button>
          </div>
        ) : thoughtOpen ? (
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
                runtime.thread.composer.setText(
                  buildThoughtRecordPrompt({ fact: thoughtFact, autoThought: thoughtAuto, reframe: thoughtReframe }),
                );
                setThoughtFact("");
                setThoughtAuto("");
                setThoughtReframe("");
                setThoughtOpen(false);
              }}
            >
              保存并带入 AI 深度拆解 ↑
            </button>
          </div>
        ) : currentMoodOption ? (
          <p className={styles.moodHint}>{currentMoodOption.cbtHint}</p>
        ) : null}
        <div className={styles.crisisBar} role="note" aria-label="非医疗边界与心理援助热线">
          <span>
            AI 情绪疏导非医疗诊断 · 急需帮助请致电{" "}
            <strong>{CRISIS_HOTLINES[0].number}</strong> / <strong>{CRISIS_HOTLINES[1].number}</strong>
          </span>
          <a href={assessmentHandoffUrl} target="_blank" rel="noopener noreferrer">
            {currentMoodOption ? `${currentMoodOption.recommendedAssessmentLabel} ↗` : "科学情绪自评 ↗"}
          </a>
        </div>
      </section>
    ) : null}
    {toolEvents.some((event) => event.type === "tool_start" || event.type === "tool_result" || event.type === "chart_update") ? <div className={styles.toolCards} aria-label="工具调用记录">{toolEvents.filter((event) => event.type === "tool_start" || event.type === "tool_result" || event.type === "chart_update").slice(-4).map((event, index) => <div className={styles.toolCard} key={`${event.type}-${index}`}><strong>{event.type === "tool_start" ? `调用 ${event.toolName}` : event.type === "tool_result" ? `${event.toolName} · ${event.status === "success" ? "完成" : "失败"}` : "盘面已更新"}</strong><span>{event.type === "tool_start" ? `关键参数：${event.inputSummary ?? "参数已校验"}` : event.summary}</span>{event.type === "chart_update" && event.calibration ? <><small>候选时辰：{event.calibration.candidates.map((candidate: { time: string }) => candidate.time).join("、")}。{event.calibration.evidence ? `已确认：${event.calibration.evidence}。` : ""}{event.calibration.instruction}</small><div className={styles.toolCardActions}>{event.calibration.candidates.map((candidate) => <button type="button" key={candidate.time} onClick={() => props.onChartContextUpdate?.({ ...event, profile: candidate.profile, structuredText: candidate.structuredText, jsonPayload: candidate.jsonPayload })}>应用 {candidate.time}</button>)}</div></> : null}{event.type === "chart_update" ? <div className={styles.toolCardActions}><button type="button" onClick={() => props.onChartContextUpdate?.(event)}>应用到当前盘面</button><button type="button" onClick={() => props.agentStreamConfig?.onRestoreChartContext?.()}>恢复上一盘面</button></div> : null}</div>)}</div> : null}
    <ThreadPrimitive.Viewport className={styles.viewport} data-agent-conversation="viewport">
      <ThreadPrimitive.If empty><div className={styles.welcome}><span>{modeDisplay.heading}</span><div>{modeDisplay.prompts.map((prompt) => <button type="button" key={prompt.label} onClick={()=>runtime.thread.composer.setText(prompt.question)}>{prompt.label} <b aria-hidden="true">↗</b></button>)}</div></div></ThreadPrimitive.If>
      <ThreadPrimitive.Messages components={{UserMessage,AssistantMessage}} />
      <ThreadPrimitive.If running><p className={styles.generating} role="status">● 正在生成回答…</p></ThreadPrimitive.If>
      {toolStatus ? <p className={styles.toolStatus} role="status">◇ {toolStatus}</p> : null}
    </ThreadPrimitive.Viewport>
    {isUnauthenticated ? (
      <div className={styles.loginPrompt} role="region" aria-label="AI 登录提示">
        <span>登录后开启 AI 解读</span>
        {props.onLogin ? (
          <button type="button" className={styles.loginPromptButton} onClick={props.onLogin}>
            登录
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
      <ComposerPrimitive.Input className={styles.input} aria-label="发送给 Agent 的问题" placeholder={modeDisplay.placeholder} maxLength={2000} />
      <div className={styles.composerFoot}><small title="Shift + Enter 换行">Enter 发送</small><ThreadPrimitive.If running={false}><ComposerPrimitive.Send disabled={!props.structuredText} className={styles.send}>提交分析 ↑</ComposerPrimitive.Send></ThreadPrimitive.If><ThreadPrimitive.If running><ComposerPrimitive.Cancel className={styles.send}>停止 ■</ComposerPrimitive.Cancel></ThreadPrimitive.If></div>
    </ComposerPrimitive.Root>
    <div className={styles.handoffBar} aria-label="奇点序列三位一体联动">
      <a className={styles.handoffLinkSecondary} href={assessmentHandoffUrl} target="_blank" rel="noopener noreferrer">
        测评中心对照 ↗
      </a>
      <a className={styles.handoffLink} href={shengtianHandoffUrl} target="_blank" rel="noopener noreferrer">
        带入胜天半子 →
      </a>
    </div>
    <p className={styles.footnote}>
      {conversationMode === "counseling"
        ? "AI 情绪陪伴仅供自我觉察，不替代执业心理咨询或医疗诊断"
        : "术数解读供参考，请结合现实判断"}
    </p>
  </ThreadPrimitive.Root></AssistantRuntimeProvider>;
}
