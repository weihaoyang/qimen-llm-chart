import { describe, expect, it } from "vitest";
import {
  BREATHING_PHASES,
  CRISIS_HOTLINES,
  GROUNDING_54321_STEPS,
  MOOD_OPTIONS,
  buildDailyPulse,
  buildThoughtRecordPrompt,
  computeApproxDayPillar,
  detectCrisisSignal,
  drawDailyOracle,
  getLast7DaysMood,
  getMoodStreak,
  saveMoodEntry,
} from "./daily-pulse";
import {
  buildAssessmentHandoffUrl,
  parseTrinityInboundHandoff,
  stripInboundHandoffParams,
} from "@/lib/handoff/cross-product";
import { buildPairInviteUrl, parsePairInvite } from "@/lib/share/pair-invite";
import { buildAgentSystemPrompt } from "@/lib/agent/chat";

describe("wellbeing daily pulse & CBT counseling", () => {
  it("defines 4-7-8 breathing protocol and real 24h crisis hotlines", () => {
    expect(BREATHING_PHASES.map((p) => p.seconds)).toEqual([4, 7, 8]);
    expect(GROUNDING_54321_STEPS.map((s) => s.count)).toEqual([5, 4, 3, 2, 1]);
    expect(CRISIS_HOTLINES.map((h) => h.number)).toContain("12356");
    expect(CRISIS_HOTLINES.map((h) => h.number)).toContain("400-161-9995");
    expect(MOOD_OPTIONS.length).toBe(5);
    const thoughtPrompt = buildThoughtRecordPrompt({ fact: "同事没回消息", autoThought: "他一定讨厌我了", reframe: "他可能正在开会" });
    expect(thoughtPrompt).toContain("客观事实：同事没回消息");
    expect(thoughtPrompt).toContain("自动想法：他一定讨厌我了");
    expect(thoughtPrompt).toContain("替代视角：他可能正在开会");
  });

  it("detects acute crisis signals without flagging normal anxiety", () => {
    expect(detectCrisisSignal("最近工作压力很大有点焦虑")).toBe(false);
    expect(detectCrisisSignal("我活不下去了想轻生")).toBe(true);
  });

  it("computes consecutive mood streaks and 7-day sparkline windows", () => {
    const history = saveMoodEntry(
      { dateKey: "2026-12-27", mood: "calm", updatedAt: 3 },
      saveMoodEntry(
        { dateKey: "2026-12-26", mood: "anxious", updatedAt: 2 },
        saveMoodEntry({ dateKey: "2026-12-25", mood: "tense", updatedAt: 1 }, []),
      ),
    );
    expect(getMoodStreak(history, "2026-12-27")).toBe(3);
    const window7 = getLast7DaysMood(history, "2026-12-27");
    expect(window7).toHaveLength(7);
    expect(window7.at(-1)?.option?.id).toBe("calm");
  });

  it("builds deterministic daily rhythm and rotates daily oracle cards", () => {
    expect(computeApproxDayPillar("2000-01-01")).toBe("戊午");
    const pulse = buildDailyPulse("2026-12-27", "甲子", 0);
    expect(pulse.dayPillar).toBe("甲子");
    expect(pulse.suitable).toHaveLength(2);
    expect(pulse.avoid).toHaveLength(2);
    const nextOracle = drawDailyOracle("2026-12-27", 1);
    expect(nextOracle.code).not.toBe(pulse.oracle.code);
  });

  it("injects CBT safety boundaries and crisis hotlines into counseling system prompt", () => {
    const prompt = buildAgentSystemPrompt("bazi", { conversationMode: "counseling" });
    expect(prompt).toContain("CBT");
    expect(prompt).toContain("12356");
    expect(prompt).toContain("400-161-9995");
    expect(prompt).toContain("绝不做抑郁症/焦虑症等医学诊断");
  });

  it("supports Trinity assessment handoff URLs and human-design pair invites", () => {
    const assessUrl = buildAssessmentHandoffUrl({
      mode: "bazi",
      focus: "mood",
      assessmentId: "gad-7",
      topic: "近期容易紧绷",
    });
    expect(assessUrl).toContain("https://assessment.singseq.com/");
    expect(assessUrl).toContain("from=zhiji");
    expect(assessUrl).toContain("assessment=gad-7");

    const parsed = parseTrinityInboundHandoff(
      "?from=assessment&assessment=gad-7&profile=轻度困扰&conversation=counseling&summary=过去两周焦虑偏高",
    );
    expect(parsed?.from).toBe("assessment");
    expect(parsed?.conversation).toBe("counseling");
    expect(parsed?.topic).toContain("轻度困扰");
    expect(stripInboundHandoffParams("/paipan", "?from=assessment&conversation=counseling&foo=1")).toBe("/paipan?foo=1");

    const hdInvite = buildPairInviteUrl({
      origin: "https://qmdj.singseq.com",
      mode: "human-design",
      datetime: "1996-05-12T08:30",
      gender: "female",
      timeZone: "Asia/Shanghai",
    });
    const parsedInvite = parsePairInvite(new URL(hdInvite).search);
    expect(parsedInvite?.mode).toBe("human-design");
    expect(parsedInvite?.datetime).toBe("1996-05-12T08:30");
  });
});
