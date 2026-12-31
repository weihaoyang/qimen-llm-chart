import { createHmac, timingSafeEqual } from "node:crypto";
import { noStore } from "@/lib/http";
import { errorResponse, UserFacingError } from "@/lib/api-error";
import { createBoundedTtlCache } from "@/lib/bounded-ttl-cache";
import { requestBaziPersonalityPrediction } from "@/lib/agent/bazi-personality";
import {
  fuseBaziAndZiweiPredictions,
  requestZiweiPersonalityPrediction,
  type AxisEvidenceItem,
  type CrossSystemVerification,
  type ZiweiPersonalityResult,
} from "@/lib/agent/ziwei-cross-verifier";
import { buildBaziChartFromProfile } from "@/lib/bazi/chart";
import {
  serializeBaziToCompactJson,
  serializeBaziToStructuredText,
} from "@/lib/bazi/serializer";
import { buildZiweiChartFromProfile } from "@/lib/ziwei/chart";
import {
  serializeZiweiToCompactJson,
  serializeZiweiToStructuredText,
} from "@/lib/ziwei/serializer";
import { normalizeProfileInput, type ProfileInput } from "@/lib/profile";
import { formatDateTimeInZone } from "@/lib/qimen/timezone";
import { buildResearchFeatureSnapshot } from "@/lib/bazi/research-feature-snapshot";
import { getActiveResearchRuleRelease } from "@/lib/bazi/research-rule-repository";
import { applyResearchRules } from "@/lib/bazi/research-rules";
import { reportSwallowedError } from "@/lib/internal-log";

const MAX_CLOCK_SKEW_SECONDS = 300;
const BAZI_TRAIT_IDS = [
  "openness",
  "conscientiousness",
  "extraversion",
  "agreeableness",
  "emotional_stability",
] as const;
const MBTI_AXIS_IDS = ["ei", "sn", "tf", "jp"] as const;
const MBTI_AXIS_LETTERS = {
  ei: ["I", "E"],
  sn: ["S", "N"],
  tf: ["F", "T"],
  jp: ["P", "J"],
} as const;
const mbtiDirectionForScore = (axis: (typeof MBTI_AXIS_IDS)[number], score: number) =>
  score >= 55 ? MBTI_AXIS_LETTERS[axis][1] : score <= 45 ? MBTI_AXIS_LETTERS[axis][0] : "X";
const DAY_MASTER_STRENGTHS = new Set([
  "extreme-strong",
  "strong",
  "balanced",
  "weak",
  "extreme-weak",
  "disputed",
]);
const FOLLOW_STRUCTURES = new Set([
  "not-supported",
  "follow-strong-candidate",
  "follow-weak-candidate",
  "follow-wealth-candidate",
  "follow-officer-killing-candidate",
  "follow-output-candidate",
  "transformation-candidate",
  "disputed",
]);
const DAY_MASTER_STRENGTH_ALIASES: Record<string, string> = {
  "极旺": "extreme-strong",
  "偏旺": "strong",
  "身强": "strong",
  "强": "strong",
  "中和": "balanced",
  "平衡": "balanced",
  "偏弱": "weak",
  "身弱": "weak",
  "弱": "weak",
  "极弱": "extreme-weak",
  "有争议": "disputed",
  "争议": "disputed",
};
const FOLLOW_STRUCTURE_ALIASES: Record<string, string> = {
  "不支持从格": "not-supported",
  "不从": "not-supported",
  "从强格": "follow-strong-candidate",
  "从强格候选": "follow-strong-candidate",
  "从旺格": "follow-strong-candidate",
  "专旺格候选": "follow-strong-candidate",
  "从弱格": "follow-weak-candidate",
  "从弱格候选": "follow-weak-candidate",
  "从财格": "follow-wealth-candidate",
  "从财格候选": "follow-wealth-candidate",
  "从杀格": "follow-officer-killing-candidate",
  "从杀格候选": "follow-officer-killing-candidate",
  "从官杀格候选": "follow-officer-killing-candidate",
  "从儿格": "follow-output-candidate",
  "从儿格候选": "follow-output-candidate",
  "从食伤格候选": "follow-output-candidate",
  "化气格": "transformation-candidate",
  "化气格候选": "transformation-candidate",
  "有争议": "disputed",
  "争议": "disputed",
};
const PREDICTION_CACHE_TTL_MS = 10 * 60 * 1000;
// A process-lifetime Map is only safe when it is bounded. Without a cap a
// long-lived instance accumulates one entry per distinct chart forever, even
// though every entry past its TTL is dead weight.
const PREDICTION_CACHE_MAX_ENTRIES = 200;
const predictionCache = createBoundedTtlCache<string, Record<string, unknown>>({
  ttlMs: PREDICTION_CACHE_TTL_MS,
  maxEntries: PREDICTION_CACHE_MAX_ENTRIES,
});
const predictionCacheEnabled = process.env.NODE_ENV === "production";
const REQUEST_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 120;
const BASE_PREDICTION_VERSION = "bazi-v3-ziping-luming-rules";
let requestWindowStartedAt = Date.now();
let requestCountInWindow = 0;

