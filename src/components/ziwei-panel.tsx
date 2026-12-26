"use client";

import { useEffect, useState } from "react";
import { Iztrolabe } from "@/vendor/react-iztro";
import type { ProfileInput } from "@/lib/profile";
import { DEFAULT_BAZI_SETTINGS } from "@/lib/bazi/settings";
import { toTimeIndex } from "@/lib/ziwei/time-index";
import type { NormalizedZiweiChart } from "@/lib/ziwei/types";
import { ProvenanceBlock } from "./provenance-block";
import { PagedGrid } from "./studio-shell";

type ZiweiPanelProps = {
  value: ProfileInput;
  chart?: NormalizedZiweiChart | null;
};

type ZiweiTab = "board" | "insights" | "sources";

const ZIWEI_SHICHEN_LABELS = [
  "早子 00–01",
  "丑 01–03",
  "寅 03–05",
  "卯 05–07",
  "辰 07–09",
  "巳 09–11",
  "午 11–13",
  "未 13–15",
  "申 15–17",
  "酉 17–19",
  "戌 19–21",
  "亥 21–23",
  "晚子 23–24",
] as const;

const parseDateTime = (datetime: string) => {
  const match = datetime.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/,
  );

  if (!match) {
    return null;
  }

  const [, year, month, day, hour] = match;
  return {
    birthday: `${Number(year)}-${Number(month)}-${Number(day)}`,
    hour: Number(hour),
  };
};

