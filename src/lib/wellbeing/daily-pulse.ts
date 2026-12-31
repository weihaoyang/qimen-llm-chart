export type MoodLevel = "calm" | "focused" | "tense" | "anxious" | "low";

export type MoodOption = {
  id: MoodLevel;
  label: string;
  shortLabel: string;
  score: number;
  accent: string;
  cbtHint: string;
  recommendedAssessmentId: string;
  recommendedAssessmentLabel: string;
};

export const MOOD_OPTIONS: readonly MoodOption[] = [
  {
    id: "calm",
    label: "平静澄明",
    shortLabel: "平静",
    score: 5,
    accent: "#1d5c58",
    cbtHint: "适合复盘长期方向与巩固有效习惯。",
    recommendedAssessmentId: "who-5",
    recommendedAssessmentLabel: "WHO-5 身心状态",
  },
  {
    id: "focused",
    label: "蓄力专注",
    shortLabel: "专注",
    score: 4,
    accent: "#24496e",
    cbtHint: "适合把模糊念头落成今天可执行的一小步。",
    recommendedAssessmentId: "mbti-style",
    recommendedAssessmentLabel: "MBTI 完整测试",
  },
  {
    id: "tense",
    label: "略感紧绷",
    shortLabel: "紧绷",
    score: 3,
    accent: "#8f6218",
    cbtHint: "先做 1 轮 4-7-8 呼吸，再把压力源拆成可控与不可控两栏。",
    recommendedAssessmentId: "stress-coping",
    recommendedAssessmentLabel: "压力与应对评估",
  },
  {
    id: "anxious",
    label: "焦虑内耗",
    shortLabel: "焦虑",
    score: 2,
    accent: "#a85227",
    cbtHint: "把“最坏假设”写出来，逐条核对真实证据与发生概率。",
    recommendedAssessmentId: "gad-7",
    recommendedAssessmentLabel: "GAD-7 焦虑自评",
  },
  {
    id: "low",
    label: "低落疲惫",
    shortLabel: "低落",
    score: 1,
    accent: "#8f2a1d",
    cbtHint: "今天先不逼自己做大决定，只选一件 5 分钟内能完成的自我照顾小事。",
    recommendedAssessmentId: "phq-9",
    recommendedAssessmentLabel: "PHQ-9 情绪自评",
  },
] as const;

export type MoodEntry = {
  dateKey: string;
  mood: MoodLevel;
  note?: string;
  updatedAt: number;
};

export type BreathingPhase = {
  id: "inhale" | "hold" | "exhale";
  label: string;
  seconds: number;
  cue: string;
};

export const BREATHING_PHASES: readonly BreathingPhase[] = [
  { id: "inhale", label: "鼻吸气", seconds: 4, cue: "缓慢吸气，感受腹部微微起伏" },
  { id: "hold", label: "轻屏息", seconds: 7, cue: "放松双肩与牙关，停留片刻" },
  { id: "exhale", label: "慢呼气", seconds: 8, cue: "经口缓缓吐气，把紧绷感放下" },
] as const;

export type GroundingStep = {
  count: number;
  sense: string;
  prompt: string;
};

export const GROUNDING_54321_STEPS: readonly GroundingStep[] = [
  { count: 5, sense: "视觉 · 看见 5 样东西", prompt: "环顾四周，默数眼前 5 个具体的物体与颜色" },
  { count: 4, sense: "触觉 · 感受 4 种触感", prompt: "感受脚底踩地、椅背支撑、衣物或桌面的温度" },
  { count: 3, sense: "听觉 · 辨认 3 种声音", prompt: "留意远处与近处的 3 种细微环境声响" },
  { count: 2, sense: "嗅觉 · 察觉 2 种气味", prompt: "轻轻吸气，分辨空气中 2 种细微气息" },
  { count: 1, sense: "内在 · 1 次温和深呼吸", prompt: "对自己说一句：此刻我是安全的，我可以一步一步来" },
] as const;

