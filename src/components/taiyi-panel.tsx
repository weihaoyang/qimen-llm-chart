"use client";

import type { TaiyiChart } from "@/lib/taiyi/chart";
import { HARMONY_SOURCE, POSITION_TO_PALACE } from "@/lib/taiyi/chart";
import { GENERALS, PALACES, PATTERNS } from "@/lib/taiyi/data";
import { ProvenanceBlock } from "./provenance-block";
import { PagedGrid, StudioShell } from "./studio-shell";

/** 十六神方盘（5×5 外环，顺时针自西北乾起）。 */
const PLATE: Array<{ position: string; row: number; col: number }> = [
  { position: "乾", row: 1, col: 1 },
  { position: "亥", row: 1, col: 2 },
  { position: "子", row: 1, col: 3 },
  { position: "丑", row: 1, col: 4 },
  { position: "艮", row: 1, col: 5 },
  { position: "寅", row: 2, col: 5 },
  { position: "卯", row: 3, col: 5 },
  { position: "辰", row: 4, col: 5 },
  { position: "巽", row: 5, col: 5 },
  { position: "巳", row: 5, col: 4 },
  { position: "午", row: 5, col: 3 },
  { position: "未", row: 5, col: 2 },
  { position: "坤", row: 5, col: 1 },
  { position: "申", row: 4, col: 1 },
  { position: "酉", row: 3, col: 1 },
  { position: "戌", row: 2, col: 1 },
];