/**
 * A shared, process-wide budget whose only purpose is to protect the upstream
 * model provider. A cache hit never reaches that provider, so it must not
 * consume a slot — otherwise a burst of identical charts could be rejected
 * with 429 while performing no upstream work at all. Callers therefore invoke
 * this immediately before the provider request, not on entry.
 */
const consumeRequestSlot = () => {
  const now = Date.now();
  if (now - requestWindowStartedAt >= REQUEST_WINDOW_MS) {
    requestWindowStartedAt = now;
    requestCountInWindow = 0;
  }
  requestCountInWindow += 1;
  return requestCountInWindow <= MAX_REQUESTS_PER_WINDOW;
};

type BaziPredictionBody = {
  birth_date?: unknown;
  birth_time?: unknown;
  timezone?: unknown;
  gender?: unknown;
  time_basis?: unknown;
  longitude?: unknown;
  calendar?: unknown;
};

const jsonError = (error: string, status: number) =>
  noStore({ error }, { status });

/**
 * The civil date of `instant` in `timeZone`, as a `Date` whose *local* components
 * carry that civil date.
 *
 * `buildTimingSummary` reads the reference instant back with the local accessors
 * (`getFullYear` / `getMonth` / `getDate`), so a real instant would be re-read in
 * the server's zone and silently report yesterday for users west of it. Anchoring
 * at 12:00 avoids the daylight-saving edge where a zone has no midnight.
 */
const civilDateInZone = (instant: Date, timeZone: string) => {
  const [datePart] = formatDateTimeInZone(instant, timeZone).split(" ");
  const [year, month, day] = datePart.split("-").map(Number);
  return new Date(year, month - 1, day, 12, 0, 0);
};

const formatCivilDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const parseEvidence = (value: unknown, field: string, minimum = 0) => {
  if (!Array.isArray(value)) throw new UserFacingError(`Agent 返回的${field}不符合结构化契约。`);
  const evidence = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (evidence.length < minimum) throw new UserFacingError(`Agent 返回的${field}不符合结构化契约。`);
  return evidence;
};

const parseBoundedInteger = (value: unknown, field: string) => {
  const numeric = typeof value === "number"
    ? value
    : typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())
      ? Number(value)
      : Number.NaN;
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
    throw new UserFacingError(`Agent 返回的${field}不符合结构化契约。`);
  }
  return Math.round(numeric);
};

const parseConfidence = (value: unknown, field: string) => parseBoundedInteger(value, field);

const unwrapAxisScore = (value: unknown): unknown => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  return record.score ?? record.value ?? record.percentage;
};

