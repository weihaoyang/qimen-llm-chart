import { describe, expect, it } from "vitest";
import { normalizeProfileInput } from "@/lib/profile";
import { buildQimenChartFromProfile } from "./chart";
import { buildQimenPalacePlainDigest } from "./plain-reader";

describe("buildQimenPalacePlainDigest", () => {
  const chart = buildQimenChartFromProfile(
    normalizeProfileInput({
      calendarMode: "solar",
      datetime: "2026-06-15T10:30",
      timeZone: "Asia/Shanghai",
      gender: "male",
      timeBasis: "civil",
    }),
  );

  it("produces zero-latency plain-language digest with do/avoid actions for outer palaces", () => {
    const digest = buildQimenPalacePlainDigest(chart, 1);
    expect(digest.headline.length).toBeGreaterThan(4);
    expect(digest.summary).toContain("侧重");
    expect(digest.doAction.length).toBeGreaterThan(4);
    expect(digest.avoidAction.length).toBeGreaterThan(4);
    expect(["favorable", "balanced", "caution"]).toContain(digest.tone);
  });

  it("produces authentic center-palace guidance pointing to Kun-2 for palace 5", () => {
    const center = buildQimenPalacePlainDigest(chart, 5);
    expect(center.headline).toContain("中宫太极");
    expect(center.summary).toContain("坤二");
    expect(center.tone).toBe("balanced");
  });
});