export type ThoughtRecord = {
  id: string;
  fact: string;
  autoThought: string;
  reframe: string;
  createdAt: number;
};

export const THOUGHT_RECORD_STORAGE_KEY = "zhiji.wellbeing.thought-records.v1";
const WELLBEING_STORAGE_EVENT = "zhiji-wellbeing-storage-change";

function emitWellbeingStorageChange() {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(WELLBEING_STORAGE_EVENT));
  } catch {
    /* ignore restricted environments */
  }
}

export function subscribeWellbeingStorage(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === MOOD_STORAGE_KEY ||
      event.key === THOUGHT_RECORD_STORAGE_KEY
    ) {
      onChange();
    }
  };
  window.addEventListener(WELLBEING_STORAGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(WELLBEING_STORAGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

const EMPTY_THOUGHT_RECORDS: ThoughtRecord[] = [];
const EMPTY_MOOD_HISTORY: MoodEntry[] = [];

let thoughtCacheRaw: string | null = null;
let thoughtCacheVal: ThoughtRecord[] = EMPTY_THOUGHT_RECORDS;
let thoughtRecordSeq = 0;

function isValidThoughtRecord(item: unknown): item is ThoughtRecord {
  if (!item || typeof item !== "object" || Array.isArray(item)) return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    typeof candidate.fact === "string" &&
    typeof candidate.autoThought === "string" &&
    typeof candidate.reframe === "string" &&
    typeof candidate.createdAt === "number" &&
    Number.isFinite(candidate.createdAt)
  );
}

export function loadThoughtRecords(): ThoughtRecord[] {
  if (typeof window === "undefined") return EMPTY_THOUGHT_RECORDS;
  try {
    const raw = window.localStorage.getItem(THOUGHT_RECORD_STORAGE_KEY);
    if (!raw) {
      thoughtCacheRaw = null;
      thoughtCacheVal = EMPTY_THOUGHT_RECORDS;
      return EMPTY_THOUGHT_RECORDS;
    }
    if (raw === thoughtCacheRaw) return thoughtCacheVal;
    const parsed = JSON.parse(raw);
    const cleaned = Array.isArray(parsed)
      ? parsed.filter(isValidThoughtRecord).slice(0, 30)
      : EMPTY_THOUGHT_RECORDS;
    thoughtCacheRaw = raw;
    thoughtCacheVal = cleaned;
    return cleaned;
  } catch {
    thoughtCacheRaw = null;
    thoughtCacheVal = EMPTY_THOUGHT_RECORDS;
    return EMPTY_THOUGHT_RECORDS;
  }
}

export function getServerThoughtRecords(): ThoughtRecord[] {
  return EMPTY_THOUGHT_RECORDS;
}

export function saveThoughtRecord(input: { fact: string; autoThought: string; reframe: string }): ThoughtRecord[] {
  thoughtRecordSeq += 1;
  const entry: ThoughtRecord = {
    id: `tr-${Date.now().toString(36)}-${thoughtRecordSeq.toString(36)}`,
    fact: String(input.fact ?? "").trim().slice(0, 200),
    autoThought: String(input.autoThought ?? "").trim().slice(0, 200),
    reframe: String(input.reframe ?? "").trim().slice(0, 200),
    createdAt: Date.now(),
  };
  const next = [entry, ...loadThoughtRecords()].slice(0, 30);
  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(next);
      window.localStorage.setItem(THOUGHT_RECORD_STORAGE_KEY, serialized);
      thoughtCacheRaw = serialized;
      thoughtCacheVal = next;
    } catch {
      /* ignore quota */
    }
    emitWellbeingStorageChange();
  }
  return next;
}

export function deleteThoughtRecord(id: string): ThoughtRecord[] {
  const next = loadThoughtRecords().filter((item) => item.id !== id);
  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(next);
      window.localStorage.setItem(THOUGHT_RECORD_STORAGE_KEY, serialized);
      thoughtCacheRaw = serialized;
      thoughtCacheVal = next;
    } catch {
      /* ignore quota */
    }
    emitWellbeingStorageChange();
  }
  return next;
}

