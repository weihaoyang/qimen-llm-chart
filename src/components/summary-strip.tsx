import type { Position } from "3meta";
import type { NormalizedQimenChart } from "@/lib/qimen/types";
import { buildQimenPalacePlainDigest } from "@/lib/qimen/plain-reader";

type SummaryStripProps = {
  chart: NormalizedQimenChart;
  selectedPalace?: Position | null;
  onSelectPalace?: (position: Position) => void;
  onAskPalace?: (question: string) => void;
};

const PALACE_DIRECTION: Record<Position, string> = {
  4: "东南 · 木",
  9: "正南 · 火",
  2: "西南 · 土",
  3: "正东 · 木",
  5: "中宫 · 寄坤二",
  7: "正西 · 金",
  8: "东北 · 土",
  1: "正北 · 水",
  6: "西北 · 金",
};

export function SummaryStrip({ chart, selectedPalace, onSelectPalace, onAskPalace }: SummaryStripProps) {
  const solarTerm = chart.raw.timeInfo.solarTerm ?? "无";
  const xunShou = chart.raw.timeInfo.xunShou;
  const juType = chart.raw.ju.type;
  const juNumber = chart.raw.ju.number;
  const focusedPalace = selectedPalace ? chart.palaceMap[selectedPalace] : chart.palaceMap[chart.raw.zhiShi.position];
  const focusedHidden = focusedPalace ? (chart.hiddenStemsByPalace[focusedPalace.position] ?? "无") : "无";
  const formatStem = (stem: string | string[]) => (Array.isArray(stem) ? stem.join("/") : stem);
  const pillars = [
    { label: "年", value: `${chart.raw.fourPillars.year.stem}${chart.raw.fourPillars.year.branch}` },
    { label: "月", value: `${chart.raw.fourPillars.month.stem}${chart.raw.fourPillars.month.branch}` },
    { label: "日", value: `${chart.raw.fourPillars.day.stem}${chart.raw.fourPillars.day.branch}` },
    { label: "时", value: `${chart.raw.fourPillars.hour.stem}${chart.raw.fourPillars.hour.branch}` },
  ];

  const signals = [
    { label: "值符", tone: "star", position: chart.raw.zhiFu.position, value: `${chart.raw.zhiFu.star} · ${chart.raw.zhiFu.position}宫` },
    { label: "值使", tone: "gate", position: chart.raw.zhiShi.position, value: `${chart.raw.zhiShi.gate} · ${chart.raw.zhiShi.position}宫` },
    { label: "驿马", tone: "horse", position: chart.raw.postHorse.position, value: `${chart.raw.postHorse.branch} · ${chart.raw.postHorse.position}宫` },
  ] as const;

  const focusedFlags = focusedPalace
    ? [
        focusedPalace.isZhiFu ? "值符" : null,
        focusedPalace.isZhiShi ? "值使" : null,
        focusedPalace.isPostHorse ? "驿马" : null,
        focusedPalace.voidness.hasVoidness ? "空亡" : null,
        focusedPalace.gatePressure && focusedPalace.gatePressure !== "无" ? focusedPalace.gatePressure : null,
      ].filter((value): value is string => Boolean(value))
    : [];

  const handleAskFocused = () => {
    if (!focusedPalace || !onAskPalace) return;
    const hStem = formatStem(focusedPalace.heavenlyStem);
    const eStem = formatStem(focusedPalace.earthlyStem);
    const gatePressureClause =
      focusedPalace.gatePressure && focusedPalace.gatePressure !== "无"
        ? `，门宫${focusedPalace.gatePressure}`
        : "";
    onAskPalace(
      `请重点解读当前奇门盘第 ${focusedPalace.position} 宫（${focusedPalace.trigram}宫，${focusedPalace.star}、${focusedPalace.gate}、${focusedPalace.deity}，天盘${hStem}、地盘${eStem}、暗干${focusedHidden}${gatePressureClause}）的组合象意与现实建议。`,
    );
  };

  return (
    <div className="summary-strip summary-strip--horological">
      <section className="summary-plaque" aria-label="局数与节气总览">
        <div className="summary-plaque__top">
          <strong className="summary-plaque__ju">
            <span>{juType}</span>
            <em>{juNumber}</em>
            <span>局</span>
          </strong>
          <span className="summary-plaque__yuan">{chart.raw.yuan}</span>
        </div>
        <div className="summary-plaque__meta">
          <span>{solarTerm}</span>
          <span aria-hidden="true">·</span>
          <span>旬首 {xunShou}</span>
          <span aria-hidden="true">·</span>
          <span>{chart.raw.season}{chart.raw.monthElement}</span>
        </div>
      </section>

      <div className="summary-signals" role="group" aria-label="值符值使与驿马">
        {signals.map((item) => {
          const isCurrent = selectedPalace === item.position;
          const content = (
            <>
              <span className="summary-signal__label">
                <i className="summary-signal__dot" aria-hidden="true" />
                {item.label}
              </span>
              <span className="summary-signal__value">{item.value}</span>
            </>
          );
          if (onSelectPalace) {
            return (
              <button
                type="button"
                className={`summary-signal summary-signal--${item.tone} is-interactive${isCurrent ? " is-active" : ""}`}
                key={item.label}
                aria-pressed={isCurrent}
                aria-label={`定位${item.label}所在第 ${item.position} 宫：${item.value}`}
                onClick={() => onSelectPalace(item.position)}
              >
                {content}
              </button>
            );
          }
          return (
            <div className={`summary-signal summary-signal--${item.tone}`} key={item.label}>
              {content}
            </div>
          );
        })}
      </div>

      <div className="summary-pillars" aria-label="四柱干支">
        {pillars.map((pillar) => (
          <div className="summary-pillar" key={pillar.label}>
            <span>{pillar.label}</span>
            <strong>{pillar.value}</strong>
          </div>
        ))}
      </div>

      {focusedPalace ? (() => {
        const plain = buildQimenPalacePlainDigest(chart, focusedPalace.position);
        const toneText = plain.tone === "favorable" ? "顺势可推" : plain.tone === "caution" ? "谨慎控险" : "稳中观察";
        return (
        <section className="summary-focus" aria-label="当前选中宫位速览">
          <div className="summary-focus__head">
            <div className="summary-focus__title">
              <strong>{focusedPalace.position}宫 · {focusedPalace.trigram}</strong>
              <span className="summary-focus__dir">{PALACE_DIRECTION[focusedPalace.position]}</span>
            </div>
            {onAskPalace ? (
              <button type="button" className="summary-focus__ask" onClick={handleAskFocused}>
                问此宫 ↗
              </button>
            ) : null}
          </div>
          <p className="summary-focus__line">
            {focusedPalace.position === 5
              ? `${focusedPalace.star} · 中宫寄坤二`
              : `${focusedPalace.star} · ${focusedPalace.gate} · ${focusedPalace.deity}`}
            <span className={`summary-focus__tone is-${plain.tone}`}>{toneText}</span>
          </p>
          <p className="summary-focus__stems">
            天{formatStem(focusedPalace.heavenlyStem)} / 地{formatStem(focusedPalace.earthlyStem)} / 暗{focusedHidden}
            {focusedPalace.position !== 5 && focusedPalace.status ? ` · 势 ${focusedPalace.status.star}/${focusedPalace.status.gate}` : ""}
          </p>
          <div className="summary-focus__plain" aria-label="白话局势速读">
            <p className="summary-focus__plain-summary" title={plain.summary}>{plain.summary}</p>
            <div className="summary-focus__plain-actions">
              <span className="is-do" title={`宜：${plain.doAction}`}><b>宜</b><em>{plain.doAction}</em></span>
              <span className="is-avoid" title={`慎：${plain.avoidAction}`}><b>慎</b><em>{plain.avoidAction}</em></span>
            </div>
          </div>
          {focusedFlags.length > 0 ? (
            <div className="summary-focus__flags">
              {focusedFlags.map((flag) => (
                <span key={flag} className="summary-focus__flag">{flag}</span>
              ))}
            </div>
          ) : null}
        </section>
        );
      })() : null}
    </div>
  );
}
