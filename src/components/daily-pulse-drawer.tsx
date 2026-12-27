"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { useDialogAccessibility } from "@/lib/a11y/dialog";
import {
  CRISIS_HOTLINES,
  MOOD_OPTIONS,
  buildDailyPulse,
  buildThoughtRecordPrompt,
  deleteThoughtRecord,
  formatLocalDateKey,
  getLast7DaysMood,
  getMoodStreak,
  getServerMoodHistory,
  getServerThoughtRecords,
  loadMoodHistory,
  loadThoughtRecords,
  saveMoodEntry,
  subscribeWellbeingStorage,
  type MoodLevel,
} from "@/lib/wellbeing/daily-pulse";
import {
  SOUNDSCAPE_PRESETS,
  getActiveSoundscapePreset,
  registerActiveSoundscape,
  startSoundscape,
  stopActiveSoundscape,
  subscribeActiveSoundscape,
  type SoundscapePresetId,
} from "@/lib/wellbeing/soundscape";
import {
  buildAssessmentMoodUrl,
  buildShengtianDecisionUrl,
  type TrinityGender,
} from "@/lib/trinity-context";
import { downloadOracleShareCardPng } from "@/lib/share/share-card";
import styles from "./daily-pulse-drawer.module.css";

type DailyPulseDrawerProps = {
  open: boolean;
  onClose: () => void;
  dayPillar?: string;
  birthDate?: string;
  birthTime?: string;
  gender?: TrinityGender;
  dayMasterSummary?: string;
  onStartCounseling: (prompt: string) => void;
};