export function buildThoughtRecordPrompt(input: { fact: string; autoThought: string; reframe?: string }): string {
  const parts = [
    "我刚完成了一份 CBT 思维记录，请用温和、非评判的方式陪我拆解：",
    input.fact.trim() ? `- 客观事实：${input.fact.trim()}` : "",
    input.autoThought.trim() ? `- 脑海里的自动想法：${input.autoThought.trim()}` : "",
    input.reframe?.trim() ? `- 我尝试写下的替代视角：${input.reframe.trim()}` : "",
    "请帮我检验其中的认知偏差（如灾难化、读心术、非黑即白），并给出 1 个低负担的下一步行动。",
  ].filter(Boolean);
  return parts.join("\n");
}

export const CRISIS_HOTLINES = [
  { name: "全国心理援助热线", number: "12356", note: "24小时免费公益" },
  { name: "希望24热线", number: "400-161-9995", note: "24小时危机干预" },
] as const;

export const CRISIS_HOTLINE_FOOTER = [
  "",
  "---",
  "**24 小时免费心理危机援助渠道**：",
  `- **${CRISIS_HOTLINES[0].name}**：**${CRISIS_HOTLINES[0].number}**（${CRISIS_HOTLINES[0].note}）`,
  `- **${CRISIS_HOTLINES[1].name}**：**${CRISIS_HOTLINES[1].number}**（${CRISIS_HOTLINES[1].note}）`,
  "- 若正处于紧急危险中，请立即联系身边信任的人或拨打 **120 / 110**。",
].join("\n");

export function buildCrisisSupportMessage(): string {
  return [
    "听到你此刻正在承受这么沉重的痛苦，我非常在意你的安全。你不需要一个人扛过这一刻。",
    "",
    "请先暂停手头的一切分析或决定，立刻联系可以实时陪伴你的专业援助渠道：",
    `- **${CRISIS_HOTLINES[0].name}**：**${CRISIS_HOTLINES[0].number}**（${CRISIS_HOTLINES[0].note}）`,
    `- **${CRISIS_HOTLINES[1].name}**：**${CRISIS_HOTLINES[1].number}**（${CRISIS_HOTLINES[1].note}）`,
    "- 如果此刻已有紧急危险，请立即拨打 **120** 或 **110**，或给身边信任的亲友发一条消息，请对方此刻陪在你身边。",
    "",
    "现在可以先做一个很小的动作：离开让你感到危险的物品或环境，喝一口温水，试着慢慢吸气 4 秒、呼气 6 秒，同时拨通 **12356** 或 **400-161-9995**。",
    "",
    "> 说明：AI 情绪陪伴仅作日常自我觉察参考，无法替代专业心理危机干预或医疗紧急救助。",
  ].join("\n");
}

const CRISIS_SIGNAL_GLOBAL_RE =
  /(?:自杀|轻生|不想活|活不下去|结束生命|结束自己|割腕|跳楼|跳河|跳桥|上吊|烧炭|服毒|吞药|吞安眠药|自残|伤害自己|告别世界|遗书|想死|去死|了断|不如死|寻死|寻短见|不想醒来|一死了之|死了算了|离开这个世界|\bsuicid(?:e|al)\b|\bself[- ]?harm(?:ing)?\b|\bkill(?:ing)?\s+myself\b|\bend(?:ing)?\s+my\s+life\b|\bwant(?:ing)?\s+to\s+die\b|\bhurt(?:ing)?\s+myself\b|\btake\s+my\s+own\s+life\b)/gi;

const CRISIS_CLAUSE_SPLIT_RE = /[。！？!?；;，,\r\n]+/;

const ZH_DOUBLE_NEGATION_RE = /(?:无时无刻不|不是不|并非不|并不是不)\s*$/;

const ZH_DIRECT_NEGATION_RE =
  /(?:没有任何|无任何|没有|从未|从没|绝不会|绝不|不会|并无|毫无|否认|并不是|并非|不是|没|不|无)(?:任何|一点|丝毫|真的|真|曾|过|想过|想|要|打算|计划|有|存在|产生|出现|这种|此类|这方面|相关){0,4}\s*$/;

