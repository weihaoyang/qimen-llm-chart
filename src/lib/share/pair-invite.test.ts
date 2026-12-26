import { describe, expect, it } from "vitest";
import { buildPairInviteUrl, parsePairInvite, stripPairInviteParams } from "./pair-invite";
import { extractShareCardLines } from "./share-card";

describe("1-to-1 pair invite links & share card extraction", () => {
  it("round-trips a valid Bazi pair invite link cleanly", () => {
    const url = buildPairInviteUrl({
      origin: "https://qmdj.singseq.com",
      datetime: "1996-08-18T14:30",
      gender: "female",
      timeZone: "Asia/Shanghai",
    });
    const parsedUrl = new URL(url);
    expect(parsedUrl.pathname).toBe("/paipan");
    expect(parsedUrl.searchParams.get("mode")).toBe("bazi");

    const parsed = parsePairInvite(parsedUrl.search);
    expect(parsed).toEqual({
      datetime: "1996-08-18T14:30",
      gender: "female",
      timeZone: "Asia/Shanghai",
    });

    const cleaned = stripPairInviteParams(parsedUrl.pathname, parsedUrl.search, "");
    expect(cleaned).toBe("/paipan?mode=bazi");
  });

  it("rejects malformed or missing invite query parameters safely", () => {
    expect(parsePairInvite("?mode=bazi")).toBeNull();
    expect(parsePairInvite("?invite=1&p1d=not-a-date")).toBeNull();
    expect(parsePairInvite("?invite=1&p1d=2026-99-99")).toBeNull();
  });

  it("extracts concise structured lines for share card posters", () => {
    const sample = [
      "# 总览",
      "四柱_年: 丙午",
      "四柱_月: 庚子",
      "四柱_日: 乙亥",
      "局数: 阳遁 4 局",
      "值符星: 天禽",
      "忽略空值:",
    ].join("\n");
    const lines = extractShareCardLines(sample, 4);
    expect(lines).toHaveLength(4);
    expect(lines[0]).toEqual({ label: "年柱", value: "丙午" });
    expect(lines[3]).toEqual({ label: "局数", value: "阳遁 4 局" });
  });
});
