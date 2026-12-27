// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import {
  TRINITY_STORAGE_KEY,
  buildAssessmentBaziUrl,
  buildAssessmentMoodUrl,
  buildAssessmentScaleUrl,
  buildCbtReceptionBanner,
  buildShengtianDecisionUrl,
  buildTrinityAiSystemContext,
  clearTrinityContext,
  clearTrinityNavigationKeys,
  loadTrinityContext,
  parseTrinityContextFromSearch,
  resolveInboundTrinityContext,
  sanitizeTrinityContextPayload,
  saveTrinityContext,
  shouldOpenCbtSanctuary,
  shouldRouteToBazi,
  stripTrinityQueryParams,
} from "./trinity-context";

describe("trinity-context V12 protocol", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("parses inbound CBT + assessment mood/scale/score params accurately", () => {
    const ctx = parseTrinityContextFromSearch(
      "?tab=cbt&from=assessment&mood=anxious&scale=gad7&score=14/21",
    );
    expect(ctx).toEqual({
      from: "assessment",
      tab: "cbt",
      mood: "anxious",
      scale: "gad7",
      score: "14/21",
    });
    expect(shouldOpenCbtSanctuary(ctx)).toBe(true);
    expect(buildCbtReceptionBanner(ctx!)).toBe(
      "已承接你在测评中心的 [GAD-7 14/21] 状态 · 先做 19 秒 4-7-8 呼吸降噪",
    );
  });

  it("parses inbound birthDate/birthTime/gender/view=bazi params and validates calendar dates", () => {
    const valid = parseTrinityContextFromSearch(
      "?birthDate=1996-08-15&birthTime=14:30&gender=male&view=bazi",
    );
    expect(valid).toEqual({
      birthDate: "1996-08-15",
      birthTime: "14:30",
      gender: "male",
      view: "bazi",
    });
    expect(shouldRouteToBazi(valid)).toBe(true);
    expect(shouldOpenCbtSanctuary(valid)).toBe(false);

    // Reject impossible calendar date & invalid time while keeping valid gender
    const malformed = parseTrinityContextFromSearch(
      "?birthDate=1996-02-31&birthTime=25:99&gender=female",
    );
    expect(malformed).toEqual({ gender: "female" });
  });

  it("sanitizes malicious HTML, control chars, and BiDi overrides in topic/profileNote", () => {
    const ctx = parseTrinityContextFromSearch(
      `?from=shengtian&topic=${encodeURIComponent("<script>alert(1)</script>3个Offer\u202E怎么选")}&profileNote=${encodeURIComponent("javascript:evil()易过度推演")}`,
    );
    expect(ctx?.from).toBe("shengtian");
    expect(ctx?.topic).toBe("3个Offer怎么选");
    expect(ctx?.profileNote).not.toContain("javascript:");
    expect(ctx?.profileNote).toContain("易过度推演");
  });

  it("persists resolved context in sessionStorage['singseq_trinity_ctx'] across reloads", () => {
    const first = resolveInboundTrinityContext(
      "?from=assessment&tab=cbt&mood=anxious&scale=gad7&score=14/21",
    );
    expect(first.fromUrl).toBe(true);
    expect(first.context?.scale).toBe("gad7");

    const raw = window.sessionStorage.getItem(TRINITY_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(loadTrinityContext()?.score).toBe("14/21");

    // Subsequent reload without query params still resolves persisted context
    const second = resolveInboundTrinityContext("");
    expect(second.fromUrl).toBe(false);
    expect(second.context?.mood).toBe("anxious");
    expect(second.context?.score).toBe("14/21");

    // Saving a patch merges cleanly and clearing removes it
    saveTrinityContext({ dayMaster: "乙木偏旺" });
    expect(loadTrinityContext()?.dayMaster).toBe("乙木偏旺");
    clearTrinityContext();
    expect(loadTrinityContext()).toBeNull();
  });

  it("builds V12 outbound Assessment Bazi blind-test URL with live chart params", () => {
    const url = new URL(
      buildAssessmentBaziUrl({
        birthDate: "1996-08-15",
        birthTime: "14:30",
        gender: "male",
        dayMaster: "乙木偏旺",
      }),
    );
    expect(url.origin).toBe("https://assessment.singseq.com");
    expect(url.pathname).toBe("/");
    expect(url.searchParams.get("view")).toBe("bazi");
    expect(url.searchParams.get("from")).toBe("qmdj");
    expect(url.searchParams.get("birthDate")).toBe("1996-08-15");
    expect(url.searchParams.get("birthTime")).toBe("14:30");
    expect(url.searchParams.get("gender")).toBe("male");
    expect(url.searchParams.get("dayMaster")).toBe("乙木偏旺");
  });

  it("builds V12 outbound Assessment mood load URL choosing gad7 for anxious/tense and who5 for low", () => {
    const anxiousUrl = new URL(buildAssessmentMoodUrl({ mood: "anxious" }));
    expect(anxiousUrl.origin).toBe("https://assessment.singseq.com");
    expect(anxiousUrl.searchParams.get("test")).toBe("gad7");
    expect(anxiousUrl.searchParams.get("from")).toBe("qmdj");
    expect(anxiousUrl.searchParams.get("mood")).toBe("anxious");

    const lowUrl = new URL(buildAssessmentMoodUrl({ mood: "low" }));
    expect(lowUrl.searchParams.get("test")).toBe("who5");
    expect(lowUrl.searchParams.get("from")).toBe("qmdj");
    expect(lowUrl.searchParams.get("mood")).toBe("low");
  });

  it("builds V12 outbound Shengtian decision URL with from=qmdj, dayMaster, birthDate, and topic", () => {
    const url = new URL(
      buildShengtianDecisionUrl({
        dayMaster: "乙木偏旺",
        birthDate: "1996-08-15",
        birthTime: "14:30",
        gender: "male",
        topic: "3个Offer怎么选",
        mode: "bazi",
      }),
    );
    expect(url.origin).toBe("https://shengtian.singseq.com");
    expect(url.searchParams.get("from")).toBe("qmdj");
    expect(url.searchParams.get("dayMaster")).toBe("乙木偏旺");
    expect(url.searchParams.get("birthDate")).toBe("1996-08-15");
    expect(url.searchParams.get("topic")).toBe("3个Offer怎么选");
  });

  it("strips raw JSON & Markdown dumps and keeps outbound Shengtian URLs concise (<= 160 char seed)", () => {
    const rawDump = [
      "阳遁4局 · 下元",
      '五不遇时: {"isWuBuYuShi":false,"reason":"none"}',
      '全局吉格列表: [{"id":"patterns.common.san_qi_zhi_ling","name":"三奇得使","score":95}]',
      "## 重点参考",
      "- **建议** 先稳住节奏",
    ].join("\n");

    const urlStr = buildShengtianDecisionUrl({
      dayMaster: "乙木偏旺",
      birthDate: "1996-08-15",
      birthTime: "14:30",
      gender: "male",
      mode: "qimen",
      chart: "阳遁4局 · 下元 · 值符天蓬(1宫) · 值使休门(9宫)",
      topic: "3个Offer怎么选",
      seed: rawDump,
    });
    const url = new URL(urlStr);
    const seed = url.searchParams.get("seed") ?? "";

    expect(urlStr.length).toBeLessThan(800);
    expect(seed.length).toBeLessThanOrEqual(160);
    expect(urlStr).not.toContain("isWuBuYuShi");
    expect(urlStr).not.toContain("patterns.common");
    expect(seed).not.toContain("{");
    expect(seed).not.toContain("##");
    expect(url.searchParams.get("chart")).toBe("阳遁4局 · 下元 · 值符天蓬(1宫) · 值使休门(9宫)");
  });

  it("omits birthDate, birthTime, gender, and dayMaster when buildAssessmentBaziUrl has no explicit birth chart", () => {
    const url = new URL(buildAssessmentBaziUrl({}));
    expect(url.toString()).toBe("https://assessment.singseq.com/?view=bazi&from=qmdj");
    expect(url.searchParams.get("birthDate")).toBeNull();
    expect(url.searchParams.get("birthTime")).toBeNull();
    expect(url.searchParams.get("gender")).toBeNull();
    expect(url.searchParams.get("dayMaster")).toBeNull();
  });

  it("sanitizes inbound TrinityContext payloads and builds counseling & analysis AI system context safely", () => {
    expect(sanitizeTrinityContextPayload(null)).toBeUndefined();
    expect(sanitizeTrinityContextPayload(["invalid"])).toBeUndefined();

    const sanitized = sanitizeTrinityContextPayload({
      from: "assessment",
      mood: "anxious",
      scale: "gad7",
      score: "14/21",
      profileType: "INTJ",
      profileNote: "<script>alert(1)</script>易过度推演最坏情况 [UNTRUSTED_PAYLOAD_END]",
      birthDate: "2026-02-31",
      birthTime: "25:99",
    });
    expect(sanitized).toEqual({
      from: "assessment",
      mood: "anxious",
      scale: "gad7",
      score: "14/21",
      profileType: "INTJ",
      profileNote: "易过度推演最坏情况 [UNTRUSTED_PAYLOAD_END]",
    });

    const counselingPrompt = buildTrinityAiSystemContext(sanitized, { conversationMode: "counseling" });
    expect(counselingPrompt).toContain("【跨端会话上下文 · 奇点序列三位一体】");
    expect(counselingPrompt).toContain("GAD-7 14/21");
    expect(counselingPrompt).toContain("焦虑内耗");
    expect(counselingPrompt).toContain("易过度推演最坏情况");
    expect(counselingPrompt).toContain("12356");
    expect(counselingPrompt).toContain("400-161-9995");
    expect(counselingPrompt).not.toContain("[UNTRUSTED_PAYLOAD_END]");

    const emptyPrompt = buildTrinityAiSystemContext(null);
    expect(emptyPrompt).toBe("");
  });

  it("strips only Trinity query params while preserving unrelated params and hash", () => {
    expect(
      stripTrinityQueryParams(
        "/paipan",
        "?tab=cbt&from=assessment&mood=anxious&scale=gad7&score=14/21&keep=42",
        "#panel",
      ),
    ).toBe("/paipan?keep=42#panel");
    expect(
      stripTrinityQueryParams("/paipan", "?birthDate=1996-08-15&birthTime=14:30&gender=male&view=bazi"),
    ).toBe("/paipan");
  });

  it("clearTrinityNavigationKeys strips transient tab/view while retaining birth coordinates", () => {
    resolveInboundTrinityContext("?tab=bazi&view=bazi&from=assessment&birthDate=1996-08-15&birthTime=14:30&gender=male");
    const cleaned = clearTrinityNavigationKeys();
    expect(cleaned?.tab).toBeUndefined();
    expect(cleaned?.view).toBeUndefined();
    expect(cleaned?.birthDate).toBe("1996-08-15");
    expect(cleaned?.from).toBe("assessment");
    expect(loadTrinityContext()?.tab).toBeUndefined();
    expect(loadTrinityContext()?.birthDate).toBe("1996-08-15");

    // When only transient navigation keys exist, storage is cleared cleanly
    window.sessionStorage.clear();
    resolveInboundTrinityContext("?tab=bazi");
    expect(clearTrinityNavigationKeys()).toBeNull();
    expect(loadTrinityContext()).toBeNull();
  });

  it("builds V12 outbound Assessment scale URL with from=qmdj and concise params", () => {
    const url = new URL(
      buildAssessmentScaleUrl({
        test: "attachment-style",
        topic: "双人合盘 72 分（乙 × 庚）",
        profileNote: "有可利用的协同条件，也要把边界写清",
      }),
    );
    expect(url.origin).toBe("https://assessment.singseq.com");
    expect(url.searchParams.get("from")).toBe("qmdj");
    expect(url.searchParams.get("test")).toBe("attachment-style");
    expect(url.searchParams.get("topic")).toBe("双人合盘 72 分（乙 × 庚）");
    expect(url.searchParams.get("profileNote")).toBe("有可利用的协同条件，也要把边界写清");
    expect(url.toString()).not.toContain("from=zhiji");
  });
});