const ZH_COORDINATED_NEGATION_RE =
  /(?:没有任何|无任何|没有|从未|从没|并无|毫无|否认|并非|没|不|无)(?:任何|一点|丝毫|过|想过|有)?[^但可却而]{0,12}[或和及与、]\s*$/;

const EN_DIRECT_NEGATION_RE =
  /\b(?:no|not|never|none|without|deny|denies|denied|don't|dont|do\s+not|didn't|didnt|did\s+not|won't|wont|will\s+not|cannot|can't|cant)\b(?:\s+(?:any|have|having|feel|feeling|want(?:\s+to)?|wanting(?:\s+to)?|plan(?:\s+to)?|planning(?:\s+to)?|going\s+to|trying\s+to|think|thinking|thoughts?\s+of|ideation\s+of|really|actually|ever|at\s+all)){0,4}\s*$/i;

const EN_COORDINATED_NEGATION_RE =
  /\b(?:no|not|never|without|deny|denies|denied|don't|dont|do\s+not)\b(?:\s+(?!but\b|however\b|yet\b|though\b)[a-z'-]+){0,6}\s+(?:or|nor)\s*$/i;

function isNegatedBeforeMatch(prefix: string): boolean {
  const trimmed = prefix.trimEnd();
  if (!trimmed) return false;
  if (ZH_DOUBLE_NEGATION_RE.test(trimmed)) return false;
  if (ZH_DIRECT_NEGATION_RE.test(trimmed)) return true;
  if (ZH_COORDINATED_NEGATION_RE.test(trimmed)) return true;
  if (EN_DIRECT_NEGATION_RE.test(prefix)) return true;
  if (EN_COORDINATED_NEGATION_RE.test(prefix)) return true;
  return false;
}

export function detectCrisisSignal(text: string): boolean {
  if (!text) return false;
  const clauses = text.split(CRISIS_CLAUSE_SPLIT_RE);
  for (const clause of clauses) {
    if (!clause.trim()) continue;
    CRISIS_SIGNAL_GLOBAL_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = CRISIS_SIGNAL_GLOBAL_RE.exec(clause)) !== null) {
      const prefix = clause.slice(0, match.index);
      if (!isNegatedBeforeMatch(prefix)) {
        return true;
      }
    }
  }
  return false;
}

export const MOOD_STORAGE_KEY = "zhiji.wellbeing.mood-history.v1";

export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

let moodCacheRaw: string | null = null;
let moodCacheVal: MoodEntry[] = EMPTY_MOOD_HISTORY;

export function loadMoodHistory(): MoodEntry[] {
  if (typeof window === "undefined") return EMPTY_MOOD_HISTORY;
  try {
    const raw = window.localStorage.getItem(MOOD_STORAGE_KEY);
    if (!raw) {
      moodCacheRaw = null;
      moodCacheVal = EMPTY_MOOD_HISTORY;
      return EMPTY_MOOD_HISTORY;
    }
    if (raw === moodCacheRaw) return moodCacheVal;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      moodCacheRaw = raw;
      moodCacheVal = EMPTY_MOOD_HISTORY;
      return EMPTY_MOOD_HISTORY;
    }
    const cleaned: MoodEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const candidate = item as Record<string, unknown>;
      if (
        typeof candidate.dateKey !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(candidate.dateKey) ||
        !MOOD_OPTIONS.some((option) => option.id === candidate.mood)
      ) {
        continue;
      }
      cleaned.push({
        dateKey: candidate.dateKey,
        mood: candidate.mood as MoodLevel,
        ...(typeof candidate.note === "string" ? { note: candidate.note.slice(0, 200) } : {}),
        updatedAt:
          typeof candidate.updatedAt === "number" && Number.isFinite(candidate.updatedAt)
            ? candidate.updatedAt
            : 0,
      });
      if (cleaned.length >= 90) break;
    }
    moodCacheRaw = raw;
    moodCacheVal = cleaned;
    return cleaned;
  } catch {
    moodCacheRaw = null;
    moodCacheVal = EMPTY_MOOD_HISTORY;
    return EMPTY_MOOD_HISTORY;
  }
}

