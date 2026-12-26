"use client";

import { useEffect, useId, useState, type CSSProperties } from "react";
import { BREATHING_PHASES, type BreathingPhase } from "@/lib/wellbeing/daily-pulse";
import styles from "./breathing-ring.module.css";

const TOTAL_CYCLE_SECONDS = BREATHING_PHASES.reduce((sum, phase) => sum + phase.seconds, 0);
const DIAL_RADIUS = 96;
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS;
const PETAL_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;
const INNER_PETAL_ANGLES = [22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5] as const;
const DIAL_TICKS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330] as const;

type BreathingSnapshot = {
  phase: BreathingPhase;
  remaining: number;
  round: number;
};

function deriveBreathingSnapshot(elapsedSeconds: number): BreathingSnapshot {
  const cyclePos = elapsedSeconds % TOTAL_CYCLE_SECONDS;
  let acc = 0;
  for (const phase of BREATHING_PHASES) {
    if (cyclePos < acc + phase.seconds) {
      return {
        phase,
        remaining: acc + phase.seconds - cyclePos,
        round: Math.floor(elapsedSeconds / TOTAL_CYCLE_SECONDS) + 1,
      };
    }
    acc += phase.seconds;
  }
  return {
    phase: BREATHING_PHASES[0],
    remaining: BREATHING_PHASES[0].seconds,
    round: 1,
  };
}

export type BreathingRingProps = {
  autoStart?: boolean;
  onStop?: () => void;
};

