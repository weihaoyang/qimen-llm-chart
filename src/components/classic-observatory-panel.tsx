"use client";

import { ProvenanceBlock } from "./provenance-block";
import { StudioShell } from "./studio-shell";

type ClassicKind = "daliuren";
type DaliurenJson = {
  基本信息: { 占测时间: string; 昼夜: string; 四柱: string; 课式: string; 月将: string; 关键状态: { 空亡: string[]; 驿马: string; 丁马: string; 天马: string }; 农历?: string; 月将名称?: string; 本命?: string; 行年?: string; 附加课体?: string[] };
  四课: Array<{ 课别: string; 乘将: string; 上神: string; 下神: string }>;
  三传: Array<{ 传序: string; 地支: string; 天将: string; 六亲: string; 遁干: string }>;
  天地盘: Array<{ 地盘: string; 五行?: string; 旺衰?: string; 天盘: string; 天将: string; 遁干: string; 长生十二神: string; 建除?: string }>;
};

type ClassicObservatoryPanelProps = { kind: ClassicKind; value: { text: string; json: unknown } | null };

const field = (label: string, value?: string) => <div key={label}><span>{label}</span><strong>{value || "—"}</strong></div>;

export function ClassicObservatoryPanel({ kind, value }: ClassicObservatoryPanelProps) {
  const title = "大六壬";
  const chart = value?.json as DaliurenJson | undefined;
  if (!chart) {
    return (
      <section className={`classic-observatory classic-observatory--${kind}`} aria-label="大六壬盘面">
        <header className="classic-observatory__header"><div><h2>{title}</h2></div></header>
        <div className="empty-panel">当前时间无法生成此盘，请先检查日期、时间与时区。</div>
        <ProvenanceBlock system="daliuren" />
      </section>
    );
  }

  const info = chart.基本信息;

  return (
    <StudioShell
      className={`classic-observatory classic-observatory--${kind} classic-observatory--tabbed`}
      ariaLabel="大六壬盘面"
      title={title}
      badge={`${info.课式} · ${info.昼夜}`}
      meta={`${info.四柱} · 月将 ${info.月将}${info.月将名称 ? `（${info.月将名称}）` : ""}`}
      tabs={[
        {
          id: "board",
          label: "天地盘",
          count: chart.天地盘.length,
          content: (
            <>
              <section className="classic-observatory__summary daliuren-summary">
                {field("占测时间", info.占测时间)}
                {field("农历", info.农历)}
                {field("四柱", info.四柱)}
                {field("昼夜", info.昼夜)}
                {field("月将", `${info.月将}${info.月将名称 ? ` · ${info.月将名称}` : ""}`)}
                {field("课式", info.课式)}
              </section>
              <section className="daliuren-board-section">
                <div className="daliuren-board">
                  {chart.天地盘.map((palace) => (
                    <article key={palace.地盘} className={`daliuren-palace is-${palace.旺衰 ?? "平"}`}>
                      <header><b>{palace.地盘}</b><span>{palace.五行 ?? ""} · {palace.旺衰 ?? ""}</span></header>
                      <div><strong>{palace.天盘}</strong><em>{palace.天将}</em></div>
                      <footer><span>遁 {palace.遁干}</span><span>{palace.长生十二神}</span><span>{palace.建除 ?? ""}</span></footer>
                    </article>
                  ))}
                </div>
              </section>
            </>
          ),
        },
        {
          id: "courses",
          label: "四课与三传",
          content: (
            <>
              <section className="daliuren-courses">
                <div className="classic-observatory__section-head"><div><h3>四课与三传</h3></div></div>
                <div className="daliuren-courses__grid">
                  {chart.四课.map((course) => (
                    <article key={course.课别}>
                      <span>{course.课别}</span>
                      <strong>{course.上神}</strong>
                      <i>临</i>
                      <b>{course.下神}</b>
                      <em>{course.乘将}</em>
                    </article>
                  ))}
                </div>
                <div className="daliuren-transmissions">
                  {chart.三传.map((item, index) => (
                    <article key={item.传序}>
                      <span>{item.传序}</span>
                      <strong>{item.地支}</strong>
                      <div>{item.天将} · {item.六亲}</div>
                      <small>遁干 {item.遁干}</small>
                      {index < chart.三传.length - 1 ? <i aria-hidden="true">→</i> : null}
                    </article>
                  ))}
                </div>
              </section>
              <section className="classic-observatory__anchors">
                <strong>课体与动象</strong>
                <div>
                  {field("空亡", info.关键状态.空亡.join(" / "))}
                  {field("驿马", info.关键状态.驿马)}
                  {field("丁马", info.关键状态.丁马)}
                  {field("天马", info.关键状态.天马)}
                  {field("附加课体", info.附加课体?.join(" / "))}
                </div>
              </section>
            </>
          ),
        },
        {
          id: "provenance",
          label: "出处",
          content: <ProvenanceBlock system="daliuren" />,
        },
      ]}
    />
  );
}