export function TaiyiPanel({
  chart,
  yearInput,
  cycle,
  dun,
  ruJuInput,
  onYearChange,
  onCycleChange,
  onDunChange,
  onRuJuChange,
  onCopyJson,
  jsonCopied,
}: {
  chart: TaiyiChart;
  yearInput: string;
  cycle: number;
  dun: "auto" | "阳遁" | "阴遁";
  ruJuInput: string;
  onYearChange?: (value: string) => void;
  onCycleChange?: (value: number) => void;
  onDunChange?: (value: "auto" | "阳遁" | "阴遁") => void;
  onRuJuChange?: (value: string) => void;
  onCopyJson?: () => void;
  jsonCopied?: boolean;
}) {
  const marks = new Map<string, { label: string; tone: string }[]>();
  const mark = (position: string, label: string, tone: string) => {
    marks.set(position, [...(marks.get(position) ?? []), { label, tone }]);
  };
  mark(chart.taiyi.position, "太乙", "taiyi");
  mark(chart.tianMu.position, "天目", "mu");
  mark(chart.shiJi.position, "始击", "ji");
  mark(chart.jiShen.position, "计神", "shen");

  const factItems: Array<{ key: string; label: string; main: string; detail: string }> = [
    { key: "jiyear", label: "积年", main: String(chart.accumulation.jiyear), detail: `入纪元数 ${chart.accumulation.eraRemainder} → 入局数 ${chart.accumulation.ruJu}` },
    { key: "annualGate", label: "岁计直门", main: chart.annualGate.name, detail: `《金镜》卷一新术 · 该门第 ${chart.annualGate.yearInGate} 年；按积年计算` },
    { key: "dutyGateRelation", label: "执提直门法", main: `${chart.dutyGateRelation.result} · 太乙${chart.dutyGateRelation.palace}宫${chart.dutyGateRelation.gate}，对宫${chart.dutyGateRelation.oppositePalace}宫${chart.dutyGateRelation.oppositeGate}`, detail: "按《统宗宝鉴》乾化二年例；其他读法可能不同" },
    { key: "annualGatePalaces", label: "直门加太乙", main: chart.annualGatePalaces.map(({ palace, gate }) => `${palace}宫${gate}`).join(" · "), detail: "按岁计直门自太乙宫顺布八正宫" },
    { key: "annualThreeGates", label: "三门具（直门法）", main: `${chart.annualThreeGates.status} · 太乙${chart.annualThreeGates.taiyiGate} · 天目${chart.annualThreeGates.eyePosition}${chart.annualThreeGates.eyeGate ?? "间神，门位待核"}`, detail: "依据《武备志》岁计直门加太乙；门具与将发分别判断" },
    { key: "wujingReadiness", label: "门具将发（《武经总要》）", main: `${chart.wujingReadiness.status} · ${chart.wujingReadiness.blockers.length ? chart.wujingReadiness.blockers.join("、") : "文昌不四迫、始击无掩击"}`, detail: "不依八门的另一说，与直门法分列" },
    { key: "fixedOpenGatePalaces", label: "开门加太乙", main: chart.fixedOpenGatePalaces.map(({ palace, gate }) => `${palace}宫${gate}`).join(" · "), detail: "李淳风固定开门法，供对照" },
    { key: "hostGatePalaces", label: "开门加主大将", main: chart.generalGatePalaces.host?.map(({ palace, gate }) => `${palace}宫${gate}`).join(" · ") ?? "主大将落中宫，八门杜，未排布", detail: "李淳风固定开门法" },
    { key: "guestGatePalaces", label: "开门加客大将", main: chart.generalGatePalaces.guest?.map(({ palace, gate }) => `${palace}宫${gate}`).join(" · ") ?? "客大将落中宫，八门杜，未排布", detail: "李淳风固定开门法" },
    ...([["太乙", chart.fixedOpenCompleteness.taiyi], ["主将", chart.fixedOpenCompleteness.host], ["客将", chart.fixedOpenCompleteness.guest]] as const).map(([label, item]) => ({
      key: `fixedOpen-${label}`,
      label: `固定开门${label}门具`,
      main: `${item.status} · 太乙${item.taiyiGate ?? "未排布"} · 目${item.eyePosition}${item.eyeGate ?? "门位未定"}`,
      detail: "《统宗宝鉴》口径；太乙盘只检查文昌，主客盘各检查太乙及对应目",
    })),
    ...([["主", chart.taibaiDutyCompleteness.host], ["客", chart.taibaiDutyCompleteness.guest]] as const).map(([label, item]) => ({
      key: `taibaiDuty-${label}`,
      label: `《太白》直使加将·${label}门具`,
      main: `${item.status} · ${item.gates.map((actor) => `${actor.name}${actor.palace === null ? "间神" : `${actor.palace}宫`}${actor.gate ?? "门位未定"}`).join(" · ")}`,
      detail: `岁计直门加${label === "主" ? "客" : "主"}大将${item.startPalace}宫；中宫未排布，间神门位待核`,
    })),
    { key: "taiyi", label: "太乙", main: `${chart.taiyi.palace} 宫`, detail: `${chart.taiyi.trigram} · ${chart.taiyi.element} · 本周第 ${chart.taiyi.block} 个三年` },
    { key: "hostCount", label: "主算 → 主大将", main: `${chart.counts.host} → 大将 ${chart.counts.hostGeneralPalace} 宫 · 参将 ${chart.counts.hostSuPalace} 宫`, detail: `主算${chart.counts.hostParity} · 主算${chart.counts.hostHarmonyLevel}（卷二）` },
    { key: "guestCount", label: "客算 → 客大将", main: `${chart.counts.guest} → 大将 ${chart.counts.guestGeneralPalace} 宫 · 参将 ${chart.counts.guestSuPalace} 宫`, detail: `客算${chart.counts.guestParity} · 客算${chart.counts.guestHarmonyLevel}（卷二）` },
    { key: "tianMu", label: "天目（文昌）", main: chart.tianMu.deity.name, detail: `${chart.tianMu.position} · ${chart.tianMu.standing}${chart.tianMu.palace ? `（第 ${chart.tianMu.palace} 宫）` : ""}` },
    { key: "shiJi", label: "始击（客目）", main: chart.shiJi.deity.name, detail: `${chart.shiJi.position} · ${chart.shiJi.standing}${chart.shiJi.palace ? `（第 ${chart.shiJi.palace} 宫）` : ""}` },
    { key: "jiShen", label: "计神", main: chart.jiShen.deity.name, detail: `${chart.jiShen.position} · 岁星之使` },
    { key: "fixedPlanEye", label: "定计目", main: chart.fixedPlanEye.deity.name, detail: `太岁${chart.fixedPlanEye.yearBranch} · 合神${chart.fixedPlanEye.combiningBranch} · 定目${chart.fixedPlanEye.position}` },
    { key: "fixedPlan", label: "定算与定将", main: chart.fixedPlan ? `${chart.fixedPlan.count} → 定大将${chart.fixedPlan.generalPalace}宫 · 定参将${chart.fixedPlan.deputyPalace}宫` : "定目与太乙同宫，待核", detail: "《金钥匙》太乙前止法；与《秘书》部分例子不同" },
    ...(chart.fixedPlanSamePalaceCandidate ? [{ key: "fixedPlanCand", label: "定算同宫候选", main: `${chart.fixedPlanSamePalaceCandidate.count} → 定大将${chart.fixedPlanSamePalaceCandidate.generalPalace}宫 · 定参将${chart.fixedPlanSamePalaceCandidate.deputyPalace}宫`, detail: chart.fixedPlanSamePalaceCandidate.method }] : []),
    ...(chart.fixedPlanSourceComparison ? [{ key: "fixedPlanSrc", label: "定算书例对照", main: `${chart.fixedPlanSourceComparison.source}：${chart.fixedPlanSourceComparison.count}，两将居中宫`, detail: "该书例与当前口径不同" }] : []),
    ...(chart.hostDeputySourceComparison ? [{ key: "hostDepSrc", label: "主参书例对照", main: `图列${chart.hostDeputySourceComparison.diagramPalace}宫 · 正文列${chart.hostDeputySourceComparison.prosePalace}宫`, detail: `${chart.hostDeputySourceComparison.source}；${chart.hostDeputySourceComparison.method}` }] : []),
    ...(chart.fixedPlan ? [{ key: "fixedPlanGates", label: "开门加定大将", main: chart.fixedPlan.gatePalaces?.map(({ palace, gate }) => `${palace}宫${gate}`).join(" · ") ?? "定大将落中宫，未排布", detail: "固定开门法" }] : []),
    { key: "harmony", label: "和数（事实）", main: `主算 ${chart.counts.hostHarmonyLevel} · 客算 ${chart.counts.guestHarmonyLevel}`, detail: `《太乙秘書》电子本清单（影印待核）：主算 ${chart.counts.hostHarmonyLevelVariant} · 客算 ${chart.counts.guestHarmonyLevelVariant}；本仓不下和/不和与长/短判词` },
  ];

  return (
    <StudioShell
      className="divination-panel--taiyi"
      ariaLabel="太乙神数"
      title="太乙神数"
      badge={`${chart.input.dun} · 入局 ${chart.accumulation.ruJu}`}
      meta={`${chart.input.year}年 · 太乙第${chart.taiyi.palace}宫（${chart.taiyi.trigram}）· 主算 ${chart.counts.host} / 客算 ${chart.counts.guest}`}
      onCopyJson={onCopyJson}
      jsonCopied={jsonCopied}
      controls={
        <div className="taiyi-controls">
          <label>年份<input type="number" value={yearInput} onChange={(event) => onYearChange?.(event.target.value)} /></label>
          <label>岁计周纪
            <div className="rune-selector">
              {[360, 365].map((value) => (
                <button key={value} type="button" className={value === cycle ? "is-active" : undefined} aria-pressed={value === cycle} onClick={() => onCycleChange?.(value)}>{value === 360 ? "360 年" : "365 年（对照）"}</button>
              ))}
            </div>
          </label>
          <label>遁（须人工选定）
            <div className="rune-selector">
              {(["auto", "阳遁", "阴遁"] as const).map((value) => (
                <button key={value} type="button" className={value === dun ? "is-active" : undefined} aria-pressed={value === dun} onClick={() => onDunChange?.(value)}>{value === "auto" ? "未定（默认阳遁）" : value}</button>
              ))}
            </div>
          </label>
          <label>入局数覆盖<input type="number" min={1} max={72} placeholder="留空为推算" value={ruJuInput} onChange={(event) => onRuJuChange?.(event.target.value)} /></label>
        </div>
      }
      tabs={[
        {
          id: "plate",
          label: "十六神盘",
          content: (
            <div className="taiyi-layout">
              <div className="taiyi-stage">
                <div className="taiyi-plate" role="img" aria-label="太乙十六神盘">
                  {PLATE.map(({ position, row, col }) => (
                    <div className={`taiyi-cell${position in POSITION_TO_PALACE ? " is-main" : ""}`} key={position} style={{ gridRow: row, gridColumn: col }}>
                      <span className="taiyi-cell__pos">{position}</span>
                      <em>{(chart.cycle.find((deity) => deity.position === position) ?? { name: "" }).name}</em>
                      <span className="taiyi-cell__marks">
                        {(marks.get(position) ?? []).map((entry) => (
                          <b key={entry.label} className={`taiyi-mark taiyi-mark--${entry.tone}`}>{entry.label}</b>
                        ))}
                      </span>
                    </div>
                  ))}
                  <div className="taiyi-center">
                    <b>太乙</b>
                    <span>第 {chart.taiyi.palace} 宫 {chart.taiyi.trigram}</span>
                    <em>{chart.input.dun} · 入局 {chart.accumulation.ruJu}</em>
                  </div>
                </div>
              </div>

              <div className="taiyi-side">
                <div className="divination-section-heading"><span>太乙八宫</span><small>三年一宫 · 二十四年一周</small></div>
                <div className="taiyi-table">
                  <div className="taiyi-table__row taiyi-table__row--head"><b>宫</b><b>卦</b><b>方位</b><b>五行</b><b>八门</b><b>气 / 分野</b></div>
                  {PALACES.map((palace) => (
                    <div className={`taiyi-table__row${palace.palace === chart.taiyi.palace ? " is-active" : ""}`} key={palace.palace}>
                      <b>{palace.palace}</b>
                      <span>{palace.trigram}</span>
                      <span>{palace.direction}</span>
                      <span>{palace.element}</span>
                      <span>{palace.gate}</span>
                      <em>{[palace.qi, palace.note].filter(Boolean).join(" · ") || "—"}</em>
                    </div>
                  ))}
                </div>
                {dun === "auto" ? (
                  <p className="taiyi-note">遁未选定：古籍《太乙金镜式经》卷三与《太乙秘書》皆阳局七十二局、阴局七十二局并列（秘書阳局第一局太乙一宫、阴局第一局太乙九宫），遁不由局数推出，暂按阳遁排出——请在上方选定遁。</p>
                ) : null}
              </div>
            </div>
          ),
        },
        {
          id: "facts",
          label: "算值门具",
          count: factItems.length,
          content: (
            <PagedGrid
              items={factItems}
              pageSize={6}
              className="taiyi-facts"
              label="算值与门具分页"
              renderItem={(item) => (
                <div key={item.key}>
                  <span>{item.label}</span>
                  <b>{item.main}</b>
                  <em>{item.detail}</em>
                </div>
              )}
            />
          ),
        },
        {
          id: "patterns",
          label: "格局",
          count: chart.patterns.length ? `${chart.patterns.length}/${PATTERNS.length}` : PATTERNS.length,
          content: (
            <PagedGrid
              items={PATTERNS}
              pageSize={4}
              className="taiyi-patterns"
              label="格局分页"
              renderItem={(pattern) => {
                const matched = chart.patterns.find((entry) => entry.startsWith(pattern.name));
                const hit = Boolean(matched);
                return (
                  <div className={`taiyi-pattern${hit ? " is-hit" : ""}`} key={pattern.name}>
                    <div className="taiyi-pattern__head">
                      <b>{pattern.name}</b>
                      {matched ? <span className="taiyi-pattern__hit">{matched}</span> : null}
                    </div>
                    <span className="taiyi-pattern__rule">{pattern.rule}</span>
                    <em>{pattern.meaning}</em>
                  </div>
                );
              }}
            />
          ),
        },
        {
          id: "generals",
          label: "太乙八将",
          count: GENERALS.length,
          content: (
            <div className="taiyi-generals">
              {GENERALS.map((general) => (
                <article className="taiyi-general" key={general.name}>
                  <header><b>{general.name}</b><em>{general.element}</em></header>
                  <span>{general.alias}</span>
                  <p>{general.rule}</p>
                </article>
              ))}
            </div>
          ),
        },
        {
          id: "provenance",
          label: "考辨与出处",
          content: (
            <>
              <p className="taiyi-note">{HARMONY_SOURCE}同篇又作「八三四九为阳宫，二七六一为阴宫」。《太乙秘書》〈主客算〉电子文本另列「上和十四、十八；次和二十三、二十九、三十二、三十六；下和十二、十六、二十一、二十七、三十四、三十八」，与卷二不同；该电子转录的对应影印页尚待核对。两书局注亦互相矛盾（如秘書阳局 1「客算十三和」与卷三立成同局「十三〈不和〉」），本仓只列算值与奇偶，不据此下和/不和结论。</p>
              <p className="divination-panel__note"><span>BOUNDARY</span>{chart.disclaimer}</p>
              <ProvenanceBlock system="taiyi-shenshu" />
            </>
          ),
        },
      ]}
    />
  );
}
