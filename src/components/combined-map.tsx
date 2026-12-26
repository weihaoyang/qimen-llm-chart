"use client";

import { useState, type ReactNode } from "react";
import type { NormalizedQimenChart } from "@/lib/qimen/types";
import type { NormalizedBaziChart } from "@/lib/bazi/types";
import type { NormalizedZiweiChart } from "@/lib/ziwei/types";
import styles from "./combined-map.module.css";

const topics = [{ name: "事业", palace: "官禄" }, { name: "财务", palace: "财帛" }, { name: "关系", palace: "夫妻" }, { name: "迁移", palace: "迁移" }];
const sources = ["八字", "奇门", "紫微"];
type CombinedTab = "map" | "timeline" | "paths" | "guide";
type Props = { qimen: NormalizedQimenChart | null; bazi: NormalizedBaziChart | null; ziwei: NormalizedZiweiChart | null; agent: ReactNode; onQuestion: (question: string) => void };

export function CombinedMap({ qimen, bazi, ziwei, agent, onQuestion }: Props) {
  const [tab, setTab] = useState<CombinedTab>("map");
  const [topic, setTopic] = useState(0);
  const [source, setSource] = useState(0);
  const [period, setPeriod] = useState(0);
  const [question, setQuestion] = useState("");
  const [path, setPath] = useState(1);
  const palace = ziwei?.raw.palaces.find((p) => p.name.includes(topics[topic].palace));
  const periods = bazi?.raw.yun.daYun ?? [];
  const selectedPeriod = periods[period];
  const evidence = [
    bazi
      ? [
          `四柱 · ${bazi.raw.baZi.join(" / ")}`,
          `日主 · ${bazi.raw.dayMaster}`,
          selectedPeriod ? `大运 · ${selectedPeriod.ganZhi}（${selectedPeriod.startYear}—${selectedPeriod.endYear}）` : "大运资料未生成",
        ]
      : ["八字尚未生成，请用顶部「改时间」补充出生资料"],
    qimen
      ? [
          `起局 · ${qimen.input.datetime}`,
          `${qimen.raw.ju.type}${qimen.raw.ju.number}局 · ${qimen.raw.yuan}`,
          `值符 · ${qimen.raw.zhiFu.star} / ${qimen.raw.zhiFu.position}宫`,
          `值使 · ${qimen.raw.zhiShi.gate} / ${qimen.raw.zhiShi.position}宫`,
        ]
      : ["奇门尚未生成，请用顶部「改时间」重新起局"],
    palace
      ? [
          `${palace.name}宫 · ${palace.heavenlyStem}${palace.earthlyBranch}`,
          `主星 · ${palace.majorStars.map((s) => `${s.name}${s.brightness ? `（${s.brightness}）` : ""}${s.mutagen ? ` 化${s.mutagen}` : ""}`).join("、") || "无主星"}`,
          `本命大限 · ${palace.decadal.range.join("—")}岁`,
        ]
      : ["该领域的紫微宫位资料未生成（请用顶部「改时间」调整出生资料）"],
  ];

  const send = (intent: string) =>
    onQuestion(
      `${question.trim() || `我想分析${topics[topic].name}方面的决策`}。${intent}。请分别引用奇门、八字与紫微的盘面事实，区分一致、分歧和资料不足；不要虚构成功率或把术数解读当作确定事实。当前查阅的八字大运：${selectedPeriod?.ganZhi ?? "未选择"}，${selectedPeriod?.startYear ?? ""}—${selectedPeriod?.endYear ?? ""}；这不代表奇门已重新起局或紫微已切换流年。`,
    );

  return (
    <main className={`combined-map ${styles.workspace}`} aria-label="三盘推演地图">
      <div className={styles.columns}>
        <div className={styles.reading}>
          <header className="studio-bar" aria-label="三盘联合视图切换">
            <div className="studio-bar__identity">
              <strong className="studio-bar__primary">三盘推演地图</strong>
              <span className="studio-bar__meta">{topics[topic].name} · {sources[source]}</span>
            </div>
            <nav className="studio-tabs" role="tablist" aria-label="三盘功能切换">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "map"}
                className={tab === "map" ? "studio-tabs__btn is-active" : "studio-tabs__btn"}
                onClick={() => setTab("map")}
              >
                <span>关联地图</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "timeline"}
                className={tab === "timeline" ? "studio-tabs__btn is-active" : "studio-tabs__btn"}
                onClick={() => setTab("timeline")}
              >
                <span>时间坐标</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "paths"}
                className={tab === "paths" ? "studio-tabs__btn is-active" : "studio-tabs__btn"}
                onClick={() => setTab("paths")}
              >
                <span>行动路径</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "guide"}
                className={tab === "guide" ? "studio-tabs__btn is-active" : "studio-tabs__btn"}
                onClick={() => setTab("guide")}
              >
                <span>用法</span>
              </button>
            </nav>
          </header>

          <form
            className={styles.question}
            onSubmit={(e) => {
              e.preventDefault();
              send("请开始联合推演");
            }}
          >
            <input
              aria-label="联合推演问题"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="输入你想推演的选择，例如：今年是否适合换工作"
              maxLength={220}
            />
            <button type="submit">带入分析 ↗</button>
          </form>

          <div className={styles.stage}>
            <section className={`${styles.panel} studio-pane${tab === "map" ? " is-active" : ""}`}>
              <div className={styles.topics}>
                {topics.map((t, i) => (
                  <button key={t.name} type="button" aria-pressed={topic === i} onClick={() => setTopic(i)}>
                    {t.name}
                  </button>
                ))}
              </div>
              <div className={styles.map}>
                <svg viewBox="0 0 600 330" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M300 55 L110 260 L490 260 Z" />
                  <path className={styles.spokes} d="M300 55 L300 170 M110 260 L300 170 M490 260 L300 170" />
                </svg>
                <div className={styles.center}>
                  <strong>{topics[topic].name}</strong>
                  <span>三盘对照</span>
                </div>
                {sources.map((s, i) => (
                  <button
                    key={s}
                    type="button"
                    className={`${styles.node} ${styles[`node${i}`]}`}
                    aria-pressed={source === i}
                    onClick={() => setSource(i)}
                  >
                    <small>{`0${i + 1} · ${i === 0 ? "长期结构" : i === 1 ? "当下情境" : "领域落点"}`}</small>
                    <strong>{s}</strong>
                    <span>
                      {i === 0
                        ? bazi?.raw.dayMaster ?? "待生成"
                        : i === 1
                          ? qimen
                            ? `${qimen.raw.ju.type}${qimen.raw.ju.number}局`
                            : "待生成"
                          : palace?.name ?? "待生成"}
                    </span>
                  </button>
                ))}
              </div>
              <div className={styles.evidence} aria-live="polite">
                <div className={styles.evidenceHead}>
                  <h3>{sources[source]} · 原始依据</h3>
                  <button
                    type="button"
                    onClick={() => send(`请重点解释${sources[source]}在${topics[topic].name}问题上的依据，以及与另外两盘的关系`)}
                  >
                    解释这些依据 ↗
                  </button>
                </div>
                <div className={styles.evidenceGrid}>
                  {evidence[source].map((item) => (
                    <p key={item}>{item}</p>
                  ))}
                </div>
              </div>
            </section>

            <section className={`${styles.panel} studio-pane${tab === "timeline" ? " is-active" : ""}`}>
              <div className={styles.sectionTitle}><span>大运与三盘时间坐标</span></div>
              <div className={styles.periods} aria-label="八字大运">
                {periods.map((p, i) => (
                  <button key={`${p.index}-${i}`} type="button" aria-pressed={period === i} onClick={() => setPeriod(i)}>
                    <small>{p.startYear}—{p.endYear}</small>
                    <strong>{p.ganZhi}</strong>
                    <span>{p.startAge}—{p.endAge}岁</span>
                  </button>
                ))}
              </div>
              <div className={styles.track}><b>八字</b><span>{selectedPeriod ? `${selectedPeriod.startYear}—${selectedPeriod.endYear} · ${selectedPeriod.ganZhi}大运` : "暂无大运数据"}</span></div>
              <div className={styles.track}><b>紫微</b><span>{palace ? `${palace.name}宫 · 本命大限 ${palace.decadal.range.join("—")}岁` : "暂无宫位数据"}</span></div>
              <div className={styles.track}><b>奇门</b><span>{qimen?.input.datetime ?? "未起局"}</span></div>
            </section>

            <section className={`${styles.panel} studio-pane${tab === "paths" ? " is-active" : ""}`}>
              <div className={styles.sectionTitle}><span>三条行动路径推演</span></div>
              <div className={styles.paths}>
                {["立即行动", "先做试探", "延后决定"].map((p, i) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={path === i}
                    onClick={() => {
                      setPath(i);
                      send(`请评估“${p}”路径，列出盘面依据、现实约束、最小行动和改变判断的条件，并与另外两条路径比较`);
                    }}
                  >
                    <small>{`PATH 0${i + 1}`}</small>
                    <strong>{p} ↗</strong>
                    <span>{["核对前提与不可逆成本", "小规模验证与退出条件", "明确等待信号与重评节点"][i]}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className={`${styles.panel} studio-pane${tab === "guide" ? " is-active" : ""}`}>
              <div className={styles.sectionTitle}><span>三盘推演用法说明</span></div>
              <div className={styles.evidenceGrid}>
                <p>① 选一个议题（事业 / 财务 / 关系 / 迁移），分别点击八字、奇门、紫微查看原始盘面依据。</p>
                <p>② 三套系统时间基准不同，各自独立呈现，不强行对齐或折算为单一结论。</p>
                <p>③ 如需调整出生时间或起局时刻，请使用顶部「改时间」入口更新盘面。</p>
              </div>
            </section>
          </div>
        </div>

        <aside className={styles.agent} aria-label="联合解读与追问">
          {agent}
        </aside>
      </div>
    </main>
  );
}