export function getServerMoodHistory(): MoodEntry[] {
  return EMPTY_MOOD_HISTORY;
}

export function saveMoodEntry(
  entry: Omit<MoodEntry, "updatedAt"> & { updatedAt?: number },
  existing?: readonly MoodEntry[],
): MoodEntry[] {
  const normalized: MoodEntry = { ...entry, updatedAt: entry.updatedAt ?? Date.now() };
  const base = existing ? [...existing] : loadMoodHistory();
  const next = [normalized, ...base.filter((item) => item.dateKey !== normalized.dateKey)]
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
    .slice(0, 90);
  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(next);
      window.localStorage.setItem(MOOD_STORAGE_KEY, serialized);
      moodCacheRaw = serialized;
      moodCacheVal = next;
    } catch {
      /* ignore quota errors */
    }
    emitWellbeingStorageChange();
  }
  return next;
}

export function getMoodStreak(history: readonly MoodEntry[], todayKey: string): number {
  const set = new Set(history.map((item) => item.dateKey));
  const [y, m, d] = todayKey.split("-").map(Number);
  if (!y || !m || !d) return 0;
  let streak = 0;
  const cursor = new Date(y, m - 1, d);
  for (let i = 0; i < 90; i += 1) {
    const key = formatLocalDateKey(cursor);
    if (set.has(key)) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else if (i === 0) {
      // Allow yesterday's streak to remain visible before today's check-in.
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export function getLast7DaysMood(history: readonly MoodEntry[], todayKey: string): Array<{
  dateKey: string;
  shortDate: string;
  entry: MoodEntry | null;
  option: MoodOption | null;
}> {
  const map = new Map(history.map((item) => [item.dateKey, item]));
  const [y, m, d] = todayKey.split("-").map(Number);
  const anchor = y && m && d ? new Date(y, m - 1, d) : new Date();
  const result = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - offset);
    const key = formatLocalDateKey(dt);
    const entry = map.get(key) ?? null;
    const option = entry ? MOOD_OPTIONS.find((item) => item.id === entry.mood) ?? null : null;
    result.push({
      dateKey: key,
      shortDate: `${dt.getMonth() + 1}/${dt.getDate()}`,
      entry,
      option,
    });
  }
  return result;
}

export type DailyOracleCard = {
  code: string;
  title: string;
  archetype: string;
  keyword: string;
  insight: string;
  microAction: string;
  counselingPrompt: string;
  decisionSeed: string;
};

const DAILY_ORACLES: readonly DailyOracleCard[] = [
  {
    code: "QI-01",
    title: "休门归息",
    archetype: "奇门 · 休门 × 隐士",
    keyword: "留白与恢复",
    insight: "高速运转时最容易把情绪疲惫误判成能力不足。先给自己留出 20 分钟不被打断的留白，再决定下一步。",
    microAction: "写下今天最消耗精力的一件事，给它设一个明确截止点。",
    counselingPrompt: "我今天抽到了「休门归息」，感觉精力有点透支。请用温和的 CBT 方式帮我梳理哪些耗能事项可以先放下。",
    decisionSeed: "当前精力与资源有限，我需要决定今天/本周应该暂停哪一项低回报投入，把时间集中到最关键的主线上。",
  },
  {
    code: "QI-02",
    title: "开门破局",
    archetype: "奇门 · 开门 × 战车",
    keyword: "主动开启对话",
    insight: "僵局往往不是缺少答案，而是缺少第一句把真实诉求摊开的沟通。先发出一个低成本试探信号。",
    microAction: "把拖延超过 3 天的一条关键消息或邮件发出。",
    counselingPrompt: "我抽到了「开门破局」，其实一直有一件重要的沟通在拖延。请帮我拆解我在害怕什么，以及怎么迈出第一步。",
    decisionSeed: "我正面对一个拖延已久的关键沟通/谈判节点，需要推演主动摊牌与继续观望两条时间线的优劣与底线。",
  },
  {
    code: "QI-03",
    title: "生门蓄势",
    archetype: "奇门 · 生门 × 皇后",
    keyword: "复利与滋养",
    insight: "真正能带来转机的往往不是豪赌，而是可持续的小步积累。今天优先投入能产生长期复利的事。",
    microAction: "为自己看重的长期目标投入 25 分钟无干扰推进。",
    counselingPrompt: "我抽到了「生门蓄势」，想在焦虑中找回稳定积累的节奏。请陪我梳理一个今天就能落地的小习惯。",
    decisionSeed: "手头有短期见效但内耗大的选项，也有长期复利但短期慢的选项，请帮我推演未来 6–12 个月的收益曲线。",
  },
  {
    code: "QI-04",
    title: "景门观照",
    archetype: "奇门 · 景门 × 星星",
    keyword: "看清滤镜与真相",
    insight: "强烈的情绪会给现实加上放大镜。退后半步，把「已经发生的事实」和「脑补的剧情」分开写。",
    microAction: "拿一张纸分两栏，写下 3 条纯事实与 3 条未经证实的猜测。",
    counselingPrompt: "我抽到了「景门观照」，最近容易反复脑补最坏情况。请帮我做一次事实与想法的认知区分练习。",
    decisionSeed: "面对当前局面，我需要剥离主观滤镜，识别哪些前提是已证实事实、哪些是待核验假设，再做取舍。",
  },
  {
    code: "QI-05",
    title: "杜门守界",
    archetype: "奇门 · 杜门 × 节制",
    keyword: "边界感与止损",
    insight: "并非所有期待都必须由你兜底。温和而清晰地拒绝一件超出边界的请求，会立刻释放大量内耗。",
    microAction: "明确一件你今天决定不再过度解释或勉强配合的事。",
    counselingPrompt: "我抽到了「杜门守界」，在人际或工作里总是很难拒绝别人。请帮我练习既礼貌又坚定的边界表达。",
    decisionSeed: "对方提出的要求已经触及我的精力或利益底线，我需要推演温和拒绝、条件交换与妥协让步三种路径的后果。",
  },
  {
    code: "QI-06",
    title: "直符定锚",
    archetype: "奇门 · 值符 × 皇帝",
    keyword: "抓主矛盾",
    insight: "当你同时担心五件事时，大概率只有一件事真正决定了全局。先稳住核心锚点，其余顺势而解。",
    microAction: "把待办清单砍到只剩 1 件“完成它今天就值了”的事。",
    counselingPrompt: "我抽到了「直符定锚」，事情一多我就容易慌乱。请帮我把眼前的千头万绪收敛到一个主锚点上。",
    decisionSeed: "目前多线并行导致精力分散，我需要推演聚焦单一核心目标与维持多线投入之间的真实成本与胜率。",
  },
  {
    code: "RN-07",
    title: "费胡启源",
    archetype: "卢恩 · Fehu × 权杖一",
    keyword: "把想法变成筹码",
    insight: "停留在脑海里的灵感不会产生反馈。今天做一个 10 分钟可见的最小原型，让现实给你回音。",
    microAction: "把最近反复思考的一个想法整理成 3 行可执行要点。",
    counselingPrompt: "我抽到了「费胡启源」，总是想得多做得少，又害怕做得不够完美。请帮我松动完美主义的卡点。",
    decisionSeed: "我有一个想尝试的新方向/副业/转型计划，想推演低成本最小验证路径与直接全力投入的风险差异。",
  },
  {
    code: "RN-08",
    title: "安苏兹明言",
    archetype: "卢恩 · Ansuz × 宝剑王后",
    keyword: "清晰表达与倾听",
    insight: "很多关系里的委屈源自“我希望你懂但我没直说”。把需求翻译成具体、可执行的请求。",
    microAction: "用“我观察到…我感到…我希望…”结构梳理一句心里话。",
    counselingPrompt: "我抽到了「安苏兹明言」，有话卡在心里不知道怎么说才不伤感情。请陪我一起整理非暴力沟通表达。",
    decisionSeed: "合作或亲密关系出现沟通错位，我需要推演坦诚对齐预期与冷处理观望各自的演化路径。",
  },
  {
    code: "RN-09",
    title: "雷多顺行",
    archetype: "卢恩 · Raido × 命运之轮",
    keyword: "节奏胜过速度",
    insight: "跑得太快却方向偏了，只会更早筋疲力尽。今天重点校准节拍，而不是盲目加速。",
    microAction: "复盘本周投入时间最多的 2 件事，检查它是否对齐你的目标。",
    counselingPrompt: "我抽到了「雷多顺行」，总觉得自己进度落后别人很多而很焦虑。请帮我重新建立属于自己的节奏感。",
    decisionSeed: "面对外部节奏压力，我需要推演按自身节拍稳步推进与跟随外部倒计时强行提速的长期影响。",
  },
  {
    code: "RN-10",
    title: "盖博共振",
    archetype: "卢恩 · Gebo × 圣杯二",
    keyword: "对等交换",
    insight: "长久的关系建立在双向流动之上。检视一下你正在付出的地方，是否存在长期单向消耗。",
    microAction: "向一位真正支持过你的人发一句真诚的感谢或近况问候。",
    counselingPrompt: "我抽到了「盖博共振」，感觉在一段关系里付出和回应不对等，心里有些失衡。请陪我理清这份感受。",
    decisionSeed: "合作或关系中的贡献与回报逐渐失衡，我需要推演重新约定分工、降低投入与及时退出三条路径。",
  },
  {
    code: "BZ-11",
    title: "印星护心",
    archetype: "八字 · 正印 × 力量",
    keyword: "自我关怀",
    insight: "苛责自己从来不会让你变强，只会消耗修复力。像安慰最好的朋友那样，先对今天的自己说句辛苦了。",
    microAction: "今晚早睡 30 分钟，睡前远离刺激性的社交媒体信息流。",
    counselingPrompt: "我抽到了「印星护心」，最近总是对自己很苛刻、觉得哪哪都没做好。请帮我练习温和的自我对话。",
    decisionSeed: "持续高压已开始影响我的判断力，我需要评估先休整恢复再做重大决策，与带疲惫仓促拍板的后果差异。",
  },
  {
    code: "BZ-12",
    title: "食神生财",
    archetype: "八字 · 食神 × 太阳",
    keyword: "松弛感与创造力",
    insight: "好主意往往不在紧锁眉头时出现，而在轻松专注的状态里自然流露。允许自己享受过程本身。",
    microAction: "用 15 分钟做一件纯粹出于好奇或喜欢的小事，不计功利。",
    counselingPrompt: "我抽到了「食神生财」，好久没有体会到纯粹的轻松感了。请帮我找回生活里微小但真实的正向反馈。",
    decisionSeed: "在高度功利的赛道选择与发挥自身天然优势的方向之间，我需要推演哪条路线更具长期护城河与可持续性。",
  },
];

export type DailyPulseSummary = {
  dateKey: string;
  dateLabel: string;
  dayPillar: string;
  rhythmTitle: string;
  energyTag: string;
  suitable: readonly [string, string];
  avoid: readonly [string, string];
  focusWindow: string;
  mindfulPrompt: string;
  oracle: DailyOracleCard;
};

const STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"] as const;
const BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"] as const;

const RHYTHM_TEMPLATES = [
  {
    rhythmTitle: "木气舒展 · 宜规划启新",
    energyTag: "生发 / 规划",
    suitable: ["拆解中长期目标", "主动发起关键沟通"] as const,
    avoid: ["同时开太多并行战线", "被琐事打断主线"] as const,
    focusWindow: "09:00–11:30 晨间清晰期",
    mindfulPrompt: "如果今天只做成一件让你一周后感谢自己的事，它会是什么？",
  },
  {
    rhythmTitle: "火候明朗 · 宜呈现表达",
    energyTag: "表达 / 推进",
    suitable: ["对外呈现方案与想法", "完成拖延的决策闭环"] as const,
    avoid: ["情绪上头时立刻回复", "过度在意他人瞬间评价"] as const,
    focusWindow: "10:00–12:30 高能表达期",
    mindfulPrompt: "此刻推动你行动的，是清晰的目标，还是想立刻消除焦虑的冲动？",
  },
  {
    rhythmTitle: "土性沉稳 · 宜收纳校准",
    energyTag: "沉淀 / 校准",
    suitable: ["核对数字、合同与细节", "整理空间与恢复作息"] as const,
    avoid: ["临时推翻既定底线", "替别人承担不属于你的情绪"] as const,
    focusWindow: "14:00–16:30 稳态深工期",
    mindfulPrompt: "今天有哪些事情其实已经够好了，不需要再反复内耗？",
  },
  {
    rhythmTitle: "金气肃清 · 宜断舍定界",
    energyTag: "收敛 / 止损",
    suitable: ["删减低价值承诺", "设定清晰边界与止损线"] as const,
    avoid: ["在沉没成本里继续加码", "用自我批评替代复盘"] as const,
    focusWindow: "15:00–17:30 决断复盘期",
    mindfulPrompt: "有什么低回报消耗，是你早就知道该停下来却一直没松手的？",
  },
  {
    rhythmTitle: "水韵深潜 · 宜倾听蓄能",
    energyTag: "复盘 / 修复",
    suitable: ["做一次情绪或人格自评", "深度阅读与安静复盘"] as const,
    avoid: ["深夜刷焦虑信息流", "在极度疲惫时做重大承诺"] as const,
    focusWindow: "20:00–21:30 静心复盘期",
    mindfulPrompt: "现在身体最紧绷的部位在哪里？试着随着一次深呼气松开它。",
  },
] as const;

function hashDateKey(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/** Compute the sexagenary day pillar from a local YYYY-MM-DD date (anchor: 2000-01-01 = 戊午, index 54). */
export function computeApproxDayPillar(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return "甲子";
  const utcAnchor = Date.UTC(2000, 0, 1);
  const utcTarget = Date.UTC(y, m - 1, d);
  const days = Math.round((utcTarget - utcAnchor) / 86_400_000);
  const idx = (((54 + days) % 60) + 60) % 60;
  return `${STEMS[idx % 10]}${BRANCHES[idx % 12]}`;
}

export function drawDailyOracle(dateKey: string, drawOffset = 0): DailyOracleCard {
  const idx = (hashDateKey(dateKey) + Math.max(0, Math.floor(drawOffset))) % DAILY_ORACLES.length;
  return DAILY_ORACLES[idx];
}

export function buildDailyPulse(dateKey: string, dayPillarOverride?: string, drawOffset = 0): DailyPulseSummary {
  const dayPillar = dayPillarOverride?.trim() || computeApproxDayPillar(dateKey);
  const stemIndex = STEMS.indexOf(dayPillar[0] as (typeof STEMS)[number]);
  const elementIdx = stemIndex >= 0 ? Math.floor(stemIndex / 2) : hashDateKey(dateKey) % RHYTHM_TEMPLATES.length;
  const template = RHYTHM_TEMPLATES[elementIdx];
  const [y, m, d] = dateKey.split("-").map(Number);
  const dateLabel = y && m && d ? `${y}年${m}月${d}日` : dateKey;

  return {
    dateKey,
    dateLabel,
    dayPillar,
    rhythmTitle: template.rhythmTitle,
    energyTag: template.energyTag,
    suitable: template.suitable,
    avoid: template.avoid,
    focusWindow: template.focusWindow,
    mindfulPrompt: template.mindfulPrompt,
    oracle: drawDailyOracle(dateKey, drawOffset),
  };
}
