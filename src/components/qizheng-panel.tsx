"use client";

import type { CSSProperties } from "react";
import type { QizhengChart, QizhengStar } from "@/lib/qizheng/chart";
import { ProvenanceBlock } from "./provenance-block";
import { PagedGrid, StudioShell } from "./studio-shell";

const StarTable = ({ stars, label }: { stars: QizhengStar[]; label: string }) => (
  <PagedGrid
    items={stars}
    pageSize={6}
    className="qizheng-table"
    label={label}
    renderItem={(star, index) => (
      <div className="qizheng-row" key={star.name} style={{ "--item-index": index } as CSSProperties}>
        <b>{star.name}</b>
        <span title="宫位与宿位按未显示的精度计算">约 {star.longitude.toFixed(2)}°</span>
        <span>{star.palaceName}({star.branch})</span>
        <span>
          宿{star.mansion} · 度主{star.mansionRuler}
          {star.mansionComparison ? <small>牛宿界对照：{star.mansionComparison.mansion}（{star.mansionComparison.method}）</small> : null}
          {star.nodeConventionComparison ? <small title={star.nodeConventionComparison.method}>新法命名对照：约 {star.nodeConventionComparison.longitude.toFixed(2)}° · {star.nodeConventionComparison.palaceName}({star.nodeConventionComparison.branch}) · 宿{star.nodeConventionComparison.mansion}</small> : null}
        </span>
        <span className={`qizheng-row__dignity is-${star.dignity === "庙" || star.dignity === "旺" ? "good" : star.dignity === "陷" ? "bad" : "flat"}`}>
          现表：{star.dignity}
          {star.classicalDignity ? <small>星学大成卷{star.classicalDignity.volume}{star.classicalDignity.passage ? `〈${star.classicalDignity.passage}〉` : ""}：{star.classicalDignity.label}{star.classicalDignity.alternatives?.map((item) => `；〈${item.passage}〉：${item.label}`)}</small> : null}
        </span>
        <span>{star.element} · {star.fortune}</span>
      </div>
    )}
  />
);

export function QizhengPanel({ value, onCopyJson, jsonCopied }: { value: QizhengChart; onCopyJson?: () => void; jsonCopied?: boolean }) {
  const seven = value.stars.filter((star) => star.kind === "七政");
  const four = value.stars.filter((star) => star.kind === "四余");

  return (
    <StudioShell
      className="divination-panel--qizheng"
      ariaLabel="七政四余"
      title="七政四余"
      badge={`命宫 ${value.mingPalace.branch}${value.complete ? "" : " · 部分"}`}
      meta={value.bodyDegree ? `身度 ${value.bodyDegree.mansion}宿 ${value.bodyDegree.degreesFromMansionStart.toFixed(1)}°` : undefined}
      onCopyJson={onCopyJson}
      jsonCopied={jsonCopied}
      tabs={[
        {
          id: "palaces",
          label: "十二宫与小限",
          content: (
            <>
              {!value.complete ? <p role="status" className="divination-panel__note">部分排盘：缺少 {value.missingStars.join("、")} 的有效星位。</p> : null}
              <div className="qizheng-palaces">
                {value.palaces.map((palace) => {
                  const residents = value.stars.filter((star) => star.branch === palace.branch).map((star) => star.name);
                  return (
                    <span key={palace.name} className={palace.name === "命宫" ? "is-ming" : undefined}>
                      <span className="qizheng-palace__head">
                        {palace.name}
                        <b>{palace.branch} · {palace.ruler}</b>
                      </span>
                      <em className="qizheng-palace__stars">
                        {residents.length ? `入宫：${residents.join("、")}` : "空宫 · 借对宫参看"}
                      </em>
                    </span>
                  );
                })}
              </div>
              {value.bodyDegree ? <p className="divination-panel__note"><span>身度（伴月法）</span>{value.bodyDegree.mansion}宿起点东行约 {value.bodyDegree.degreesFromMansionStart.toFixed(2)}° · 度主{value.bodyDegree.ruler}</p> : null}
              <details className="qizheng-limits">
                <summary>岁小限 · 按太岁地支查表（生年支 {value.annualMinorLimits.birthYearBranch}）</summary>
                <p>生年支 {value.annualMinorLimits.birthYearBranch}，按当地民用日期的农历年取。依《张果星宗》附〈定小限例〉逆布。</p>
                <div className="qizheng-palaces">
                  {value.annualMinorLimits.byYearBranch.map((limit) => (
                    <span key={limit.yearBranch}>{limit.yearBranch}年<b>{limit.branch}宫 · {limit.ruler}</b></span>
                  ))}
                </div>
              </details>
            </>
          ),
        },
        {
          id: "seven",
          label: "七政落宫",
          count: seven.length,
          content: <StarTable stars={seven} label="七政落宫分页" />,
        },
        {
          id: "four",
          label: "四余落宫",
          count: four.length,
          content: (
            <>
              <StarTable stars={four} label="四余落宫分页" />
              <p className="divination-panel__note">新法命名对照仅交换罗睺与计都的南北交点命名，并非重算古历。</p>
            </>
          ),
        },
        {
          id: "sources",
          label: "出处",
          content: (
            <>
              <p className="divination-panel__note"><span>BOUNDARY</span>{value.disclaimer}</p>
              <ProvenanceBlock system="qizheng" />
            </>
          ),
        },
      ]}
    />
  );
}
