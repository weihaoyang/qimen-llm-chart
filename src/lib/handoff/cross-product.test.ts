import { describe, expect, it } from "vitest";
import {
  buildShengtianHandoffUrl,
  parseShengtianInboundHandoff,
  sanitizeHandoffText,
  stripInboundHandoffParams,
} from "./cross-product";

describe("cross-product handoff helpers", () => {
  it("builds a Shengtian handoff URL with clamped and sanitized params", () => {
    const urlStr = buildShengtianHandoffUrl({
      mode: "qimen",
      topic: "是否应该\u0000跳槽到新团队？",
      chart: "阳遁三局 · 值符天辅 · 值使杜门",
      aiSummary: "当前宜先核实团队现金流与权限边界。",
    });
    const url = new URL(urlStr);

    expect(url.origin).toBe("https://shengtian.singseq.com");
    expect(url.pathname).toBe("/");
    expect(url.searchParams.get("from")).toBe("zhiji");
    expect(url.searchParams.get("mode")).toBe("qimen");
    expect(url.searchParams.get("topic")).toBe("是否应该跳槽到新团队？");
    expect(url.searchParams.get("chart")).toBe("阳遁三局 · 值符天辅 · 值使杜门");
    expect(url.searchParams.get("seed")).toContain("参考解读：当前宜先核实团队现金流与权限边界。");
  });

  it("clamps oversized topic, chart, and seed fields", () => {
    const url = new URL(
      buildShengtianHandoffUrl({
        topic: "问".repeat(200),
        chart: "盘".repeat(400),
        seed: "字".repeat(2500),
      }),
    );

    expect((url.searchParams.get("topic") ?? "").length).toBeLessThanOrEqual(120);
    expect((url.searchParams.get("chart") ?? "").length).toBeLessThanOrEqual(240);
    expect((url.searchParams.get("seed") ?? "").length).toBeLessThanOrEqual(1600);
  });

  it("strips control characters while preserving normal whitespace", () => {
    expect(sanitizeHandoffText("  你好\u0007\n世界\u001b  ", 50)).toBe("你好\n世界");
  });

  it("parses inbound Shengtian handoff params and ignores unrelated queries", () => {
    expect(parseShengtianInboundHandoff("?foo=bar")).toBeNull();
    expect(parseShengtianInboundHandoff("?from=zhiji&topic=test")).toBeNull();

    expect(
      parseShengtianInboundHandoff(
        `?from=shengtian&topic=${encodeURIComponent("是否接受新Offer\u0000")}`,
      ),
    ).toEqual({
      from: "shengtian",
      topic: "是否接受新Offer",
    });
  });

  it("strips only handoff query keys while preserving other parameters", () => {
    expect(
      stripInboundHandoffParams(
        "/paipan",
        "?from=shengtian&topic=%E6%B5%8B%E8%AF%95&keep=1",
        "#board",
      ),
    ).toBe("/paipan?keep=1#board");
    expect(stripInboundHandoffParams("/paipan", "?from=shengtian&topic=abc")).toBe("/paipan");
  });
});
