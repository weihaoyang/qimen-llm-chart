import type { NormalizedQimenChart } from "@/lib/qimen/types";

type SummaryStripProps = {
  chart: NormalizedQimenChart;
};

export function SummaryStrip({ chart }: SummaryStripProps) {
  const solarTerm = chart.raw.timeInfo.solarTerm ?? "无";
  const xunShou = chart.raw.timeInfo.xunShou;
  const juType = chart.raw.ju.type;
  const juNumber = chart.raw.ju.number;
  const pillars = [
    { label: "年", value: `${chart.raw.fourPillars.year.stem}${chart.raw.fourPillars.year.branch}` },
    { label: "月", value: `${chart.raw.fourPillars.month.stem}${chart.raw.fourPillars.month.branch}` },
    { label: "日", value: `${chart.raw.fourPillars.day.stem}${chart.raw.fourPillars.day.branch}` },
    { label: "时", value: `${chart.raw.fourPillars.hour.stem}${chart.raw.fourPillars.hour.branch}` },
  ];

  const signals = [
    { label: "值符", tone: "star", value: `${chart.raw.zhiFu.star} · ${chart.raw.zhiFu.position}宫` },
    { label: "值使", tone: "gate", value: `${chart.raw.zhiShi.gate} · ${chart.raw.zhiShi.position}宫` },
    { label: "驿马", tone: "horse", value: `${chart.raw.postHorse.branch} · ${chart.raw.postHorse.position}宫` },
  ] as const;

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

      <dl className="summary-signals" aria-label="值符值使与驿马">
        {signals.map((item) => (
          <div className={`summary-signal summary-signal--${item.tone}`} key={item.label}>
            <dt>
              <i className="summary-signal__dot" aria-hidden="true" />
              {item.label}
            </dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>

      <div className="summary-pillars" aria-label="四柱干支">
        {pillars.map((pillar) => (
          <div className="summary-pillar" key={pillar.label}>
            <span>{pillar.label}</span>
            <strong>{pillar.value}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
