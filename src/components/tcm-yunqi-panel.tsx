"use client";

import { useState } from "react";
import type { TcmYunqiView } from "@/lib/tcm/chart";
import { yunTongHua } from "@/lib/tcm/serializer";
import { ProvenanceBlock } from "./provenance-block";
import { StudioShell } from "./studio-shell";

/**
 * 「中医运气」面板：把所选流年的五运六气与本命八字并置，供人自行对照阅读。
 */
export function TcmYunqiPanel({
  value,
  yearInput,
  onYearChange,
  onCopyJson,
  jsonCopied,
}: {
  value: TcmYunqiView;
  yearInput: string;
  onYearChange?: (value: string) => void;
  onCopyJson?: () => void;
  jsonCopied?: boolean;
}) {
  const [elemSubTab, setElemSubTab] = useState<"contrast" | "attributes">("contrast");
  const yun = value.yunqi.yun;
  const summaries = [
    { label: "中运", main: `${yun.element}运 · ${yun.strength}`, sub: `${yun.jiName}之纪 · 平气名 ${yun.pingQiName} · ${yunTongHua(value)}` },
    { label: "司天", main: value.yunqi.siTian, sub: "三之气（客气）" },
    { label: "在泉", main: value.yunqi.zaiQuan, sub: "终之气，与司天相对" },
  ];

  return (
    <StudioShell
      className="divination-panel--tcm"
      ariaLabel="中医运气"
      title="中医运气"
      badge={`${value.yearGanzhi} · ${value.year}`}
      meta={`${yun.element}运${yun.strength} · 司天 ${value.yunqi.siTian} · 在泉 ${value.yunqi.zaiQuan}`}
      onCopyJson={onCopyJson}
      jsonCopied={jsonCopied}
      controls={
        <div className="divination-panel__composite">
          <label>
            流年（干支年）
            <input
              value={yearInput}
              onChange={(event) => onYearChange?.(event.target.value)}
              aria-label="流年（干支年）"
              placeholder="如 2026"
            />
          </label>
          {Number(yearInput) !== value.year
            ? <span role="status">请输入 1 至 9998 的整数年份。当前显示 {value.year} 年。</span>
            : <span>六步从所选公历年的大寒日排至次年大寒前，日期按中国历日列示。</span>}
        </div>
      }
      tabs={[
        {
          id: "yunqi",
          label: "中运与六步",
          count: value.yunqi.steps.length,
          content: (
            <>
              <div className="hd-summary">
                {summaries.map((item) => (
                  <div key={item.label}>
                    <small>{item.label}</small>
                    <strong>{item.main}</strong>
                    <span>{item.sub}</span>
                  </div>
                ))}
              </div>

              <div className="tcm-handover">
                <span>古法交司（寅初起百刻，初至终）：{value.yunqi.handoverKe.join("、")}</span>
                <span>等时钟面示意：{value.yunqi.handoverLocalTime.join("、")}（寅初按 03:00 折算，不是历史精确时刻）</span>
              </div>

              <div className="hd-grid tcm-steps">
                {value.yunqi.steps.map((step) => (
                  <div className="hd-cell" key={step.name}>
                    <span className="hd-cell__number">{step.name} · {step.startTerm}{step.startDate ? ` ${step.startDate}` : ""}</span>
                    <b>主 {step.zhuQi}</b>
                    <span className="hd-cell__side"><i />客 {step.keQi}</span>
                    <span className="hd-cell__side">{step.verdict}{step.fireOrder ? ` · 君相火相临：${step.fireOrder}` : ""}</span>
                  </div>
                ))}
              </div>
            </>
          ),
        },
        {
          id: "pillars",
          label: "五运与四柱",
          content: (
            <>
              <div className="divination-section-heading">
                <span>五运分段</span>
                <small>《医宗金鉴》· 按节令所在历日推算</small>
              </div>
              <ol className="tcm-movements">
                {value.yunqi.movementPeriods.map((period, index) => (
                  <li key={period.host}>
                    第 {index + 1} 运 · 主运 {period.host} · 客运 {period.guest}
                    {period.startDate && ` · ${period.startDate} 至 ${period.endDateExclusive} 前`}
                  </li>
                ))}
              </ol>

              <div className="divination-section-heading">
                <span>四柱 → 脏腑 / 经络</span>
                <small>《针灸聚英·十二经纳天干歌》·《针灸大全·十二经纳地支歌》</small>
              </div>
              <div className="hd-grid tcm-pillars">
                {value.pillars.map((pillar) => (
                  <div className="hd-cell" key={pillar.key}>
                    <span className="hd-cell__number">{pillar.label} · {pillar.ganShiShen}</span>
                    <b>{pillar.pillar}</b>
                    <span className="hd-cell__side"><i />{pillar.gan} → {pillar.ganOrgan ?? "—"}{pillar.ganJiWei ? `（${pillar.ganJiWei}）` : ""}</span>
                    <span className="hd-cell__side">{pillar.zhi} → {pillar.zhiMeridian ?? "—"}</span>
                  </div>
                ))}
              </div>
            </>
          ),
        },
        {
          id: "elements",
          label: "五行并置",
          content: (
            <>
              <div className="studio-subbar" role="tablist" aria-label="五行对照切换">
                <button type="button" role="tab" aria-selected={elemSubTab === "contrast"} className={elemSubTab === "contrast" ? "is-active" : ""} onClick={() => setElemSubTab("contrast")}>五行并置</button>
                <button type="button" role="tab" aria-selected={elemSubTab === "attributes"} className={elemSubTab === "attributes" ? "is-active" : ""} onClick={() => setElemSubTab("attributes")}>五行配属</button>
              </div>
              <div className={elemSubTab === "contrast" ? "studio-pane is-active" : "studio-pane"}>
                <div className="divination-section-heading">
                  <span>五行并置</span>
                  <small>当年运气角色 × 本命五行权重占比（只并置，不判吉凶）</small>
                </div>
                <div className="hd-grid tcm-contrast">
                  {value.contrast.map((row) => (
                    <div className="hd-cell" key={row.element}>
                      <span className="hd-cell__number">{row.element}</span>
                      <b>{row.yunRoles.length ? row.yunRoles.join("、") : "当年运气未及"}</b>
                      <span className="hd-cell__side"><i />本命占比 {(row.selfShare * 100).toFixed(1)}%</span>
                      <span className="hd-cell__side">权重 {row.selfWeight}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className={elemSubTab === "attributes" ? "studio-pane is-active" : "studio-pane"}>
                <div className="divination-section-heading">
                  <span>五行配属</span>
                  <small>《素问·阴阳应象大论》·《素问·金匮真言论》</small>
                </div>
                <div className="hd-grid tcm-attributes">
                  {value.elementAttributes.map((item) => (
                    <div className="hd-cell" key={item.element}>
                      <span className="hd-cell__number">{item.element}</span>
                      <b>{item.zang} · {item.body} · {item.orifice}</b>
                      <span className="hd-cell__side">味 {item.flavor} / 色 {item.color} / 音 {item.note} / 声 {item.voice}</span>
                      <span className="hd-cell__side">志 {item.emotion} / 数 {item.number} / 臭 {item.smell} / 谷 {item.grain}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ),
        },
        {
          id: "provenance",
          label: "边界与出处",
          content: (
            <>
              <p className="divination-panel__note">
                <span>DAYUN</span>
                {value.daYun
                  ? `大运 ${value.daYun.ganZhi}（${value.daYun.startYear}–${value.daYun.endYear}，${value.daYun.startAge}–${value.daYun.endAge} 岁）覆盖所选流年。`
                  : "所选流年不在载荷给出的大运区间内。"}
                {` 日主 ${value.dayMaster.gan}（${value.dayMaster.element ?? "—"}），主${value.dayMaster.season ?? "—"}，脏 ${value.dayMaster.organ ?? "—"}，经 ${value.dayMaster.meridian ?? "—"}。`}
              </p>

              <div className="divination-section-heading">
                <span>边界声明</span>
                <small>逐条列出 · 本页只作文献对照</small>
              </div>
              <ul className="tcm-boundaries">
                {value.boundaries.map((line) => <li key={line}>{line}</li>)}
              </ul>

              <ProvenanceBlock system="bazi-tcm" />
            </>
          ),
        },
      ]}
    />
  );
}

export default TcmYunqiPanel;