const resolveAxisScore = (
  source: Record<string, unknown>,
  axis: (typeof MBTI_AXIS_IDS)[number],
): number => {
  const [lowLetter, highLetter] = MBTI_AXIS_LETTERS[axis];
  const normalized = Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key.toLowerCase().replace(/[^a-z]/g, ""), value]),
  );
  const direct = normalized[axis] ?? normalized[`${highLetter.toLowerCase()}${lowLetter.toLowerCase()}`];
  if (direct !== undefined) return parseBoundedInteger(unwrapAxisScore(direct), " MBTI 四维");
  const high = normalized[highLetter.toLowerCase()];
  if (high !== undefined) return parseBoundedInteger(unwrapAxisScore(high), " MBTI 四维");
  const low = normalized[lowLetter.toLowerCase()];
  if (low !== undefined) return 100 - parseBoundedInteger(unwrapAxisScore(low), " MBTI 四维");
  throw new UserFacingError("Agent 返回的 MBTI 四维不符合结构化契约。");
};

// Versioned internal gateway contract (`/internal/ai/{capability}`): HMAC over
// `timestamp.nonce.body` with `X-SS-*` headers. There is one signature format;
// unversioned or legacy header aliases are rejected.
const INTERNAL_AI_CAPABILITY = "bazi-prediction";
// Gateway nonces are one-time inside the clock-skew window. Bounded so a
// long-lived instance cannot grow without limit.
const usedGatewayNonces = createBoundedTtlCache<string, true>({
  ttlMs: MAX_CLOCK_SKEW_SECONDS * 1000,
  maxEntries: 5000,
});

const hexSignatureMatches = (provided: string, expected: string) =>
  provided.length === expected.length && timingSafeEqual(Buffer.from(provided), Buffer.from(expected));

const verifyInternalSignature = (request: Request, rawBody: string) => {
  const secret = process.env.BAZI_AGENT_INTERNAL_SECRET?.trim();
  if (!secret) return "missing-secret" as const;

  const gatewaySignature = request.headers.get("x-ss-signature")?.trim() ?? "";
  if (gatewaySignature) {
    const capability = request.headers.get("x-ss-capability")?.trim() ?? "";
    if (capability && capability !== INTERNAL_AI_CAPABILITY) return false;
    const timestamp = request.headers.get("x-ss-timestamp")?.trim() ?? "";
    const nonce = request.headers.get("x-ss-nonce")?.trim() ?? "";
    const timestampNumber = Number(timestamp);
    if (!timestamp || !nonce || !Number.isFinite(timestampNumber)) return false;
    if (Math.abs(Date.now() / 1000 - timestampNumber) > MAX_CLOCK_SKEW_SECONDS) return false;
    const nonceKey = `${timestamp}.${nonce}`;
    if (usedGatewayNonces.get(nonceKey)) return false;
    const expected = createHmac("sha256", secret)
      .update(`${timestamp}.${nonce}.${rawBody}`)
      .digest("hex");
    if (!hexSignatureMatches(gatewaySignature, expected)) return false;
    usedGatewayNonces.set(nonceKey, true);
    return true;
  }

  return false;
};