export function ZiweiPanel({ value, chart }: ZiweiPanelProps) {
  const [now, setNow] = useState<Date | null>(null);
  const [activeTab, setActiveTab] = useState<ZiweiTab>("board");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot mount read of a client-only value
    setNow(new Date());
  }, []);

  const parsed = parseDateTime(chart?.interpretedDateTime ?? value.datetime);
  if (!parsed) {
    return (
      <div className="ziwei-panel">
        <div className="ziwei-panel__meta" role="alert">
          <div className="ziwei-meta-chip">
            <span>紫微斗数</span>
            <strong>日期时间格式无效，无法排盘</strong>
          </div>
        </div>
      </div>
    );
  }

  const { birthday, hour } = parsed;
  const lunar = value.lunar;
  const lunarBirthday =
    !chart && value.calendarMode === "lunar" && lunar
      ? `${lunar.year}-${lunar.month}-${lunar.day}`
      : birthday;
  const birthTimeIndex = toTimeIndex(hour);
  const currentTimeIndex = now ? toTimeIndex(now.getHours()) : undefined;
  const dayDivide = (value.baziSettings?.dayBoundary ?? DEFAULT_BAZI_SETTINGS.dayBoundary) === "midnight"
    ? "current"
    : "forward";

  const hasBrightnessDiff = Boolean(
    chart &&
      chart.raw.palaces.some((palace) =>
        [...palace.majorStars, ...palace.minorStars].some(
          (star) => star.mingPrintBrightness && star.mingPrintBrightness !== star.brightness,
        ),
      ),
  );

  return (
    <div className="ziwei-panel ziwei-panel--tabbed" data-ziwei-tab={activeTab}>
      <header className="studio-bar" aria-label="紫微命盘速览与视图切换">
        <div className="studio-bar__identity">
          <span className="studio-bar__pill">{value.calendarMode === "lunar" ? "农历" : "公历"}</span>
          <strong className="studio-bar__primary">{lunarBirthday}</strong>
          <span className="studio-bar__meta">{ZIWEI_SHICHEN_LABELS[birthTimeIndex] ?? `时辰 ${birthTimeIndex}`}</span>
          <span className="studio-bar__meta" aria-hidden="true">·</span>
          <span className="studio-bar__meta">
            {value.gender === "male" ? "男" : "女"}{lunar?.isLeapMonth ? " · 闰月" : ""}
          </span>
          {chart ? (
            <>
              <span className="studio-bar__meta studio-bar__meta--wide" aria-hidden="true">·</span>
              <span className="studio-bar__meta studio-bar__meta--wide">
                命主 {chart.raw.mingZhu} / 身主 {chart.raw.shenZhu}
              </span>
            </>
          ) : null}
        </div>
        <nav className="studio-tabs" role="tablist" aria-label="紫微功能切换">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "board"}
            className={activeTab === "board" ? "studio-tabs__btn is-active" : "studio-tabs__btn"}
            onClick={() => setActiveTab("board")}
          >
            <span>十二宫命盘</span>
          </button>
          {chart ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "insights"}
              className={activeTab === "insights" ? "studio-tabs__btn is-active" : "studio-tabs__btn"}
              onClick={() => setActiveTab("insights")}
            >
              <span>结构识别</span>
              <small>{chart.raw.patterns.length}</small>
            </button>
          ) : null}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "sources"}
            className={activeTab === "sources" ? "studio-tabs__btn is-active" : "studio-tabs__btn"}
            onClick={() => setActiveTab("sources")}
          >
            <span>出处</span>
          </button>
        </nav>
      </header>

      <div className="studio-stage">
        <div className={activeTab === "board" ? "studio-pane is-active" : "studio-pane"} data-pane="board">
          <div className="ziwei-panel__canvas">
            <Iztrolabe
              key={dayDivide}
              options={{ dayDivide }}
              birthday={lunarBirthday}
              birthdayType={chart ? "solar" : value.calendarMode}
              birthTime={birthTimeIndex}
              centerPalaceAlign
              fixLeap
              gender={value.gender}
              horoscopeDate={now ?? undefined}
              horoscopeHour={currentTimeIndex}
              isLeapMonth={!chart && lunar?.isLeapMonth}
              lang="zh-CN"
              width="100%"
            />
          </div>
        </div>

        <div className={activeTab === "insights" ? "studio-pane is-active" : "studio-pane"} data-pane="insights">
          {hasBrightnessDiff && chart ? (
            <aside className="divination-panel__note" aria-label="亮度版本对照">
              <span>版本对照</span>《紫微斗数全书》明刊图表与现用表不同：
              {chart.raw.palaces
                .flatMap((palace) =>
                  [...palace.majorStars, ...palace.minorStars]
                    .filter((star) => star.mingPrintBrightness && star.mingPrintBrightness !== star.brightness)
                    .map(
                      (star) =>
                        `${star.name}${palace.earthlyBranch}宫：现表${star.brightness ?? "未提供"}，明刊${star.mingPrintBrightness}`,
                    ),
                )
                .join("；")}
              。仅对已核星曜和宫位比较；明刊图表与正文及其他刊本可能不同。
            </aside>
          ) : null}

          {chart ? (
            <section className="ziwei-insights" aria-labelledby="ziwei-insights-title">
              <header className="ziwei-insights__header">
                <div>
                  <h2 id="ziwei-insights-title">命盘结构识别</h2>
                </div>
                <span>{chart.raw.patterns.length} 项结构</span>
              </header>
              <div className="ziwei-insights__facts">
                <article><span>命宫三方四正</span><strong>{chart.raw.sanFangSiZheng.join(" · ") || "资料不足"}</strong></article>
                <article><span>命主 / 身主</span><strong>{chart.raw.mingZhu} / {chart.raw.shenZhu}</strong></article>
              </div>
              {chart.raw.patterns.length ? (
                <PagedGrid
                  items={chart.raw.patterns}
                  pageSize={2}
                  className="ziwei-insights__patterns"
                  label="紫微结构识别分页"
                  renderItem={(item) => (
                    <article className="ziwei-insight" key={item.id}>
                      <div className="ziwei-insight__title"><h3>{item.name}</h3><span data-level={item.level}>{item.level}</span></div>
                      <p>{item.summary}</p>
                      <div className="ziwei-insight__evidence">{item.evidence.map((evidence) => <span key={evidence}>{evidence}</span>)}</div>
                      <small>来源：{item.source ?? "未标注"}</small>
                    </article>
                  )}
                />
              ) : <p className="ziwei-insights__empty">当前规则未识别到已实现的格局；这不代表命盘不存在其他传统结构。</p>}
              {chart.raw.emptyPalaces.length ? (
                <details className="ziwei-insights__empty-palaces">
                  <summary>空宫与对宫借星 <span>{chart.raw.emptyPalaces.length}</span></summary>
                  <ul>{chart.raw.emptyPalaces.map((item) => <li key={item.palace}><strong>{item.palace}</strong><span>对宫 {item.oppositePalace}</span><span>借星 {item.borrowedStars.join("、") || "无主星"}</span></li>)}</ul>
                </details>
              ) : null}
              <footer>结构识别根据盘面星曜与宫位关系生成，供核对与研究，不构成确定事件判断。</footer>
            </section>
          ) : null}
        </div>

        <div className={activeTab === "sources" ? "studio-pane is-active" : "studio-pane"} data-pane="sources">
          <ProvenanceBlock system="ziwei" />
        </div>
      </div>
    </div>
  );
}
