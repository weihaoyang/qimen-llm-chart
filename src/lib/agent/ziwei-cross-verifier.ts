import { UserFacingError } from "@/lib/user-facing-error";
import {
  buildAgentMessages,
  extractAssistantText,
  getAgentConfig,
} from "./chat";

type AgentEnvironment = Partial<NodeJS.ProcessEnv>;

export const ZIWEI_CROSS_AXES = ["ei", "sn", "tf", "jp"] as const;
export type MbtiAxis = (typeof ZIWEI_CROSS_AXES)[number];

const AXIS_LETTERS: Record<MbtiAxis, readonly [string, string]> = {
  ei: ["I", "E"],
  sn: ["S", "N"],
  tf: ["F", "T"],
  jp: ["P", "J"],
};

export const axisDirectionForScore = (axis: MbtiAxis, score: number): string =>
  score >= 55 ? AXIS_LETTERS[axis][1] : score <= 45 ? AXIS_LETTERS[axis][0] : "X";

export type AxisEvidenceItem = {
  direction: string;
  confidence: number;
  evidence: string[];
  contradictions: string[];
};

export type ZiweiPersonalityResult = {
  palace_summary: string;
  mbti_axes: Record<MbtiAxis, number>;
  mbti_axis_evidence: Record<MbtiAxis, AxisEvidenceItem>;
  model: string;
};

export type CrossSystemAxisComparison = {
  bazi_score: number;
  ziwei_score: number;
  fused_score: number;
  bazi_direction: string;
  ziwei_direction: string;
  fused_direction: string;
  agreement: "resonant" | "partial" | "divergent";
};

export type CrossSystemVerification = {
  status: "dual-system-verified" | "bazi-only";
  systems: string[];
  ziwei_palace_summary?: string;
  ziwei_model?: string;
  agreement_count: number;
  divergent_count: number;
  per_axis?: Record<MbtiAxis, CrossSystemAxisComparison>;
};

const ZIWEI_CROSS_TIMEOUT_MS = 45_000;
const ZIWEI_CROSS_MAX_TOKENS = 1_800;

type ChatCompletionResponse = {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string } | { text?: string }>;
    };
  }>;
};

const clampScore = (value: unknown, fallback = 50): number => {
  const num = typeof value === "number"
    ? value
    : typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())
      ? Number(value)
      : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
};

const cleanStringList = (value: unknown, maxItems = 4): string[] => {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, 180))
    .filter(Boolean)
    .slice(0, maxItems);
};

export const parseZiweiPersonalityJson = (rawContent: string, model: string): ZiweiPersonalityResult => {
  let normalized = rawContent.trim();
  if (normalized.startsWith("```")) {
    const lines = normalized.split("\n");
    if (lines[0]?.trim().startsWith("```")) lines.shift();
    if (lines.at(-1)?.trim() === "```") lines.pop();
    normalized = lines.join("\n").trim();
  }
  const parsed = JSON.parse(normalized) as Record<string, unknown>;
  const rawAxes = parsed.mbti_axes;
  if (!rawAxes || typeof rawAxes !== "object" || Array.isArray(rawAxes)) {
    throw new UserFacingError("紫微校核 Agent 未返回有效的 mbti_axes。");
  }
  const axesRecord = rawAxes as Record<string, unknown>;
  const mbti_axes = Object.fromEntries(
    ZIWEI_CROSS_AXES.map((axis) => [axis, clampScore(axesRecord[axis], 50)]),
  ) as Record<MbtiAxis, number>;

  const rawEvidence = (parsed.mbti_axis_evidence && typeof parsed.mbti_axis_evidence === "object" && !Array.isArray(parsed.mbti_axis_evidence))
    ? parsed.mbti_axis_evidence as Record<string, unknown>
    : {};

  const mbti_axis_evidence = Object.fromEntries(
    ZIWEI_CROSS_AXES.map((axis) => {
      const item = rawEvidence[axis];
      const rec = item && typeof item === "object" && !Array.isArray(item)
        ? item as Record<string, unknown>
        : {};
      return [axis, {
        direction: axisDirectionForScore(axis, mbti_axes[axis]),
        confidence: clampScore(rec.confidence, 55),
        evidence: cleanStringList(rec.evidence, 4),
        contradictions: cleanStringList(rec.contradictions, 3),
      }];
    }),
  ) as Record<MbtiAxis, AxisEvidenceItem>;

  const palace_summary = typeof parsed.palace_summary === "string" && parsed.palace_summary.trim()
    ? parsed.palace_summary.trim().slice(0, 220)
    : "已结合紫微命宫、身宫、三方四正与福德宫主星四化完成独立交叉校核。";

  return { palace_summary, mbti_axes, mbti_axis_evidence, model };
};

