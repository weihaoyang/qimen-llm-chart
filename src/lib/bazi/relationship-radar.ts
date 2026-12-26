import type { BaziCompatibility } from "./compatibility";
import {
  getElementRelation,
  getStemTrait,
  type ElementRelation,
  type FiveElement,
} from "./relations";
import { getBaziRelationGroup } from "./relations-analysis";
import type { NormalizedBaziChart } from "./types";

export type RelationshipAxisKey =
  | "emotionalResonance"
  | "communicationPace"
  | "valueComplement"
  | "boundarySafety"
  | "longTermSynergy";

export type RelationshipAxisTone = "supportive" | "tense" | "neutral";

export type RelationshipRadarAxis = {
  key: RelationshipAxisKey;
  label: string;
  score: number;
  tone: RelationshipAxisTone;
  insight: string;
};

export type RelationshipRadar = {
  axes: [
    RelationshipRadarAxis,
    RelationshipRadarAxis,
    RelationshipRadarAxis,
    RelationshipRadarAxis,
    RelationshipRadarAxis,
  ];
  averageScore: number;
  strongestAxis: RelationshipRadarAxis;
  growthAxis: RelationshipRadarAxis;
  summary: string;
  dayMasterPair: {
    leftStem: string;
    rightStem: string;
    leftElement: FiveElement | null;
    rightElement: FiveElement | null;
    relation: ElementRelation | null;
    relationLabel: string;
  };
  toneCounts: {
    supportive: number;
    tense: number;
    neutral: number;
  };
};

export type PentagonPoint = {
  x: number;
  y: number;
};

const FIVE_ELEMENTS: readonly FiveElement[] = ["木", "火", "土", "金", "水"] as const;
const ELEMENT_WEIGHT_KEYS = [
  { key: "wood", element: "木" },
  { key: "fire", element: "火" },
  { key: "earth", element: "土" },
  { key: "metal", element: "金" },
  { key: "water", element: "水" },
] as const;

const OUTER_PILLAR_LABELS = new Set(["年柱", "月柱", "时柱"]);
const SPOUSE_LABELS = new Set(["夫妻宫", "日柱", "日主"]);

const clampScore = (raw: number): number => {
  if (!Number.isFinite(raw)) return 50;
  return Math.max(0, Math.min(100, Math.round(raw)));
};

export const normalizeRelationTone = (tone: string): RelationshipAxisTone => {
  if (tone === "positive" || tone === "supportive") return "supportive";
  if (tone === "negative" || tone === "tense") return "tense";
  return "neutral";
};

const classifyAxisTone = (score: number): RelationshipAxisTone => {
  if (score >= 68) return "supportive";
  if (score <= 48) return "tense";
  return "neutral";
};

const formatElementRelationLabel = (relation: ElementRelation | null): string => {
  switch (relation) {
    case "同我":
      return "同气比和";
    case "生我":
    case "我生":
      return "五行相生";
    case "克我":
    case "我克":
      return "五行相克";
    default:
      return "结构对照";
  }
};

const extractElementProfile = (chart: NormalizedBaziChart): Record<FiveElement, number> => {
  const weights = chart.raw.structureAudit?.elementWeights;
  const profile: Record<FiveElement, number> = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };

  let totalWeight = 0;
  if (weights) {
    for (const item of ELEMENT_WEIGHT_KEYS) {
      const val = Number(weights[item.key] ?? 0);
      if (Number.isFinite(val) && val > 0) {
        profile[item.element] = val;
        totalWeight += val;
      }
    }
  }

  if (totalWeight > 0) {
    return profile;
  }

  // Fallback to visible pillar wuXing strings when structure weights are absent.
  for (const pair of chart.raw.wuXing ?? []) {
    for (const char of pair) {
      if (FIVE_ELEMENTS.includes(char as FiveElement)) {
        profile[char as FiveElement] += 1;
      }
    }
  }

  return profile;
};

/**
 * Pure deterministic 5-axis relationship synergy model grounded in real Bazi
 * compatibility score, relation tones (supportive / tense / neutral), pillar
 * anchors (夫妻宫 / 日主 / 外柱), and day-master five-element dynamics.
 */
