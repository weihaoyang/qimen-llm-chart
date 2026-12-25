"use client";
import { useEffect, useRef, useState } from "react";
import { AssistantRuntimeProvider, useLocalRuntime, ThreadPrimitive, MessagePrimitive, ComposerPrimitive, ActionBarPrimitive, ErrorPrimitive, type AssistantRuntime, type ChatModelAdapter, type TextMessagePartProps } from "@assistant-ui/react";
import { AgentMarkdown } from "./agent-markdown";
import type { InspectorPanelProps } from "./inspector-panel";
import type { AgentConversationMessage, AgentConversationMode, AgentStreamEvent, AgentToolEvent } from "@/lib/agent/chat";
import { buildShengtianHandoffUrl } from "@/lib/handoff/cross-product";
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
  const [conversationMode, setConversationMode] = useState<AgentConversationMode>(props.conversationMode ?? "free");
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
        const response=await fetch("/api/agent",{method:"POST",signal:abortSignal,headers:{...(await config.requestHeaders()),"Content-Type":"application/json","X-Agent-Stream":"1"},body:JSON.stringify({...config.requestBody,conversationMode,question,history:history.slice(0,-1).slice(-16).map(m=>({...m,content:m.content.slice(-4000)}))})});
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
  ].filter((prompt, index, list) => list.findIndex((candidate) => candidate.question === prompt.question) === index).slice(0, 3);
  useEffect(() => runWhenThreadReady(runtime, () => {
    if (props.agentConversation.length && !runtime.thread.getState().messages.length) {
      runtime.thread.reset(props.agentConversation.map(m => ({ role: m.role, content: m.content })));
    }
    // External chart/map suggestions populate the same composer; they do not submit twice.
    if (props.agentQuestion) runtime.thread.composer.setText(props.agentQuestion);
  }), [props.agentConversation, props.agentQuestion, runtime]);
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

  return <AssistantRuntimeProvider runtime={runtime}><ThreadPrimitive.Root className={styles.root} data-agent-conversation="root">
    <header className={styles.head}>
      <div><small>知几 / DIALOGUE</small><h3>{props.agentTitle ?? "盘面解读"}</h3></div>
      <div className={styles.headActions}>
        <button type="button" onClick={() => setHistoryOpen((value) => !value)} aria-expanded={historyOpen}>历史</button>
        {props.platformStatus === "checking" ? (
          <span className={styles.quotaBadge}>正在读取账户…</span>
        ) : isUnauthenticated ? (
          props.onLogin ? (
            <button type="button" className={styles.loginBadgeButton} onClick={props.onLogin}>
              未登录 · 登录解锁 AI
            </button>
          ) : (
            <span className={styles.quotaBadge}>未登录 · 登录解锁 AI</span>
          )
        ) : (
          <span className={styles.quotaBadge}>
            {props.agentUsageAvailable > 0 ? `余 ${props.agentUsageAvailable} 轮` : "暂无可用轮次 · 购买额度"}
          </span>
        )}
      </div>
    </header>
    {historyOpen ? <aside className={styles.history}><div className={styles.historyHead}><strong>历史会话</strong><button type="button" onClick={() => { activeSessionId.current = null; setActiveSessionIdState(null); runtime.thread.reset([]); setHistoryOpen(false); }}>新建</button></div>{savedSessions.length ? savedSessions.map((session) => <div className={`${styles.historyRow} ${activeSessionIdState === session.id ? styles.historyCurrent : ""}`} key={session.id}><button type="button" className={styles.historyItem} onClick={() => { activeSessionId.current = session.id; setActiveSessionIdState(session.id); runtime.thread.reset(session.messages.map((m) => ({ role: m.role, content: m.content }))); setHistoryOpen(false); }}><strong>{session.title}</strong><small>{activeSessionIdState === session.id ? "当前会话 · " : ""}{session.status === "archived" ? "已归档 · " : ""}{new Date(session.updatedAt).toLocaleString("zh-CN")}</small></button><div className={styles.historyActions}><button type="button" aria-label="重命名会话" onClick={() => renameSession(session)}>改名</button><button type="button" aria-label="归档会话" onClick={() => archiveSession(session)}>归档</button><button type="button" aria-label="删除会话" onClick={() => void deleteSession(session)}>删除</button></div></div>) : <small className={styles.historyEmpty}>暂无历史会话</small>}</aside> : null}
    <label className={styles.modePicker}>
      <span>对话方式</span>
      <select
        value={conversationMode}
        onChange={(event) => {
          const nextMode = event.target.value as AgentConversationMode;
          setConversationMode(nextMode);
          props.onConversationModeChange?.(nextMode);
        }}
      >
        <option value="free">自由对话</option>
        <option value="interview">人生访谈</option>
        <option value="calibration">出生校时</option>
        <option value="recalculate">重新排盘</option>
      </select>
    </label>
    {toolEvents.some((event) => event.type === "tool_start" || event.type === "tool_result" || event.type === "chart_update") ? <div className={styles.toolCards} aria-label="工具调用记录">{toolEvents.filter((event) => event.type === "tool_start" || event.type === "tool_result" || event.type === "chart_update").slice(-4).map((event, index) => <div className={styles.toolCard} key={`${event.type}-${index}`}><strong>{event.type === "tool_start" ? `调用 ${event.toolName}` : event.type === "tool_result" ? `${event.toolName} · ${event.status === "success" ? "完成" : "失败"}` : "盘面已更新"}</strong><span>{event.type === "tool_start" ? `关键参数：${event.inputSummary ?? "参数已校验"}` : event.summary}</span>{event.type === "chart_update" && event.calibration ? <><small>候选时辰：{event.calibration.candidates.map((candidate: { time: string }) => candidate.time).join("、")}。{event.calibration.evidence ? `已确认：${event.calibration.evidence}。` : ""}{event.calibration.instruction}</small><div className={styles.toolCardActions}>{event.calibration.candidates.map((candidate) => <button type="button" key={candidate.time} onClick={() => props.onChartContextUpdate?.({ ...event, profile: candidate.profile, structuredText: candidate.structuredText, jsonPayload: candidate.jsonPayload })}>应用 {candidate.time}</button>)}</div></> : null}{event.type === "chart_update" ? <div className={styles.toolCardActions}><button type="button" onClick={() => props.onChartContextUpdate?.(event)}>应用到当前盘面</button><button type="button" onClick={() => props.agentStreamConfig?.onRestoreChartContext?.()}>恢复上一盘面</button></div> : null}</div>)}</div> : null}
    <ThreadPrimitive.Viewport className={styles.viewport} data-agent-conversation="viewport">
      <ThreadPrimitive.If empty><div className={styles.welcome}><span>从你的问题开始</span><p>选择一个方向，Agent 会结合当前盘面继续追问。</p><div>{starterPrompts.map((prompt) => <button type="button" key={prompt.label} onClick={()=>runtime.thread.composer.setText(prompt.question)}>{prompt.label} <b aria-hidden="true">↗</b></button>)}</div></div></ThreadPrimitive.If>
      <ThreadPrimitive.Messages components={{UserMessage,AssistantMessage}} />
      <ThreadPrimitive.If running><p className={styles.generating} role="status">● 正在生成回答…</p></ThreadPrimitive.If>
      {toolStatus ? <p className={styles.toolStatus} role="status">◇ {toolStatus}</p> : null}
    </ThreadPrimitive.Viewport>
    {isUnauthenticated ? (
      <div className={styles.loginPrompt} role="region" aria-label="AI 登录提示">
        <div>
          <strong>排盘功能永久免费</strong>
          <p>登录奇点序列账号即可开启 AI 盘面解读</p>
        </div>
        {props.onLogin ? (
          <button type="button" className={styles.loginPromptButton} onClick={props.onLogin}>
            立即登录 →
          </button>
        ) : null}
      </div>
    ) : null}
    {props.agentError ? (
      <div className={styles.error} role="status">
        <span>{props.agentError}</span>
        {isUnauthenticated && props.onLogin ? (
          <button type="button" className={styles.errorLoginButton} onClick={props.onLogin}>
            登录平台账户
          </button>
        ) : null}
      </div>
    ) : null}
    <ComposerPrimitive.Root className={styles.composer}>
      <ComposerPrimitive.Input className={styles.input} aria-label="发送给 Agent 的问题" placeholder="继续追问，或说说你的具体情况…" maxLength={2000} />
      <div className={styles.composerFoot}><small>Enter 发送 · Shift + Enter 换行</small><ThreadPrimitive.If running={false}><ComposerPrimitive.Send disabled={!props.structuredText} className={styles.send}>提交分析 ↑</ComposerPrimitive.Send></ThreadPrimitive.If><ThreadPrimitive.If running><ComposerPrimitive.Cancel className={styles.send}>停止 ■</ComposerPrimitive.Cancel></ThreadPrimitive.If></div>
    </ComposerPrimitive.Root>
    <div className={styles.handoffBar}>
      <a className={styles.handoffLink} href={shengtianHandoffUrl}>
        带入胜天半子 · 推演现实方案 →
      </a>
    </div>
    <p className={styles.footnote}>重新生成会重新请求分析。术数解读供参考，请结合现实信息。</p>
  </ThreadPrimitive.Root></AssistantRuntimeProvider>;
}
