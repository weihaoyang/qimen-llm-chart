import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BREATHING_PHASES,
  CRISIS_HOTLINES,
  GROUNDING_54321_STEPS,
  MOOD_OPTIONS,
  MOOD_STORAGE_KEY,
  THOUGHT_RECORD_STORAGE_KEY,
  buildDailyPulse,
  buildThoughtRecordPrompt,
  computeApproxDayPillar,
  detectCrisisSignal,
  drawDailyOracle,
  getLast7DaysMood,
  getMoodStreak,
  loadMoodHistory,
  loadThoughtRecords,
  saveMoodEntry,
  saveThoughtRecord,
} from "./daily-pulse";
import {
  buildAssessmentHandoffUrl,
  buildShengtianHandoffUrl,
  parseTrinityInboundHandoff,
  sanitizeHandoffText,
  stripInboundHandoffParams,
} from "@/lib/handoff/cross-product";
import { buildPairInviteUrl, parsePairInvite } from "@/lib/share/pair-invite";
import {
  getActiveSoundscapePreset,
  registerActiveSoundscape,
  startSoundscape,
  stopActiveSoundscape,
} from "./soundscape";
import { buildAgentSystemPrompt } from "@/lib/agent/chat";

afterEach(() => {
  vi.restoreAllMocks();
});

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

  it("detects acute crisis signals (CN + EN) with clause-aware negation filtering", () => {
    expect(detectCrisisSignal("最近工作压力很大有点焦虑")).toBe(false);
    expect(detectCrisisSignal("我活不下去了想轻生")).toBe(true);
    // Expanded Chinese crisis triggers
    expect(detectCrisisSignal("今天真的好想死")).toBe(true);
    expect(detectCrisisSignal("不如死了算了")).toBe(true);
    expect(detectCrisisSignal("想烧炭了断")).toBe(true);
    expect(detectCrisisSignal("想去服毒结束这一切")).toBe(true);
    expect(detectCrisisSignal("感觉活着不如死")).toBe(true);
    // English crisis triggers
    expect(detectCrisisSignal("I am thinking about suicide lately")).toBe(true);
    expect(detectCrisisSignal("Having urges for self-harm tonight")).toBe(true);
    expect(detectCrisisSignal("I want to kill myself")).toBe(true);
    // Negation awareness — no false positives on clinical denials
    expect(detectCrisisSignal("我没有任何自杀念头")).toBe(false);
    expect(detectCrisisSignal("我没有自杀或自残念头，只是最近很疲惫")).toBe(false);
    expect(detectCrisisSignal("我不想死，只是工作太累了")).toBe(false);
    expect(detectCrisisSignal("I have no suicidal thoughts")).toBe(false);
    expect(detectCrisisSignal("I am not suicidal and don't want to kill myself")).toBe(false);
    // Mixed clause safety: past negation must NOT mask an active crisis clause
    expect(detectCrisisSignal("我以前没有自杀念头，但今天真的活不下去了")).toBe(true);
    expect(detectCrisisSignal("我无时无刻不想死")).toBe(true);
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

  it("sanitizes XSS tags, control chars, BiDi overrides, and dangerous schemes on inbound handoffs & pair invites", () => {
    const dirty = "\u0000\u009F\u202E<script>alert(1)</script><img src=x onerror=alert(1)>javascript:alert(2) 合理议题";
    const cleaned = sanitizeHandoffText(dirty, 120, { singleLine: true });
    expect(cleaned).not.toContain("<script>");
    expect(cleaned).not.toContain("<img");
    expect(cleaned).not.toContain("javascript:");
    expect(cleaned).not.toMatch(/[\u0000-\u001F\u007F-\u009F\u202E]/);
    expect(cleaned).toContain("合理议题");

    const parsed = parseTrinityInboundHandoff(
      `?from=assessment&assessment=${encodeURIComponent("../evil<script>")}&profile=${encodeURIComponent("<b>INTJ</b>\u202E")}&topic=${encodeURIComponent("<svg onload=alert(1)>职业方向")}`,
    );
    expect(parsed?.assessmentId).toBeUndefined();
    expect(parsed?.profile).toBe("INTJ");
    expect(parsed?.topic).toBe("职业方向");

    // Unsafe origins fall back to official SingSeq HTTPS origins
    expect(buildShengtianHandoffUrl({ origin: "javascript:alert(1)", topic: "test" })).toMatch(
      /^https:\/\/shengtian\.singseq\.com\//,
    );
    expect(buildAssessmentHandoffUrl({ origin: "data:text/html,hi" })).toMatch(
      /^https:\/\/assessment\.singseq\.com\//,
    );

    // Pair invite rejects impossible dates and sanitizes invalid/malicious timezones
    expect(parsePairInvite("?invite=1&p1d=2026-02-31T12:00")).toBeNull();
    expect(parsePairInvite("?invite=1&p1d=2026-99-99T99:99")).toBeNull();
    const badTzInvite = parsePairInvite("?invite=1&p1d=1996-05-12T08:30&p1z=%3Cscript%3Ealert(1)%3C/script%3E");
    expect(badTzInvite?.timeZone).toBe("Asia/Shanghai");
  });

  it("resists corrupted localStorage payloads for mood history and CBT thought records", () => {
    const store = new Map<string, string>();
    const fakeLocalStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, val: string) => { store.set(key, val); },
      removeItem: (key: string) => { store.delete(key); },
    };
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        localStorage: fakeLocalStorage,
        dispatchEvent: () => true,
      },
    });
    try {
      store.set(THOUGHT_RECORD_STORAGE_KEY, "{not-valid-json");
      expect(loadThoughtRecords()).toEqual([]);

      store.set(
        THOUGHT_RECORD_STORAGE_KEY,
        JSON.stringify([
          null,
          42,
          { id: "", fact: "bad" },
          { id: "ok-1", fact: "客观", autoThought: "想法", reframe: "替代", createdAt: 1700000000000 },
          { id: "bad-nan", fact: "a", autoThought: "b", reframe: "c", createdAt: null },
        ]),
      );
      const records = loadThoughtRecords();
      expect(records).toHaveLength(1);
      expect(records[0]?.id).toBe("ok-1");

      // Rapid saves in the same millisecond produce unique IDs
      const afterTwo = saveThoughtRecord({ fact: "f2", autoThought: "a2", reframe: "" });
      const afterThree = saveThoughtRecord({ fact: "f3", autoThought: "a3", reframe: "" });
      expect(afterTwo[0]?.id).not.toBe(afterThree[0]?.id);

      store.set(
        MOOD_STORAGE_KEY,
        JSON.stringify([
          null,
          "corrupt",
          { dateKey: "2026-12-27", mood: "invalid" },
          { dateKey: "2026-12-27", mood: "calm", note: { bad: 1 }, updatedAt: "nan" },
        ]),
      );
      const moods = loadMoodHistory();
      expect(moods).toHaveLength(1);
      expect(moods[0]?.mood).toBe("calm");
      expect(moods[0]?.note).toBeUndefined();
      expect(moods[0]?.updatedAt).toBe(0);

      // startSoundscape returns null cleanly when AudioContext is absent
      expect(startSoundscape("rain")).toBeNull();
    } finally {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: originalWindow,
      });
    }
  });

  it("tears down soundscape AudioContext synchronously on immediate stop even with non-Promise close/resume", () => {
    const closeSpy = vi.fn(() => undefined);
    const resumeSpy = vi.fn(() => undefined);
    const oscStopSpy = vi.fn();
    const disconnectSpy = vi.fn();

    class FakeAudioContext {
      state = "suspended";
      currentTime = 0;
      sampleRate = 8000;
      destination = {};
      resume = resumeSpy;
      close = closeSpy;
      createGain() {
        return {
          gain: {
            value: 0,
            setValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
            setTargetAtTime: vi.fn(),
          },
          connect: vi.fn(),
          disconnect: disconnectSpy,
        };
      }
      createOscillator() {
        return {
          type: "sine",
          frequency: { value: 432 },
          connect: vi.fn(),
          start: vi.fn(),
          stop: oscStopSpy,
          disconnect: disconnectSpy,
        };
      }
    }

    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        AudioContext: FakeAudioContext,
        addEventListener: vi.fn(),
        setTimeout: globalThis.setTimeout,
        clearTimeout: globalThis.clearTimeout,
      },
    });
    try {
      const handle = startSoundscape("bowl");
      expect(handle).not.toBeNull();
      expect(resumeSpy).toHaveBeenCalledOnce();
      registerActiveSoundscape("bowl", handle!);
      expect(getActiveSoundscapePreset()).toBe("bowl");

      stopActiveSoundscape(true);
      expect(getActiveSoundscapePreset()).toBeNull();
      expect(oscStopSpy).toHaveBeenCalledTimes(3);
      expect(closeSpy).toHaveBeenCalledOnce();
    } finally {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: originalWindow,
      });
    }
  });
});