const parsePredictionJson = (content: string) => {
  let normalized = content.trim();
  if (normalized.startsWith("```")) {
    const lines = normalized.split("\n");
    if (lines[0]?.trim().startsWith("```")) lines.shift();
    if (lines.at(-1)?.trim() === "```") lines.pop();
    normalized = lines.join("\n").trim();
  }
  const parsed = JSON.parse(normalized) as Record<string, unknown>;
  const rawMbtiAxes = parsed.mbti_axes;
  if (!rawMbtiAxes || typeof rawMbtiAxes !== "object") {
    throw new UserFacingError("Agent 没有返回 MBTI 四维预测。");
  }
  const mbtiAxes = Object.fromEntries(
    MBTI_AXIS_IDS.map((axis) => {
      return [axis, resolveAxisScore(rawMbtiAxes as Record<string, unknown>, axis)];
    }),
  ) as Record<(typeof MBTI_AXIS_IDS)[number], number>;
  const mbtiCode = MBTI_AXIS_IDS.map((axis) => mbtiDirectionForScore(axis, mbtiAxes[axis])).join("");
  const rawDiagnosis = parsed.chart_diagnosis;
  if (!rawDiagnosis || typeof rawDiagnosis !== "object") {
    throw new UserFacingError("Agent 没有返回命局结构诊断。");
  }
  const diagnosis = rawDiagnosis as Record<string, unknown>;
  const rawDayMasterStrength = String(diagnosis.day_master_strength ?? "").trim();
  const rawFollowStructure = String(diagnosis.follow_structure ?? "").trim();
  const dayMasterStrength = DAY_MASTER_STRENGTH_ALIASES[rawDayMasterStrength] ?? rawDayMasterStrength;
  const followStructure = FOLLOW_STRUCTURE_ALIASES[rawFollowStructure] ?? rawFollowStructure;
  const structure = String(diagnosis.structure ?? "").trim();
  if (!DAY_MASTER_STRENGTHS.has(dayMasterStrength) || !FOLLOW_STRUCTURES.has(followStructure) || !structure) {
    throw new UserFacingError("Agent 返回的命局结构诊断不符合契约。");
  }
  const chartDiagnosis = {
    day_master_strength: dayMasterStrength,
    structure: structure.slice(0, 120),
    follow_structure: followStructure,
    confidence: parseConfidence(diagnosis.confidence, "命局诊断置信度"),
    supporting_evidence: parseEvidence(diagnosis.supporting_evidence, "命局支持证据", 2),
    contradicting_evidence: parseEvidence(diagnosis.contradicting_evidence, "命局反证"),
  };
  const rawAxisEvidence = parsed.mbti_axis_evidence;
  if (!rawAxisEvidence || typeof rawAxisEvidence !== "object") {
    throw new UserFacingError("Agent 没有返回 MBTI 四维证据。");
  }
  const mbtiAxisEvidence = Object.fromEntries(
    MBTI_AXIS_IDS.map((axis) => {
      const item = (rawAxisEvidence as Record<string, unknown>)[axis];
      if (!item || typeof item !== "object") throw new UserFacingError("Agent 返回的 MBTI 四维证据不符合契约。");
      const record = item as Record<string, unknown>;
      const expectedDirection = mbtiDirectionForScore(axis, mbtiAxes[axis]);
      if (record.direction !== expectedDirection) throw new UserFacingError("Agent 返回的 MBTI 四维证据方向不一致。");
      return [axis, {
        direction: expectedDirection,
        confidence: parseConfidence(record.confidence, "MBTI 轴置信度"),
        evidence: parseEvidence(record.evidence, "MBTI 轴证据", 2),
        contradictions: parseEvidence(record.contradictions, "MBTI 轴反证"),
      }];
    }),
  ) as Record<(typeof MBTI_AXIS_IDS)[number], AxisEvidenceItem>;
  const rawScores = parsed.trait_scores;
  if (!rawScores || typeof rawScores !== "object") {
    throw new UserFacingError("Agent 没有返回五维性格分数。");
  }
  const traitScores = Object.fromEntries(
    BAZI_TRAIT_IDS.map((trait) => {
      const value = (rawScores as Record<string, unknown>)[trait];
      return [trait, parseBoundedInteger(value, "性格分数")];
    }),
  );
  const rawHypotheses = Array.isArray(parsed.trait_hypotheses) ? parsed.trait_hypotheses : [];
  const traitHypotheses = rawHypotheses
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .slice(0, 5)
    .map((item) => ({
      trait: String(item.trait ?? ""),
      direction: String(item.direction ?? "moderate"),
      claim: String(item.claim ?? "").slice(0, 280),
      reason: String(item.reason ?? "").slice(0, 480),
    }))
    .filter(
      (item) =>
        BAZI_TRAIT_IDS.includes(item.trait as (typeof BAZI_TRAIT_IDS)[number]) &&
        ["low", "moderate", "high"].includes(item.direction) &&
        item.claim.length > 0 &&
        item.reason.length > 0,
    );
  const narrative = typeof parsed.narrative === "string" ? parsed.narrative.trim() : "";
  if (!narrative) throw new UserFacingError("Agent 没有返回性格预测叙事。");
  return {
    mbti_code: mbtiCode,
    mbti_axes: mbtiAxes,
    chart_audit: parsed.chart_audit && typeof parsed.chart_audit === "object" ? parsed.chart_audit : {},
    chart_diagnosis: chartDiagnosis,
    mbti_axis_evidence: mbtiAxisEvidence,
    trait_scores: traitScores,
    trait_hypotheses: traitHypotheses,
    narrative: narrative.slice(0, 6000),
    disclaimer:
      typeof parsed.disclaimer === "string" && parsed.disclaimer.trim()
        ? parsed.disclaimer.trim().slice(0, 800)
        : "这是传统命理叙事映射，不是科学测量，也不构成心理或医学诊断。",
  };
};

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = verifyInternalSignature(request, rawBody);
  if (signature === "missing-secret") return jsonError("八字 Agent 内部接口未配置密钥。", 503);
  if (!signature) return jsonError("无效的八字 Agent 内部签名。", 401);

  let body: BaziPredictionBody;
  try {
    body = JSON.parse(rawBody) as BaziPredictionBody;
  } catch {
    return jsonError("请求体不是合法 JSON。", 400);
  }

  const birthDate = typeof body.birth_date === "string" ? body.birth_date : "";
  const birthTime = typeof body.birth_time === "string" ? body.birth_time : "";
  const timezone = typeof body.timezone === "string" ? body.timezone.trim() : "";
  const gender = body.gender === "male" || body.gender === "female" ? body.gender : null;
  const timeBasis = body.time_basis === "true-solar" ? "true-solar" : "civil";
  // `Number("")` is 0, and 0 is a valid longitude, so an empty or non-numeric
  // string used to be accepted as the Greenwich meridian. Only a real number or
  // a non-empty numeric string is a longitude.
  const longitude = body.longitude === undefined
    ? undefined
    : typeof body.longitude === "number"
      ? body.longitude
      : typeof body.longitude === "string" && body.longitude.trim() !== "" && Number.isFinite(Number(body.longitude))
        ? Number(body.longitude)
        : Number.NaN;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !/^\d{2}:\d{2}$/.test(birthTime) || !timezone || !gender) {
    return jsonError("出生日期、分钟级时间、时区和命理排盘性别口径均为必填。", 400);
  }
  if (body.calendar !== undefined && body.calendar !== "solar") {
    return jsonError("当前内部接口只接受公历出生信息。", 400);
  }
  if (longitude !== undefined && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
    return jsonError("经度必须在 -180 至 180 之间。", 400);
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format();
  } catch {
    return jsonError("无效的 IANA 时区。", 400);
  }

  try {
    const [year, month, day] = birthDate.split("-").map(Number);
    const [hour, minute] = birthTime.split(":").map(Number);
    const profile: ProfileInput = {
      calendarMode: "solar",
      datetime: `${birthDate}T${birthTime}`,
      timeZone: timezone,
      gender,
      timeBasis,
      ...(longitude === undefined ? {} : { location: { longitude } }),
      solar: { year, month, day, hour, minute },
    };
    const normalizedProfile = normalizeProfileInput(profile);
    const chart = buildBaziChartFromProfile(normalizedProfile);
    let ziweiPayload: { structuredText: string; jsonPayload: string } | null = null;
    if (process.env.OPENAI_API_KEY?.trim()) {
      try {
        const ziweiChart = buildZiweiChartFromProfile(normalizedProfile);
        ziweiPayload = {
          structuredText: serializeZiweiToStructuredText(ziweiChart),
          jsonPayload: serializeZiweiToCompactJson(ziweiChart),
        };
      } catch (ziweiBuildError) {
        reportSwallowedError("bazi-personality", "紫微斗数辅助排盘失败，本次降级为单八字系统。", ziweiBuildError);
        ziweiPayload = null;
      }
    }
    let activeRelease = null;
    try {
      activeRelease = await getActiveResearchRuleRelease();
    } catch (releaseError) {
      // A missing rule release only degrades the prompt, so it must not fail the
      // prediction — but a silently dropped release would look like a content
      // change, not an outage, so it is reported.
      reportSwallowedError("bazi-personality", "读取生效中的研究规则版本失败，本次预测将不带规则版本上下文。", releaseError);
      activeRelease = null;
    }
    // The serialized payload embeds the *current* 流年 and 大运, so the same chart
    // serializes differently at different times. Resolve that instant once, here,
    // rather than letting the serializer fall back to its own hidden `new Date()`.
    //
    // It is resolved in the *user's* time zone because a 流年 is defined against a
    // civil date: reading the server's clock would report the previous 流年 for a
    // few hours around 立春 / 春节 for every user in another zone.
    const referenceDate = civilDateInZone(new Date(), timezone);
    const referenceDay = formatCivilDate(referenceDate);
    const cacheKey = createHmac("sha256", process.env.BAZI_AGENT_INTERNAL_SECRET ?? "")
      .update(JSON.stringify({ birthDate, birthTime, timezone, gender, timeBasis, longitude, researchRuleHash: activeRelease?.ruleHash ?? "", ensemble: ziweiPayload ? "bazi+ziwei-v1" : "bazi-only" }))
      .digest("hex");
    // The chart fingerprint stays time-independent (clients compare it), but the
    // cache entry must not: a prediction generated while the payload said 丙午
    // must never be replayed after the payload would say 丁未.
    const cacheEntryKey = `${cacheKey}:${referenceDay}`;
    const cached = predictionCacheEnabled ? predictionCache.get(cacheEntryKey) : undefined;
    if (cached) {
      return noStore({ ...cached, cache_hit: true });
    }
    if (!consumeRequestSlot()) return jsonError("八字 Agent 请求过于频繁，请稍后再试。", 429);

    const baziStructuredText = serializeBaziToStructuredText(chart, { referenceDate });
    const baziJsonPayload = serializeBaziToCompactJson(chart, { referenceDate });

    const runBaziAgentWithRetry = async () => {
      const first = await requestBaziPersonalityPrediction({
        structuredText: baziStructuredText,
        jsonPayload: baziJsonPayload,
      });
      try {
        return { analysis: first, prediction: parsePredictionJson(first.content) };
      } catch (firstError) {
        if (!process.env.OPENAI_API_KEY?.trim() || (!(firstError instanceof SyntaxError) && !(firstError instanceof UserFacingError))) {
          throw firstError;
        }
        const repairHint = `上次返回未能通过结构化校验（${firstError.message}）。请严格输出合法纯 JSON 对象，所有分数为 0-100 整数，45-55 分方向必须为 X，且每轴提供至少 2 条独立盘面证据。`;
        const second = await requestBaziPersonalityPrediction({
          structuredText: baziStructuredText,
          jsonPayload: baziJsonPayload,
          repairHint,
        });
        return { analysis: second, prediction: parsePredictionJson(second.content) };
      }
    };

    const runZiweiAgentSafe = async (): Promise<ZiweiPersonalityResult | null> => {
      if (!ziweiPayload) return null;
      try {
        return await requestZiweiPersonalityPrediction(ziweiPayload);
      } catch (ziweiErr) {
        reportSwallowedError("bazi-personality", "紫微交叉校核 Agent 失败，优雅降级为单八字预测。", ziweiErr);
        return null;
      }
    };

    const [{ analysis, prediction }, ziweiResult] = await Promise.all([
      runBaziAgentWithRetry(),
      runZiweiAgentSafe(),
    ]);

    let crossSystemVerification: CrossSystemVerification = {
      status: "bazi-only",
      systems: ["bazi-ziping-luming"],
      agreement_count: 0,
      divergent_count: 0,
    };
    let mergedAxes = prediction.mbti_axes;
    let mergedAxisEvidence = prediction.mbti_axis_evidence;
    let mergedNarrative = prediction.narrative;

    if (ziweiResult) {
      const fused = fuseBaziAndZiweiPredictions(
        prediction.mbti_axes,
        prediction.mbti_axis_evidence,
        ziweiResult,
      );
      mergedAxes = fused.fusedAxes;
      mergedAxisEvidence = fused.fusedAxisEvidence;
      crossSystemVerification = fused.crossSystemVerification;
      mergedNarrative = `${fused.crossSystemNarrativeNote}\n\n${prediction.narrative}`.slice(0, 6000);
    }

    const auditedDiagnosis = {
      ...prediction.chart_diagnosis,
      day_master_strength: chart.raw.structureAudit.dayMasterStrength,
      follow_structure: chart.raw.structureAudit.followStructure,
      confidence: chart.raw.structureAudit.confidence,
      supporting_evidence: chart.raw.structureAudit.supportingEvidence,
      contradicting_evidence: chart.raw.structureAudit.contradictingEvidence,
    };
    // Research releases are an additive, reversible layer. A missing release
    // table during a rolling migration must not turn a valid baseline reading
    // into a user-facing 502; staging/activation endpoints themselves remain
    // fail-closed.
    if (activeRelease?.basePredictionVersion !== BASE_PREDICTION_VERSION) activeRelease = null;
    const featureSnapshot = buildResearchFeatureSnapshot(
      chart.raw.structureAudit,
      chart.raw.boundaryAudit,
      mergedAxes,
      mergedAxisEvidence,
    );
    const adjusted = activeRelease
      ? applyResearchRules(mergedAxes, featureSnapshot, activeRelease.ruleDefinition)
      : { axes: mergedAxes, applied: [] };
    const adjustedPrediction = {
      ...prediction,
      narrative: mergedNarrative,
      mbti_axes: adjusted.axes,
      mbti_code: MBTI_AXIS_IDS.map((axis) => mbtiDirectionForScore(axis, adjusted.axes[axis])).join(""),
      mbti_axis_evidence: Object.fromEntries(MBTI_AXIS_IDS.map((axis) => [axis, {
        ...mergedAxisEvidence[axis],
        direction: mbtiDirectionForScore(axis, adjusted.axes[axis]),
      }])),
    };
    const generatedAtIso = new Date().toISOString();
    const predictionHash = createHmac("sha256", process.env.BAZI_AGENT_INTERNAL_SECRET ?? "")
      .update(`${cacheKey}.${analysis.model}.${analysis.content}.${ziweiResult?.palace_summary ?? ""}`)
      .digest("hex");
    const pillars = Object.fromEntries(
      chart.raw.pillars.map((pillar) => [pillar.key === "time" ? "hour" : pillar.key, pillar.pillar]),
    );
    const response = {
      prediction_version: activeRelease
        ? `bazi-v4-ziping-luming-rules+${activeRelease.ruleHash.slice(0, 12)}`
        : BASE_PREDICTION_VERSION,
      pillars,
      ...adjustedPrediction,
      cross_system_verification: crossSystemVerification,
      chart_audit: chart.raw.structureAudit,
      boundary_audit: chart.raw.boundaryAudit,
      chart_diagnosis: auditedDiagnosis,
      applied_research_rules: activeRelease ? {
        release_contract_version: "qmdj-research-release-v1",
        rule_hash: activeRelease.ruleHash,
        experiment_id: activeRelease.experimentId,
        base_prediction_version: activeRelease.basePredictionVersion,
        base_mbti_axes: mergedAxes,
        applied: adjusted.applied,
      } : { applied: [] },
      provider: ziweiResult ? "qmdj-dual-ensemble" : "qmdj-agent",
      model: analysis.model,
      chart_fingerprint: cacheKey,
      prediction_hash: predictionHash,
      generated_at_iso: generatedAtIso,
      prompt_version: ziweiResult
        ? "bazi-ziwei-ensemble-v5-classics-cross-verify"
        : "bazi-personality-v4-ziping-luming-rules",
      cache_hit: false,
    };
    if (predictionCacheEnabled) predictionCache.set(cacheEntryKey, response);
    return noStore(response);
  } catch (error) {
    // Provider contract violations above carry deliberate 502 diagnostics; any
    // other failure (provider transport, database) stays behind the fallback.
    return errorResponse(error, "八字 Agent 生成失败。", 502);
  }
}
