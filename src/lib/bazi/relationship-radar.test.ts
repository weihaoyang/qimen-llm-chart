import { describe, expect, it } from "vitest";
import { buildBaziChartFromProfile } from "./chart";
import { buildBaziCompatibility, type BaziCompatibility } from "./compatibility";
import {
  buildPentagonPolygonPoints,
  computePentagonPoint,
  deriveRelationshipDimensions,
  deriveRelationshipRadar,
  normalizeRelationTone,
} from "./relationship-radar";
import { normalizeProfileInput } from "@/lib/profile/normalize";
import type { ProfileInput } from "@/lib/profile";

const makeChart = (datetime: string, gender: ProfileInput["gender"]) =>
  buildBaziChartFromProfile(
    normalizeProfileInput({
      calendarMode: "solar",
      datetime,
      timeZone: "Asia/Shanghai",
      gender,
      timeBasis: "civil",
    }),
  );

const EXPECTED_LABELS = ["情绪共振", "沟通节拍", "价值互补", "边界安全", "长期协作"] as const;

describe("deriveRelationshipRadar", () => {
  const chartA = makeChart("1990-05-20T14:30", "male");
  const chartB = makeChart("1992-11-08T09:15", "female");
  const compatAB = buildBaziCompatibility(chartA, chartB);

  it("is pure, deterministic, and returns 5 bounded Chinese axes with insights", () => {
    const first = deriveRelationshipRadar(compatAB, chartA, chartB);
    const second = deriveRelationshipRadar(compatAB, chartA, chartB);

    expect(first).toEqual(second);
    expect(deriveRelationshipDimensions(compatAB, chartA, chartB)).toEqual(first);
    expect(first.axes).toHaveLength(5);
    expect(first.axes.map((axis) => axis.label)).toEqual([...EXPECTED_LABELS]);

    for (const axis of first.axes) {
      expect(Number.isInteger(axis.score)).toBe(true);
      expect(axis.score).toBeGreaterThanOrEqual(0);
      expect(axis.score).toBeLessThanOrEqual(100);
      expect(["supportive", "tense", "neutral"]).toContain(axis.tone);
      expect(axis.insight.trim().length).toBeGreaterThan(8);
    }

    expect(first.averageScore).toBeGreaterThanOrEqual(0);
    expect(first.averageScore).toBeLessThanOrEqual(100);
    expect(first.dayMasterPair.leftStem).toBe(chartA.raw.dayMaster);
    expect(first.dayMasterPair.rightStem).toBe(chartB.raw.dayMaster);
    expect(first.summary.length).toBeGreaterThan(6);
  });

  it("raises emotional resonance and boundary safety for supportive signals vs tense clashes", () => {
    const supportiveCompat: BaziCompatibility = {
      score: 82,
      headline: "高协同对照",
      relations: [
        { type: "天干五合", left: "日主", right: "日主", detail: "日主相合", tone: "positive" },
        { type: "地支六合", left: "夫妻宫", right: "夫妻宫", detail: "夫妻宫六合", tone: "positive" },
        { type: "地支三合", left: "年柱", right: "月柱", detail: "外柱三合", tone: "positive" },
      ],
      evidence: [],
      suggestions: [],
      disclaimer: "",
    };

    const tenseCompat: BaziCompatibility = {
      score: 34,
      headline: "阻力对照",
      relations: [
        { type: "天干相冲", left: "日主", right: "日主", detail: "日主相冲", tone: "negative" },
        { type: "地支六冲", left: "夫妻宫", right: "夫妻宫", detail: "夫妻宫六冲", tone: "negative" },
        { type: "天克地冲", left: "日柱", right: "日柱", detail: "日柱天克地冲", tone: "negative" },
        { type: "地支相刑", left: "月柱", right: "时柱", detail: "外柱相刑", tone: "negative" },
      ],
      evidence: [],
      suggestions: [],
      disclaimer: "",
    };

    const supportiveRadar = deriveRelationshipRadar(supportiveCompat, chartA, chartB);
    const tenseRadar = deriveRelationshipRadar(tenseCompat, chartA, chartB);

    const scoreOf = (radar: ReturnType<typeof deriveRelationshipRadar>, key: string) =>
      radar.axes.find((a) => a.key === key)!.score;

    expect(scoreOf(supportiveRadar, "emotionalResonance")).toBeGreaterThan(
      scoreOf(tenseRadar, "emotionalResonance"),
    );
    expect(scoreOf(supportiveRadar, "communicationPace")).toBeGreaterThan(
      scoreOf(tenseRadar, "communicationPace"),
    );
    expect(scoreOf(supportiveRadar, "boundarySafety")).toBeGreaterThan(
      scoreOf(tenseRadar, "boundarySafety"),
    );
    expect(scoreOf(supportiveRadar, "longTermSynergy")).toBeGreaterThan(
      scoreOf(tenseRadar, "longTermSynergy"),
    );

    expect(supportiveRadar.toneCounts.supportive).toBe(3);
    expect(tenseRadar.toneCounts.tense).toBe(4);
    expect(tenseRadar.axes.find((a) => a.key === "boundarySafety")?.insight).toContain("冲刑");
  });

  it("normalizes both BaziRelationTone and semantic tone names safely", () => {
    expect(normalizeRelationTone("positive")).toBe("supportive");
    expect(normalizeRelationTone("supportive")).toBe("supportive");
    expect(normalizeRelationTone("negative")).toBe("tense");
    expect(normalizeRelationTone("tense")).toBe("tense");
    expect(normalizeRelationTone("neutral")).toBe("neutral");
  });

  it("handles extreme scores and empty relations without NaN or out-of-range values", () => {
    const emptyHigh: BaziCompatibility = {
      score: 120,
      headline: "极值测试",
      relations: [],
      evidence: [],
      suggestions: [],
      disclaimer: "",
    };
    const emptyLow: BaziCompatibility = {
      score: -25,
      headline: "低值测试",
      relations: [],
      evidence: [],
      suggestions: [],
      disclaimer: "",
    };

    for (const compat of [emptyHigh, emptyLow]) {
      const radar = deriveRelationshipRadar(compat, chartA, chartB);
      for (const axis of radar.axes) {
        expect(Number.isNaN(axis.score)).toBe(false);
        expect(axis.score).toBeGreaterThanOrEqual(0);
        expect(axis.score).toBeLessThanOrEqual(100);
      }
    }
  });

  it("computes exact pentagon vertices starting at 12 o'clock", () => {
    const top = computePentagonPoint(160, 148, 80, 0);
    expect(top).toEqual({ x: 160, y: 68 });

    const points = buildPentagonPolygonPoints(160, 148, 80, [1, 0.5, 0.5, 0.5, 0.5]);
    const coords = points.split(" ");
    expect(coords).toHaveLength(5);
    expect(coords[0]).toBe("160,68");
  });

  it("reports non-clash day-master controlling tension without claiming 0 friction points", () => {
    const stemControlOnly: BaziCompatibility = {
      score: 54,
      headline: "天干相克对照",
      relations: [
        { type: "天干相克", left: "日主", right: "日主", detail: "日主相克", tone: "negative" },
      ],
      evidence: [],
      suggestions: [],
      disclaimer: "",
    };

    const radar = deriveRelationshipRadar(stemControlOnly, chartA, chartB);
    const boundary = radar.axes.find((a) => a.key === "boundarySafety");
    expect(boundary).toBeDefined();
    expect(boundary?.insight).not.toContain("存在 0 组");
    expect(boundary?.insight).not.toContain("未见明显冲刑害信号");
    expect(boundary?.insight).toContain("克制张力");
  });
});