export const deriveRelationshipRadar = (
  value: BaziCompatibility,
  chart: NormalizedBaziChart,
  partnerChart: NormalizedBaziChart,
): RelationshipRadar => {
  const baseScore = clampScore(value.score);
  const relations = value.relations ?? [];

  let supportiveCount = 0;
  let tenseCount = 0;
  let neutralCount = 0;
  let combineCount = 0;
  let clashCount = 0;
  let harmCount = 0;
  let spouseSupportive = 0;
  let spouseTense = 0;
  let stemSupportive = 0;
  let stemTense = 0;
  let outerSupportive = 0;
  let outerTense = 0;

  for (const relation of relations) {
    const tone = normalizeRelationTone(relation.tone);
    const group = getBaziRelationGroup(relation.type);

    if (tone === "supportive") supportiveCount += 1;
    else if (tone === "tense") tenseCount += 1;
    else neutralCount += 1;

    if (group === "合会") combineCount += 1;
    else if (group === "冲") clashCount += 1;
    else if (group === "刑害破") harmCount += 1;

    const touchesSpouse =
      SPOUSE_LABELS.has(relation.left) || SPOUSE_LABELS.has(relation.right);
    if (touchesSpouse) {
      if (tone === "supportive" || group === "合会") spouseSupportive += 1;
      if (tone === "tense" || group === "冲" || group === "刑害破") spouseTense += 1;
    }

    const isStemRelation =
      relation.type.startsWith("天干") ||
      relation.type === "天克地冲" ||
      relation.left === "日主" ||
      relation.right === "日主";
    if (isStemRelation) {
      if (tone === "supportive" || relation.type === "天干五合") stemSupportive += 1;
      if (tone === "tense") stemTense += 1;
    }

    const touchesOuter =
      OUTER_PILLAR_LABELS.has(relation.left) || OUTER_PILLAR_LABELS.has(relation.right);
    if (touchesOuter) {
      if (tone === "supportive" || group === "合会") outerSupportive += 1;
      if (tone === "tense") outerTense += 1;
    }
  }

  const leftStem = chart.raw.dayMaster;
  const rightStem = partnerChart.raw.dayMaster;
  const leftTrait = getStemTrait(leftStem);
  const rightTrait = getStemTrait(rightStem);
  const leftElement = leftTrait?.element ?? null;
  const rightElement = rightTrait?.element ?? null;
  const dmRelation =
    leftTrait && rightTrait ? getElementRelation(leftStem, rightTrait.element) : null;

  const isGenerating = dmRelation === "生我" || dmRelation === "我生";
  const isSameElement = dmRelation === "同我";
  const isControlling = dmRelation === "克我" || dmRelation === "我克";
  const yinYangComplement = Boolean(
    leftTrait && rightTrait && leftTrait.yinYang !== rightTrait.yinYang,
  );

  const leftProfile = extractElementProfile(chart);
  const rightProfile = extractElementProfile(partnerChart);
  const leftTotal = FIVE_ELEMENTS.reduce((sum, el) => sum + leftProfile[el], 0) || 1;
  const rightTotal = FIVE_ELEMENTS.reduce((sum, el) => sum + rightProfile[el], 0) || 1;

  let coveredCount = 0;
  let complementPairs = 0;
  const sharedElements: FiveElement[] = [];

  for (const el of FIVE_ELEMENTS) {
    const lShare = leftProfile[el] / leftTotal;
    const rShare = rightProfile[el] / rightTotal;
    if (lShare > 0 || rShare > 0) coveredCount += 1;
    if (lShare > 0 && rShare > 0) sharedElements.push(el);
    if ((lShare <= 0.1 && rShare >= 0.22) || (rShare <= 0.1 && lShare >= 0.22)) {
      complementPairs += 1;
    }
  }

  const dmPairText =
    leftElement && rightElement ? `${leftElement}/${rightElement}` : `${leftStem}/${rightStem}`;

  // 1. 情绪共振 (Emotional Resonance)
  const emotionalScore = clampScore(
    38 +
      baseScore * 0.36 +
      (isGenerating ? 12 : isSameElement ? 10 : isControlling ? -6 : 0) +
      Math.min(16, spouseSupportive * 8) -
      Math.min(22, spouseTense * 9) +
      Math.min(8, supportiveCount * 2) -
      Math.min(8, tenseCount * 2),
  );
  const emotionalInsight =
    spouseSupportive > 0 && spouseTense === 0
      ? `日主${dmPairText}且夫妻宫见合会，彼此对情绪信号的承接较自然。`
      : spouseTense > 0
        ? `夫妻宫出现冲刑张力，情绪上头时宜先降温再表达核心感受。`
        : isGenerating && leftElement && rightElement
          ? `${leftElement}${rightElement}相生带动情绪流动，日常多给正向反馈会越处越稳。`
          : isSameElement && leftElement
            ? `双方同属${leftElement}日主，情绪底色相近，注意避免同时陷入内耗。`
            : `日主${dmPairText}感受节拍各异，情绪低落时先确认需求再给建议。`;

  // 2. 沟通节拍 (Communication Pace)
  const communicationScore = clampScore(
    40 +
      baseScore * 0.32 +
      (yinYangComplement ? 8 : 0) +
      (isGenerating || isSameElement ? 6 : isControlling ? -5 : 0) +
      Math.min(14, stemSupportive * 7) -
      Math.min(18, stemTense * 6) +
      Math.min(6, neutralCount * 2),
  );
  const communicationInsight =
    stemTense > 0
      ? `天干见 ${stemTense} 组冲克信号，讨论分歧时先对齐事实再谈立场。`
      : yinYangComplement && stemSupportive > 0
        ? `阴阳互补且天干有合，对话自带一唱一和的节拍感。`
        : yinYangComplement
          ? `一阴一阳节奏互补，重要议题适合轮流说完再总结。`
          : isSameElement && leftElement
            ? `同属${leftElement}表达频率接近，沟通效率高但需防话赶话。`
            : `日主${dmPairText}表达方式不同，把结论前置能减少反复确认。`;

  // 3. 价值互补 (Value Complementarity)
  const valueScore = clampScore(
    36 +
      baseScore * 0.28 +
      coveredCount * 4 +
      Math.min(18, complementPairs * 6) +
      Math.min(10, sharedElements.length * 2) +
      (isGenerating ? 6 : isControlling ? 4 : isSameElement ? 2 : 0) +
      Math.min(8, combineCount * 2) -
      Math.min(10, clashCount * 3),
  );
  const valueInsight =
    complementPairs >= 2
      ? `双方五行形成 ${complementPairs} 处强弱互补，分工协作能放大各自长板。`
      : coveredCount === 5
        ? `合盘五行周全无缺，看待现实议题具备多视角校准能力。`
        : sharedElements.length >= 3
          ? `共有${sharedElements.slice(0, 3).join("、")}等 ${sharedElements.length} 种五行，共识基础扎实，关键在补齐盲区。`
          : `日主${dmPairText}关注焦点各有侧重，大事前先写清彼此的优先级。`;

  // 4. 边界安全 (Boundary Safety)
  const boundaryScore = clampScore(
    52 +
      (baseScore - 50) * 0.45 -
      Math.min(28, clashCount * 8) -
      Math.min(18, harmCount * 5) -
      Math.min(12, spouseTense * 6) +
      Math.min(12, supportiveCount * 3) +
      Math.min(8, neutralCount * 2) +
      (isControlling ? -5 : isSameElement ? 4 : 2),
  );
  const frictionCount = clashCount + harmCount;
  const boundaryInsight =
    frictionCount === 0 && spouseTense === 0
      ? `盘面未见明显冲刑害信号，相处边界清晰，容错空间充裕。`
      : frictionCount >= 2 || (spouseTense > 0 && frictionCount > 0)
        ? `存在 ${frictionCount} 组冲刑磨合点，建议把金钱、作息与承诺边界提前讲透。`
        : spouseTense > 0
          ? `日主与核心宫位存在 ${spouseTense} 组克制张力，建议提前对齐期待与边界。`
          : harmCount > 0
            ? `见 ${harmCount} 组刑害细微摩擦，别攒小委屈，及时复盘比隐忍更稳。`
            : `偶有节奏碰撞但整体可控，保留各自独处空间即可平稳化解。`;

  // 5. 长期协作 (Long-Term Synergy)
  const longTermScore = clampScore(
    38 +
      baseScore * 0.42 +
      Math.min(16, outerSupportive * 4) -
      Math.min(18, outerTense * 4) +
      (coveredCount >= 4 ? 6 : 0) +
      (isGenerating ? 5 : isSameElement ? 3 : isControlling ? -2 : 0),
  );
  const longTermInsight =
    outerSupportive > outerTense && baseScore >= 60
      ? `年月时柱合会托底，适合共同规划中长期目标与现实分工。`
      : outerTense > outerSupportive
        ? `外柱互动带有现实磨合考验，大决策宜拆成小步验证再推进。`
        : coveredCount >= 4
          ? `结构均衡且五行覆盖度高，按阶段复盘共识可稳步积累信任。`
          : `长期默契需靠共同经历沉淀，先从一件 7 天可验证的小事配合起。`;

  const axes: RelationshipRadar["axes"] = [
    {
      key: "emotionalResonance",
      label: "情绪共振",
      score: emotionalScore,
      tone: classifyAxisTone(emotionalScore),
      insight: emotionalInsight,
    },
    {
      key: "communicationPace",
      label: "沟通节拍",
      score: communicationScore,
      tone: classifyAxisTone(communicationScore),
      insight: communicationInsight,
    },
    {
      key: "valueComplement",
      label: "价值互补",
      score: valueScore,
      tone: classifyAxisTone(valueScore),
      insight: valueInsight,
    },
    {
      key: "boundarySafety",
      label: "边界安全",
      score: boundaryScore,
      tone: classifyAxisTone(boundaryScore),
      insight: boundaryInsight,
    },
    {
      key: "longTermSynergy",
      label: "长期协作",
      score: longTermScore,
      tone: classifyAxisTone(longTermScore),
      insight: longTermInsight,
    },
  ];

  const averageScore = Math.round(
    axes.reduce((sum, axis) => sum + axis.score, 0) / axes.length,
  );
  const strongestAxis = axes.reduce((best, item) => (item.score > best.score ? item : best), axes[0]);
  const growthAxis = axes.reduce((low, item) => (item.score < low.score ? item : low), axes[0]);

  const summary =
    strongestAxis.key === growthAxis.key
      ? `五维分布均衡（均分 ${averageScore}），适合通过日常小步协作检验节奏。`
      : `核心优势在「${strongestAxis.label}」（${strongestAxis.score}），优先打磨「${growthAxis.label}」（${growthAxis.score}）的日常默契。`;

  return {
    axes,
    averageScore,
    strongestAxis,
    growthAxis,
    summary,
    dayMasterPair: {
      leftStem,
      rightStem,
      leftElement,
      rightElement,
      relation: dmRelation,
      relationLabel: formatElementRelationLabel(dmRelation),
    },
    toneCounts: {
      supportive: supportiveCount,
      tense: tenseCount,
      neutral: neutralCount,
    },
  };
};

/** Alias matching MASTER_SPEC_TRINITY_V10 Section 2.3 naming. */
export const deriveRelationshipDimensions = deriveRelationshipRadar;

/**
 * Computes a vertex coordinate on a regular pentagon starting at 12 o'clock (-90°),
 * proceeding clockwise in 72° steps.
 */
export const computePentagonPoint = (
  cx: number,
  cy: number,
  radius: number,
  index: number,
): PentagonPoint => {
  const angleRad = ((-90 + index * 72) * Math.PI) / 180;
  return {
    x: Number((cx + radius * Math.cos(angleRad)).toFixed(2)),
    y: Number((cy + radius * Math.sin(angleRad)).toFixed(2)),
  };
};

export const buildPentagonPolygonPoints = (
  cx: number,
  cy: number,
  maxRadius: number,
  ratios: readonly number[],
): string =>
  ratios
    .map((ratio, index) => {
      const clamped = Math.max(0, Math.min(1, ratio));
      const pt = computePentagonPoint(cx, cy, maxRadius * clamped, index);
      return `${pt.x},${pt.y}`;
    })
    .join(" ");