export function DailyPulseDrawer({
  open,
  onClose,
  dayPillar,
  birthDate,
  birthTime,
  gender,
  dayMasterSummary,
  onStartCounseling,
}: DailyPulseDrawerProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  const todayKey = formatLocalDateKey(new Date());
  const [drawOffset, setDrawOffset] = useState(0);
  const moodHistory = useSyncExternalStore(
    subscribeWellbeingStorage,
    loadMoodHistory,
    getServerMoodHistory,
  );
  const thoughtRecords = useSyncExternalStore(
    subscribeWellbeingStorage,
    loadThoughtRecords,
    getServerThoughtRecords,
  );
  const activeSound = useSyncExternalStore(
    subscribeActiveSoundscape,
    getActiveSoundscapePreset,
    () => null,
  );
  const [soundNotice, setSoundNotice] = useState("");
  const [exportStatus, setExportStatus] = useState("");
  const [exportBusy, setExportBusy] = useState(false);

  useDialogAccessibility({
    open,
    containerRef: panelRef,
    onClose,
  });

  const toggleSoundscape = (preset: SoundscapePresetId) => {
    setSoundNotice("");
    if (activeSound === preset) {
      stopActiveSoundscape();
      return;
    }
    stopActiveSoundscape();
    const handle = startSoundscape(preset);
    if (!handle) {
      setSoundNotice("当前浏览器环境暂不支持本地声景合成。");
      return;
    }
    registerActiveSoundscape(preset, handle);
  };

  const pulse = useMemo(
    () => buildDailyPulse(todayKey, dayPillar, drawOffset),
    [todayKey, dayPillar, drawOffset],
  );
  const todayEntry = moodHistory.find((entry) => entry.dateKey === todayKey) ?? null;
  const activeMoodOption = todayEntry
    ? MOOD_OPTIONS.find((item) => item.id === todayEntry.mood) ?? null
    : null;
  const streak = useMemo(() => getMoodStreak(moodHistory, todayKey), [moodHistory, todayKey]);
  const last7Days = useMemo(() => getLast7DaysMood(moodHistory, todayKey), [moodHistory, todayKey]);

  if (!open || typeof document === "undefined") return null;

  const handleCheckIn = (mood: MoodLevel) => {
    saveMoodEntry({ dateKey: todayKey, mood }, moodHistory);
  };

  const handleDownloadOracle = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    setExportStatus("正在生成 3:4 高清签文卡…");
    try {
      const ok = await downloadOracleShareCardPng(pulse);
      setExportStatus(ok ? "已保存 3:4 签文分享图 (PNG)" : "当前环境不支持导出图片");
    } catch {
      setExportStatus("导出失败，请稍后重试");
    } finally {
      setExportBusy(false);
    }
  };

  const isDistressedMood =
    activeMoodOption?.id === "anxious" ||
    activeMoodOption?.id === "tense" ||
    activeMoodOption?.id === "low";

  const assessmentUrl = buildAssessmentMoodUrl({
    mood: activeMoodOption?.id,
  });

  const shengtianUrl = buildShengtianDecisionUrl({
    dayMaster: dayMasterSummary,
    birthDate,
    birthTime,
    gender,
    mode: "daily-pulse",
    mood: activeMoodOption?.id,
    topic: `今日一签「${pulse.oracle.title}」：${pulse.oracle.keyword}`,
    chart: `${pulse.dateLabel} · ${pulse.dayPillar}日 · ${pulse.rhythmTitle}`,
    seed: pulse.oracle.decisionSeed,
  });

  return createPortal(
    <div className={styles.overlay} role="presentation">
      <button
        type="button"
        tabIndex={-1}
        aria-label="关闭今日节律与心境"
        className={styles.backdrop}
        onClick={onClose}
      />
      <section
        ref={panelRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label="今日节律、心境打卡与今日一签"
      >
        <header className={styles.head}>
          <div className={styles.headTitle}>
            <Sparkles size={16} aria-hidden="true" />
            <div>
              <h2>今日节律与心境</h2>
              <small>{pulse.dateLabel} · {pulse.dayPillar}日 · {pulse.energyTag}</small>
            </div>
          </div>
          <button type="button" className={styles.closeBtn} aria-label="关闭" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className={styles.body}>
          {/* 1. Daily Rhythm */}
          <article className={styles.card}>
            <div className={styles.cardKicker}>今日节律</div>
            <h3>{pulse.rhythmTitle}</h3>
            <p className={styles.focusLine}>高能窗口：{pulse.focusWindow}</p>
            <div className={styles.yiJiGrid}>
              <div className={styles.yiBox}>
                <strong>宜</strong>
                <span>{pulse.suitable.join(" · ")}</span>
              </div>
              <div className={styles.jiBox}>
                <strong>忌</strong>
                <span>{pulse.avoid.join(" · ")}</span>
              </div>
            </div>
            <p className={styles.promptQuote}>「{pulse.mindfulPrompt}」</p>
          </article>

          {/* 2. 7-Day Mood Check-in */}
          <article className={styles.card}>
            <div className={styles.cardHeadRow}>
              <div>
                <div className={styles.cardKicker}>每日心境打卡</div>
                <h3>今天的内在温度</h3>
              </div>
              <span className={styles.streakBadge}>
                {streak > 0 ? `连续 ${streak} 天` : "开启第 1 天"}
              </span>
            </div>
            <div className={styles.moodButtons} role="group" aria-label="记录今日心境">
              {MOOD_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={todayEntry?.mood === option.id ? styles.moodBtnActive : styles.moodBtn}
                  aria-pressed={todayEntry?.mood === option.id}
                  onClick={() => handleCheckIn(option.id)}
                >
                  <strong>{option.shortLabel}</strong>
                  <small>{option.label.replace(option.shortLabel, "") || option.label}</small>
                </button>
              ))}
            </div>
            {activeMoodOption ? (
              <div className={styles.cbtAdvice}>
                <p>{activeMoodOption.cbtHint}</p>
                <div className={styles.inlineActions}>
                  <button
                    type="button"
                    className={styles.primaryMini}
                    onClick={() => {
                      onStartCounseling(
                        `我今日打卡心境为「${activeMoodOption.label}」。${activeMoodOption.cbtHint}请陪我用 CBT 的方式温和梳理一下当下的状态。`,
                      );
                      onClose();
                    }}
                  >
                    进入心理倾诉室 →
                  </button>
                  <a
                    className={styles.secondaryMini}
                    href={assessmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {isDistressedMood
                      ? "3 分钟量化此刻负荷 (WHO-5 / GAD-7) →"
                      : `做 ${activeMoodOption.recommendedAssessmentLabel} ↗`}
                  </a>
                </div>
              </div>
            ) : (
              <p className={styles.emptyPrompt}>轻点上方心境完成今日打卡，解锁专属 CBT 建议与科学量表推荐。</p>
            )}

            <div className={styles.sparkline} aria-label="近 7 日心境轨迹">
              {last7Days.map((day) => {
                const pct = day.option ? day.option.score * 20 : 12;
                return (
                  <div key={day.dateKey} className={styles.sparkCol}>
                    <div className={styles.sparkTrack}>
                      <span
                        className={day.option ? styles.sparkFill : styles.sparkEmpty}
                        style={{
                          height: `${pct}%`,
                          background: day.option?.accent ?? undefined,
                        }}
                        title={`${day.shortDate}：${day.option?.label ?? "未打卡"}`}
                      />
                    </div>
                    <small>{day.shortDate}</small>
                  </div>
                );
              })}
            </div>
          </article>

          {/* 3. Daily Oracle Card */}
          <article className={`${styles.card} ${styles.oracleCard}`}>
            <div className={styles.cardHeadRow}>
              <div>
                <div className={styles.cardKicker}>{pulse.oracle.code} · {pulse.oracle.archetype}</div>
                <h3>今日一签：{pulse.oracle.title}</h3>
              </div>
              <span className={styles.keywordChip}>{pulse.oracle.keyword}</span>
            </div>
            <p className={styles.oracleInsight}>{pulse.oracle.insight}</p>
            <div className={styles.microAction}>
              <strong>10 分钟微行动</strong>
              <span>{pulse.oracle.microAction}</span>
            </div>
            <div className={styles.oracleActions}>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={exportBusy}
                onClick={() => void handleDownloadOracle()}
              >
                {exportBusy ? "生成中…" : "存 3:4 签文卡 (PNG)"}
              </button>
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => {
                  setDrawOffset((n) => n + 1);
                  setExportStatus("");
                }}
              >
                换一签 ↻
              </button>
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => {
                  onStartCounseling(pulse.oracle.counselingPrompt);
                  onClose();
                }}
              >
                心理倾诉聊聊
              </button>
            </div>
            <div className={styles.oracleHandoffRow}>
              <a
                className={styles.oracleHandoffLink}
                href={shengtianUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                带入胜天半子推演 →
              </a>
            </div>
            {exportStatus ? <p className={styles.exportStatus} role="status">{exportStatus}</p> : null}
          </article>

          {/* 4. Ambient Soundscape (Zero-dependency Web Audio API) */}
          <article className={styles.card}>
            <div className={styles.cardHeadRow}>
              <div>
                <div className={styles.cardKicker}>减压助眠声景</div>
                <h3>雨声与钵音</h3>
              </div>
              {activeSound ? (
                <button
                  type="button"
                  className={styles.soundStopBtn}
                  onClick={() => toggleSoundscape(activeSound)}
                >
                  <VolumeX size={12} aria-hidden="true" />
                  <span>静音</span>
                </button>
              ) : (
                <span className={styles.soundHint}>
                  <Volume2 size={12} aria-hidden="true" /> 本地合成
                </span>
              )}
            </div>
                <div className={styles.soundGrid} role="group" aria-label="减压声景选择">
              {SOUNDSCAPE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={activeSound === preset.id ? styles.soundBtnActive : styles.soundBtn}
                  aria-pressed={activeSound === preset.id}
                  onClick={() => toggleSoundscape(preset.id)}
                >
                  <strong>{preset.label}</strong>
                  <small>{preset.subtitle}</small>
                </button>
              ))}
            </div>
            {soundNotice ? <p className={styles.exportStatus} role="status">{soundNotice}</p> : null}
          </article>

          {/* 5. CBT Thought Journal History */}
          {thoughtRecords.length > 0 ? (
            <article className={styles.card}>
              <div className={styles.cardKicker}>我的思维记录本 ({thoughtRecords.length})</div>
              <div className={styles.journalList}>
                {thoughtRecords.slice(0, 4).map((rec) => (
                  <div key={rec.id} className={styles.journalItem}>
                    <p><strong>事实：</strong>{rec.fact || "—"}</p>
                    <p><strong>想法：</strong>{rec.autoThought || "—"}</p>
                    {rec.reframe ? <p><strong>替代：</strong>{rec.reframe}</p> : null}
                    <div className={styles.journalActions}>
                      <button
                        type="button"
                        onClick={() => {
                          onStartCounseling(buildThoughtRecordPrompt(rec));
                          onClose();
                        }}
                      >
                        带入拆解 →
                      </button>
                      <button
                        type="button"
                        aria-label="删除这条思维记录"
                        onClick={() => deleteThoughtRecord(rec.id)}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          ) : null}
        </div>

        <footer className={styles.foot}>
          <span>
            奇点序列三位一体 · 自我觉察工具非医疗诊断 · 24h 心理援助{" "}
            <strong>{CRISIS_HOTLINES[0].number}</strong> / <strong>{CRISIS_HOTLINES[1].number}</strong>
          </span>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
