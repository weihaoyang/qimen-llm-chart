"use client";

import { captureCalculation } from "@/lib/calculation-result";

import dynamic from "next/dynamic";
import { ProductAccountCenter } from "./product-account-center";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { hasActiveDialog, useDialogAccessibility } from "@/lib/a11y/dialog";
import type { Position } from "3meta";
import {
  BookOpen,
  ChevronDown,
  Clock,
  Compass,
  ExternalLink,
  GripVertical,
  HelpCircle,
  Smartphone,
  Sparkles,
  UserRound,
  Wind,
} from "lucide-react";
import { AppDownloadModal } from "./app-download-modal";
import { DailyPulseDrawer } from "./daily-pulse-drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BaziPanel } from "@/components/bazi-panel";
import { BaziReversePanel } from "@/components/bazi-reverse-panel";
import { BAZI_REVERSE_TIME_ZONE } from "@/lib/bazi/reverse";
import {
  HYDRATION_SAFE_DATE,
  HYDRATION_SAFE_TIME_ZONE,
  useResolvedClock,
} from "@/lib/hydration-clock";
import {
  AGENT_ANALYSIS_ANGLES,
  AGENT_FOLLOW_UP_QUESTIONS,
  AGENT_INTERVIEW_START_QUESTION,
  DEFAULT_AGENT_QUESTIONS,
  type AgentConversationMessage,
  type AgentConversationMode,
  type AgentStreamEvent,
  type AgentChartUpdate,
  type AgentToolEvent,
} from "@/lib/agent/chat";
import { selectBaziClassicsContext } from "@/lib/agent/bazi-classics";
import { serializeBaziToCompactJson, serializeBaziToStructuredText } from "@/lib/bazi/serializer";
import type { NormalizedBaziChart } from "@/lib/bazi/types";
import { buildBaziChartFromProfile } from "@/lib/bazi/chart";
import { buildBaziCompatibility } from "@/lib/bazi/compatibility";
import { DEFAULT_BAZI_SETTINGS } from "@/lib/bazi/settings";
import {
  serializeCombinedToCompactJson,
  serializeCombinedToStructuredText,
} from "@/lib/combined/serializer";
import { toQimenProfileInput } from "@/lib/combined/chart-times";
import {
  getDefaultProfileInput,
  normalizeProfileInput,
  shiftDateTimeInput,
  type NormalizedProfileInput,
  type ProfileInput,
} from "@/lib/profile";
import { mergeBirthProfiles, parseBirthLibrary, readFileText, serializeBirthLibrary, formatBirthProfileMeta, type BirthProfileEntry } from "@/lib/birth-library";
import { getDefaultSequenceInput } from "@/lib/qimen/defaults";
import {
  buildAssessmentBaziUrl,
  buildDayMasterSummary,
  buildShengtianDecisionUrl,
  clearTrinityContext,
  clearTrinityNavigationKeys,
  resolveInboundTrinityContext,
  shouldOpenCbtSanctuary,
  shouldRouteToBazi,
  stripTrinityQueryParams,
  type TrinityContext,
} from "@/lib/trinity-context";
import { formatLocalDateKey, saveMoodEntry } from "@/lib/wellbeing/daily-pulse";
import {
  buildPairInviteUrl,
  parsePairInvite,
  stripPairInviteParams,
} from "@/lib/share/pair-invite";
import { downloadChartShareCardPng } from "@/lib/share/share-card";
import { buildQimenChartFromProfile } from "@/lib/qimen/chart";
import { DEFAULT_QIMEN_SETTINGS, type QimenSettings } from "@/lib/qimen/settings";
import {
  serializeChartToCompactJson,
  serializeSequenceToCompactJson,
  serializeChartToStructuredText,
} from "@/lib/qimen/serializer";
import {
  buildChartSequence,
  buildChartSequenceByCount,
  type ChartSequenceInput,
  type ChartSequenceItem,
  type SequenceStep,
} from "@/lib/qimen/sequence";
import { buildQimenKline, type KlineKind, type KlineScale } from "@/lib/qimen/kline";
import type { NormalizedQimenChart } from "@/lib/qimen/types";
import type { WorkbenchMode } from "@/lib/workbench/types";
import { DateTimeStepper } from "@/components/datetime-stepper";
import { buildZiweiChartFromProfile } from "@/lib/ziwei/chart";
import {
  serializeZiweiToCompactJson,
  serializeZiweiToStructuredText,
} from "@/lib/ziwei/serializer";
import { type PlatformClientConfig } from "@/lib/platform/config";
import {
  fetchPlatformUsage,
  revokePlatformSession,
  restorePlatformAccessState,
  recoverPlatformSessionFromBridge,
  hasBridgeSessionHint,
  preparePlatformOAuthLogin,
  parsePlatformOAuthCallback,
  consumePlatformOAuthRequest,
  PLATFORM_OAUTH_CALLBACK_PATH,
  savePlatformOAuthRequest,
} from "@/lib/platform/browser";
import { loadPlatformSession, clearPlatformSession, savePlatformSession } from "@/lib/platform/session";
import { AGENT_USAGE_METRIC } from "@/lib/platform/contracts";
import type { PlatformProfile, PlatformSession } from "@/lib/platform/types";
import {
  AGENT_SESSION_TURNS,
  loadActiveAgentSession,
  loadKlineAiResult,
  saveKlineAiResult,
  clearActiveAgentSession,
  saveActiveAgentSession,
} from "@/lib/platform/pending-analysis";
import type { NormalizedZiweiChart } from "@/lib/ziwei/types";
import { buildLifeTrendData, lifeTrendToKlineSeries } from "@/lib/research/trend";
import { buildDaliurenResearch } from "@/lib/research/extensions";
import { buildQimenReferenceVerification, buildVerificationData } from "@/lib/research/verification";
import type { ResearchTool, ResearchWorkspaceData, VerificationRow } from "@/lib/research/types";
import { ChartForm } from "./chart-form";
import { InspectorPanel } from "./inspector-panel";
import { PalaceGrid } from "./palace-grid";
import { QimenPatternPanel } from "./qimen-pattern-panel";
import { SummaryStrip } from "./summary-strip";
// 术数研究 · 人生 K 线面板只在「研究」体系下渲染，且它带来的 `recharts`（含其 d3 依赖）
// 是首屏最大的一块非首屏资源，因此改成**客户端按需加载**：默认（奇门）首屏不再打包 recharts，
// 只有真的切到研究体系时才去取这一块。挂载前的占位只在这一条体系里出现一瞬。
const KlinePanel = dynamic(() => import("./kline-panel").then((module) => module.KlinePanel), {
  ssr: false,
  loading: () => <div className="kline-panel__empty">正在载入 K 线面板…</div>,
});
import { ClassicObservatoryPanel } from "./classic-observatory-panel";
import { BaziCompatibilityPanel } from "./bazi-compatibility-panel";
import { ModeTabs } from "./workbench/mode-tabs";
import { ZiweiPanel } from "./ziwei-panel";
import { CombinedMap } from "./combined-map";
import { DivinationPanel } from "./divination-panel";
import { FourthWayPanel } from "./fourth-way-panel";
import { HarmonicPanel } from "./harmonic-panel";
import { HuangjiPanel } from "./huangji-panel";
import { QizhengPanel } from "./qizheng-panel";
import { SacredGeometryPanel } from "./sacred-geometry-panel";
import { RunesPanel } from "./runes-panel";
import { UranianPanel } from "./uranian-panel";
import { MayaPanel } from "./maya-panel";
import { VedicPanel } from "./vedic-panel";
import { QabalahPanel } from "./qabalah-panel";
import { TaiyiPanel } from "./taiyi-panel";
import { AkashaPanel } from "./akasha-panel";
import { ZiweiFlyingPanel } from "./ziwei-flying-panel";
import { TcmYunqiPanel } from "./tcm-yunqi-panel";
import { ChartMaterials } from "./chart-materials";
import { FirstRunGuide, useFirstRunGuide } from "./first-run-guide";
import { GuidedTour, GUIDED_TOUR_STEPS } from "./guided-tour";
import { ProvenanceLibrary } from "./provenance-library";
import parameterStyles from "./parameters-drawer.module.css";
import { buildAstroChart } from "@/lib/astro/chart";
import { serializeAstroToCompactJson, serializeAstroToStructuredText } from "@/lib/astro/serializer";
import type { AstroChart } from "@/lib/astro/types";
import { FOURTH_WAY_CONTENT } from "@/lib/fourth-way/content";
import { serializeFourthWayToCompactJson, serializeFourthWayToStructuredText } from "@/lib/fourth-way/serializer";
import { buildHarmonicChart } from "@/lib/harmonic/chart";
import { serializeHarmonicToCompactJson, serializeHarmonicToStructuredText } from "@/lib/harmonic/serializer";
import { calculateHuangjiChronology, parseHistoricalYear } from "@/lib/huangji/chronology";
import { serializeHuangjiToCompactJson, serializeHuangjiToStructuredText } from "@/lib/huangji/serializer";
import { buildQizhengChart } from "@/lib/qizheng/chart";
import { serializeQizhengToCompactJson, serializeQizhengToStructuredText } from "@/lib/qizheng/serializer";
import { serializeSacredGeometryToCompactJson, serializeSacredGeometryToStructuredText } from "@/lib/sacred-geometry/serializer";
import type { SpreadId } from "@/lib/runes/data";
import { buildRuneReading } from "@/lib/runes/draw";
import { serializeRunesToCompactJson, serializeRunesToStructuredText } from "@/lib/runes/serializer";
import type { DialSettings } from "@/lib/uranian/dial";
import { buildUranianChart } from "@/lib/uranian/chart";
import { serializeUranianToCompactJson, serializeUranianToStructuredText } from "@/lib/uranian/serializer";
import { buildMayaChart } from "@/lib/maya/chart";
import { serializeMayaToCompactJson, serializeMayaToStructuredText } from "@/lib/maya/serializer";
import { buildVedicChart } from "@/lib/vedic/chart";
import { serializeVedicToCompactJson, serializeVedicToStructuredText } from "@/lib/vedic/serializer";
import { buildQabalahReading } from "@/lib/qabalah/chart";
import { serializeQabalahToCompactJson, serializeQabalahToStructuredText } from "@/lib/qabalah/serializer";
import { accumulatedYears, buildTaiyiChart } from "@/lib/taiyi/chart";
import { serializeTaiyiToCompactJson, serializeTaiyiToStructuredText } from "@/lib/taiyi/serializer";
import { buildAkashaChart } from "@/lib/akasha/chart";
import { serializeAkashaToCompactJson, serializeAkashaToStructuredText } from "@/lib/akasha/serializer";
import { buildZiweiFlyingChart } from "@/lib/ziwei-flying/chart";
import { serializeZiweiFlyingToCompactJson, serializeZiweiFlyingToStructuredText } from "@/lib/ziwei-flying/serializer";
import { buildTcmYunqiView } from "@/lib/tcm/chart";
import { serializeTcmToCompactJson, serializeTcmToStructuredText } from "@/lib/tcm/serializer";
import { buildHumanDesignChart } from "@/lib/human-design/chart";
import { serializeHumanDesignToCompactJson, serializeHumanDesignToStructuredText } from "@/lib/human-design/serializer";
import type { HumanDesignChart } from "@/lib/human-design/types";
import { buildTarotReading } from "@/lib/tarot/reading";
import { serializeTarotToCompactJson, serializeTarotToStructuredText } from "@/lib/tarot/serializer";
import type { TarotReading, TarotSpreadId } from "@/lib/tarot/types";

type AgentModeState = {
  question: string;
  focus: string;
  content: string;
  model: string | null;
  error: string | null;
  loading: boolean;
  conversation: AgentConversationMessage[];
  usageAvailable: number;
  usageConsumed: number;
  totalTurns: number;
  sessionStructuredText: string;
  sessionJsonPayload: string;
};

type PlatformWorkspaceState = {
  status: "checking" | "unauthenticated" | "authenticated" | "error";
  session: PlatformSession | null;
  profile: PlatformProfile | null;
  usage: {
    available: number;
    reserved: number;
    consumed: number;
    /** Platform-provided unit for this plan (e.g. analysis_turn / kline_report). */
    usage_unit?: string;
    usage_label?: string;
  } | null;
  error: string | null;
};

const initialAgentModeState = (question: string, focus = "按问题综合取证"): AgentModeState => ({
  question,
  focus,
  content: "",
  model: null,
  error: null,
  loading: false,
  conversation: [],
  usageAvailable: 0,
  usageConsumed: 0,
  totalTurns: AGENT_SESSION_TURNS,
  sessionStructuredText: "",
  sessionJsonPayload: "",
});

const createInitialAgentState = (): Record<WorkbenchMode, AgentModeState> => Object.fromEntries(
  Object.entries(DEFAULT_AGENT_QUESTIONS).map(([mode, question]) => [
    mode,
    initialAgentModeState(question, mode === "qimen" ? "按主题分析" : undefined),
  ]),
) as Record<WorkbenchMode, AgentModeState>;

const DALIUREN_AGENT_ANGLES = [
  {
    label: "四课三传总断",
    question: "请基于当前大六壬课盘的四课、三传（初传、中传、末传）与日干支关系，先拆解事体来龙去脉与核心格局。",
    description: "从四课发端到三传走势，梳理事情的起承转合。",
    evidence: ["日干支与月将", "四课阴阳上下", "初传/中传/末传"],
  },
  {
    label: "课体与神煞",
    question: "请说明当前大六壬所属课体（如贼克、比用、涉害、遥克、伏吟、返吟等）及关键神煞对现实局势的提示。",
    description: "拆解课体特征与关键神煞所指的阻力与转机。",
    evidence: ["课式定名", "空亡与驿马", "德禄与刑冲"],
  },
  {
    label: "贵人与天将",
    question: "请结合昼夜贵人与十二天将落宫，分析关键人物态度、助力来源以及需要防范的隐性摩擦。",
    description: "观察天将乘临与贵人顺逆，判断外部协同与风控。",
    evidence: ["昼夜贵人", "十二天将乘临", "天盘地盘生克"],
  },
  {
    label: "应期与进退",
    question: "请结合当前大六壬盘面给出可验证的观察节点与进退节奏，区分确定盘面依据与待验证假设。",
    description: "将课传节奏落到清晰的观察窗口与可执行行动。",
    evidence: ["三传旺衰", "月将加时", "填实与冲动节点"],
  },
] as const;

const syncUrlModeParam = (nextKey: WorkbenchMode | "daliuren") => {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!url.pathname.startsWith("/paipan")) return;
    if (nextKey === "qimen") {
      url.searchParams.delete("mode");
    } else {
      url.searchParams.set("mode", nextKey);
    }
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, document.title, nextUrl);
    }
  } catch {
    /* ignore restricted history environments */
  }
};

type GeneratedWorkbenchCharts = {
  normalizedProfile: NormalizedProfileInput;
  qimenChart: NormalizedQimenChart;
  baziChart: NormalizedBaziChart;
  ziweiChart: NormalizedZiweiChart;
};

const MODE_META: Record<
  WorkbenchMode,
  {
    label: string;
    title: string;
    description: string;
  }
> = {
  qimen: {
    label: "奇门排盘与序列",
    title: "奇门主盘",
    description: "九宫 / 序列 / 输出",
  },
  bazi: {
    label: "八字传统排盘",
    title: "八字排盘",
    description: "四柱 / 藏干 / 起运",
  },
  ziwei: {
    label: "紫微斗数盘面",
    title: "紫微盘面",
    description: "十二宫 / 星曜 / 四化",
  },
  combined: {
    label: "三盘联合聚合",
    title: "三盘联合",
    description: "统一输入 / 材料聚合 / JSON",
  },
  research: {
    label: "术数研究工具",
    title: "术数研究",
    description: "趋势 / 核验 / 六壬 / 太乙",
  },
  astro: { label: "西方星盘", title: "星盘", description: "太阳 / 月亮 / 上升 / 行星" },
  "human-design": { label: "人类图结构", title: "人类图", description: "类型 / 权威 / 中心 / 闸门" },
  tarot: { label: "塔罗三张牌", title: "塔罗牌", description: "主题 / 阻力 / 下一步" },
  "fourth-way": { label: "葛吉夫第四道", title: "第四道", description: "三律 / 七律 / 九型图" },
  harmonic: { label: "谐波占星", title: "泛音星盘", description: "第 n 谐波 / 叠合 / 折算" },
  huangji: { label: "皇极经世", title: "皇极经世", description: "元会运世 / 干支 / 纪元序号" },
  qizheng: { label: "七政四余", title: "七政四余", description: "七政 / 四余 / 宫宿庙旺" },
  "sacred-geometry": { label: "神圣几何", title: "神圣几何", description: "生命之花 / 元立方 / 黄金螺旋" },
  runes: { label: "卢恩符文", title: "卢恩符文", description: "Elder Futhark / 抽符 / 九界" },
  uranian: { label: "汉堡学派", title: "汉堡学派", description: "天王星系统 / 八虚星 / 90° 盘" },
  maya: { label: "玛雅历法", title: "玛雅历法", description: "长纪年 / 卓尔金 / 13:20" },
  vedic: { label: "吠陀分盘", title: "吠陀分盘", description: "Lahiri / 九曜 / D1–D60" },
  qabalah: { label: "赫尔墨斯卡巴拉", title: "赫尔墨斯卡巴拉", description: "四界 / 十辉 / 22 字母 / 数术" },
  "taiyi-shenshu": { label: "太乙神数", title: "太乙神数", description: "十六神 / 八将 / 主客算 / 格局" },
  akasha: { label: "阿卡西 · 全息", title: "阿卡西记录 · 全息宇宙", description: "面积律 / 碎片重建 / 知识条目" },
  "ziwei-flying": { label: "紫微飞星", title: "紫微飞星 · 河洛化象", description: "宫干飞化 / 自化 / 来因宫" },
  "bazi-tcm": { label: "中医运气", title: "中医运气", description: "五运六气 / 司天在泉 / 干支脏腑经络" },
};

const buildWorkbenchCharts = (
  input: ProfileInput,
  qimenSettings: QimenSettings,
): GeneratedWorkbenchCharts => {
  const inputWithQimenSettings = {
    ...input,
    qimenSettings,
  };
  const normalizedProfile = normalizeProfileInput(inputWithQimenSettings);
  // 三盘联合可选让奇门单独用「问事起局时间」；默认同源，复用同一份归一化结果。
  const qimenInput = toQimenProfileInput(inputWithQimenSettings);
  const qimenProfile = qimenInput === inputWithQimenSettings ? normalizedProfile : normalizeProfileInput(qimenInput);

  return {
    normalizedProfile,
    qimenChart: buildQimenChartFromProfile(qimenProfile),
    baziChart: buildBaziChartFromProfile(normalizedProfile),
    ziweiChart: buildZiweiChartFromProfile(normalizedProfile),
  };
};

const getInitialState = (now = HYDRATION_SAFE_DATE, timeZone = HYDRATION_SAFE_TIME_ZONE) => {
  const defaultInput = getDefaultProfileInput(now, timeZone);
  const defaultQimenSettings = defaultInput.qimenSettings ?? DEFAULT_QIMEN_SETTINGS;
  const defaultSequenceInput = getDefaultSequenceInput(now, timeZone);

  try {
    const charts = buildWorkbenchCharts(defaultInput, defaultQimenSettings);
    return {
      defaultInput,
      defaultQimenSettings,
      defaultSequenceInput,
      ...charts,
      error: null as string | null,
    };
  } catch (nextError) {
    return {
      defaultInput,
      defaultQimenSettings,
      defaultSequenceInput,
      normalizedProfile: normalizeProfileInput({
        ...defaultInput,
        qimenSettings: defaultQimenSettings,
      }),
      qimenChart: null,
      baziChart: null,
      ziweiChart: null,
      error: nextError instanceof Error ? nextError.message : "生成排盘失败。",
    };
  }
};

const toProfileFromSequenceInput = (
  source: ProfileInput,
  nextInput: ChartSequenceInput,
): ProfileInput => ({
  calendarMode: "solar",
  datetime: nextInput.startDatetime,
  timeZone: nextInput.timeZone,
  gender: source.gender,
  timeBasis: source.timeBasis,
  baziSettings: source.baziSettings,
  location: source.location,
  solar: {
    year: Number(nextInput.startDatetime.slice(0, 4)),
    month: Number(nextInput.startDatetime.slice(5, 7)),
    day: Number(nextInput.startDatetime.slice(8, 10)),
    hour: Number(nextInput.startDatetime.slice(11, 13)),
    minute: Number(nextInput.startDatetime.slice(14, 16)),
  },
});

const hasValidTrueSolarLongitude = (input: ProfileInput) =>
  input.timeBasis !== "true-solar" ||
  (typeof input.location?.longitude === "number" &&
    Number.isFinite(input.location.longitude) &&
    input.location.longitude >= -180 &&
    input.location.longitude <= 180);