/**
 * Independent Agent B (Ziwei Doushu Blind Cross-Verifier).
 * Runs in parallel with the Bazi Agent and NEVER sees the Bazi Agent's output,
 * eliminating confirmation bias while providing cross-system triangulation.
 */
export const requestZiweiPersonalityPrediction = async (
  payload: {
    structuredText: string;
    jsonPayload: string;
  },
  options?: {
    env?: AgentEnvironment;
    fetchImpl?: typeof fetch;
  },
): Promise<ZiweiPersonalityResult> => {
  const env = options?.env ?? process.env;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const config = getAgentConfig(env);
  const baseUrl = config.baseUrl.endsWith("/") ? config.baseUrl : `${config.baseUrl}/`;
  const endpoint = new URL("chat/completions", baseUrl);

  const messages = buildAgentMessages({
    mode: "ziwei",
    question: [
      "你是独立的紫微斗数校核专家（参考《紫微斗数全书》庙旺平陷、三方四正、生年四化与福德/迁移宫心性结构）。",
      "请严格基于给定紫微命盘数据独立评估性格四维倾向，不要复述出生日期，不要臆造盘中不存在的星曜。",
      "【分析要点】",
      "1. 外向/内向（ei，高分=E，低分=I）：重点观察命宫与迁移宫主星动静（如杀破狼/太阳/天机/贪狼 vs 机月同梁/天府/武曲/太阴）及禄权科忌流向。",
      "2. 抽象直觉/现实具象（sn，高分=N，低分=S）：观察福德宫、命宫主星的思辨/灵感倾向（如天机/紫微/太阴/文昌文曲/化科 vs 天府/武曲/天相/巨门务实结构）。",
      "3. 理性框架/共情价值（tf，高分=T，低分=F）：观察官禄宫与命宫处事风格（武曲/七杀/紫微/化权/法度星 vs 天同/太阴/天相/天梁人情协调）。",
      "4. 秩序规划/开放应变（jp，高分=J，低分=P）：观察身宫、官禄宫与主星稳定度（紫府相/武曲/天梁稳健定序 vs 破军/贪狼/天机/七杀变动探索）。",
      "5. 若星曜组合互相拉扯或证据不足，分数必须落在 46–54 之间（direction 为 X），不可强行给极端分。",
      "只输出合法 JSON，字段必须包含：",
      "- palace_summary（一句话概括命宫、身宫、福德宫核心星曜与四化，不超过 120 字）",
      "- mbti_axes（{ ei, sn, tf, jp }，均为 0–100 整数）",
      "- mbti_axis_evidence（每轴包含 direction、confidence、evidence[1-3条引用具体宫位星曜]、contradictions[0-2条]）",
    ].join("\n"),
    structuredText: payload.structuredText,
    jsonPayload: payload.jsonPayload,
  });

  messages[0] = {
    ...messages[0],
    content: `${messages[0].content}\n\n【紫微独立校核 JSON 输出契约】\n只输出纯 JSON 对象，禁止 Markdown 代码围栏与额外文字。高分端依次为 E、N、T、J，低分端依次为 I、S、F、P；46-54 属于不确定区（X）。仅可引用载荷中实际存在的宫位、主星、庙旺平陷与四化。`,
  };

  const response = await fetchImpl(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(ZIWEI_CROSS_TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: ZIWEI_CROSS_MAX_TOKENS,
      temperature: 0,
      response_format: { type: "json_object" },
      messages,
    }),
  });

  if (!response.ok) {
    throw new UserFacingError("紫微校核 Agent 暂时不可用。");
  }

  const data = (await response.json()) as ChatCompletionResponse;
  const content = extractAssistantText(data.choices?.[0]?.message?.content);
  if (!content) {
    throw new UserFacingError("紫微校核 Agent 返回空内容。");
  }
  return parseZiweiPersonalityJson(content, data.model ?? config.model);
};

/**
 * Deterministic Cross-System Consensus & Conflict Arbiter.
 * Fuses Bazi (0.62 weight) and Ziwei Doushu (0.38 weight) axis-by-axis:
 * - Resonant axes gain confidence and merge cross-system evidence.
 * - Directly conflicting axes are damped conservatively toward 50 with explicit conflict logs.
 */