export function BreathingRing({ autoStart = true, onStop }: BreathingRingProps) {
  const uid = useId().replace(/:/g, "");
  const [running, setRunning] = useState(autoStart);
  const [paused, setPaused] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (!running || paused) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, paused]);

  const snapshot = deriveBreathingSnapshot(elapsedSeconds);
  const completedRounds = Math.floor(elapsedSeconds / TOTAL_CYCLE_SECONDS);
  const phaseId = running ? snapshot.phase.id : "idle";
  const animKey = running ? `${snapshot.round}-${snapshot.phase.id}` : "idle";
  const phaseElapsed = snapshot.phase.seconds - snapshot.remaining;
  const reducedMotionOffset = running
    ? DIAL_CIRCUMFERENCE * (1 - phaseElapsed / snapshot.phase.seconds)
    : DIAL_CIRCUMFERENCE * 0.72;

  const auraGradId = `breathing-aura-${uid}-${phaseId}`;
  const outerGradId = `breathing-outer-${uid}-${phaseId}`;
  const innerGradId = `breathing-inner-${uid}-${phaseId}`;

  const palette =
    phaseId === "hold"
      ? {
          auraStart: "rgba(212, 162, 60, 0.42)",
          auraMid: "rgba(243, 203, 108, 0.18)",
          outerStart: "rgba(212, 162, 60, 0.44)",
          outerEnd: "rgba(243, 203, 108, 0.14)",
          outerStroke: "rgba(170, 118, 22, 0.52)",
          innerStart: "rgba(243, 203, 108, 0.48)",
          innerEnd: "rgba(212, 162, 60, 0.18)",
          innerStroke: "rgba(166, 118, 24, 0.46)",
        }
      : phaseId === "exhale"
        ? {
            auraStart: "rgba(24, 33, 47, 0.24)",
            auraMid: "rgba(29, 92, 88, 0.12)",
            outerStart: "rgba(24, 33, 47, 0.28)",
            outerEnd: "rgba(29, 92, 88, 0.1)",
            outerStroke: "rgba(24, 33, 47, 0.34)",
            innerStart: "rgba(29, 92, 88, 0.34)",
            innerEnd: "rgba(24, 33, 47, 0.12)",
            innerStroke: "rgba(29, 92, 88, 0.38)",
          }
        : {
            auraStart: "rgba(29, 92, 88, 0.38)",
            auraMid: "rgba(74, 155, 147, 0.16)",
            outerStart: "rgba(29, 92, 88, 0.42)",
            outerEnd: "rgba(92, 179, 170, 0.14)",
            outerStroke: "rgba(29, 92, 88, 0.46)",
            innerStart: "rgba(56, 142, 134, 0.44)",
            innerEnd: "rgba(29, 92, 88, 0.16)",
            innerStroke: "rgba(29, 92, 88, 0.42)",
          };

  const auraClass =
    phaseId === "inhale"
      ? styles.auraInhale
      : phaseId === "hold"
        ? styles.auraHold
        : phaseId === "exhale"
          ? styles.auraExhale
          : styles.auraIdle;

  const outerClass =
    phaseId === "inhale"
      ? styles.outerInhale
      : phaseId === "hold"
        ? styles.outerHold
        : phaseId === "exhale"
          ? styles.outerExhale
          : styles.outerIdle;

  const innerClass =
    phaseId === "inhale"
      ? styles.innerInhale
      : phaseId === "hold"
        ? styles.innerHold
        : phaseId === "exhale"
          ? styles.innerExhale
          : styles.innerIdle;

  const progressClass =
    phaseId === "inhale"
      ? styles.progressInhale
      : phaseId === "hold"
        ? styles.progressHold
        : phaseId === "exhale"
          ? styles.progressExhale
          : styles.progressIdle;

  const coreClass =
    phaseId === "inhale"
      ? styles.coreInhale
      : phaseId === "hold"
        ? styles.coreHold
        : phaseId === "exhale"
          ? styles.coreExhale
          : styles.coreIdle;

  const phaseLabelClass =
    phaseId === "inhale"
      ? styles.phaseInhale
      : phaseId === "hold"
        ? styles.phaseHold
        : phaseId === "exhale"
          ? styles.phaseExhale
          : styles.phaseIdle;

  const progressStyle = {
    "--ring-circumference": DIAL_CIRCUMFERENCE.toFixed(2),
    "--ring-reduced-offset": reducedMotionOffset.toFixed(2),
  } as CSSProperties;

  const handleStop = () => {
    setRunning(false);
    setPaused(false);
    setElapsedSeconds(0);
    onStop?.();
  };

  const handleStart = () => {
    setElapsedSeconds(0);
    setPaused(false);
    setRunning(true);
  };

  const handleTogglePause = () => {
    setPaused((value) => !value);
  };

  return (
    <div
      className={`${styles.card}${paused ? ` ${styles.isPaused}` : ""}`}
      data-breathing-ring="root"
      data-phase={phaseId}
      data-paused={paused ? "true" : "false"}
    >
      <div className={styles.stage}>
        <svg
          className={styles.svg}
          viewBox="0 0 220 220"
          role="img"
          aria-label={
            running
              ? paused
                ? `4-7-8 莲华呼吸引导已暂停：${snapshot.phase.label}，剩余 ${snapshot.remaining} 秒，第 ${snapshot.round} 轮`
                : `4-7-8 莲华呼吸引导：${snapshot.phase.label}，剩余 ${snapshot.remaining} 秒，第 ${snapshot.round} 轮`
              : "4-7-8 莲华呼吸引导准备就绪"
          }
        >
          <defs>
            <radialGradient id={auraGradId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={palette.auraStart} />
              <stop offset="62%" stopColor={palette.auraMid} />
              <stop offset="100%" stopColor="rgba(255, 254, 249, 0)" />
            </radialGradient>
            <linearGradient id={outerGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={palette.outerStart} />
              <stop offset="100%" stopColor={palette.outerEnd} />
            </linearGradient>
            <linearGradient id={innerGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={palette.innerStart} />
              <stop offset="100%" stopColor={palette.innerEnd} />
            </linearGradient>
          </defs>

          {/* Outer horological dial + ticks */}
          <circle className={styles.dialTrack} cx="110" cy="110" r={DIAL_RADIUS} />
          <g aria-hidden="true">
            {DIAL_TICKS.map((angle) => (
              <line
                key={angle}
                className={styles.dialTick}
                x1="110"
                y1="10"
                x2="110"
                y2="16"
                transform={`rotate(${angle} 110 110)`}
              />
            ))}
          </g>

          {/* Phase progress arc */}
          <circle
            key={`arc-${animKey}`}
            className={`${styles.progressArc} ${progressClass}`}
            cx="110"
            cy="110"
            r={DIAL_RADIUS}
            strokeDasharray={DIAL_CIRCUMFERENCE.toFixed(2)}
            strokeDashoffset={running ? undefined : (DIAL_CIRCUMFERENCE * 0.72).toFixed(2)}
            style={progressStyle}
          />

          {/* Ambient luminous aura */}
          <circle
            key={`aura-${animKey}`}
            className={`${styles.aura} ${auraClass}`}
            cx="110"
            cy="110"
            r="74"
            fill={`url(#${auraGradId})`}
          />

          {/* Layer 1: Outer 8-petal blooming lotus */}
          <g key={`outer-${animKey}`} className={`${styles.outerLotus} ${outerClass}`}>
            {PETAL_ANGLES.map((angle) => (
              <ellipse
                key={angle}
                cx="110"
                cy="66"
                rx="19"
                ry="32"
                fill={`url(#${outerGradId})`}
                stroke={palette.outerStroke}
                strokeWidth="0.9"
                transform={`rotate(${angle} 110 110)`}
              />
            ))}
          </g>

          {/* Layer 2: Inner counter-rotating 8-petal lotus */}
          <g key={`inner-${animKey}`} className={`${styles.innerLotus} ${innerClass}`}>
            {INNER_PETAL_ANGLES.map((angle) => (
              <ellipse
                key={angle}
                cx="110"
                cy="74"
                rx="14"
                ry="25"
                fill={`url(#${innerGradId})`}
                stroke={palette.innerStroke}
                strokeWidth="0.85"
                transform={`rotate(${angle} 110 110)`}
              />
            ))}
          </g>

          {/* Serene ivory center core — enamel horological dial sized so readout stays comfortably centered */}
          <circle className={`${styles.coreDisc} ${coreClass}`} cx="110" cy="110" r="46" />
          <circle className={styles.coreInnerRing} cx="110" cy="110" r="41" aria-hidden="true" />
        </svg>

        <div className={styles.centerReadout} aria-live="polite" role="status">
          <span className={styles.countdown}>
            {running ? snapshot.remaining : "4·7·8"}
          </span>
          <span className={`${styles.phaseLabel} ${phaseLabelClass}`}>
            {running ? snapshot.phase.label : "静息准备"}
          </span>
        </div>
      </div>

      <p className={styles.cue}>
        {running
          ? paused
            ? `已暂停 · 准备好后点「继续」接着${snapshot.phase.label}`
            : snapshot.phase.cue
          : "吸气 4 秒 · 屏息 7 秒 · 呼气 8 秒"}
      </p>

      {running && completedRounds >= 3 ? (
        <p className={styles.milestone} role="status">
          ✦ 已完成 {completedRounds} 轮深呼吸 · 身心渐趋平稳，可随时停止或继续
        </p>
      ) : null}

      <div className={styles.phaseStrip} aria-hidden="true">
        {BREATHING_PHASES.map((phase) => {
          const isCurrent = running && snapshot.phase.id === phase.id;
          const activeClass =
            phase.id === "hold"
              ? styles.phaseChipHold
              : phase.id === "exhale"
                ? styles.phaseChipExhale
                : styles.phaseChipActive;
          return (
            <span
              key={phase.id}
              className={isCurrent ? activeClass : styles.phaseChip}
            >
              {phase.label.slice(1)} {phase.seconds}s
            </span>
          );
        })}
      </div>

      <div className={styles.footer}>
        <span className={styles.roundCounter}>
          {running
            ? `第 ${snapshot.round} 轮 · ${paused ? "已暂停" : "4-7-8 节律"}`
            : "19 秒 / 轮 · 建议完成 3 轮"}
        </span>
        {running ? (
          <div className={styles.footerActions}>
            <button type="button" className={styles.pauseBtn} onClick={handleTogglePause}>
              {paused ? "继续" : "暂停"}
            </button>
            <button type="button" className={styles.stopBtn} onClick={handleStop}>
              停止呼吸
            </button>
          </div>
        ) : (
          <button type="button" className={styles.startBtn} onClick={handleStart}>
            开始呼吸
          </button>
        )}
      </div>
    </div>
  );
}