const formatSequenceDateTime = (value: Date) => {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}T${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}`;
};

const syncSequenceWindowToStart = (sequence: ChartSequenceInput, startDatetime: string): ChartSequenceInput => {
  const oldStart = Date.parse(`${sequence.startDatetime}:00Z`);
  const oldEnd = Date.parse(`${sequence.endDatetime}:00Z`);
  const duration = Number.isFinite(oldStart) && Number.isFinite(oldEnd) && oldEnd >= oldStart
    ? oldEnd - oldStart
    : 24 * 60 * 60 * 1000;
  const nextStart = Date.parse(`${startDatetime}:00Z`);
  const nextEnd = Number.isFinite(nextStart) ? formatSequenceDateTime(new Date(nextStart + duration)) : startDatetime;
  return { ...sequence, startDatetime, endDatetime: nextEnd };
};

type AppShellProps = {
  platformConfig: PlatformClientConfig;
  initialNowIso?: string;
};

/**
 * What the K-line series memos return when nothing can render them.
 *
 * A stable module-level constant rather than a fresh object per render, so a
 * panel that does receive it never sees a changed identity. The shape matches
 * the "sequence too short to chart" result `buildQimenKline` already produces.
 */
const EMPTY_RELATIONSHIP_KLINES = {
  "double-hour": buildQimenKline([], "relationship"),
  day: buildQimenKline([], "relationship"),
  month: buildQimenKline([], "relationship"),
  year: buildQimenKline([], "relationship"),
};

/**
 * The phone layout is a different composition, not a style pass. A ≤720px
 * viewport cannot hold the desktop masthead (identity + account cluster +
 * ten-tab rail) and still leave room for the chart, so the shell swaps to an
 * app bar plus a fixed action bar. This stays `false` through SSR and the first
 * client render so hydration matches the server markup, then flips on mount.
 * Environments without `matchMedia` (jsdom) keep the desktop composition.
 */
const MOBILE_VIEWPORT_QUERY = "(max-width: 720px)";

type ChartHistoryEntry = {
  id: string;
  mode: WorkbenchMode;
  profile: ProfileInput;
  createdAt: number;
};

const EMPTY_BIRTH_PROFILES: BirthProfileEntry[] = [];
const EMPTY_CHART_HISTORY: ChartHistoryEntry[] = [];
const BIRTH_LIBRARY_KEY = "qmdj-birth-library";
const BIRTH_LIBRARY_PIN_KEY = "qmdj-birth-library-pin";
const CHART_HISTORY_KEY = "qmdj-chart-history";
const CBT_SHEET_CLOSED_KEY = "singseq_qmdj_cbt_closed";
const BIRTH_CHART_MODES = new Set<WorkbenchMode>([
  "bazi",
  "ziwei",
  "combined",
  "astro",
  "human-design",
  "vedic",
  "qizheng",
  "ziwei-flying",
  "bazi-tcm",
]);

function readCbtSheetClosed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(CBT_SHEET_CLOSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCbtSheetClosed(closed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (closed) window.sessionStorage.setItem(CBT_SHEET_CLOSED_KEY, "1");
    else window.sessionStorage.removeItem(CBT_SHEET_CLOSED_KEY);
  } catch {
    /* ignore restricted storage */
  }
}
const APP_STORAGE_EVENT = "qmdj-app-storage-change";

let birthProfilesCacheRaw: string | null = null;
let birthProfilesCacheVal: BirthProfileEntry[] = EMPTY_BIRTH_PROFILES;
let chartHistoryCacheRaw: string | null = null;
let chartHistoryCacheVal: ChartHistoryEntry[] = EMPTY_CHART_HISTORY;

function safeAppStorageGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function emitAppStorageChange() {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(APP_STORAGE_EVENT));
  } catch {
    /* ignore */
  }
}

function subscribeAppStorage(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(APP_STORAGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(APP_STORAGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getBirthProfilesSnapshot(): BirthProfileEntry[] {
  const raw = safeAppStorageGet(BIRTH_LIBRARY_KEY);
  if (!raw) {
    birthProfilesCacheRaw = null;
    birthProfilesCacheVal = EMPTY_BIRTH_PROFILES;
    return EMPTY_BIRTH_PROFILES;
  }
  if (raw === birthProfilesCacheRaw) return birthProfilesCacheVal;
  const parsed = parseBirthLibrary(raw).entries.slice(0, 50);
  birthProfilesCacheRaw = raw;
  birthProfilesCacheVal = parsed;
  return parsed;
}

function getPinnedBirthIdSnapshot(): string | null {
  const raw = safeAppStorageGet(BIRTH_LIBRARY_PIN_KEY);
  return typeof raw === "string" && raw.trim() ? raw : null;
}

function getChartHistorySnapshot(): ChartHistoryEntry[] {
  const raw = safeAppStorageGet(CHART_HISTORY_KEY);
  if (!raw) {
    chartHistoryCacheRaw = null;
    chartHistoryCacheVal = EMPTY_CHART_HISTORY;
    return EMPTY_CHART_HISTORY;
  }
  if (raw === chartHistoryCacheRaw) return chartHistoryCacheVal;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      chartHistoryCacheRaw = raw;
      chartHistoryCacheVal = EMPTY_CHART_HISTORY;
      return EMPTY_CHART_HISTORY;
    }
    const valid: ChartHistoryEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      if (
        typeof rec.id !== "string" ||
        !rec.id ||
        typeof rec.mode !== "string" ||
        !Object.prototype.hasOwnProperty.call(MODE_META, rec.mode) ||
        !rec.profile ||
        typeof rec.profile !== "object" ||
        Array.isArray(rec.profile) ||
        typeof (rec.profile as Record<string, unknown>).datetime !== "string" ||
        typeof rec.createdAt !== "number" ||
        !Number.isFinite(rec.createdAt)
      ) {
        continue;
      }
      valid.push({
        id: rec.id,
        mode: rec.mode as WorkbenchMode,
        profile: rec.profile as ProfileInput,
        createdAt: rec.createdAt,
      });
      if (valid.length >= 50) break;
    }
    chartHistoryCacheRaw = raw;
    chartHistoryCacheVal = valid;
    return valid;
  } catch {
    chartHistoryCacheRaw = null;
    chartHistoryCacheVal = EMPTY_CHART_HISTORY;
    return EMPTY_CHART_HISTORY;
  }
}

function useIsMobileViewport(query = MOBILE_VIEWPORT_QUERY) {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(query);
    const update = () => setIsMobile(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, [query]);
  return isMobile;
}

export function AppShell({ platformConfig, initialNowIso }: AppShellProps) {
  const initialNow = useMemo(() => {
    if (!initialNowIso) return undefined;
    const parsed = Date.parse(initialNowIso);
    return Number.isFinite(parsed) ? new Date(parsed) : undefined;
  }, [initialNowIso]);
  const [initialState] = useState(() =>
    getInitialState(initialNow ?? HYDRATION_SAFE_DATE, HYDRATION_SAFE_TIME_ZONE),
  );
  const [shengtianBanner, setShengtianBanner] = useState<{ open: boolean; from: "shengtian" | "assessment"; topic: string; profile?: string } | null>(null);
  const [trinityContext, setTrinityContext] = useState<TrinityContext | null>(null);
  const [hasExplicitBirthChart, setHasExplicitBirthChart] = useState(false);
  const [hasExplicitChart, setHasExplicitChart] = useState(false);
  const [autoExpandBreathingToken, setAutoExpandBreathingToken] = useState(0);
  const [dailyPulseOpen, setDailyPulseOpen] = useState(false);
  const [mode, setMode] = useState<WorkbenchMode>("qimen");
  const [classicWorkspace, setClassicWorkspace] = useState<"daliuren" | null>(null);
  const [formState, setFormState] = useState<ProfileInput>(initialState.defaultInput);
  const birthProfiles = useSyncExternalStore(
    subscribeAppStorage,
    getBirthProfilesSnapshot,
    () => EMPTY_BIRTH_PROFILES,
  );
  const [birthLibraryOpen, setBirthLibraryOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const toolsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const chartAnalysisDialogRef = useRef<HTMLElement | null>(null);
  const sourceLibraryDialogRef = useRef<HTMLElement | null>(null);
  const mobileAccountDialogRef = useRef<HTMLElement | null>(null);
  const mobileBirthDialogRef = useRef<HTMLElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const agentCopyTimerRef = useRef<number | null>(null);
  const pairInviteTimerRef = useRef<number | null>(null);
  const [birthName, setBirthName] = useState("");
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [birthQuery, setBirthQuery] = useState("");
  const [confirmingOverwriteId, setConfirmingOverwriteId] = useState<string | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const pinnedBirthId = useSyncExternalStore(
    subscribeAppStorage,
    getPinnedBirthIdSnapshot,
    () => null,
  );
  const [renamingBirthId, setRenamingBirthId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const chartHistory = useSyncExternalStore(
    subscribeAppStorage,
    getChartHistorySnapshot,
    () => EMPTY_CHART_HISTORY,
  );
  const [partnerFormState, setPartnerFormState] = useState<ProfileInput>(() => ({
    ...initialState.defaultInput,
    datetime: "",
    gender: initialState.defaultInput.gender === "male" ? "female" : "male",
  }));
  const [qimenSettings, setQimenSettings] = useState<QimenSettings>(
    initialState.defaultQimenSettings,
  );
  const [sequenceFormState, setSequenceFormState] = useState<ChartSequenceInput>(
    initialState.defaultSequenceInput,
  );
  const [normalizedProfile, setNormalizedProfile] = useState<NormalizedProfileInput>(
    initialState.normalizedProfile,
  );
  const [qimenChart, setQimenChart] = useState<NormalizedQimenChart | null>(
    initialState.qimenChart,
  );
  const [baziChart, setBaziChart] = useState<NormalizedBaziChart | null>(
    initialState.baziChart,
  );
  const [ziweiChart, setZiweiChart] = useState<NormalizedZiweiChart | null>(
    initialState.ziweiChart,
  );
  const [sequence, setSequence] = useState<ChartSequenceItem[]>([]);
  const [selectedSequenceIndex, setSelectedSequenceIndex] = useState(0);
  const [error, setError] = useState<string | null>(initialState.error);
  const [selectedPalace, setSelectedPalace] = useState<Position | null>(
    initialState.qimenChart?.raw.palaces[0]?.position ?? null,
  );
  const [copyState, setCopyState] = useState<"idle" | "text" | "json">("idle");
  const [agentState, setAgentState] = useState(createInitialAgentState);
  const [conversationModes, setConversationModes] = useState<Record<WorkbenchMode, AgentConversationMode>>({ qimen: "free", bazi: "free", ziwei: "free", combined: "free", research: "free", astro: "free", "human-design": "free", tarot: "free", "fourth-way": "free", harmonic: "free", huangji: "free", qizheng: "free", "sacred-geometry": "free", runes: "free", uranian: "free", maya: "free", vedic: "free", qabalah: "free", "taiyi-shenshu": "free", akasha: "free", "ziwei-flying": "free", "bazi-tcm": "free" });
  const [agentToolEvents, setAgentToolEvents] = useState<Record<WorkbenchMode, AgentToolEvent[]>>({ qimen: [], bazi: [], ziwei: [], combined: [], research: [], astro: [], "human-design": [], tarot: [], "fourth-way": [], harmonic: [], huangji: [], qizheng: [], "sacred-geometry": [], runes: [], uranian: [], maya: [], vedic: [], qabalah: [], "taiyi-shenshu": [], akasha: [], "ziwei-flying": [], "bazi-tcm": [] });
  const persistBirthProfiles = (next: BirthProfileEntry[]) => {
    const serialized = JSON.stringify(next);
    birthProfilesCacheRaw = serialized;
    birthProfilesCacheVal = next;
    try { localStorage.setItem(BIRTH_LIBRARY_KEY, serialized); } catch { /* optional */ }
    emitAppStorageChange();
  };
  const startRenameBirthProfile = (id: string, name: string) => {
    setRenamingBirthId(id);
    setRenameDraft(name);
  };
  const cancelRenameBirthProfile = () => {
    setRenamingBirthId(null);
    setRenameDraft("");
  };
  const saveBirthProfile = () => {
    const name = birthName.trim();
    if (!name) return;
    const duplicate = birthProfiles.some((item) => item.name === name);
    persistBirthProfiles([{ id: crypto.randomUUID(), name, profile: formState }, ...birthProfiles.filter((item) => item.name !== name)].slice(0, 50));
    setBirthName("");
    setImportStatus(duplicate ? `已覆盖同名档案「${name}」` : `已保存「${name}」`);
  };
  const deleteBirthProfile = (id: string) => {
    const target = birthProfiles.find((item) => item.id === id);
    persistBirthProfiles(birthProfiles.filter((item) => item.id !== id));
    if (renamingBirthId === id) cancelRenameBirthProfile();
    setConfirmingDeleteId(null);
    setConfirmingOverwriteId(null);
    if (target) setImportStatus(`已删除「${target.name}」`);
  };
  const commitRenameBirthProfile = () => {
    const name = renameDraft.trim();
    if (!renamingBirthId || !name) { cancelRenameBirthProfile(); return; }
    const duplicate = birthProfiles.some((item) => item.id !== renamingBirthId && item.name === name);
    persistBirthProfiles(birthProfiles.map((item) => (item.id === renamingBirthId ? { ...item, name } : item)));
    cancelRenameBirthProfile();
    setImportStatus(duplicate ? `已改名为「${name}」，与既有档案同名` : `已改名为「${name}」`);
  };
  const exportBirthProfiles = () => {
    if (!birthProfiles.length) return;
    const blob = new Blob([serializeBirthLibrary(birthProfiles)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `知几出生档案-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setImportStatus(`已导出 ${birthProfiles.length} 条`);
  };
  const importBirthProfiles = (file: File) => {
    setImportStatus("正在导入…");
    readFileText(file).then((text) => {
      const { entries, skipped } = parseBirthLibrary(text);
      if (!entries.length) {
        setImportStatus(skipped ? `跳过 ${skipped} 条无效记录，没有可导入档案` : "文件中没有可用档案");
        return;
      }
      persistBirthProfiles(mergeBirthProfiles(getBirthProfilesSnapshot(), entries));
      setImportStatus(`已导入 ${entries.length} 条${skipped ? `，跳过 ${skipped} 条` : ""}`);
    }).catch(() => setImportStatus("导入失败：无法读取文件"));
  };
  const overwriteBirthProfile = (id: string) => {
    const target = birthProfiles.find((item) => item.id === id);
    persistBirthProfiles(birthProfiles.map((item) => (item.id === id ? { ...item, profile: formState } : item)));
    setConfirmingOverwriteId(null);
    if (target) setImportStatus(`已用当前盘面资料更新「${target.name}」`);
  };
  const toggleBirthPin = (id: string) => {
    const next = pinnedBirthId === id ? null : id;
    try {
      if (next) localStorage.setItem(BIRTH_LIBRARY_PIN_KEY, next);
      else localStorage.removeItem(BIRTH_LIBRARY_PIN_KEY);
    } catch { /* optional */ }
    emitAppStorageChange();
    const target = birthProfiles.find((item) => item.id === id);
    if (target) setImportStatus(next ? `已置顶「${target.name}」` : `已取消置顶「${target.name}」`);
  };
  const [agentResultCopied, setAgentResultCopied] = useState(false);
  const [quickChartMode, setQuickChartMode] = useState<"single" | "series">("single");
  const [parametersOpen, setParametersOpen] = useState(false);
  const parameterSnapshot = useRef<{ profile: ProfileInput; settings: QimenSettings; sequence: ChartSequenceInput; quick: "single" | "series" } | null>(null);
  const cancelParameters = useCallback(() => {
    const saved = parameterSnapshot.current;
    if (saved) { setFormState(saved.profile); setQimenSettings(saved.settings); setSequenceFormState(saved.sequence); setQuickChartMode(saved.quick); }
    setError(null);
    setParametersOpen(false);
  }, []);
  const parametersPopoverRef = useRef<HTMLElement | null>(null);
  const [researchTool, setResearchTool] = useState<ResearchTool>("trend");
  const [qimenVerificationRows, setQimenVerificationRows] = useState<VerificationRow[]>([]);
  const [platformWorkspace, setPlatformWorkspace] = useState<PlatformWorkspaceState>({
    status: "checking",
    session: null,
    profile: null,
    usage: null,
    error: null,
  });
  const [klineAiContent, setKlineAiContent] = useState("");
  const [klineAiKind, setKlineAiKind] = useState<KlineKind | null>(null);
  const [klineAiError, setKlineAiError] = useState<string | null>(null);
  const [klineAiLoading, setKlineAiLoading] = useState(false);
  const [compatibilityLoading, setCompatibilityLoading] = useState(false);
  const [baziPairOpen, setBaziPairOpen] = useState(false);
  const [baziInitialTab, setBaziInitialTab] = useState<"board" | "pair" | undefined>(undefined);
  const [hdInitialTab, setHdInitialTab] = useState<"graph" | "overlay" | undefined>(undefined);
  const [pairInviteCopied, setPairInviteCopied] = useState(false);
  const [pairInviteBanner, setPairInviteBanner] = useState<string | null>(null);
  const inviteAppliedRef = useRef(false);
  const [chartAnalysisOpen, setChartAnalysisOpen] = useState(false);
  const [sourceLibraryOpen, setSourceLibraryOpen] = useState(false);
  // 布局自解释：首屏不主动弹出说明横幅或阻断式遮罩，仅在用户点「使用说明」时按需展开。
  const firstRunGuide = useFirstRunGuide();
  const [guideReopened, setGuideReopened] = useState(false);
  const guideVisible = guideReopened;
  // 分步高亮指引（仅在用户点「高亮指引」时按需挂载）。
  const [tourOpen, setTourOpen] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  const [tourAutoStarted, setTourAutoStarted] = useState(false);

  // Keep the original profile summary for onboarding. The toolbar below
  // uses the visible chart time instead, including the selected sequence item.
  const profileMeta = useMemo(() => {
    const datetime = normalizedProfile.normalized.datetime.replace("T", " ").slice(0, 16);
    const city = normalizedProfile.original.location?.city ?? "未设出生地";
    return { datetime, city, label: `${city} · ${datetime}` };
  }, [normalizedProfile]);
  const [mobileAccountOpen, setMobileAccountOpen] = useState(false);
  const [appDownloadOpen, setAppDownloadOpen] = useState(false);
  const isMobile = useIsMobileViewport();
  const [productCenterOpen, setProductCenterOpen] = useState(false);
  const [platformLoginBusy, setPlatformLoginBusy] = useState(false);
  const [platformLoginError, setPlatformLoginError] = useState<string | null>(null);
  const clock = useResolvedClock(initialNow);
  const initialClockSeeded = useRef(Boolean(initialNow));
  const clockReconciledRef = useRef(false);
  // Replace the hydration-safe defaults with the visitor's real clock and time
  // zone exactly once. When `initialNowIso` was supplied by the server, only
  // reconcile if the visitor's browser time zone differs from `HYDRATION_SAFE_TIME_ZONE`.
  useEffect(() => {
    if (!clock.resolved || clockReconciledRef.current || inviteAppliedRef.current) return;
    if (initialClockSeeded.current && clock.timeZone === HYDRATION_SAFE_TIME_ZONE) {
      clockReconciledRef.current = true;
      return;
    }
    clockReconciledRef.current = true;
    const currentState = getInitialState(clock.now, clock.timeZone);
    setFormState(currentState.defaultInput);
    setPartnerFormState((current) => ({
      ...current,
      timeZone: currentState.defaultInput.timeZone,
      gender: current.datetime ? current.gender : (currentState.defaultInput.gender === "male" ? "female" : "male"),
    }));
    setQimenSettings(currentState.defaultQimenSettings);
    setSequenceFormState(currentState.defaultSequenceInput);
    setNormalizedProfile(currentState.normalizedProfile);
    setQimenChart(currentState.qimenChart);
    setBaziChart(currentState.baziChart);
    setZiweiChart(currentState.ziweiChart);
    setError(currentState.error);
    setSelectedPalace(currentState.qimenChart?.raw.palaces[0]?.position ?? null);
  }, [clock]);

  useEffect(() => {
    let active = true;
    const restoreOAuthCallback = async () => {
      if (typeof window === "undefined") return;
      const callback = parsePlatformOAuthCallback(`${window.location.pathname}${window.location.search}`);
      if (!callback) return;
      const clearCallback = () => {
        window.history.replaceState(window.history.state, document.title, "/paipan");
      };
      try {
        const oauthRequest = consumePlatformOAuthRequest(callback.state);
        if (!oauthRequest) throw new Error("登录授权已过期或来源校验失败，请返回首页重新登录。");
        const redirectUri = `${window.location.origin}${PLATFORM_OAUTH_CALLBACK_PATH}`;
        const response = await fetch("/api/platform/session", {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: callback.code,
            verifier: oauthRequest.verifier,
            redirect_uri: redirectUri,
          }),
        });
        const result = await response.json().catch(() => ({})) as {
          session?: PlatformSession;
          profile?: PlatformProfile;
          csrf_token?: string;
          error?: string;
        };
        if (!response.ok || !result.session) {
          throw new Error(result.error ?? "平台登录交换失败，请重试。");
        }
        const session = {
          ...result.session,
          access_token: "",
          refresh_token: "",
          csrf_token: result.csrf_token ?? "",
        };
        savePlatformSession(session);
        clearCallback();
        const access = await restorePlatformAccessState(session);
        const [usageResult] = await Promise.allSettled([
          fetchPlatformUsage(access.session.access_token, AGENT_USAGE_METRIC),
        ]);
        if (!active) return;
        const usage = usageResult.status === "fulfilled" ? usageResult.value : null;
        setPlatformWorkspace({
          status: "authenticated",
          session: access.session,
          profile: access.profile ?? result.profile ?? null,
          usage,
          error: usageResult.status === "rejected" ? "账户用量暂时读取失败，请稍后重试。" : null,
        });
        if (usage) {
          setAgentState((current) => Object.fromEntries(Object.entries(current).map(([key, state]) => [
            key,
            { ...state, usageAvailable: usage.available, usageConsumed: usage.consumed },
          ])) as Record<WorkbenchMode, AgentModeState>);
        }
      } catch (error) {
        if (!loadPlatformSession()) clearPlatformSession();
        clearCallback();
        if (!active) return;
        setPlatformWorkspace((current) => ({
          ...current,
          status: "unauthenticated",
          session: null,
          profile: null,
          usage: null,
          error: error instanceof Error ? error.message : "恢复平台登录失败。",
        }));
      }
    };
    void restoreOAuthCallback();
    return () => { active = false; };
  }, [platformConfig]);

  const partnerNormalizedProfile = useMemo(() => {
    if (!partnerFormState.datetime.trim()) return null;
    try { return normalizeProfileInput(partnerFormState); } catch { return null; }
  }, [partnerFormState]);
  const partnerBaziChart = useMemo(() => partnerNormalizedProfile ? buildBaziChartFromProfile(partnerNormalizedProfile) : null, [partnerNormalizedProfile]);
  const compatibility = useMemo(() => baziChart && partnerBaziChart ? buildBaziCompatibility(baziChart, partnerBaziChart) : null, [baziChart, partnerBaziChart]);

  const activeQimenChart = sequence[selectedSequenceIndex]?.chart ?? qimenChart;
  // Four 20-chart 奇门 sequences, measured at ~33 ms on this machine. The only
  // consumer is the `research` mode panel, so on the default load — mode
  // `qimen` — the whole thing is built and thrown away, and then built again
  // when the mount effect swaps in the real clock. Build it only when something
  // can actually render it.
  const klineSeriesVisible = mode === "research";
  const relationshipKlines = useMemo(() => {
    if (!klineSeriesVisible) return EMPTY_RELATIONSHIP_KLINES;
    const start = formState.datetime;
    const zone = formState.timeZone;
    try {
      return {
        "double-hour": buildQimenKline(buildChartSequenceByCount(start, zone, "double-hour", 20, qimenSettings), "relationship", "double-hour"),
        day: buildQimenKline(buildChartSequenceByCount(start, zone, "day", 20, qimenSettings), "relationship", "day"),
        month: buildQimenKline(buildChartSequenceByCount(start, zone, "month", 20, qimenSettings), "relationship", "month"),
        year: buildQimenKline(buildChartSequenceByCount(start, zone, "year", 20, qimenSettings), "relationship", "year"),
      };
    } catch {
      return EMPTY_RELATIONSHIP_KLINES;
    }
  }, [klineSeriesVisible, formState.datetime, formState.timeZone, qimenSettings]);
  const relationshipKline = relationshipKlines["double-hour"];
  const activeModeMeta = MODE_META[mode];
  useEffect(() => {
    let cancelled = false;
    const loadPlatformWorkspace = async () => {
      if (typeof window !== "undefined" && parsePlatformOAuthCallback(`${window.location.pathname}${window.location.search}`)) {
        // The callback effect owns this mount while the authorization code is exchanged.
        return;
      }
      if (!platformConfig) {
        setPlatformWorkspace((current) => ({ ...current, status: "error", error: "平台接入配置缺失，暂时无法登录或使用 AI 分析。" }));
        return;
      }

      // `loadPlatformSession` only knows about local storage. If its record was
      // evicted (private mode, a storage-capped/ITP browser, a manual clear) the
      // httpOnly bridge cookies may still carry a live session, so recover from
      // them before declaring the account unauthenticated.
      let session = loadPlatformSession();
      if (!session && hasBridgeSessionHint()) {
        try {
          session = await recoverPlatformSessionFromBridge();
        } catch {
          session = null;
        }
      }
      if (!session) {
        if (cancelled) return;
        setPlatformWorkspace({ status: "unauthenticated", session: null, profile: null, usage: null, error: null });
        return;
      }

      // Only session restoration can invalidate the account; usage is independent.
      let access: Awaited<ReturnType<typeof restorePlatformAccessState>>;
      try {
        access = await restorePlatformAccessState(session);
      } catch (nextError) {
        if (cancelled) return;
        const message = nextError instanceof Error ? nextError.message : "平台登录状态已失效。";
        // `restorePlatformAccessState` clears the stored record only once the
        // refresh token is genuinely past its expiry. If the record survives,
        // this was a transient failure and the next load can recover — keep the
        // account visible instead of bouncing the user to the login screen.
        const retained = loadPlatformSession();
        if (cancelled) return;
        setPlatformWorkspace({
          status: retained ? "authenticated" : "unauthenticated",
          session: retained,
          profile: null,
          usage: null,
          error: message,
        });
        return;
      }

      const [usageResult] = await Promise.allSettled([
        fetchPlatformUsage(access.session.access_token, AGENT_USAGE_METRIC),
      ]);
      if (cancelled) return;
      const usage = usageResult.status === "fulfilled" ? usageResult.value : null;
      setPlatformWorkspace({
        status: "authenticated",
        session: access.session,
        profile: access.profile,
        usage,
        error: usageResult.status === "rejected" ? "账户用量暂时读取失败，请稍后重试。" : null,
      });
      if (usage) {
        setAgentState((current) => Object.fromEntries(Object.entries(current).map(([key, state]) => [
          key,
          { ...state, usageAvailable: usage.available, usageConsumed: usage.consumed },
        ])) as Record<WorkbenchMode, AgentModeState>);
      }
    };

    void loadPlatformWorkspace();
    return () => {
      cancelled = true;
    };
  }, [platformConfig]);

  const handlePlatformLogin = async () => {
    if (typeof window === "undefined" || platformLoginBusy) return;
    setPlatformLoginBusy(true);
    setPlatformLoginError(null);
    try {
      const login = await preparePlatformOAuthLogin(platformConfig, window.location.origin);
      savePlatformOAuthRequest(login.request);
      window.location.assign(login.url);
    } catch (loginError) {
      setPlatformLoginBusy(false);
      setPlatformLoginError(loginError instanceof Error ? loginError.message : "无法打开统一登录，请稍后重试。");
    }
  };

  const handlePlatformLogout = async () => {
    const session = platformWorkspace.session;
    try {
      if (session) await revokePlatformSession(session.access_token);
    } catch {
      // The local session is cleared even if the platform logout request has expired.
    }
    await fetch("/api/platform/session", { method: "DELETE" }).catch(() => undefined);
    clearPlatformSession();
    clearActiveAgentSession();
    setPlatformWorkspace((current) => ({ ...current, status: "unauthenticated", session: null, profile: null, usage: null }));
    setAgentState((current) => Object.fromEntries(Object.entries(current).map(([key, state]) => [
      key,
      { ...state, usageAvailable: 0, usageConsumed: 0 },
    ])) as Record<WorkbenchMode, AgentModeState>);
  };

  const qimenStructuredText = useMemo(() => {
    if (!activeQimenChart) {
      return "";
    }

    return serializeChartToStructuredText(activeQimenChart, selectedPalace);
  }, [activeQimenChart, selectedPalace]);

  const baziStructuredText = useMemo(
    () => (baziChart ? serializeBaziToStructuredText(baziChart) : ""),
    [baziChart],
  );
  const ziweiStructuredText = useMemo(
    () => (ziweiChart ? serializeZiweiToStructuredText(ziweiChart) : ""),
    [ziweiChart],
  );
  const astroChart = useMemo<AstroChart>(() => buildAstroChart(normalizedProfile), [normalizedProfile]);
  const humanDesignChart = useMemo<HumanDesignChart>(() => buildHumanDesignChart(normalizedProfile), [normalizedProfile]);
  const [tarotSeed, setTarotSeed] = useState<string | undefined>(undefined);
  const [tarotSpreadId, setTarotSpreadId] = useState<TarotSpreadId>("three-card");
  const tarotReading = useMemo<TarotReading>(() => buildTarotReading(normalizedProfile, tarotSeed, tarotSpreadId), [normalizedProfile, tarotSeed, tarotSpreadId]);
  const astroStructuredText = useMemo(() => serializeAstroToStructuredText(astroChart), [astroChart]);
  const humanDesignStructuredText = useMemo(() => serializeHumanDesignToStructuredText(humanDesignChart), [humanDesignChart]);
  const tarotStructuredText = useMemo(() => serializeTarotToStructuredText(tarotReading), [tarotReading]);
  const fourthWayStructuredText = useMemo(() => serializeFourthWayToStructuredText(FOURTH_WAY_CONTENT), []);
  const [harmonic, setHarmonic] = useState(5);
  const harmonicChart = useMemo(() => buildHarmonicChart(normalizedProfile, harmonic), [normalizedProfile, harmonic]);
  const harmonicStructuredText = useMemo(() => serializeHarmonicToStructuredText(harmonicChart), [harmonicChart]);
  const [huangjiYear, setHuangjiYear] = useState(() => String(Number(initialState.normalizedProfile.normalized.datetime.slice(0, 4)) || new Date().getFullYear()));
  const huangjiChronology = useMemo(() => {
    try { return calculateHuangjiChronology(parseHistoricalYear(huangjiYear)); } catch { return null; }
  }, [huangjiYear]);
  const huangjiFallback = useMemo(() => {
    const year = Number(normalizedProfile.normalized.datetime.slice(0, 4)) || new Date().getFullYear();
    return calculateHuangjiChronology({ era: "CE", year });
  }, [normalizedProfile]);
  const huangjiValue = huangjiChronology ?? huangjiFallback;
  const huangjiStructuredText = useMemo(() => serializeHuangjiToStructuredText(huangjiValue), [huangjiValue]);
  const qizhengResult = useMemo(() => captureCalculation(() => buildQizhengChart(normalizedProfile)), [normalizedProfile]);
  const qizhengChart = qizhengResult.value;
  const qizhengStructuredText = useMemo(() => qizhengChart ? serializeQizhengToStructuredText(qizhengChart) : `七政四余计算失败：${qizhengResult.error}`, [qizhengChart, qizhengResult.error]);
  const [sacredPatternId, setSacredPatternId] = useState("flower");
  const [sacredSteps, setSacredSteps] = useState(2);
  const sacredStructuredText = useMemo(() => serializeSacredGeometryToStructuredText(sacredPatternId, sacredSteps), [sacredPatternId, sacredSteps]);
  const [runeSeed, setRuneSeed] = useState("runes");
  const [runeSpreadId, setRuneSpreadId] = useState<SpreadId>("three");
  const runeReading = useMemo(() => buildRuneReading(runeSeed, runeSpreadId), [runeSeed, runeSpreadId]);
  const runesStructuredText = useMemo(() => serializeRunesToStructuredText(runeReading), [runeReading]);
  const [mayaDate, setMayaDate] = useState(() => initialState.normalizedProfile.normalized.datetime.slice(0, 10));
  const mayaChart = useMemo(() => buildMayaChart(mayaDate), [mayaDate]);
  const mayaStructuredText = useMemo(() => serializeMayaToStructuredText(mayaChart), [mayaChart]);
  const [vedicVarga, setVedicVarga] = useState("D9");
  const vedicResult = useMemo(() => captureCalculation(() => buildVedicChart(normalizedProfile)), [normalizedProfile]);
  const vedicChart = vedicResult.value;
  const vedicStructuredText = useMemo(() => vedicChart ? serializeVedicToStructuredText(vedicChart) : `吠陀分盘计算失败：${vedicResult.error}`, [vedicChart, vedicResult.error]);
  const [qabalahInput, setQabalahInput] = useState("יהוה");
  const qabalahReading = useMemo(() => buildQabalahReading(qabalahInput), [qabalahInput]);
  const qabalahStructuredText = useMemo(() => serializeQabalahToStructuredText(qabalahReading), [qabalahReading]);
  const [taiyiYear, setTaiyiYear] = useState(() => String(Number(initialState.normalizedProfile.normalized.datetime.slice(0, 4)) || new Date().getFullYear()));
  const [taiyiCycle, setTaiyiCycle] = useState(360);
  const [taiyiDun, setTaiyiDun] = useState<"auto" | "阳遁" | "阴遁">("auto");
  const [taiyiRuJu, setTaiyiRuJu] = useState("");
  const taiyiChart = useMemo(() => {
    const enteredYear = Number(taiyiYear);
    const year = enteredYear && Number.isSafeInteger(enteredYear) && Number.isSafeInteger(accumulatedYears(enteredYear))
      ? enteredYear : new Date().getFullYear();
    const override = Number(taiyiRuJu);
    return buildTaiyiChart({ year, cycle: taiyiCycle, dun: taiyiDun, ruJu: Number.isInteger(override) && taiyiRuJu.trim() !== "" ? Math.min(72, Math.max(1, override)) : null });
  }, [taiyiYear, taiyiCycle, taiyiDun, taiyiRuJu]);
  const taiyiStructuredText = useMemo(() => serializeTaiyiToStructuredText(taiyiChart), [taiyiChart]);
  const [akashaMass, setAkashaMass] = useState("5.9722e24");
  const [akashaSources, setAkashaSources] = useState(3);
  const [akashaFragment, setAkashaFragment] = useState(0.25);
  const akashaChart = useMemo(
    () => buildAkashaChart({ massKg: Number(akashaMass) || 1, sourceCount: akashaSources, fragment: akashaFragment }),
    [akashaMass, akashaSources, akashaFragment],
  );
  const akashaStructuredText = useMemo(() => serializeAkashaToStructuredText(akashaChart), [akashaChart]);
  const ziweiFlyingChart = useMemo(() => buildZiweiFlyingChart(normalizedProfile), [normalizedProfile]);
  const ziweiFlyingStructuredText = useMemo(() => serializeZiweiFlyingToStructuredText(ziweiFlyingChart), [ziweiFlyingChart]);
  // 流年初值取出生年（水合安全：不用 new Date() 直接渲染），与皇极/太乙同一写法。
  const tcmDefaultYear = Number(initialState.normalizedProfile.normalized.datetime.slice(0, 4)) || new Date().getFullYear();
  const [tcmYear, setTcmYear] = useState(() => String(tcmDefaultYear));
  const tcmView = useMemo(
    () => {
      if (!baziChart) return null;
      const year = Number(tcmYear);
      return buildTcmYunqiView(baziChart, Number.isSafeInteger(year) && year >= 1 && year <= 9998 ? year : tcmDefaultYear);
    },
    [baziChart, tcmYear, tcmDefaultYear],
  );
  const tcmStructuredText = useMemo(
    () => (tcmView ? serializeTcmToStructuredText(tcmView) : ""),
    [tcmView],
  );
  useEffect(() => {
    setMayaDate(normalizedProfile.normalized.datetime.slice(0, 10));
  }, [normalizedProfile]);
  const [uranianSettings, setUranianSettings] = useState<DialSettings>({ modulus: 90, orb: 1.5 });
  const uranianChart = useMemo(() => buildUranianChart(normalizedProfile, astroChart, uranianSettings), [normalizedProfile, astroChart, uranianSettings]);
  const uranianStructuredText = useMemo(() => serializeUranianToStructuredText(uranianChart), [uranianChart]);

  const researchData = useMemo<ResearchWorkspaceData | null>(() => {
    try {
      const verification = buildVerificationData({
        profile: normalizedProfile,
        qimen: qimenChart,
        bazi: baziChart,
        ziwei: ziweiChart,
      });
      // Build a new array instead of assigning to `verification.rows`. The
      // builder returns a fresh object today, so the assignment happens to be
      // harmless — but a memo result is the memo's value, and the moment the
      // builder caches, or a second memo shares the object, the mutation would
      // leak into an unrelated render.
      const rows: VerificationRow[] = [
        ...verification.rows.filter((item) => item.system !== "奇门" || item.field !== "参考引擎"),
        ...qimenVerificationRows,
      ];
      if (qimenChart && qimenVerificationRows.length === 0) {
        rows.push({
          system: "奇门",
          field: "参考引擎",
          primary: qimenChart.engine,
          reference: "taibu-core/qimen",
          status: "unavailable",
          note: "参考盘正在计算。",
        });
      }
      return {
        trend: buildLifeTrendData(normalizedProfile),
        verification: { ...verification, rows },
        daliuren: buildDaliurenResearch(normalizedProfile),
      };
    } catch (nextError) {
      console.error("research workspace generation failed", nextError);
      return null;
    }
  }, [normalizedProfile, qimenChart, baziChart, ziweiChart, qimenVerificationRows]);

  const lifeKline = useMemo(
    () => researchData ? lifeTrendToKlineSeries(researchData.trend) : buildQimenKline([], "life"),
    [researchData],
  );

  useEffect(() => {
    let cancelled = false;
    setQimenVerificationRows([]);
    if (!qimenChart) return () => undefined;
    void buildQimenReferenceVerification(normalizedProfile, qimenChart)
      .then((rows) => {
        if (!cancelled) setQimenVerificationRows(rows);
      })
      .catch(() => {
        if (!cancelled) setQimenVerificationRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [normalizedProfile, qimenChart]);

  const researchContext = useMemo(() => {
    if (!researchData) return { text: "", json: "" };
    const value = researchData[researchTool];
    if (researchTool === "trend") {
      const trend = researchData.trend;
      return {
        text: [
          "研究工具：人生趋势",
          `起运：${trend.startAgeDetail}`,
          `方向：${trend.direction === "forward" ? "顺排" : "逆排"}`,
          trend.disclaimer,
          ...trend.points.map((point) => `${point.year}（${point.age}岁） ${point.ganZhi} / 大运${point.dayunGanZhi} O${point.open} H${point.high} L${point.low} C${point.close}；${point.signals.map((signal) => `${signal.kind === "support" ? "支持" : "待核"}:${signal.text}`).join("；")}`),
        ].join("\n"),
        json: JSON.stringify(value),
      };
    }
    if (researchTool === "verification") {
      return {
        text: ["研究工具：算法核验", researchData.verification.disclaimer, ...researchData.verification.rows.map((item) => `${item.system}/${item.field}：主引擎=${item.primary}；参考引擎=${item.reference}；状态=${item.status}；${item.note}`)].join("\n"),
        json: JSON.stringify(value),
      };
    }
    return {
      text: researchData.daliuren?.text ?? "",
      json: JSON.stringify(researchData.daliuren?.json ?? {}),
    };
  }, [researchData, researchTool]);

  const structuredText = useMemo(() => {
    switch (mode) {
      case "qimen":
        return qimenStructuredText;
      case "bazi":
        return baziStructuredText;
      case "ziwei":
        return ziweiStructuredText;
      case "combined":
        return serializeCombinedToStructuredText({
          input: normalizedProfile,
          qimen: qimenChart
            ? {
                format: "qmdj-llm-compact-v1",
                payload: JSON.parse(serializeChartToCompactJson(qimenChart)),
                structuredText: serializeChartToStructuredText(qimenChart),
              }
            : undefined,
          bazi: baziChart
            ? {
                format: "bazi-llm-compact-v1",
                payload: JSON.parse(serializeBaziToCompactJson(baziChart)),
                structuredText: baziStructuredText,
              }
            : undefined,
          ziwei: ziweiChart
            ? {
                format: "ziwei-llm-compact-v2",
                payload: JSON.parse(serializeZiweiToCompactJson(ziweiChart)),
                structuredText: ziweiStructuredText,
              }
            : undefined,
        });
      case "research":
        return researchContext.text;
      case "astro":
        return astroStructuredText;
      case "human-design":
        return humanDesignStructuredText;
      case "tarot":
        return tarotStructuredText;
      case "fourth-way":
        return fourthWayStructuredText;
      case "harmonic":
        return harmonicStructuredText;
      case "huangji":
        return huangjiStructuredText;
      case "qizheng":
        return qizhengStructuredText;
      case "sacred-geometry":
        return sacredStructuredText;
      case "runes":
        return runesStructuredText;
      case "uranian":
        return uranianStructuredText;
      case "maya":
        return mayaStructuredText;
      case "vedic":
        return vedicStructuredText;
      case "qabalah":
        return qabalahStructuredText;
      case "taiyi-shenshu":
        return taiyiStructuredText;
      case "akasha":
        return akashaStructuredText;
      case "ziwei-flying":
        return ziweiFlyingStructuredText;
      case "bazi-tcm":
        return tcmStructuredText;
    }
  }, [
    mode,
    normalizedProfile,
    qimenChart,
    baziChart,
    ziweiChart,
    qimenStructuredText,
    baziStructuredText,
    ziweiStructuredText,
    researchContext.text,
    astroStructuredText,
    humanDesignStructuredText,
    tarotStructuredText,
    fourthWayStructuredText,
    harmonicStructuredText,
    huangjiStructuredText,
    qizhengStructuredText,
    sacredStructuredText,
    runesStructuredText,
    uranianStructuredText,
    mayaStructuredText,
    vedicStructuredText,
    qabalahStructuredText,
    taiyiStructuredText,
    akashaStructuredText,
    ziweiFlyingStructuredText,
    tcmStructuredText,
  ]);

  const jsonPayload = useMemo(() => {
    switch (mode) {
      case "qimen":
        if (sequence.length > 0) {
          return serializeSequenceToCompactJson(sequence);
        }

        return activeQimenChart ? serializeChartToCompactJson(activeQimenChart) : "";
      case "bazi":
        return baziChart ? serializeBaziToCompactJson(baziChart) : "";
      case "ziwei":
        return ziweiChart ? serializeZiweiToCompactJson(ziweiChart) : "";
      case "combined":
        return serializeCombinedToCompactJson({
          input: normalizedProfile,
          qimen: qimenChart
            ? {
                format: "qmdj-llm-compact-v1",
                payload: JSON.parse(serializeChartToCompactJson(qimenChart)),
              }
            : undefined,
          bazi: baziChart
            ? {
                format: "bazi-llm-compact-v1",
                payload: JSON.parse(serializeBaziToCompactJson(baziChart)),
              }
            : undefined,
          ziwei: ziweiChart
            ? {
                format: "ziwei-llm-compact-v2",
                payload: JSON.parse(serializeZiweiToCompactJson(ziweiChart)),
              }
            : undefined,
        });
      case "research":
        return researchContext.json;
      case "astro":
        return serializeAstroToCompactJson(astroChart);
      case "human-design":
        return serializeHumanDesignToCompactJson(humanDesignChart);
      case "tarot":
        return serializeTarotToCompactJson(tarotReading);
      case "fourth-way":
        return serializeFourthWayToCompactJson(FOURTH_WAY_CONTENT);
      case "harmonic":
        return serializeHarmonicToCompactJson(harmonicChart);
      case "huangji":
        return serializeHuangjiToCompactJson(huangjiValue);
      case "qizheng":
        return qizhengChart ? serializeQizhengToCompactJson(qizhengChart) : JSON.stringify({ error: qizhengResult.error });
      case "sacred-geometry":
        return serializeSacredGeometryToCompactJson(sacredPatternId, sacredSteps);
      case "runes":
        return serializeRunesToCompactJson(runeReading);
      case "uranian":
        return serializeUranianToCompactJson(uranianChart);
      case "maya":
        return serializeMayaToCompactJson(mayaChart);
      case "vedic":
        return vedicChart ? serializeVedicToCompactJson(vedicChart) : JSON.stringify({ error: vedicResult.error });
      case "qabalah":
        return serializeQabalahToCompactJson(qabalahReading);
      case "taiyi-shenshu":
        return serializeTaiyiToCompactJson(taiyiChart);
      case "akasha":
        return serializeAkashaToCompactJson(akashaChart);
      case "ziwei-flying":
        return serializeZiweiFlyingToCompactJson(ziweiFlyingChart);
      case "bazi-tcm":
        return tcmView ? serializeTcmToCompactJson(tcmView) : "";
    }
  }, [mode, sequence, activeQimenChart, normalizedProfile, qimenChart, baziChart, ziweiChart, researchContext.json, astroChart, humanDesignChart, tarotReading, harmonicChart, huangjiValue, qizhengChart, sacredPatternId, sacredSteps, runeReading, uranianChart, mayaChart, vedicChart, qizhengResult.error, vedicResult.error, qabalahReading, taiyiChart, akashaChart, ziweiFlyingChart, tcmView]);

  const agentLiteratureContext = useMemo(() => {
    if ((mode !== "bazi" && mode !== "combined") || !structuredText || !jsonPayload) {
      return "";
    }

    return selectBaziClassicsContext({
      question: agentState[mode].question,
      structuredText,
      jsonPayload,
      limit: 3,
    });
  }, [agentState, jsonPayload, mode, structuredText]);

  const applyWorkbenchCharts = (
    nextInput: ProfileInput,
    nextSettings: QimenSettings,
    options?: {
      nextSequence?: ChartSequenceItem[];
      nextSelectedSequenceIndex?: number;
    },
  ) => {
    const nextCharts = buildWorkbenchCharts(nextInput, nextSettings);
    const resolvedSequence = options?.nextSequence ?? [];
    const resolvedSequenceIndex =
      options?.nextSelectedSequenceIndex !== undefined
        ? Math.min(options.nextSelectedSequenceIndex, Math.max(resolvedSequence.length - 1, 0))
        : 0;
    const nextActiveChart =
      resolvedSequence[resolvedSequenceIndex]?.chart ?? nextCharts.qimenChart;

    setNormalizedProfile(nextCharts.normalizedProfile);
    setTarotSeed(undefined);
    setQimenChart(nextCharts.qimenChart);
    setBaziChart(nextCharts.baziChart);
    setZiweiChart(nextCharts.ziweiChart);
    setSequence(resolvedSequence);
    setSelectedSequenceIndex(resolvedSequence.length > 0 ? resolvedSequenceIndex : 0);
    setSelectedPalace((current) =>
      current && nextActiveChart.palaceMap[current]
        ? current
        : nextActiveChart.raw.palaces[0]?.position ?? null,
    );
    setAgentState((current) => ({
      qimen: { ...current.qimen, content: "", model: null, error: null, loading: false },
      bazi: { ...current.bazi, content: "", model: null, error: null, loading: false },
      ziwei: { ...current.ziwei, content: "", model: null, error: null, loading: false },
      combined: { ...current.combined, content: "", model: null, error: null, loading: false },
      research: { ...current.research, content: "", model: null, error: null, loading: false },
      astro: { ...current.astro, content: "", model: null, error: null, loading: false },
      "human-design": { ...current["human-design"], content: "", model: null, error: null, loading: false },
      tarot: { ...current.tarot, content: "", model: null, error: null, loading: false },
      "fourth-way": { ...current["fourth-way"], content: "", model: null, error: null, loading: false },
      harmonic: { ...current.harmonic, content: "", model: null, error: null, loading: false },
      huangji: { ...current.huangji, content: "", model: null, error: null, loading: false },
      qizheng: { ...current.qizheng, content: "", model: null, error: null, loading: false },
      "sacred-geometry": { ...current["sacred-geometry"], content: "", model: null, error: null, loading: false },
      uranian: { ...current.uranian, content: "", model: null, error: null, loading: false },
      maya: { ...current.maya, content: "", model: null, error: null, loading: false },
      vedic: { ...current.vedic, content: "", model: null, error: null, loading: false },
      qabalah: { ...current.qabalah, content: "", model: null, error: null, loading: false },
      "taiyi-shenshu": { ...current["taiyi-shenshu"], content: "", model: null, error: null, loading: false },
      akasha: { ...current.akasha, content: "", model: null, error: null, loading: false },
      "ziwei-flying": { ...current["ziwei-flying"], content: "", model: null, error: null, loading: false },
      "bazi-tcm": { ...current["bazi-tcm"], content: "", model: null, error: null, loading: false },
      runes: { ...current.runes, content: "", model: null, error: null, loading: false },
    }));
    setError(null);
  };

  const handleGenerate = (nextInput: ProfileInput, options?: { explicitBirth?: boolean }) => {
    setFormState(nextInput);
    setSequenceFormState((current) => syncSequenceWindowToStart(current, nextInput.datetime));
    setCopyState("idle");

    if (!hasValidTrueSolarLongitude(nextInput)) {
      setError("真太阳时需要填写有效的出生地经度（-180° 至 180°）。");
      return;
    }

    try {
      applyWorkbenchCharts(nextInput, qimenSettings);
      setHasExplicitChart(true);
      const todayKey = formatLocalDateKey(clock.now);
      const inputDateKey = nextInput.datetime.slice(0, 10);
      const isExplicitBirth =
        options?.explicitBirth !== undefined
          ? options.explicitBirth
          : BIRTH_CHART_MODES.has(mode) || inputDateKey !== todayKey;
      if (isExplicitBirth) {
        setHasExplicitBirthChart(true);
      }
      const nextHistory: ChartHistoryEntry[] = [{ id: crypto.randomUUID(), mode, profile: nextInput, createdAt: Date.now() }, ...chartHistory].slice(0, 50);
      const serialized = JSON.stringify(nextHistory);
      chartHistoryCacheRaw = serialized;
      chartHistoryCacheVal = nextHistory;
      try { localStorage.setItem(CHART_HISTORY_KEY, serialized); } catch { /* optional */ }
      emitAppStorageChange();
      setParametersOpen(false);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "生成排盘失败。");
      // Keep the last successful reading visible while the input is corrected.
    }
  };

  const handleGenerateSequence = (nextInput: ChartSequenceInput) => {
    setCopyState("idle");

    if (!hasValidTrueSolarLongitude(formState)) {
      setError("真太阳时需要填写有效的出生地经度（-180° 至 180°）。");
      return;
    }

    try {
      const nextProfile = toProfileFromSequenceInput(formState, nextInput);
      const nextSequence = buildChartSequence(nextInput, qimenSettings);
      setMode("qimen");
      setSequenceFormState(nextInput);
      setFormState(nextProfile);
      setHasExplicitChart(true);
      applyWorkbenchCharts(nextProfile, qimenSettings, {
        nextSequence,
        nextSelectedSequenceIndex: 0,
      });
      setParametersOpen(false);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "生成序列失败。");
      setSequence([]);
      setSelectedSequenceIndex(0);
    }
  };

  const handleSelectSequenceItem = (index: number) => {
    const nextChart = sequence[index]?.chart;
    setSelectedSequenceIndex(index);
    setSelectedPalace(nextChart?.raw.palaces[0]?.position ?? null);
  };

  // 排盘口径（用局法/节气/遁type/局数/年分界）不在这里直接重排：
  // 调整盘面是一个草稿面板（打开时快照、取消时回滚、点「应用并重新排盘」才生效），
  // 所以 ChartForm 只回写 setQimenSettings，重排统一走 handleGenerate / handleGenerateSequence。

  const handleModeChange = (nextMode: WorkbenchMode) => {
    setMode(nextMode);
    setCopyState("idle");
    setClassicWorkspace(null);
    setParametersOpen(false);
    setToolsMenuOpen(false);
    if (nextMode !== "bazi") setBaziInitialTab(undefined);
    if (nextMode !== "human-design") setHdInitialTab(undefined);
    const cleanedTrinity = clearTrinityNavigationKeys();
    setTrinityContext(cleanedTrinity);
    syncUrlModeParam(nextMode);
  };

  const handleClassicWorkspaceOpen = (kind: "daliuren") => {
    // The classic board is a research tool rather than a new Agent mode.
    // Reuse the existing gated research Agent so its exact structured text and
    // compact JSON stay attached to the selected method.
    setMode("research");
    setResearchTool(kind);
    setClassicWorkspace(kind);
    setParametersOpen(false);
    setToolsMenuOpen(false);
    const cleanedTrinity = clearTrinityNavigationKeys();
    setTrinityContext(cleanedTrinity);
    syncUrlModeParam(kind);
  };

  const handleCopyText = async () => {
    if (!structuredText) {
      return;
    }

    try {
      await navigator.clipboard.writeText(structuredText);
      setCopyState("text");
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopyState((cur) => (cur === "text" ? "idle" : cur));
      }, 2200);
    } catch {
      setError("复制失败，请检查浏览器剪贴板权限或通过「工具 → 复制盘面资料」手动复制。");
    }
  };

  const handleCopyJson = async () => {
    if (!jsonPayload) {
      return;
    }

    try {
      await navigator.clipboard.writeText(jsonPayload);
      setCopyState("json");
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopyState((cur) => (cur === "json" ? "idle" : cur));
      }, 2200);
    } catch {
      setError("复制 JSON 失败，请检查浏览器剪贴板权限或通过「工具 → 复制盘面资料」手动复制。");
    }
  };

  const handleAgentQuestionChange = (value: string) => {
    setAgentState((current) => ({
      ...current,
      [mode]: {
        ...current[mode],
        question: value,
        focus: AGENT_ANALYSIS_ANGLES[mode].find((angle) => angle.question === value)?.label ?? "自定义问题",
        error: null,
      },
    }));
    setAgentResultCopied(false);
  };

  const handleCopyAgentResult = async () => {
    const content = agentState[mode].content;
    if (!content) {
      return;
    }

    try {
      await navigator.clipboard.writeText(content);
      setAgentResultCopied(true);
      if (agentCopyTimerRef.current !== null) window.clearTimeout(agentCopyTimerRef.current);
      agentCopyTimerRef.current = window.setTimeout(() => {
        agentCopyTimerRef.current = null;
        setAgentResultCopied(false);
      }, 1800);
    } catch {
      setAgentState((current) => ({
        ...current,
        [mode]: { ...current[mode], error: "复制失败，请手动选中回答文本复制。" },
      }));
    }
  };

  // Identity enables the request; only the platform reservation authorizes spending.
  const canUseAgentState = (_state: AgentModeState) =>
    platformWorkspace.status === "authenticated" && Boolean(platformWorkspace.session);

  const getAccountAgentState = (state: AgentModeState): AgentModeState | null => {
    if (!canUseAgentState(state)) return null;
    return {
      ...state,
      usageAvailable: platformWorkspace.usage?.available ?? state.usageAvailable,
      usageConsumed: platformWorkspace.usage?.consumed ?? state.usageConsumed,
    };
  };

  const refreshPlatformAccount = async () => {
    if (platformWorkspace.status !== "authenticated" || !platformWorkspace.session) {
      throw new Error("请先登录平台账户。");
    }
    try {
      const access = await restorePlatformAccessState(platformWorkspace.session);
      setPlatformWorkspace((current) => ({
        ...current,
        status: "authenticated",
        session: access.session,
        profile: access.profile,
        error: null,
      }));
      return access;
    } catch (error) {
      // `restorePlatformAccessState` clears the stored record only once the
      // refresh token is genuinely past its expiry. A transient failure must not
      // drop the account during a transient network failure.
      if (!loadPlatformSession()) {
        clearPlatformSession();
        setPlatformWorkspace((current) => ({
          ...current,
          status: "unauthenticated",
          session: null,
          profile: null,
          usage: null,
          error: error instanceof Error ? error.message : "平台登录状态已失效。",
        }));
      } else {
        setPlatformWorkspace((current) => ({
          ...current,
          error: error instanceof Error ? error.message : "账户数据暂时读取失败，请稍后重试。",
        }));
      }
      throw error;
    }
  };

  const buildAgentRequestHeaders = (state: AgentModeState, accountAccessToken = platformWorkspace.session?.access_token) => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (accountAccessToken) {
      headers.Authorization = `Bearer ${accountAccessToken}`;
    }
    return headers;
  };

  const openPlatformAccount = () => {
    window.location.assign(`https://platform.singseq.com/account?product=${encodeURIComponent(platformConfig.productCode)}&view=plans`);
  };

  const handleCompatibilityPurchase = async () => {
    if (!compatibility || !baziChart || !partnerBaziChart || !platformConfig || typeof window === "undefined") return;
    setCompatibilityLoading(true);
    try {
      const pairText = [
        "研究工具：八字双人合盘",
        "第一人八字结构化文本：",
        serializeBaziToStructuredText(baziChart),
        "第二人八字结构化文本：",
        serializeBaziToStructuredText(partnerBaziChart),
        "规则版合盘结果：",
        compatibility.headline,
        ...compatibility.evidence,
      ].join("\n");
      const pairJson = JSON.stringify({ format: "qmdj-bazi-compatibility-v1", left: JSON.parse(serializeBaziToCompactJson(baziChart)), right: JSON.parse(serializeBaziToCompactJson(partnerBaziChart)), ruleSummary: compatibility });
      const existing = getAccountAgentState(agentState.bazi)
        ?? Object.values(agentState).find((state) => canUseAgentState(state))
        ?? agentState.bazi;
      if (canUseAgentState(existing)) {
        const accessToken = (await refreshPlatformAccount()).session.access_token;
        const response = await fetch("/api/agent", { method: "POST", headers: buildAgentRequestHeaders(existing, accessToken), body: JSON.stringify({ mode: "bazi", question: "请做八字双人合盘的 AI 详细分析：分别列出两人的盘面事实，再分析互动协同、冲突、现实验证与具体建议；不要替任何一方断言想法或结果。", focus: "双人合盘", history: existing.conversation, structuredText: pairText, jsonPayload: pairJson, ...(trinityContext ? { trinityContext } : {}) }) });
        const result = await response.json() as { content?: string; model?: string; error?: string; usage?: { available?: number; consumed?: number } };
        if (!response.ok || !result.content) throw new Error(result.error ?? "合盘分析失败，请重试。");
        const nextConversation = [...existing.conversation, { role: "user" as const, content: "双人合盘" }, { role: "assistant" as const, content: result.content ?? "" }];
        const nextAvailable = Number(result.usage?.available ?? Math.max(existing.usageAvailable - 1, 0));
        const nextConsumed = Number(result.usage?.consumed ?? existing.usageConsumed + 1);
        setPlatformWorkspace((current) => ({
          ...current,
          usage: current.usage ? { ...current.usage, available: nextAvailable, consumed: nextConsumed } : current.usage,
        }));
        setAgentState((current) => ({ ...current, bazi: { ...existing, content: result.content ?? "", model: result.model ?? null, question: "", error: null, loading: false, conversation: nextConversation, sessionStructuredText: pairText, sessionJsonPayload: pairJson, usageAvailable: nextAvailable, usageConsumed: nextConsumed } }));
        saveActiveAgentSession({ mode: "bazi", focus: "双人合盘", structuredText: pairText, jsonPayload: pairJson, messages: nextConversation, usageAvailable: nextAvailable, usageConsumed: nextConsumed, totalTurns: existing.totalTurns, updatedAt: Date.now() });
        setCompatibilityLoading(false);
        if (isMobile) setChartAnalysisOpen(true);
        return;
      }
      setCompatibilityLoading(false);
      await handlePlatformLogin();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "双人合盘分析失败。");
      setCompatibilityLoading(false);
    }
  };

  const handleKlineAnalyze = async (kind: KlineKind, scale?: KlineScale) => {
    const series = kind === "life" ? lifeKline : relationshipKlines[scale ?? "double-hour"];
    if (series.points.length < 2 || !platformConfig || typeof window === "undefined") return;
    setKlineAiError(null);
    setKlineAiLoading(true);
    try {
      if (!platformWorkspace.session) {
        await handlePlatformLogin();
        return;
      }
      const access = await refreshPlatformAccount();
      const sourceMode = kind === "life" ? "bazi" : "qimen";
      const sourceText = kind === "life" && baziChart
        ? serializeBaziToStructuredText(baziChart)
        : activeQimenChart ? serializeChartToStructuredText(activeQimenChart) : "";
      if (!sourceText) throw new Error("请先生成对应盘面。");
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: buildAgentRequestHeaders(agentState[sourceMode], access.session.access_token),
        body: JSON.stringify({
          mode: sourceMode,
          analysisProduct: "kline",
          question: "请依据盘面与趋势证据生成上、中、下三条世界线；分别说明触发条件、时间窗、行动建议和验证边界，不作确定性预测。",
          structuredText: `${sourceText}\nK线趋势证据：${JSON.stringify(series)}`,
          jsonPayload: JSON.stringify({ kind, scale: scale ?? "double-hour", series }),
          ...(trinityContext ? { trinityContext } : {}),
        }),
      });
      const result = await response.json() as { content?: string; model?: string; error?: string };
      if (!response.ok || !result.content) throw new Error(result.error ?? "K线分析失败，请重试。");
      setKlineAiContent(result.content);
      setKlineAiKind(kind);
      saveKlineAiResult({ content: result.content, model: result.model ?? null, klineKind: kind, klineSeries: series });
    } catch (nextError) {
      setKlineAiError(nextError instanceof Error ? nextError.message : "K线 AI 请求失败。");
    } finally {
      setKlineAiLoading(false);
    }
  };

  const handleAgentAnalyze = async (questionOverride?: string) => {
    if (!structuredText || !jsonPayload) {
      return;
    }

    const currentState = agentState[mode];
    const sharedState = getAccountAgentState(currentState)
      ?? (canUseAgentState(currentState)
        ? currentState
        : Object.values(agentState).find((state) => canUseAgentState(state)) ?? currentState);
    const enteredQuestion = (questionOverride ?? currentState.question).trim();
    const isInterviewStart = !enteredQuestion && currentState.focus === "人生议题访谈" && currentState.conversation.length === 0;
    if (!enteredQuestion && !isInterviewStart) {
      setAgentState((current) => ({
        ...current,
        [mode]: { ...current[mode], error: "先写下你想核对的具体问题。" },
      }));
      return;
    }

    const currentQuestion = enteredQuestion || AGENT_INTERVIEW_START_QUESTION;
    if (!platformConfig || typeof window === "undefined") {
      setAgentState((current) => ({ ...current, [mode]: { ...current[mode], error: "平台 AI 服务暂不可用。" } }));
      return;
    }

    setAgentState((current) => ({
      ...current,
      [mode]: {
        ...current[mode],
        loading: true,
        error: null,
      },
    }));
    setAgentResultCopied(false);

    if (canUseAgentState(sharedState)) {
      handleAgentQuestionChange(currentQuestion);
      setAgentState(current => ({ ...current, [mode]: { ...current[mode], loading: false } }));
      return;
    }
    setAgentState((current) => ({
      ...current,
      [mode]: {
        ...current[mode],
        loading: false,
        error: "请先登录奇点序列账号后再使用 AI 盘面解读（排盘计算可永久免费使用）。",
      },
    }));
  };

  useEffect(() => {
    const savedKline = loadKlineAiResult();
    if (savedKline?.content) {
      setKlineAiContent(savedKline.content);
      setKlineAiKind(savedKline.klineKind ?? null);
    }
    if (typeof window !== "undefined") {
      const rawParams = new URLSearchParams(window.location.search);
      const { context: resolvedTrinity, fromUrl: trinityFromUrl } = resolveInboundTrinityContext(window.location.search);
      if (resolvedTrinity) {
        setTrinityContext(resolvedTrinity);
      }
      const invite = parsePairInvite(window.location.search);
      if (resolvedTrinity && (trinityFromUrl || !invite)) {
        const requestedModeParam = rawParams.get("mode")?.trim();
        const isDaliurenRequest = requestedModeParam === "daliuren";
        const openCbt = shouldOpenCbtSanctuary(resolvedTrinity);
        const routeToBazi = trinityFromUrl && shouldRouteToBazi(resolvedTrinity);
        const targetMode: WorkbenchMode = isDaliurenRequest
          ? "research"
          : requestedModeParam && Object.prototype.hasOwnProperty.call(MODE_META, requestedModeParam)
            ? (requestedModeParam as WorkbenchMode)
            : routeToBazi
              ? "bazi"
              : "qimen";

        if (trinityFromUrl && openCbt) {
          writeCbtSheetClosed(false);
        }

        if (resolvedTrinity.birthDate) {
          inviteAppliedRef.current = true;
          setHasExplicitBirthChart(true);
          setHasExplicitChart(true);
          const inboundProfile: ProfileInput = {
            ...initialState.defaultInput,
            calendarMode: "solar",
            datetime: `${resolvedTrinity.birthDate}T${resolvedTrinity.birthTime ?? "12:00"}`,
            gender: resolvedTrinity.gender ?? initialState.defaultInput.gender,
            timeZone: initialState.defaultInput.timeZone,
            solar: undefined,
            lunar: undefined,
          };
          try {
            const generated = buildWorkbenchCharts(inboundProfile, initialState.defaultQimenSettings);
            setFormState(inboundProfile);
            setSequenceFormState((current) => syncSequenceWindowToStart(current, inboundProfile.datetime));
            setNormalizedProfile(generated.normalizedProfile);
            setQimenChart(generated.qimenChart);
            setBaziChart(generated.baziChart);
            setZiweiChart(generated.ziweiChart);
            setSelectedPalace(generated.qimenChart.raw.palaces[0]?.position ?? null);
          } catch {
            setError("跨端带入的出生资料无法解析，已保留默认盘面。");
          }
        }

        if (trinityFromUrl && resolvedTrinity.mood) {
          saveMoodEntry({ dateKey: formatLocalDateKey(new Date()), mood: resolvedTrinity.mood });
        }

        const isPhoneViewport =
          typeof window.matchMedia === "function" && window.matchMedia(MOBILE_VIEWPORT_QUERY).matches;
        const shouldOpenRestoredCbt = openCbt && (trinityFromUrl || !readCbtSheetClosed());

        const shouldRestoreMode = trinityFromUrl || shouldOpenRestoredCbt || Boolean(requestedModeParam);
        if (shouldRestoreMode) {
          setMode(targetMode);
          if (isDaliurenRequest) {
            setResearchTool("daliuren");
            setClassicWorkspace("daliuren");
          } else {
            setClassicWorkspace(null);
          }
        }

        if (shouldOpenRestoredCbt) {
          setConversationModes((current) => ({ ...current, [targetMode]: "counseling" }));
          setAutoExpandBreathingToken((token) => token + 1);
          if (isPhoneViewport || targetMode === "combined") {
            setChartAnalysisOpen(true);
          }
          if (resolvedTrinity.topic) {
            setAgentState((current) => ({
              ...current,
              [targetMode]: {
                ...current[targetMode],
                question: resolvedTrinity.topic!,
                focus: "心理倾诉",
                error: null,
              },
            }));
          }
        } else if (trinityFromUrl && resolvedTrinity.from === "shengtian") {
          if (resolvedTrinity.topic) {
            setAgentState((current) => ({
              ...current,
              [targetMode]: {
                ...current[targetMode],
                question: resolvedTrinity.topic!,
                focus: "自定义问题",
                error: null,
              },
            }));
          }
          if (isPhoneViewport || targetMode === "combined") {
            setChartAnalysisOpen(true);
          }
        } else if (resolvedTrinity.topic) {
          setAgentState((current) => ({
            ...current,
            [targetMode]: {
              ...current[targetMode],
              question: resolvedTrinity.topic!,
              focus: "自定义问题",
              error: null,
            },
          }));
        }

        if (trinityFromUrl) {
          const cleanedPath = stripTrinityQueryParams(
            window.location.pathname,
            window.location.search,
            window.location.hash,
          );
          window.history.replaceState(window.history.state, document.title, cleanedPath);
          if (isDaliurenRequest) {
            syncUrlModeParam("daliuren");
          } else if (targetMode !== "qimen") {
            syncUrlModeParam(targetMode);
          }
          return;
        }
        if (shouldOpenRestoredCbt) {
          return;
        }
      }

      if (invite) {
        inviteAppliedRef.current = true;
        setHasExplicitBirthChart(true);
        setHasExplicitChart(true);
        const inviterInput: ProfileInput = {
          ...initialState.defaultInput,
          calendarMode: "solar",
          datetime: invite.datetime,
          gender: invite.gender,
          timeZone: invite.timeZone,
          solar: undefined,
          lunar: undefined,
        };
        try {
          const generated = buildWorkbenchCharts(inviterInput, initialState.defaultQimenSettings);
          setFormState(inviterInput);
          setNormalizedProfile(generated.normalizedProfile);
          setQimenChart(generated.qimenChart);
          setBaziChart(generated.baziChart);
          setZiweiChart(generated.ziweiChart);
        } catch {
          setError("邀请链接中的出生资料无法解析，已保留默认盘面。");
        }
        setClassicWorkspace(null);
        const inviterTimeLabel = `${invite.datetime.replace("T", " ")}（${invite.gender === "female" ? "女" : "男"}）`;
        if (invite.mode === "human-design") {
          setMode("human-design");
          setHdInitialTab("overlay");
          setPairInviteBanner(`第一人：${inviterTimeLabel} · 在下方「流日与合图」填写你的出生时间即可生成人类图合图`);
        } else if (invite.mode === "astro") {
          setMode("astro");
          setPairInviteBanner(`好友星盘：${inviterTimeLabel} · 可直接查看星盘与相位，或点右上「改时间」切换为自己的盘面`);
        } else {
          setMode("bazi");
          setBaziPairOpen(true);
          setBaziInitialTab("pair");
          setPairInviteBanner(
            `第一人：${inviterTimeLabel} · 在下方填写你的出生时间即可 3 秒生成双人合盘`,
          );
        }
        const cleaned = stripPairInviteParams(window.location.pathname, window.location.search, window.location.hash);
        window.history.replaceState(window.history.state, document.title, cleaned);
        return;
      }
      if (rawParams.get("invite") === "1") {
        setError("好友邀请链接中的出生时间格式无效，已加载默认盘面。");
        const cleaned = stripPairInviteParams(window.location.pathname, window.location.search, window.location.hash);
        window.history.replaceState(window.history.state, document.title, cleaned);
      }
      const requestedMode = new URLSearchParams(window.location.search).get("mode")?.trim();
      if (requestedMode === "daliuren") {
        setMode("research");
        setResearchTool("daliuren");
        setClassicWorkspace("daliuren");
        return;
      }
      if (requestedMode && Object.prototype.hasOwnProperty.call(MODE_META, requestedMode)) {
        setMode(requestedMode as WorkbenchMode);
        setClassicWorkspace(null);
        return;
      }
    }
    const active = loadActiveAgentSession();
    if (!active) return;
    setMode(active.mode);
    const nextState: AgentModeState = {
      ...createInitialAgentState()[active.mode],
      question: "",
      focus: active.focus,
      content: active.messages.at(-1)?.content ?? "",
      model: null,
      error: null,
      loading: false,
      conversation: active.messages,
      usageAvailable: active.usageAvailable,
      usageConsumed: active.usageConsumed,
      totalTurns: active.totalTurns || AGENT_SESSION_TURNS,
      sessionStructuredText: active.structuredText,
      sessionJsonPayload: active.jsonPayload,
    };
    setAgentState((current) => ({ ...current, [active.mode]: nextState }));
    saveActiveAgentSession({
      mode: active.mode,
      focus: active.focus,
      structuredText: active.structuredText,
      jsonPayload: active.jsonPayload,
      messages: active.messages,
      usageAvailable: active.usageAvailable,
      usageConsumed: active.usageConsumed,
      totalTurns: nextState.totalTurns,
      updatedAt: Date.now(),
    });
  }, [initialState.defaultInput, initialState.defaultQimenSettings]);

  // `agentStreamConfig` is rebuilt on every render, but the `onFinish` callback it
  // hands out is captured by the stream when the request starts and may run
  // seconds later, after any number of renders. Reading `agentState` or
  // `streamSharedState` from that closure writes a state object derived from a
  // stale snapshot, reverting whatever changed meanwhile — for instance a second
  // turn that finished first and already decremented the usage counters. The ref
  // is kept current on every commit so `onFinish` can read the latest state
  // without depending on the render it was created in.
  const latestAgentState = useRef(agentState);
  const previousChartContext = useRef<{ profile: ProfileInput; structuredText: string; jsonPayload: string } | null>(null);
  useEffect(() => {
    latestAgentState.current = agentState;
  }, [agentState]);

  const streamSharedState = getAccountAgentState(agentState[mode])
    ?? (canUseAgentState(agentState[mode])
      ? agentState[mode]
      : Object.values(agentState).find((state) => canUseAgentState(state)) ?? agentState[mode]);
  const agentStreamConfig = canUseAgentState(streamSharedState) ? {
    chatId: `qmdj-agent-${mode}`,
    requestBody: {
      mode,
      focus: streamSharedState.focus,
      researchTool: mode === "research" ? researchTool : undefined,
      structuredText: agentState[mode].sessionStructuredText || structuredText,
      jsonPayload: agentState[mode].sessionJsonPayload || jsonPayload,
      ...(trinityContext ? { trinityContext } : {}),
    } satisfies Record<string, unknown>,
    requestHeaders: async () => {
      const accessToken = (await refreshPlatformAccount()).session.access_token;
      return buildAgentRequestHeaders(streamSharedState, accessToken);
    },
    onStart: () => setAgentState((current) => ({ ...current, [mode]: { ...current[mode], loading: true, error: null } })),
    onFinish: (messages: AgentConversationMessage[], completed = true) => {
      const assistant = messages.filter((message) => message.role === "assistant").at(-1)?.content ?? "";
      const delta = completed ? 1 : 0;
      const latest = latestAgentState.current;
      const previous = latest[mode];
      // Re-resolve the shared state from the latest snapshot for the same reason.
      const nextAvailable = Math.max(previous.usageAvailable - delta, 0);
      const nextConsumed = previous.usageConsumed + delta;
      const nextState = {
        ...previous,
        question: "",
        content: assistant,
        loading: false,
        error: null,
        conversation: messages,
        usageAvailable: nextAvailable,
        usageConsumed: nextConsumed,
        sessionStructuredText: previous.sessionStructuredText || structuredText,
        sessionJsonPayload: previous.sessionJsonPayload || jsonPayload,
      };
      setAgentState((current) => ({ ...current, [mode]: nextState }));
      saveActiveAgentSession({ mode, focus: nextState.focus, structuredText: nextState.sessionStructuredText, jsonPayload: nextState.sessionJsonPayload, messages, usageAvailable: nextAvailable, usageConsumed: nextConsumed, totalTurns: nextState.totalTurns, updatedAt: Date.now() });
      setPlatformWorkspace((current) => ({ ...current, usage: current.usage ? { ...current.usage, available: nextAvailable, consumed: nextConsumed } : current.usage }));
    },
    onError: (message: string) => setAgentState((current) => ({ ...current, [mode]: { ...current[mode], loading: false, error: message } })),
    onToolEvent: (_event: AgentStreamEvent) => undefined,
    onChartContextUpdate: (event: AgentChartUpdate) => {
      if (event.mode !== mode) {
        setAgentState((current) => ({ ...current, [mode]: { ...current[mode], error: `Agent 生成了${event.mode === "qimen" ? "奇门" : event.mode === "bazi" ? "八字" : "紫微"}盘，请切换到对应盘面查看。` } }));
        return;
      }
      previousChartContext.current = { profile: formState, structuredText, jsonPayload };
      setAgentState((current) => ({ ...current, [mode]: { ...current[mode], sessionStructuredText: event.structuredText, sessionJsonPayload: event.jsonPayload, error: null } }));
      if (event.profile) {
        setFormState(event.profile);
        void handleGenerate(event.profile, { explicitBirth: event.mode === "bazi" || event.mode === "ziwei" });
      }
    },
    onRestoreChartContext: () => {
      const previous = previousChartContext.current;
      if (!previous) return;
      setFormState(previous.profile);
      void handleGenerate(previous.profile);
    },
  } : undefined;

  const isGuestTrialModeSupported =
    conversationModes[mode] === "counseling" ||
    (conversationModes[mode] === "free" && (mode === "qimen" || mode === "bazi" || mode === "ziwei"));

  const guestCbtStreamConfig = !agentStreamConfig && platformWorkspace.status !== "authenticated" && isGuestTrialModeSupported ? {
    chatId: `qmdj-guest-${mode}-${conversationModes[mode]}`,
    requestBody: {
      mode,
      focus: conversationModes[mode] === "counseling" ? "心理倾诉" : agentState[mode].focus,
      structuredText: agentState[mode].sessionStructuredText || structuredText,
      jsonPayload: agentState[mode].sessionJsonPayload || jsonPayload,
      ...(trinityContext ? { trinityContext } : {}),
    } satisfies Record<string, unknown>,
    requestHeaders: async () => ({
      "Content-Type": "application/json",
      "X-CBT-Guest-Trial": "1",
    }),
    onStart: () => setAgentState((current) => ({ ...current, [mode]: { ...current[mode], loading: true, error: null } })),
    onFinish: (messages: AgentConversationMessage[]) => {
      const assistant = messages.filter((message) => message.role === "assistant").at(-1)?.content ?? "";
      setAgentState((current) => ({
        ...current,
        [mode]: {
          ...current[mode],
          question: "",
          content: assistant,
          loading: false,
          error: null,
          conversation: messages,
        },
      }));
    },
    onError: (message: string) => setAgentState((current) => ({ ...current, [mode]: { ...current[mode], loading: false, error: message } })),
  } : undefined;

  // The counter next to the analysis entry has to agree with the gate above it.
  // For an authenticated account the live platform balance wins over the cached
  // count, otherwise the panel advertises turns the platform has already spent.
  const displayedUsage = platformWorkspace.status === "authenticated" && platformWorkspace.usage
    ? { usageAvailable: platformWorkspace.usage.available, usageConsumed: platformWorkspace.usage.consumed }
    : Object.values(agentState).find((state) => canUseAgentState(state)) ?? agentState[mode];

  const handleCopyPairInvite = async (inviteMode: "bazi" | "human-design" | "astro" = "bazi") => {
    if (typeof window === "undefined") return;
    const url = buildPairInviteUrl({
      origin: window.location.origin,
      mode: inviteMode,
      datetime: normalizedProfile.normalized.datetime,
      gender: formState.gender,
      timeZone: formState.timeZone,
    });
    try {
      await navigator.clipboard.writeText(url);
      setPairInviteCopied(true);
      if (pairInviteTimerRef.current !== null) window.clearTimeout(pairInviteTimerRef.current);
      pairInviteTimerRef.current = window.setTimeout(() => {
        pairInviteTimerRef.current = null;
        setPairInviteCopied(false);
      }, 2400);
    } catch {
      try {
        window.prompt("复制以下 1 对 1 合盘邀请链接发给好友：", url);
      } catch {
        setPairInviteBanner(`邀请链接已生成，请手动复制：${url}`);
      }
    }
  };

  const handleDownloadShareCard = () =>
    downloadChartShareCardPng({
      modeTitle: classicWorkspace === "daliuren" ? "大六壬" : activeModeMeta.title,
      datetimeLabel: normalizedProfile.normalized.datetime.replace("T", " ").slice(0, 16),
      structuredText,
    });

  const liveBirthDate = normalizedProfile.normalized.datetime.slice(0, 10);
  const liveBirthTime = normalizedProfile.normalized.datetime.slice(11, 16);
  const liveGender: "male" | "female" = formState.gender === "female" ? "female" : "male";
  const liveDayMaster = useMemo(() => buildDayMasterSummary(baziChart), [baziChart]);
  const outboundBirthDate = hasExplicitBirthChart ? liveBirthDate : undefined;
  const outboundBirthTime = hasExplicitBirthChart ? liveBirthTime : undefined;
  const outboundGender = hasExplicitBirthChart ? liveGender : undefined;
  const outboundDayMaster = hasExplicitBirthChart ? liveDayMaster : undefined;
  const liveCustomTopic =
    agentState[mode].question && agentState[mode].question !== DEFAULT_AGENT_QUESTIONS[mode]
      ? agentState[mode].question
      : trinityContext?.topic;
  const focusedQimenPalace = activeQimenChart && selectedPalace ? activeQimenChart.palaceMap[selectedPalace] : null;
  const liveQimenChartSummary = activeQimenChart
    ? `${activeQimenChart.raw.ju.type}${activeQimenChart.raw.ju.number}局 · ${activeQimenChart.raw.yuan} · 值符${activeQimenChart.raw.zhiFu.star}(${activeQimenChart.raw.zhiFu.position}宫) · 值使${activeQimenChart.raw.zhiShi.gate}(${activeQimenChart.raw.zhiShi.position}宫)${focusedQimenPalace ? ` · 聚焦${focusedQimenPalace.position}宫${focusedQimenPalace.trigram}(${focusedQimenPalace.gate})` : ""}`
    : undefined;
  const liveChartSummary =
    mode === "qimen"
      ? liveQimenChartSummary
      : mode === "bazi"
        ? (liveDayMaster ? `八字日主 ${liveDayMaster}` : `八字 · ${liveBirthDate} ${liveBirthTime}`)
        : `${activeModeMeta.title} · ${liveBirthDate} ${liveBirthTime}`;
  const liveAssessmentBaziUrl = useMemo(
    () =>
      hasExplicitBirthChart
        ? buildAssessmentBaziUrl({
            birthDate: liveBirthDate,
            birthTime: liveBirthTime,
            gender: liveGender,
            dayMaster: liveDayMaster,
          })
        : buildAssessmentBaziUrl({}),
    [hasExplicitBirthChart, liveBirthDate, liveBirthTime, liveGender, liveDayMaster],
  );
  const liveShengtianUrl = useMemo(
    () =>
      buildShengtianDecisionUrl({
        dayMaster: outboundDayMaster,
        birthDate: outboundBirthDate,
        birthTime: outboundBirthTime,
        gender: outboundGender,
        topic: liveCustomTopic,
        mode,
        chart: liveChartSummary,
        mood: trinityContext?.mood,
        scale: trinityContext?.scale,
        score: trinityContext?.score,
        profileType: trinityContext?.profileType,
        profileNote: trinityContext?.profileNote,
      }),
    [
      outboundDayMaster,
      outboundBirthDate,
      outboundBirthTime,
      outboundGender,
      liveCustomTopic,
      mode,
      liveChartSummary,
      trinityContext,
    ],
  );

  const dismissTrinityContext = useCallback(() => {
    setTrinityContext(null);
    clearTrinityContext();
    writeCbtSheetClosed(false);
  }, []);

  const closeChartAnalysis = useCallback(() => {
    if (conversationModes[mode] === "counseling" && shouldOpenCbtSanctuary(trinityContext)) {
      writeCbtSheetClosed(true);
    }
    setChartAnalysisOpen(false);
  }, [conversationModes, mode, trinityContext]);

  const agentInspector = (
    <InspectorPanel
      agentTitle={
        chartAnalysisOpen && isMobile
          ? (classicWorkspace === "daliuren" ? "大六壬解盘" : conversationModes[mode] === "counseling" ? "CBT 静室 · 心理倾诉" : "AI 解盘")
          : (classicWorkspace === "daliuren" ? "大六壬 Agent 分析" : "AI 分析")
      }
      onClose={chartAnalysisOpen && isMobile ? closeChartAnalysis : undefined}
      chartSummary={liveChartSummary}
      hasExplicitChart={hasExplicitChart}
      guestCbtStreamConfig={guestCbtStreamConfig}
      onShareCard={handleDownloadShareCard}
      onOpenAccount={openPlatformAccount}
      birthDate={outboundBirthDate}
      birthTime={outboundBirthTime}
      gender={outboundGender}
      dayMasterSummary={outboundDayMaster}
      trinityContext={trinityContext}
      onDismissTrinityContext={dismissTrinityContext}
      autoExpandBreathingToken={autoExpandBreathingToken}
      agentAngles={classicWorkspace === "daliuren" ? DALIUREN_AGENT_ANGLES : AGENT_ANALYSIS_ANGLES[mode]}
      agentError={agentState[mode].error}
      agentConversation={agentState[mode].conversation}
      agentFollowUps={AGENT_FOLLOW_UP_QUESTIONS[mode]}
      agentLoading={agentState[mode].loading}
      agentModel={agentState[mode].model}
      agentQuestion={
        classicWorkspace === "daliuren" && agentState[mode].question === DEFAULT_AGENT_QUESTIONS[mode]
          ? ""
          : agentState[mode].question
      }
      isInterviewZeroState={agentState[mode].focus === "人生议题访谈" && !agentState[mode].question.trim() && agentState[mode].conversation.length === 0}
      agentUsageAvailable={displayedUsage.usageAvailable}
      agentUsageConsumed={displayedUsage.usageConsumed}
      platformStatus={platformWorkspace.status}
      defaultAgentQuestion={classicWorkspace === "daliuren" ? DALIUREN_AGENT_ANGLES[0].question : DEFAULT_AGENT_QUESTIONS[mode]}
      agentResult={agentState[mode].content}
      agentResultCopied={agentResultCopied}
      copyState={copyState}
      literatureContext={agentLiteratureContext}
      jsonPayload={jsonPayload}
      onRecalculate={(datetime) => handleGenerate({ ...formState, datetime })}
      mode={mode}
      onAgentAnalyze={handleAgentAnalyze}
      onLogin={() => void handlePlatformLogin()}
      onCopyResult={handleCopyAgentResult}
      onCopyJson={handleCopyJson}
      onCopyText={handleCopyText}
      onAgentQuestionChange={handleAgentQuestionChange}
      selectedPalace={mode === "qimen" ? selectedPalace : null}
      onSelectPalace={mode === "qimen" ? setSelectedPalace : undefined}
      structuredText={structuredText}
      agentStreamConfig={agentStreamConfig}
      conversationMode={conversationModes[mode]}
      onConversationModeChange={(nextMode) => setConversationModes((current) => ({ ...current, [mode]: nextMode }))}
      toolEvents={agentToolEvents[mode]}
      activeAgentCaseId={null}
      onToolEvent={(event) => { setAgentToolEvents((current) => ({ ...current, [mode]: [...current[mode], event].slice(-8) })); if (event.type === "tool_result" && event.status === "error") setAgentState((current) => ({ ...current, [mode]: { ...current[mode], error: event.summary } })); }}
      onChartContextUpdate={(event) => agentStreamConfig?.onChartContextUpdate?.(event)}
    />
  );

  const shiftChartDateTime = (hours: number) => {
    const nextDatetime = shiftDateTimeInput(formState.datetime, hours);
    if (nextDatetime === formState.datetime) return;
    const nextValue = { ...formState, datetime: nextDatetime };
    setFormState(nextValue);
    handleGenerate(nextValue, { explicitBirth: false });
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (agentCopyTimerRef.current !== null) window.clearTimeout(agentCopyTimerRef.current);
      if (pairInviteTimerRef.current !== null) window.clearTimeout(pairInviteTimerRef.current);
    };
  }, []);

  const closeSourceLibrary = useCallback(() => setSourceLibraryOpen(false), []);
  const closeMobileAccount = useCallback(() => setMobileAccountOpen(false), []);
  const closeMobileBirth = useCallback(() => setBirthLibraryOpen(false), []);

  useDialogAccessibility({
    open: mode !== "research" && parametersOpen,
    containerRef: parametersPopoverRef,
    onClose: cancelParameters,
  });

  useDialogAccessibility({
    open: chartAnalysisOpen,
    containerRef: chartAnalysisDialogRef,
    initialFocusRef: chartAnalysisDialogRef,
    onClose: closeChartAnalysis,
  });

  useDialogAccessibility({
    open: sourceLibraryOpen,
    containerRef: sourceLibraryDialogRef,
    onClose: closeSourceLibrary,
  });

  useDialogAccessibility({
    open: isMobile && mobileAccountOpen,
    containerRef: mobileAccountDialogRef,
    onClose: closeMobileAccount,
  });

  useDialogAccessibility({
    open: isMobile && birthLibraryOpen && mode !== "research" && !classicWorkspace,
    containerRef: mobileBirthDialogRef,
    onClose: closeMobileBirth,
  });

  useEffect(() => {
    if (!toolsMenuOpen && !(birthLibraryOpen && !isMobile)) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || hasActiveDialog()) return;
      if (toolsMenuOpen) {
        setToolsMenuOpen(false);
        toolsTriggerRef.current?.focus();
      } else if (birthLibraryOpen && !isMobile) {
        if (renamingBirthId) return;
        setBirthLibraryOpen(false);
        toolsTriggerRef.current?.focus();
      }
    };

    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [toolsMenuOpen, birthLibraryOpen, isMobile, renamingBirthId]);

  useEffect(() => {
    if (!toolsMenuOpen && !(birthLibraryOpen && !isMobile)) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && toolsMenuRef.current?.contains(target)) return;
      if (toolsMenuOpen) setToolsMenuOpen(false);
      if (birthLibraryOpen && !isMobile) setBirthLibraryOpen(false);
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown);
    return () => document.removeEventListener("pointerdown", handleOutsidePointerDown);
  }, [toolsMenuOpen, birthLibraryOpen, isMobile]);

  const handleToolsMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!toolsMenuOpen) return;
    if (event.key === "Tab") {
      setToolsMenuOpen(false);
      return;
    }
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]"),
    );
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(idx + 1 + items.length) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  // 排在画布之前定义：画布里的盘面（星盘 / 吠陀）要在「缺出生地」提示条上直接调它。
  const openParameters = () => {
    parameterSnapshot.current = { profile: formState, settings: qimenSettings, sequence: sequenceFormState, quick: quickChartMode };
    setError(null);
    setToolsMenuOpen(false);
    setBirthLibraryOpen(false);
    setParametersOpen(true);
  };

  const workbenchCanvas = (
    <section className="canvas-panel" data-mode={mode}>
      {/* 屏幕阅读器用的分区标题：宫格里的宫名是 h3，缺一个 h2 会让标题层级跳级（Lighthouse
          heading-order 实测命中）。sr-only 是绝对定位，不占网格行、不影响盘面布局。 */}
      <h2 className="sr-only">{MODE_META[mode].title}</h2>
      {/* 排盘时间前后推移：桌面端顶栏已展示当前盘面时间，此处仅保留紧凑步进键；移动端合并为单行 40px 精密时间栏（点击中间直达改时间面板）。 */}
      {mode !== "research" ? (
        isMobile ? (
          <div className="mobile-time-bar" role="group" aria-label="盘面时间快速调整">
            <button
              type="button"
              className="mobile-time-bar__step"
              onClick={() => shiftChartDateTime(-2)}
              aria-label="上一时辰"
            >
              ‹ 时辰
            </button>
            <button
              type="button"
              id="mobile-chart-time"
              className="mobile-time-bar__center"
              aria-controls="chart-parameters-popover"
              aria-expanded={parametersOpen}
              aria-haspopup="dialog"
              onClick={openParameters}
            >
              <span className="sr-only">当前盘面时间</span>
              <time
                dateTime={(mode === "qimen" && activeQimenChart?.input.datetime
                  ? activeQimenChart.input.datetime
                  : profileMeta.datetime.replace(" ", "T")).slice(0, 16)}
                suppressHydrationWarning
              >
                {(mode === "qimen" && activeQimenChart?.input.datetime
                  ? activeQimenChart.input.datetime.replace("T", " ").slice(0, 16)
                  : profileMeta.datetime)}
              </time>
              <ChevronDown size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="mobile-time-bar__step"
              onClick={() => shiftChartDateTime(2)}
              aria-label="下一时辰"
            >
              时辰 ›
            </button>
          </div>
        ) : (
          <div className="chart-time-stepper" aria-label="盘面时间快速调整">
            <span className="sr-only">排盘时间</span>
            <strong className="sr-only" suppressHydrationWarning>{formState.datetime.replace("T", " ")}</strong>
            <DateTimeStepper onShift={shiftChartDateTime} />
          </div>
        )
      ) : null}

      <div
        className={
          mode === "qimen"
            ? sequence.length > 0
              ? "canvas-panel__content qimen-board-layout has-sequence"
              : "canvas-panel__content qimen-board-layout"
            : "canvas-panel__content"
        }
      >
        {mode === "qimen" ? (
          <>
            {sequence.length > 0 ? (
              <div className="sequence-rail" aria-label="事件序列">
                {sequence.map((item) => (
                  <button
                    className={
                      item.index === selectedSequenceIndex
                        ? "sequence-rail__item is-active"
                        : "sequence-rail__item"
                    }
                    key={`${item.input.datetime}-${item.index}`}
                    type="button"
                    onClick={() => handleSelectSequenceItem(item.index)}
                  >
                    <span>{String(item.index + 1).padStart(2, "0")}</span>
                    <strong>{item.input.datetime}</strong>
                  </button>
                ))}
              </div>
            ) : null}

            {activeQimenChart ? (
              <PalaceGrid
                chart={activeQimenChart}
                selectedPalace={selectedPalace}
                onSelectPalace={setSelectedPalace}
              />
            ) : (
              <div className="empty-panel">等待生成盘面。</div>
            )}

            {activeQimenChart && !isMobile ? (
              <aside className="qimen-board-info" aria-label="奇门盘面信息">
                <SummaryStrip
                  chart={activeQimenChart}
                  selectedPalace={selectedPalace}
                  onSelectPalace={setSelectedPalace}
                  onAskPalace={(question) => {
                    setConversationModes((current) => ({ ...current, qimen: "free" }));
                    setAgentState((current) => ({
                      ...current,
                      qimen: { ...current.qimen, question },
                    }));
                  }}
                />
                <QimenPatternPanel
                  chart={activeQimenChart}
                  onAskPattern={(question) => {
                    setConversationModes((current) => ({ ...current, qimen: "free" }));
                    setAgentState((current) => ({
                      ...current,
                      qimen: { ...current.qimen, question },
                    }));
                  }}
                />
              </aside>
            ) : null}
          </>
        ) : null}

        {mode === "bazi" ? (
          <BaziPanel
            key={baziInitialTab ?? "default"}
            chart={baziChart}
            now={clock.now}
            initialTab={baziInitialTab}
            onPairTabToggle={setBaziPairOpen}
            reverseSlot={
              <BaziReversePanel
                open
                settings={formState.baziSettings ?? DEFAULT_BAZI_SETTINGS}
                chart={baziChart}
                onApply={(datetime) => handleGenerate({
                  ...formState, calendarMode: "solar", datetime, timeZone: BAZI_REVERSE_TIME_ZONE,
                  timeBasis: "civil", solar: undefined, lunar: undefined,
                }, { explicitBirth: true })}
              />
            }
            compatibilitySlot={
              <BaziCompatibilityPanel
                value={compatibility}
                chart={baziChart}
                partnerChart={partnerBaziChart}
                datetime={partnerFormState.datetime}
                gender={partnerFormState.gender}
                onDatetimeChange={(datetime) => setPartnerFormState((current) => ({ ...current, datetime }))}
                onGenderChange={(gender) => setPartnerFormState((current) => ({ ...current, gender }))}
                onPurchase={handleCompatibilityPurchase}
                loading={compatibilityLoading}
                open={baziPairOpen}
                onOpenChange={setBaziPairOpen}
                onCopyInviteLink={() => void handleCopyPairInvite()}
                inviteCopied={pairInviteCopied}
                inviteBanner={pairInviteBanner}
                onDismissInviteBanner={() => setPairInviteBanner(null)}
              />
            }
            trinityBar={
              <div className="bazi-trinity-bar" aria-label="奇点生态跨端联动">
                <a
                  className="bazi-trinity-bar__cta bazi-trinity-bar__cta--primary"
                  href={liveAssessmentBaziUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {hasExplicitBirthChart ? "用当前八字盲测 MBTI 命中率 →" : "八字盲测 MBTI 命中率 →"}
                </a>
                <a
                  className="bazi-trinity-bar__cta bazi-trinity-bar__cta--secondary"
                  href={liveShengtianUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  带此盘局去胜天半子推演现实抉择 →
                </a>
              </div>
            }
          />
        ) : null}

        {mode === "ziwei" ? <ZiweiPanel value={formState} chart={ziweiChart} /> : null}

        {mode === "astro" ? <DivinationPanel kind="astro" value={astroChart} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} onRequestLocation={openParameters} onCopyInviteLink={() => void handleCopyPairInvite("astro")} inviteCopied={pairInviteCopied} inviteBanner={pairInviteBanner} onDismissInviteBanner={() => setPairInviteBanner(null)} /> : null}
        {mode === "human-design" ? <DivinationPanel key={hdInitialTab ?? "default"} kind="human-design" value={humanDesignChart} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} onCopyInviteLink={() => void handleCopyPairInvite("human-design")} inviteCopied={pairInviteCopied} inviteBanner={pairInviteBanner} onDismissInviteBanner={() => setPairInviteBanner(null)} initialTab={hdInitialTab} /> : null}
        {mode === "tarot" ? <DivinationPanel kind="tarot" value={tarotReading} onSpreadChange={(next) => { setTarotSpreadId(next); setTarotSeed(crypto.randomUUID()); setCopyState("idle"); }} onRedraw={() => { setTarotSeed(crypto.randomUUID()); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "fourth-way" ? <FourthWayPanel content={FOURTH_WAY_CONTENT} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "harmonic" ? <HarmonicPanel value={harmonicChart} onHarmonicChange={(next) => { setHarmonic(next); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "huangji" ? <HuangjiPanel value={huangjiValue} yearInput={huangjiYear} yearError={!huangjiChronology} onYearChange={(next) => { setHuangjiYear(next); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "qizheng" ? qizhengChart ? <QizhengPanel value={qizhengChart} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : <p role="alert">七政四余计算失败：{qizhengResult.error}</p> : null}
        {mode === "sacred-geometry" ? <SacredGeometryPanel patternId={sacredPatternId} steps={sacredSteps} onPatternChange={(id) => { setSacredPatternId(id); setSacredSteps(2); setCopyState("idle"); }} onStepsChange={(next) => { setSacredSteps(next); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "runes" ? <RunesPanel reading={runeReading} onSpreadChange={(id) => { setRuneSpreadId(id); setCopyState("idle"); }} onRedraw={() => { setRuneSeed(crypto.randomUUID()); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "uranian" ? <UranianPanel chart={uranianChart} onModulusChange={(modulus) => { setUranianSettings((current) => ({ ...current, modulus })); setCopyState("idle"); }} onOrbChange={(orb) => { setUranianSettings((current) => ({ ...current, orb })); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "maya" ? <MayaPanel chart={mayaChart} dateInput={mayaDate} onDateChange={(value) => { setMayaDate(value); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "vedic" ? vedicChart ? <VedicPanel chart={vedicChart} vargaCode={vedicVarga} onVargaChange={(code) => { setVedicVarga(code); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} onRequestLocation={openParameters} /> : <p role="alert">吠陀分盘计算失败：{vedicResult.error}</p> : null}
        {mode === "qabalah" ? <QabalahPanel reading={qabalahReading} input={qabalahInput} onInputChange={(value) => { setQabalahInput(value); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "taiyi-shenshu" ? <TaiyiPanel chart={taiyiChart} yearInput={taiyiYear} cycle={taiyiCycle} dun={taiyiDun} ruJuInput={taiyiRuJu} onYearChange={(value) => { setTaiyiYear(value); setCopyState("idle"); }} onCycleChange={(value) => { setTaiyiCycle(value); setCopyState("idle"); }} onDunChange={(value) => { setTaiyiDun(value); setCopyState("idle"); }} onRuJuChange={(value) => { setTaiyiRuJu(value); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "akasha" ? <AkashaPanel chart={akashaChart} massInput={akashaMass} onMassChange={(value) => { setAkashaMass(value); setCopyState("idle"); }} sourceCount={akashaSources} onSourceCountChange={(value) => { setAkashaSources(value); setCopyState("idle"); }} fragment={akashaFragment} onFragmentChange={(value) => { setAkashaFragment(value); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "ziwei-flying" ? <ZiweiFlyingPanel chart={ziweiFlyingChart} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}
        {mode === "bazi-tcm" && baziChart && tcmView ? <TcmYunqiPanel value={tcmView} yearInput={tcmYear} onYearChange={(value) => { setTcmYear(value); setCopyState("idle"); }} onCopyJson={handleCopyJson} jsonCopied={copyState === "json"} /> : null}

        {mode === "research" ? (
          <KlinePanel
            life={lifeKline}
            relationship={relationshipKline}
            relationshipScales={relationshipKlines}
            aiContent={klineAiContent}
            aiKind={klineAiKind}
            aiError={klineAiError}
            loading={klineAiLoading}
            onAnalyze={handleKlineAnalyze}
            now={clock.resolved ? clock.now : undefined}
          />
        ) : null}

      </div>
    </section>
  );

  const workbenchSidebar = (
    <aside className="sidebar-panel" data-mode={mode}>
      {/* The split only moves the life-decision control room to Shengtian.
          The chart product keeps the original per-chart Agent analysis beside
          Qimen/Bazi/Ziwei, including single-chart and sequence evidence. */}
      {mode !== "combined" && !chartAnalysisOpen ? agentInspector : null}

    </aside>
  );

  const chartModeControls = mode === "qimen" ? (
    <section className="sidebar-quick-controls parameters-popover__mode-controls" aria-label="排盘模式与时间范围">
      <div className="sidebar-quick-controls__heading">
        <div>
          <span>排盘模式</span>
        </div>
        <div className="quick-chart-toggle" role="tablist" aria-label="排盘类型">
          <button
            type="button"
            className={quickChartMode === "single" ? "is-active" : ""}
            role="tab"
            aria-selected={quickChartMode === "single"}
            onClick={() => setQuickChartMode("single")}
          >
            单张
          </button>
          <button
            type="button"
            className={quickChartMode === "series" ? "is-active" : ""}
            role="tab"
            aria-selected={quickChartMode === "series"}
            onClick={() => setQuickChartMode("series")}
          >
            序列
          </button>
        </div>
      </div>
      {quickChartMode === "single" ? (
        <div className="sidebar-quick-controls__actions">
          <Button
            className="command-button command-button-primary"
            type="button"
            onClick={() => handleGenerate(formState)}
          >
            生成单张盘
          </Button>
        </div>
      ) : (
        <>
          <label className="sidebar-quick-controls__field">
            <span>序列开始</span>
            <Input
              aria-label="序列开始"
              type="datetime-local"
              value={sequenceFormState.startDatetime}
              onChange={(event) =>
                setSequenceFormState({ ...sequenceFormState, startDatetime: event.target.value })
              }
            />
          </label>
          <label className="sidebar-quick-controls__field">
            <span>序列结束</span>
            <Input
              aria-label="序列结束"
              type="datetime-local"
              value={sequenceFormState.endDatetime}
              onChange={(event) =>
                setSequenceFormState({ ...sequenceFormState, endDatetime: event.target.value })
              }
            />
          </label>
          <label className="sidebar-quick-controls__field sidebar-quick-controls__field--wide">
            <span>指定间隔</span>
            <select
              className="control-select sidebar-quick-controls__select"
              value={sequenceFormState.step}
              onChange={(event) =>
                setSequenceFormState({
                  ...sequenceFormState,
                  step: event.target.value as SequenceStep,
                })
              }
            >
              <option value="double-hour">时辰 / 2小时</option>
              <option value="day">天 / 1天</option>
              <option value="month">月 / 1月</option>
              <option value="year">年 / 1年</option>
            </select>
          </label>
          <div className="sidebar-quick-controls__actions">
            <Button
              className="command-button command-button-primary"
              type="button"
              onClick={() => handleGenerateSequence(sequenceFormState)}
            >
              生成系列盘
            </Button>
          </div>
        </>
      )}
    </section>
  ) : null;

  const chartParametersForm = mode !== "research" ? (
    <ChartForm
      copyState={copyState}
      layout="sidebar"
      mode={mode}
      onCopyJson={handleCopyJson}
      onCopyText={handleCopyText}
      onQimenSettingsChange={setQimenSettings}
      onSequenceSubmit={handleGenerateSequence}
      onSequenceValueChange={setSequenceFormState}
      onSubmit={(value) => {
        if (mode === "qimen" && quickChartMode === "series") {
          handleGenerateSequence(sequenceFormState);
          return;
        }
        handleGenerate(value);
      }}
      onValueChange={setFormState}
      qimenSettings={qimenSettings}
      sequenceValue={sequenceFormState}
      showCopyActions={false}
      showSequenceControls={false}
      showSubmitAction={false}
      deferTimeSubmit
      isSequenceMode={mode === "qimen" && quickChartMode === "series"}
      value={formState}
    />
  ) : null;

  // 移动端（无侧栏）与需要临时放大时才用抽屉；桌面非三盘模式的 AI 常驻右侧对话区，
  // 因此不再提供重复的「盘面分析」按钮。
  const chartAnalysisOverlay = chartAnalysisOpen
    && typeof document !== "undefined"
    ? createPortal(
      <div className="product-chart chart-analysis-portal">
        <div className="chart-analysis-drawer is-open" aria-hidden={false}>
          <button
            type="button"
            className="chart-analysis-drawer__backdrop"
            aria-label="关闭盘面分析"
            onClick={closeChartAnalysis}
          />
          <section
            ref={chartAnalysisDialogRef}
            tabIndex={-1}
            className="chart-analysis-drawer__panel"
            id="chart-analysis-drawer"
            data-mobile-sheet={isMobile ? "true" : undefined}
            role="dialog"
            aria-label="盘面分析台"
            aria-modal="true"
          >
            {!isMobile ? (
              <header className="chart-analysis-drawer__header">
                <strong>AI 盘面分析</strong>
                <button type="button" onClick={closeChartAnalysis} aria-label="关闭盘面分析">×</button>
              </header>
            ) : null}
            {/* 桌面端非三盘模式：AI 就常驻右侧对话区（agentInspector 在 workbenchSidebar 里），
                所以这里不再提供重复的「盘面分析」抽屉按钮；三盘模式桌面端右侧没有对话区、
                移动端没有侧栏，仍走这个抽屉。移动端合并为单顶栏（AI 解盘 + 分享/历史/×）。 */}
            {agentInspector}
          </section>
        </div>
      </div>,
      document.body,
    )
    : null;

  // 出处与原文资料库：与各体系面板底部的「出处与原文」读同一份登记册，
  // 但集中在一处并支持全文检索 / 按体系与状态筛选。
  const sourceLibraryOverlay = sourceLibraryOpen
    && typeof document !== "undefined"
    ? createPortal(
      <div className="product-chart chart-analysis-portal">
        <div className="chart-analysis-drawer is-open" aria-hidden={false}>
          <button
            type="button"
            className="chart-analysis-drawer__backdrop"
            aria-label="关闭资料库遮罩"
            onClick={() => setSourceLibraryOpen(false)}
          />
          <section ref={sourceLibraryDialogRef} className="chart-analysis-drawer__panel" id="source-library-drawer" role="dialog" aria-label="出处与原文资料库" aria-modal="true">
            <header className="chart-analysis-drawer__header">
              <strong>出处与原文 · 资料库</strong>
              <button type="button" onClick={() => setSourceLibraryOpen(false)} aria-label="关闭资料库">×</button>
            </header>
            <ProvenanceLibrary />
          </section>
        </div>
      </div>,
      document.body,
    )
    : null;

  // 分步高亮指引：portal 到 body，避免被工作台的滚动/层叠上下文裁切。
  const guidedTourOverlay = tourOpen && typeof document !== "undefined"
    ? createPortal(
      <GuidedTour
        steps={GUIDED_TOUR_STEPS}
        index={tourIndex}
        onPrev={() => setTourIndex((current) => Math.max(0, current - 1))}
        onNext={() => setTourIndex((current) => Math.min(GUIDED_TOUR_STEPS.length - 1, current + 1))}
        onClose={() => {
          setTourOpen(false);
          setTourIndex(0);
          // 自动走过一次后，文本版横幅就没必要再占位置了（用户仍可用「使用说明」叫回来）。
          if (tourAutoStarted) {
            firstRunGuide.dismiss();
            setGuideReopened(false);
          }
          setTourAutoStarted(false);
        }}
      />,
      document.body,
    )
    : null;

  // Keep a stable DOM anchor for chart integrations and smoke tests even while
  // the analysis drawer is closed. The interactive dialog remains portalized
  // and is mounted only on demand.
  const chartAnalysisAnchor = !chartAnalysisOpen
    ? <div data-layout="chart-analysis-drawer" aria-hidden="true" hidden />
    : null;

  const platformAccount = (
    <div className="platform-account" aria-label="平台账户与 AI 权益">
      {platformWorkspace.status === "checking" ? (
        <span className="platform-account__status">读取中…</span>
      ) : platformWorkspace.status === "authenticated" ? (
        <>
          <button
            type="button"
            className="platform-account__button"
            onClick={() => { setProductCenterOpen(true); void refreshPlatformAccount().catch(() => undefined); }}
            title="用户中心与 AI 额度"
          >
            {platformWorkspace.profile?.display_name || platformWorkspace.profile?.phone_number || "已登录"}
            {platformWorkspace.usage ? (Number.isFinite(platformWorkspace.usage.available) ? ` · 余${platformWorkspace.usage.available}次` : " · 不限次") : ""}
          </button>
          <button type="button" className="platform-account__button" onClick={openPlatformAccount}>额度</button>
          <button type="button" className="platform-account__button" onClick={() => void handlePlatformLogout()}>退出</button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="platform-account__button"
            onClick={() => { setProductCenterOpen(true); }}
          >
            用户中心
          </button>
          <button
            type="button"
            className="platform-account__button is-primary"
            disabled={platformLoginBusy}
            aria-label="登录平台账户"
            onClick={() => void handlePlatformLogin()}
          >
            {platformLoginBusy ? "打开中…" : "登录"}
          </button>
          {platformLoginError || platformWorkspace.error ? <span className="platform-account__error" role="alert">{platformLoginError || platformWorkspace.error}</span> : null}
        </>
      )}
    </div>
  );

  // Compact single-control account trigger for desktop masthead (strict <= 5 visual anchors;
  // secondary account utilities live inside the 工具 ▾ popover menu).
  const desktopPlatformAccount = (
    <div className="platform-account" aria-label="平台账户与 AI 权益">
      {platformWorkspace.status === "checking" ? (
        <span className="platform-account__status">读取中…</span>
      ) : platformWorkspace.status === "authenticated" ? (
        <button
          type="button"
          className="platform-account__button"
          onClick={() => { setProductCenterOpen(true); void refreshPlatformAccount().catch(() => undefined); }}
          title="用户中心与 AI 额度"
        >
          {platformWorkspace.profile?.display_name || platformWorkspace.profile?.phone_number || "已登录"}
          {platformWorkspace.usage ? (Number.isFinite(platformWorkspace.usage.available) ? ` · 余${platformWorkspace.usage.available}次` : " · 不限次") : ""}
        </button>
      ) : (
        <>
          <button
            type="button"
            className="platform-account__button is-primary"
            disabled={platformLoginBusy}
            aria-label="登录平台账户"
            onClick={() => void handlePlatformLogin()}
          >
            {platformLoginBusy ? "打开中…" : "登录"}
          </button>
          {platformLoginError || platformWorkspace.error ? <span className="platform-account__error" role="alert">{platformLoginError || platformWorkspace.error}</span> : null}
        </>
      )}
    </div>
  );

  const loadBirthProfile = (item: BirthProfileEntry) => {
    setFormState(item.profile);
    handleGenerate(item.profile, { explicitBirth: true });
    setBirthLibraryOpen(false);
    // 最近使用置顶：用过一次就移到最前，下次更好找。
    if (birthProfiles[0]?.id !== item.id) {
      persistBirthProfiles([item, ...birthProfiles.filter((entry) => entry.id !== item.id)]);
    }
  };
  const normalizedBirthQuery = birthQuery.trim().toLowerCase();
  const visibleBirthProfiles = normalizedBirthQuery
    ? birthProfiles.filter((item) => item.name.toLowerCase().includes(normalizedBirthQuery) || item.profile.datetime.includes(normalizedBirthQuery))
    : birthProfiles;
  // 置顶档案永远排最前，其余沿用「最近使用置顶」的顺序。
  const pinnedBirthEntry = pinnedBirthId ? visibleBirthProfiles.find((item) => item.id === pinnedBirthId) : undefined;
  const orderedBirthProfiles = pinnedBirthEntry
    ? [pinnedBirthEntry, ...visibleBirthProfiles.filter((item) => item.id !== pinnedBirthId)]
    : visibleBirthProfiles;

  const birthLibraryPanel = (
    <div className="birth-library-popover" role="dialog" aria-label="姓名与出生档案">
      <strong>姓名与出生档案</strong>
      <div className="birth-library-save"><input value={birthName} onChange={(event) => setBirthName(event.target.value)} placeholder="姓名" aria-label="姓名" /><button type="button" onClick={saveBirthProfile}>保存当前</button></div>
      <div className="birth-library-tools">
        <button type="button" onClick={exportBirthProfiles} disabled={!birthProfiles.length}>导出</button>
        <label className="birth-library-import">导入<input type="file" accept="application/json,.json" aria-label="导入出生档案文件" onChange={(event) => { const file = event.target.files?.[0]; if (file) importBirthProfiles(file); event.target.value = ""; }} /></label>
        {importStatus ? <span className="birth-library-status" role="status">{importStatus}</span> : null}
      </div>
      {birthProfiles.length ? <input className="birth-library-search" value={birthQuery} onChange={(event) => setBirthQuery(event.target.value)} placeholder="搜索姓名或生日" aria-label="搜索出生档案" /> : null}
      {orderedBirthProfiles.map((item) => renamingBirthId === item.id ? (
        <div className="birth-library-item birth-library-item--renaming" key={item.id}>
          <input
            className="birth-library-rename"
            value={renameDraft}
            autoFocus
            aria-label={`重命名${item.name}`}
            onChange={(event) => setRenameDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") { event.preventDefault(); commitRenameBirthProfile(); }
              if (event.key === "Escape") { event.preventDefault(); cancelRenameBirthProfile(); }
            }}
          />
          <button type="button" onClick={commitRenameBirthProfile} disabled={!renameDraft.trim()}>保存</button>
          <button type="button" aria-label="取消重命名" onClick={cancelRenameBirthProfile}>取消</button>
        </div>
      ) : confirmingOverwriteId === item.id ? (
        <div className="birth-library-item birth-library-item--renaming" key={item.id}>
          <span className="birth-library-confirm">用当前盘面资料覆盖「{item.name}」？</span>
          <button type="button" onClick={() => overwriteBirthProfile(item.id)}>覆盖</button>
          <button type="button" aria-label="取消覆盖" onClick={() => setConfirmingOverwriteId(null)}>取消</button>
        </div>
      ) : confirmingDeleteId === item.id ? (
        <div className="birth-library-item birth-library-item--renaming" key={item.id}>
          <span className="birth-library-confirm">确认删除「{item.name}」？</span>
          <button type="button" onClick={() => deleteBirthProfile(item.id)}>删除</button>
          <button type="button" aria-label="取消删除" onClick={() => setConfirmingDeleteId(null)}>取消</button>
        </div>
      ) : (
        <div className="birth-library-item" key={item.id}>
          <button type="button" onClick={() => loadBirthProfile(item)}>{item.id === pinnedBirthId ? "★ " : ""}{item.name}<small>{formatBirthProfileMeta(item.profile)}</small></button>
          <button type="button" aria-label={`${item.id === pinnedBirthId ? "取消置顶" : "置顶"}${item.name}`} onClick={() => toggleBirthPin(item.id)}>★</button>
          <button type="button" aria-label={`重命名${item.name}`} onClick={() => startRenameBirthProfile(item.id, item.name)}>✎</button>
          <button type="button" aria-label={`更新${item.name}`} onClick={() => { setConfirmingDeleteId(null); setConfirmingOverwriteId(item.id); }}>⟳</button>
          <button type="button" aria-label={`删除${item.name}`} onClick={() => { setConfirmingOverwriteId(null); setConfirmingDeleteId(item.id); }}>×</button>
        </div>
      ))}
      {chartHistory.length ? <><strong className="birth-library-history-title">历史排盘</strong>{chartHistory.slice(0, 8).map((item) => <button type="button" className="birth-library-history" key={item.id} onClick={() => { setFormState(item.profile); handleGenerate(item.profile); setBirthLibraryOpen(false); }}>{item.mode} · {new Date(item.createdAt).toLocaleString("zh-CN")}</button>)}</> : null}
      {birthProfiles.length && !visibleBirthProfiles.length ? <small>没有匹配「{birthQuery.trim()}」的档案</small> : null}
      {!birthProfiles.length && !chartHistory.length ? <small>暂无保存档案</small> : null}
    </div>
  );

  const parametersOverlay = mode !== "research" && parametersOpen && typeof document !== "undefined" ? createPortal(
    <div className={parameterStyles.overlay}>
      <button type="button" tabIndex={-1} aria-label="关闭调整盘面" className={parameterStyles.backdrop} onClick={cancelParameters} />
      <section ref={parametersPopoverRef} id="chart-parameters-popover" className={parameterStyles.panel} role="dialog" aria-modal="true" aria-label="调整盘面">
        <header className={parameterStyles.head}><div><h2>调整盘面</h2></div><button type="button" autoFocus aria-label="关闭调整盘面" onClick={cancelParameters}>关闭 ×</button></header>
        <div className={parameterStyles.body}><h3>{activeModeMeta.title} · 排盘资料</h3>{mode === "combined" ? <p>默认三盘共用时间；勾选下方分盘开关可单独设定奇门问事与八字紫微出生时间。</p> : null}{chartModeControls}{chartParametersForm}{error ? <p role="alert" className={parameterStyles.error}>{error}</p> : null}</div>
        <footer className={parameterStyles.foot}><button type="button" onClick={cancelParameters}>取消</button><button type="button" onClick={() => {if(mode === "qimen" && quickChartMode === "series") handleGenerateSequence(sequenceFormState); else handleGenerate(formState);}}>应用并重新排盘 ↗</button></footer>
      </section>
    </div>, document.body
  ) : null;

  const canEditChartTime = mode !== "research" && !classicWorkspace;
  const chartInputDateTime = mode === "qimen" ? activeQimenChart?.input.datetime : undefined;
  const chartTime = chartInputDateTime ? chartInputDateTime.replace("T", " ").slice(0, 16) : profileMeta.datetime;
  const modeTitle = classicWorkspace ? "经典观象" : mode === "qimen" && sequence.length > 0 ? "奇门序列" : activeModeMeta.title;
  const chartTimeReadout = (id: string) => (
    <div className="chart-toolbar__readout" id={id}>
      <span>当前盘面时间</span>
      <time dateTime={chartTime.replace(" ", "T")} suppressHydrationWarning>{chartTime}</time>
    </div>
  );
  const chartTimeAction = (mobile: boolean) => (
    <button type="button"
      className={mobile ? "mobile-action chart-toolbar__edit" : "chart-toolbar__edit"}
      aria-controls="chart-parameters-popover" aria-describedby={mobile ? "mobile-chart-time" : "desktop-chart-time"}
      aria-expanded={parametersOpen} aria-haspopup="dialog" onClick={openParameters}
      data-tour="time">
      <Clock size={16} strokeWidth={2} aria-hidden="true" /><span>改时间</span>
    </button>
  );
  const mobileQimenDetailSlot =
    isMobile && mode === "qimen" && activeQimenChart ? (
      <div className="mobile-qimen-detail-sheet">
        <SummaryStrip
          chart={activeQimenChart}
          selectedPalace={selectedPalace}
          onSelectPalace={setSelectedPalace}
          onAskPalace={(question) => {
            setConversationModes((current) => ({ ...current, qimen: "free" }));
            setAgentState((current) => ({
              ...current,
              qimen: { ...current.qimen, question },
            }));
            setChartAnalysisOpen(true);
          }}
        />
        <QimenPatternPanel
          chart={activeQimenChart}
          onAskPattern={(question) => {
            setConversationModes((current) => ({ ...current, qimen: "free" }));
            setAgentState((current) => ({
              ...current,
              qimen: { ...current.qimen, question },
            }));
            setChartAnalysisOpen(true);
          }}
        />
      </div>
    ) : undefined;

  const mobileDetailTrinityFooter = isMobile ? (
    <div className="mobile-sheet-trinity" aria-label="奇点生态跨端联动">
      <a
        className="mobile-sheet-trinity__cta mobile-sheet-trinity__cta--primary"
        href={liveAssessmentBaziUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {hasExplicitBirthChart ? "用当前八字盲测 MBTI 命中率 →" : "八字盲测 MBTI 命中率 →"}
      </a>
      <a
        className="mobile-sheet-trinity__cta mobile-sheet-trinity__cta--secondary"
        href={liveShengtianUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        带此盘局去胜天半子推演现实抉择 →
      </a>
    </div>
  ) : undefined;

  const mobileTrinityStrip =
    isMobile && mode !== "bazi" && mode !== "combined" && !classicWorkspace ? (
      <div className="mobile-trinity-strip" aria-label="奇点生态快捷联动">
        <a
          className="mobile-trinity-strip__cta mobile-trinity-strip__cta--primary"
          href={liveAssessmentBaziUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {hasExplicitBirthChart ? "用当前八字盲测 MBTI →" : "八字盲测 MBTI →"}
        </a>
        <a
          className="mobile-trinity-strip__cta mobile-trinity-strip__cta--secondary"
          href={liveShengtianUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          带此盘去胜天半子 →
        </a>
      </div>
    ) : null;

  const mobileActionBar = isMobile ? (
    <nav className="mobile-action-bar" aria-label="排盘操作">
      <div className="mobile-action mobile-action--materials" data-tour="materials">
        <ChartMaterials
          text={structuredText}
          json={jsonPayload}
          literature={agentLiteratureContext}
          modeTitle={classicWorkspace === "daliuren" ? "大六壬" : activeModeMeta.title}
          datetimeLabel={normalizedProfile.normalized.datetime.replace("T", " ").slice(0, 16)}
          triggerLabel="盘面详表"
          detailSlot={mobileQimenDetailSlot}
          detailTabLabel="盘面详表"
          defaultToDetail={mode === "qimen"}
          footerSlot={mobileDetailTrinityFooter}
        />
      </div>
      {mode !== "combined" && !classicWorkspace ? (
        <button
          type="button"
          className="mobile-action mobile-action--cbt"
          onClick={() => {
            writeCbtSheetClosed(false);
            setConversationModes((current) => ({ ...current, [mode]: "counseling" }));
            setAutoExpandBreathingToken((token) => token + 1);
            setChartAnalysisOpen(true);
          }}
          title="打开 CBT 心理倾诉室与 4-7-8 呼吸引导"
        >
          <Wind size={16} strokeWidth={1.9} aria-hidden="true" />
          <span>CBT静室</span>
        </button>
      ) : null}
      {mode !== "combined" && !classicWorkspace ? (
        <button
          type="button"
          className="mobile-action mobile-action--analysis"
          data-tour="ai"
          aria-label="AI 解盘（盘面分析）"
          onClick={() => {
            setConversationModes((current) => ({
              ...current,
              [mode]: current[mode] === "counseling" ? "free" : current[mode],
            }));
            setChartAnalysisOpen(true);
          }}
          title="在底部「AI 盘面分析」里提问，或把分析台展开"
        >
          <span>AI</span>AI解盘
        </button>
      ) : null}
      {canEditChartTime ? chartTimeAction(true) : null}
    </nav>
  ) : null;

  const mobileSheets = isMobile ? (
    <>
      {mobileAccountOpen ? (
        <div className="mobile-sheet" role="presentation">
          <button type="button" className="mobile-sheet__backdrop" aria-label="关闭账户" onClick={() => setMobileAccountOpen(false)} />
          <section ref={mobileAccountDialogRef} className="mobile-sheet__panel" role="dialog" aria-modal="true" aria-label="账户与权益">
            <header className="mobile-sheet__head"><strong>账户与权益</strong><button type="button" aria-label="关闭账户" onClick={() => setMobileAccountOpen(false)}>×</button></header>
            <div className="mobile-sheet__body">{platformAccount}</div>
          </section>
        </div>
      ) : null}
      {birthLibraryOpen && mode !== "research" && !classicWorkspace ? (
        <div className="mobile-sheet" role="presentation">
          <button type="button" className="mobile-sheet__backdrop" aria-label="关闭出生档案" onClick={() => setBirthLibraryOpen(false)} />
          <section ref={mobileBirthDialogRef} className="mobile-sheet__panel" role="dialog" aria-modal="true" aria-label="姓名与出生档案">
            <header className="mobile-sheet__head"><strong>出生档案</strong><button type="button" aria-label="关闭出生档案" onClick={() => setBirthLibraryOpen(false)}>×</button></header>
            <div className="mobile-sheet__body">{birthLibraryPanel}</div>
          </section>
        </div>
      ) : null}
    </>
  ) : null;

  return (
    <div className="page-shell product-chart" data-mode={mode} data-shell={isMobile ? "mobile" : "desktop"}>
      {isMobile ? (
        <header className="mobile-hero">
          <div className="mobile-hero__top">
            <div className="mobile-hero__brand">
              <h1>知几</h1>
              <span className="chart-toolbar__mode">{modeTitle}</span>
            </div>
            <div className="mobile-hero__actions">
              <button type="button" className="mobile-account-trigger mobile-account-trigger--pulse" aria-haspopup="dialog" onClick={() => setDailyPulseOpen(true)}>
                <span>今日心境</span>
              </button>
              <button type="button" className="mobile-account-trigger" onClick={() => setMobileAccountOpen(true)} aria-haspopup="dialog" aria-expanded={mobileAccountOpen}>
                <span>
                  {platformWorkspace.status === "checking"
                    ? "账户…"
                    : platformWorkspace.status === "authenticated"
                      ? (platformWorkspace.profile?.display_name || platformWorkspace.profile?.phone_number || "已登录")
                      : "登录"}
                </span>
              </button>
              <div className="hero-tools hero-tools--mobile" ref={toolsMenuRef}>
                <button
                  ref={toolsTriggerRef}
                  type="button"
                  className={`mobile-account-trigger hero-tools__trigger${toolsMenuOpen ? " is-open" : ""}`}
                  aria-haspopup="menu"
                  aria-expanded={toolsMenuOpen}
                  aria-controls="hero-tools-menu"
                  onClick={() => setToolsMenuOpen((open) => !open)}
                >
                  <span>生态/工具</span>
                  <ChevronDown size={12} className="hero-tools__chevron" aria-hidden="true" />
                </button>
                <div
                  id="hero-tools-menu"
                  role="menu"
                  aria-label="工具箱"
                  className={`hero-tools__menu${toolsMenuOpen ? " is-open" : ""}`}
                  onKeyDown={handleToolsMenuKeyDown}
                >
                  <div className="hero-tools__group">
                    <span className="hero-tools__group-label">盘面与参考</span>
                    {mode !== "research" && !classicWorkspace ? (
                      <button
                        type="button"
                        className="hero-tools__item"
                        aria-label="出生档案"
                        tabIndex={toolsMenuOpen ? 0 : -1}
                        onClick={() => {
                          setToolsMenuOpen(false);
                          setBirthLibraryOpen(true);
                        }}
                      >
                        <UserRound size={14} aria-hidden="true" />
                        <span>出生档案</span>
                        {birthProfiles.length > 0 ? <em className="hero-tools__badge">{birthProfiles.length}</em> : null}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="hero-tools__item"
                      aria-label="资料库"
                      aria-haspopup="dialog"
                      tabIndex={toolsMenuOpen ? 0 : -1}
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setSourceLibraryOpen(true);
                      }}
                    >
                      <BookOpen size={14} aria-hidden="true" />
                      <span>资料库</span>
                    </button>
                    <button
                      type="button"
                      className="hero-tools__item"
                      aria-label="使用说明"
                      tabIndex={toolsMenuOpen ? 0 : -1}
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setGuideReopened(true);
                      }}
                    >
                      <HelpCircle size={14} aria-hidden="true" />
                      <span>使用说明</span>
                    </button>
                    <button
                      type="button"
                      className="hero-tools__item hero-tools__item--accent"
                      aria-label="手机 App"
                      aria-haspopup="dialog"
                      tabIndex={toolsMenuOpen ? 0 : -1}
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setAppDownloadOpen(true);
                      }}
                    >
                      <Smartphone size={14} aria-hidden="true" />
                      <span>手机 App</span>
                    </button>
                  </div>
                  <div className="hero-tools__group" aria-label="奇点生态切换">
                    <span className="hero-tools__group-label">奇点生态</span>
                    <div className="hero-tools__item hero-tools__item--current" aria-current="page">
                      <Sparkles size={14} aria-hidden="true" />
                      <div className="hero-tools__trinity-copy">
                        <strong>知几 · 当前</strong>
                        <small>排盘观象与 CBT 静心调频</small>
                      </div>
                    </div>
                    <a
                      className="hero-tools__item hero-tools__link"
                      href={liveAssessmentBaziUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      tabIndex={toolsMenuOpen ? 0 : -1}
                      onClick={() => setToolsMenuOpen(false)}
                    >
                      <Compass size={14} aria-hidden="true" />
                      <div className="hero-tools__trinity-copy">
                        <strong>测评中心</strong>
                        <small>带当前八字盲测 MBTI / 科学量表</small>
                      </div>
                      <ExternalLink size={12} className="hero-tools__ext" aria-hidden="true" />
                    </a>
                    <a
                      className="hero-tools__item hero-tools__link"
                      href={liveShengtianUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      tabIndex={toolsMenuOpen ? 0 : -1}
                      onClick={() => setToolsMenuOpen(false)}
                    >
                      <Sparkles size={14} aria-hidden="true" />
                      <div className="hero-tools__trinity-copy">
                        <strong>胜天半子</strong>
                        <small>带此盘局推演现实抉择</small>
                      </div>
                      <ExternalLink size={12} className="hero-tools__ext" aria-hidden="true" />
                    </a>
                  </div>
                  <div className="mobile-tools-colophon" aria-label="关于与备案信息">
                    <div className="mobile-tools-colophon__row">
                      <span>奇点序列</span>
                      <span aria-hidden="true">·</span>
                      <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer" tabIndex={toolsMenuOpen ? 0 : -1}>
                        鄂ICP备2026026686号-1
                      </a>
                    </div>
                    <div className="mobile-tools-colophon__row">
                      <a href="mailto:contact@singseq.com" tabIndex={toolsMenuOpen ? 0 : -1}>contact@singseq.com</a>
                    </div>
                    <div className="mobile-tools-colophon__safety">
                      自我觉察工具非医疗诊断 · 24h 援助 12356 / 400-161-9995
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <ModeTabs scrollStrip mode={mode} onChange={handleModeChange} classicActive={classicWorkspace} onClassicSelect={handleClassicWorkspaceOpen} />
        </header>
      ) : (
        <header className="observatory-hero">
          {/* Anchor 1: Brand */}
          <div className="observatory-hero__copy">
            <h1>知几</h1>
            <span className="chart-toolbar__mode">{modeTitle}</span>
          </div>

          {/* Anchor 2: Mode Navigation */}
          <ModeTabs mode={mode} onChange={handleModeChange} classicActive={classicWorkspace} onClassicSelect={handleClassicWorkspaceOpen} />

          {/* Anchor 3: Time Capsule (Current Time + Edit CTA) */}
          {canEditChartTime ? (
            <div className="chart-toolbar__time-group">
              {chartTimeReadout("desktop-chart-time")}
              {chartTimeAction(false)}
            </div>
          ) : null}

          {/* Anchor 4: Daily Pulse */}
          <button
            type="button"
            className="hero-action hero-action--pulse"
            aria-haspopup="dialog"
            onClick={() => {
              setToolsMenuOpen(false);
              setBirthLibraryOpen(false);
              setDailyPulseOpen(true);
            }}
            title="今日节律、7 日心境打卡与今日一签"
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>今日心境</span>
          </button>

          {/* Anchor 5: Account + Consolidated Tools Popover */}
          <div className="observatory-hero__end">
            {desktopPlatformAccount}
            <div className="hero-tools" ref={toolsMenuRef}>
              <button
                ref={toolsTriggerRef}
                type="button"
                className={`hero-action hero-tools__trigger${toolsMenuOpen ? " is-open" : ""}`}
                aria-haspopup="menu"
                aria-expanded={toolsMenuOpen}
                aria-controls="hero-tools-menu"
                data-tour="materials"
                onClick={() => {
                  setBirthLibraryOpen(false);
                  setToolsMenuOpen((open) => !open);
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setBirthLibraryOpen(false);
                    setToolsMenuOpen(true);
                    window.requestAnimationFrame(() => {
                      const firstItem = toolsMenuRef.current?.querySelector<HTMLElement>(
                        "#hero-tools-menu button:not(:disabled), #hero-tools-menu a[href]",
                      );
                      firstItem?.focus();
                    });
                  }
                }}
                title="盘面资料、出生档案、资料库、使用说明、手机 App 与奇点生态"
              >
                <span>工具</span>
                <ChevronDown size={13} className="hero-tools__chevron" aria-hidden="true" />
              </button>

              <div
                id="hero-tools-menu"
                role="menu"
                aria-label="工具箱"
                className={`hero-tools__menu${toolsMenuOpen ? " is-open" : ""}`}
                onKeyDown={handleToolsMenuKeyDown}
              >
                <div className="hero-tools__group">
                  <span className="hero-tools__group-label">盘面工具</span>
                  <div className="hero-tools__materials">
                    <ChartMaterials
                      text={structuredText}
                      json={jsonPayload}
                      literature={agentLiteratureContext}
                      modeTitle={classicWorkspace === "daliuren" ? "大六壬" : activeModeMeta.title}
                      datetimeLabel={normalizedProfile.normalized.datetime.replace("T", " ").slice(0, 16)}
                      triggerClassName="hero-tools__item hero-tools__item--materials"
                      triggerTabIndex={toolsMenuOpen ? 0 : -1}
                      onTriggerClick={() => setToolsMenuOpen(false)}
                    />
                  </div>
                  {mode !== "research" && !classicWorkspace ? (
                    <button
                      type="button"
                      className="hero-tools__item"
                      aria-label="出生档案"
                      tabIndex={toolsMenuOpen ? 0 : -1}
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setBirthLibraryOpen((value) => !value);
                      }}
                      title="保存常用出生资料：一键切换、导入 / 导出 JSON"
                    >
                      <UserRound size={14} aria-hidden="true" />
                      <span>出生档案</span>
                      {birthProfiles.length > 0 ? <em className="hero-tools__badge">{birthProfiles.length}</em> : null}
                    </button>
                  ) : null}
                </div>

                <div className="hero-tools__group">
                  <span className="hero-tools__group-label">账户与参考</span>
                  <button
                    type="button"
                    className="hero-tools__item"
                    aria-label="用户中心"
                    aria-haspopup="dialog"
                    tabIndex={toolsMenuOpen ? 0 : -1}
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setProductCenterOpen(true);
                      if (platformWorkspace.status === "authenticated") {
                        void refreshPlatformAccount().catch(() => undefined);
                      }
                    }}
                  >
                    <UserRound size={14} aria-hidden="true" />
                    <span>用户中心与额度</span>
                  </button>
                  {platformWorkspace.status === "authenticated" ? (
                    <>
                      <button
                        type="button"
                        className="hero-tools__item"
                        aria-label="账户额度"
                        tabIndex={toolsMenuOpen ? 0 : -1}
                        onClick={() => {
                          setToolsMenuOpen(false);
                          openPlatformAccount();
                        }}
                      >
                        <ExternalLink size={14} aria-hidden="true" />
                        <span>账单与额度</span>
                      </button>
                      <button
                        type="button"
                        className="hero-tools__item"
                        aria-label="退出登录"
                        tabIndex={toolsMenuOpen ? 0 : -1}
                        onClick={() => {
                          setToolsMenuOpen(false);
                          void handlePlatformLogout();
                        }}
                      >
                        <span>退出登录</span>
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    className="hero-tools__item"
                    aria-label="资料库"
                    aria-haspopup="dialog"
                    tabIndex={toolsMenuOpen ? 0 : -1}
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setSourceLibraryOpen(true);
                    }}
                  >
                    <BookOpen size={14} aria-hidden="true" />
                    <span>资料库</span>
                  </button>
                  <button
                    type="button"
                    className="hero-tools__item"
                    aria-label="使用说明"
                    tabIndex={toolsMenuOpen ? 0 : -1}
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setGuideReopened(true);
                    }}
                    title="重新显示「第一次用？四步上手」"
                  >
                    <HelpCircle size={14} aria-hidden="true" />
                    <span>使用说明</span>
                  </button>
                  <button
                    type="button"
                    className="hero-tools__item hero-tools__item--accent"
                    aria-label="手机 App"
                    aria-haspopup="dialog"
                    tabIndex={toolsMenuOpen ? 0 : -1}
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setAppDownloadOpen(true);
                    }}
                    title="下载知几 Android 客户端（含扫码下载）"
                  >
                    <Smartphone size={14} aria-hidden="true" />
                    <span>手机 App</span>
                  </button>
                </div>

                <div className="hero-tools__group">
                  <span className="hero-tools__group-label">奇点生态</span>
                  <a
                    className="hero-tools__item hero-tools__link"
                    href={liveAssessmentBaziUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={toolsMenuOpen ? 0 : -1}
                    onClick={() => setToolsMenuOpen(false)}
                  >
                    <Compass size={14} aria-hidden="true" />
                    <span>测评中心</span>
                    <ExternalLink size={12} className="hero-tools__ext" aria-hidden="true" />
                  </a>
                  <a
                    className="hero-tools__item hero-tools__link"
                    href={liveShengtianUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={toolsMenuOpen ? 0 : -1}
                    onClick={() => setToolsMenuOpen(false)}
                  >
                    <Sparkles size={14} aria-hidden="true" />
                    <span>胜天半子</span>
                    <ExternalLink size={12} className="hero-tools__ext" aria-hidden="true" />
                  </a>
                </div>
              </div>

              {birthLibraryOpen && mode !== "research" && !classicWorkspace ? birthLibraryPanel : null}
            </div>
          </div>
        </header>
      )}

      {guideVisible ? (
        <FirstRunGuide
          open
          profileSummary={profileMeta.label}
          onDismiss={() => {
            firstRunGuide.dismiss();
            setGuideReopened(false);
          }}
          onOpenTimeSettings={openParameters}
          onStartTour={() => {
            setTourOpen(true);
            setTourIndex(0);
          }}
        />
      ) : null}

      {!guideVisible && shengtianBanner?.open ? (
        <div className="shengtian-handoff-banner" role="region" aria-label={shengtianBanner.from === "assessment" ? "来自测评中心的量表线索" : "来自胜天半子的推演议题"}>
          <div className="shengtian-handoff-banner__text">
            <strong>
              {shengtianBanner.from === "assessment"
                ? `已从「奇点序列测评中心」带入自我观察线索${shengtianBanner.profile ? `（${shengtianBanner.profile}）` : ""}`
                : "已从「胜天半子」带入现实议题（以下排盘仅供传统文化视角参考）"}
            </strong>
            {shengtianBanner.topic ? <p>议题：{shengtianBanner.topic}</p> : null}
          </div>
          <div className="shengtian-handoff-banner__actions">
            <button
              type="button"
              className="shengtian-handoff-banner__cta"
              onClick={() => {
                if (!isMobile && mode !== "combined") {
                  const desktopInput = document.querySelector<HTMLTextAreaElement>("#qimen-agent textarea, .classic-agent-rail textarea");
                  if (desktopInput) {
                    desktopInput.scrollIntoView({ behavior: "smooth", block: "center" });
                    desktopInput.focus();
                    return;
                  }
                }
                setChartAnalysisOpen(true);
              }}
            >
              {shengtianBanner.from === "assessment" ? "开始对照 / 心理倾诉 →" : "打开 AI 盘面分析 →"}
            </button>
            <button
              type="button"
              className="shengtian-handoff-banner__close"
              aria-label="关闭跨产品联动提示"
              onClick={() => setShengtianBanner(null)}
            >
              ×
            </button>
          </div>
        </div>
      ) : null}

      {error ? <p className="error-banner">{error}</p> : null}

      {classicWorkspace ? (
        <main className="analysis-layout analysis-layout--classic" aria-label="大六壬观测">
          <ClassicObservatoryPanel kind={classicWorkspace} value={researchData?.[classicWorkspace] ?? null} />
          <aside className="classic-agent-rail agent-surface-host" aria-label="大六壬 Agent 分析">
            {agentInspector}
          </aside>
        </main>
      ) : mode === "combined" ? (
        <CombinedMap qimen={qimenChart} bazi={baziChart} ziwei={ziweiChart}
          agent={agentInspector} onQuestion={handleAgentQuestionChange} />
      ) : (
        <>
          <main
            id="qimen-workbench-layout"
            className="analysis-layout analysis-panel-group paipan-workspace"
            aria-label="排盘主盘与智能分析分栏"
          >
            <section id="qimen-chart" className="analysis-panel">
              {workbenchCanvas}
            </section>
            <div id="qimen-workbench-separator" className="analysis-panel-divider" aria-hidden="true">
              <span className="analysis-panel-divider__grip" aria-hidden="true">
                <GripVertical size={17} strokeWidth={1.8} />
              </span>
            </div>
            <section id="qimen-agent" className="analysis-panel" data-tour="ai">
              {workbenchSidebar}
            </section>
          </main>
        </>
      )}

      {chartAnalysisAnchor}
      {chartAnalysisOverlay}
      {sourceLibraryOverlay}
      {guidedTourOverlay}

      <ProductAccountCenter open={productCenterOpen} onClose={() => setProductCenterOpen(false)} accessToken={platformWorkspace.session?.access_token} baseUrl={platformConfig.baseUrl} productCode={platformConfig.productCode} productName="知几" subjectId={platformWorkspace.session?.current_subject_id} onLogin={() => void handlePlatformLogin()} />
      <AppDownloadModal open={appDownloadOpen} onClose={() => setAppDownloadOpen(false)} />
      <DailyPulseDrawer
        open={dailyPulseOpen}
        onClose={() => setDailyPulseOpen(false)}
        dayPillar={baziChart?.raw.pillars.find((p) => p.key === "day")?.pillar}
        birthDate={outboundBirthDate}
        birthTime={outboundBirthTime}
        gender={outboundGender}
        dayMasterSummary={outboundDayMaster}
        onStartCounseling={(prompt) => {
          setConversationModes((current) => ({ ...current, [mode]: "counseling" }));
          setAgentState((current) => ({
            ...current,
            [mode]: { ...current[mode], question: prompt, focus: "心理倾诉", error: null },
          }));
          if (isMobile) setChartAnalysisOpen(true);
        }}
      />
      {mobileTrinityStrip}
      {mobileActionBar}
      {mobileSheets}
      {parametersOverlay}

      <footer className="qmdj-footer">
        <div className="qmdj-footer__compact">
          <span>奇点序列 · 知几</span><span>© 2026 知几排盘</span>
          <a href={liveAssessmentBaziUrl} target="_blank" rel="noopener noreferrer">测评中心 · 科学量表</a>
          <a
            href={liveShengtianUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            胜天半子 · 决策推演
          </a>
          <button type="button" className="qmdj-footer__app-btn" onClick={() => setAppDownloadOpen(true)}>Android 客户端下载</button>
          <a href="mailto:contact@singseq.com">contact@singseq.com</a>
          <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">鄂ICP备2026026686号-1</a>
        </div>
      </footer>

    </div>
  );
}