export const fuseBaziAndZiweiPredictions = (
  baziAxes: Record<MbtiAxis, number>,
  baziEvidence: Record<MbtiAxis, AxisEvidenceItem>,
  ziwei: ZiweiPersonalityResult,
): {
  fusedAxes: Record<MbtiAxis, number>;
  fusedCode: string;
  fusedAxisEvidence: Record<MbtiAxis, AxisEvidenceItem>;
  crossSystemVerification: CrossSystemVerification;
  crossSystemNarrativeNote: string;
} => {
  const fusedAxes = {} as Record<MbtiAxis, number>;
  const fusedAxisEvidence = {} as Record<MbtiAxis, AxisEvidenceItem>;
  const perAxis = {} as Record<MbtiAxis, CrossSystemAxisComparison>;
  let agreementCount = 0;
  let divergentCount = 0;

  for (const axis of ZIWEI_CROSS_AXES) {
    const bScore = Math.max(0, Math.min(100, Math.round(baziAxes[axis])));
    const zScore = Math.max(0, Math.min(100, Math.round(ziwei.mbti_axes[axis])));
    const bDir = axisDirectionForScore(axis, bScore);
    const zDir = axisDirectionForScore(axis, zScore);
    const diff = Math.abs(bScore - zScore);

    const sameClearDirection = bDir !== "X" && bDir === zDir;
    const oppositeClearDirection = bDir !== "X" && zDir !== "X" && bDir !== zDir;
    const rawWeighted = 0.62 * bScore + 0.38 * zScore;

    let agreement: "resonant" | "partial" | "divergent";
    let fusedScore: number;
    let fusedConfidence: number;
    const bEv = baziEvidence[axis];
    const zEv = ziwei.mbti_axis_evidence[axis];
    const mergedEvidence = [...bEv.evidence];
    const mergedContradictions = [...bEv.contradictions];

    if (sameClearDirection || (diff <= 14 && !oppositeClearDirection)) {
      agreement = "resonant";
      agreementCount += 1;
      fusedScore = Math.max(0, Math.min(100, Math.round(rawWeighted)));
      fusedConfidence = Math.min(95, Math.round((bEv.confidence + zEv.confidence) / 2 + 8));
      const topZiweiEvidence = zEv.evidence[0];
      if (topZiweiEvidence && mergedEvidence.length < 8) {
        mergedEvidence.push(`[紫微交叉印证] ${topZiweiEvidence}`);
      }
    } else if (oppositeClearDirection || diff >= 26) {
      agreement = "divergent";
      divergentCount += 1;
      // Conservative shrinkage toward neutral center (50) when two systems disagree
      fusedScore = Math.max(0, Math.min(100, Math.round(rawWeighted * 0.65 + 50 * 0.35)));
      fusedConfidence = Math.max(30, Math.round(Math.min(bEv.confidence, zEv.confidence) - 12));
      const conflictNote = `[双系统分歧] 八字倾向 ${bDir}(${bScore})，紫微倾向 ${zDir}(${zScore})，已按保守权重回调置信度。`;
      if (mergedContradictions.length < 8) {
        mergedContradictions.push(conflictNote);
      }
    } else {
      agreement = "partial";
      fusedScore = Math.max(0, Math.min(100, Math.round(rawWeighted)));
      fusedConfidence = Math.max(35, Math.min(88, Math.round(bEv.confidence * 0.65 + zEv.confidence * 0.35)));
      const topZiweiEvidence = zEv.evidence[0];
      if (topZiweiEvidence && mergedEvidence.length < 8) {
        mergedEvidence.push(`[紫微补充视角] ${topZiweiEvidence}`);
      }
    }

    const fusedDir = axisDirectionForScore(axis, fusedScore);
    fusedAxes[axis] = fusedScore;
    fusedAxisEvidence[axis] = {
      direction: fusedDir,
      confidence: fusedConfidence,
      evidence: mergedEvidence.slice(0, 8),
      contradictions: mergedContradictions.slice(0, 8),
    };
    perAxis[axis] = {
      bazi_score: bScore,
      ziwei_score: zScore,
      fused_score: fusedScore,
      bazi_direction: bDir,
      ziwei_direction: zDir,
      fused_direction: fusedDir,
      agreement,
    };
  }

  const fusedCode = ZIWEI_CROSS_AXES.map((axis) => axisDirectionForScore(axis, fusedAxes[axis])).join("");
  const crossSystemVerification: CrossSystemVerification = {
    status: "dual-system-verified",
    systems: ["bazi-ziping-luming", "ziwei-iztro"],
    ziwei_palace_summary: ziwei.palace_summary,
    ziwei_model: ziwei.model,
    agreement_count: agreementCount,
    divergent_count: divergentCount,
    per_axis: perAxis,
  };

  const crossSystemNarrativeNote = `【八字 × 紫微双系统交叉印证】紫微盘主轴：${ziwei.palace_summary} 独立盲审四维中 ${agreementCount}/4 轴形成共振${divergentCount > 0 ? `，${divergentCount} 轴存在跨体系张力已保守折中` : ""}。`;

  return {
    fusedAxes,
    fusedCode,
    fusedAxisEvidence,
    crossSystemVerification,
    crossSystemNarrativeNote,
  };
};
