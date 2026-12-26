"use client";

import { useId, useMemo, useState } from "react";
import type { BaziCompatibility } from "@/lib/bazi/compatibility";
import {
  buildPentagonPolygonPoints,
  computePentagonPoint,
  deriveRelationshipRadar,
  type RelationshipAxisKey,
  type RelationshipAxisTone,
  type RelationshipRadar,
} from "@/lib/bazi/relationship-radar";
import type { NormalizedBaziChart } from "@/lib/bazi/types";
import { getTenGodGroup } from "@/lib/bazi/relations";
import { BAZI_RELATION_GROUPS, getBaziRelationGroup } from "@/lib/bazi/relations-analysis";
import type { Gender } from "@/lib/profile";
import { BaziPanel } from "./bazi-panel";
import { ProvenanceBlock } from "./provenance-block";
import { downloadPairShareCardPng } from "@/lib/share/share-card";
import { buildAssessmentHandoffUrl, buildShengtianHandoffUrl } from "@/lib/handoff/cross-product";
import radarStyles from "./bazi-compatibility-radar.module.css";

type Props = {
  value: BaziCompatibility | null;
  chart: NormalizedBaziChart | null;
  partnerChart: NormalizedBaziChart | null;
  datetime: string;
  gender: Gender;
  onDatetimeChange: (value: string) => void;
  onGenderChange: (value: Gender) => void;
  onPurchase: () => void;
  loading: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCopyInviteLink?: () => void;
  inviteCopied?: boolean;
  inviteBanner?: string | null;
  onDismissInviteBanner?: () => void;
};

const PILLAR_ORDER = ["year", "month", "day", "time"] as const;
const PILLAR_LABELS: Record<(typeof PILLAR_ORDER)[number], string> = {
  year: "年柱",
  month: "月柱",
  day: "日柱",
  time: "时柱",
};

const renderTenGod = (tenGod: string, key: string) =>
  tenGod ? (
    <span className="bazi-ten-god-badge" data-ten-god-group={getTenGodGroup(tenGod) ?? "未知"} key={key}>
      {tenGod}
    </span>
  ) : null;

const orderedPillars = (chart: NormalizedBaziChart) =>
  PILLAR_ORDER.map((key) => chart.raw.pillars.find((pillar) => pillar.key === key)).filter(
    (pillar): pillar is NormalizedBaziChart["raw"]["pillars"][number] => Boolean(pillar),
  );

/**
 * 上下对照: both people's four pillars share one aligned grid, so the columns
 * can be read against each other instead of side by side.
 */
function PairPillarTable({ left, right }: { left: NormalizedBaziChart; right: NormalizedBaziChart }) {
  const person = (chart: NormalizedBaziChart, label: string, accent: "yellow" | "red") => {
    const pillars = orderedPillars(chart);
    return (
      <div className={`bazi-pair-person bazi-pair-person--${accent}`}>
        <div className="bazi-pair-person__label">
          <span>{label}</span>
          <strong>{chart.raw.dayMaster} 日主</strong>
        </div>
        <div className="bazi-pair-row bazi-pair-row--ganzhi">
          <span>干支</span>
          {pillars.map((pillar) => <div key={pillar.key}><strong>{pillar.pillar}</strong></div>)}
        </div>
        <div className="bazi-pair-row">
          <span>天干十神</span>
          {pillars.map((pillar) => <div key={pillar.key}>{renderTenGod(pillar.shiShenGan, `${label}-stem-${pillar.key}`)}</div>)}
        </div>
        <div className="bazi-pair-row">
          <span>地支十神</span>
          {pillars.map((pillar) => (
            <div key={pillar.key} className="bazi-pair-gods">
              {pillar.shiShenZhi.length
                ? pillar.shiShenZhi.map((god, index) => renderTenGod(god, `${label}-branch-${pillar.key}-${index}`))
                : <em>—</em>}
            </div>
          ))}
        </div>
        <div className="bazi-pair-row">
          <span>藏干</span>
          {pillars.map((pillar) => <div key={pillar.key}><b>{pillar.hiddenStems.join("") || "—"}</b></div>)}
        </div>
        <div className="bazi-pair-row bazi-pair-row--meta">
          <span>纳音</span>
          {pillars.map((pillar) => <div key={pillar.key}>{pillar.naYin || "—"}</div>)}
        </div>
      </div>
    );
  };

  return (
    <div className="bazi-pair-table" aria-label="双方四柱上下对照">
      <div className="bazi-pair-head">
        <span>柱位</span>
        {PILLAR_ORDER.map((key) => <strong key={key}>{PILLAR_LABELS[key]}</strong>)}
      </div>
      {person(left, "第一人", "yellow")}
      {person(right, "第二人", "red")}
    </div>
  );
}

const RADAR_CENTER = { x: 160, y: 142 } as const;
const RADAR_MAX_RADIUS = 76;
const RADAR_RING_LEVELS = [0.25, 0.5, 0.75, 1] as const;
const RADAR_LABEL_ANCHORS = [
  { x: 160, y: 24, scoreY: 42, anchor: "middle" as const },
  { x: 246, y: 114, scoreY: 132, anchor: "start" as const },
  { x: 218, y: 230, scoreY: 248, anchor: "middle" as const },
  { x: 102, y: 230, scoreY: 248, anchor: "middle" as const },
  { x: 74, y: 114, scoreY: 132, anchor: "end" as const },
] as const;

const TONE_LABELS: Record<RelationshipAxisTone, string> = {
  supportive: "契合",
  neutral: "均衡",
  tense: "磨合",
};

function RelationshipSynergyRadar({ radar }: { radar: RelationshipRadar }) {
  const uid = useId().replace(/:/g, "");
  const polyGradId = `bazi-radar-fill-${uid}`;
  const [selectedAxisKey, setSelectedAxisKey] = useState<RelationshipAxisKey | null>(null);
  const [hoveredAxisKey, setHoveredAxisKey] = useState<RelationshipAxisKey | null>(null);
  const activeAxisKey = hoveredAxisKey ?? selectedAxisKey;
  const activeAxis = activeAxisKey
    ? radar.axes.find((axis) => axis.key === activeAxisKey) ?? null
    : null;
  const dataPoints = buildPentagonPolygonPoints(
    RADAR_CENTER.x,
    RADAR_CENTER.y,
    RADAR_MAX_RADIUS,
    radar.axes.map((axis) => axis.score / 100),
  );
  const outerVertices = radar.axes.map((_, idx) =>
    computePentagonPoint(RADAR_CENTER.x, RADAR_CENTER.y, RADAR_MAX_RADIUS, idx),
  );
  const ariaLabel = `五维关系协同雷达图：${radar.axes
    .map((axis) => `${axis.label} ${axis.score} 分`)
    .join("，")}`;

  const toggleAxis = (key: RelationshipAxisKey) => {
    setSelectedAxisKey((current) => (current === key ? null : key));
  };

  return (
    <div
      className={radarStyles.card}
      data-relationship-radar="root"
      aria-label="五维关系协同雷达"
    >
      <div className={radarStyles.chartCol}>
        <svg
          className={radarStyles.svg}
          viewBox="0 0 320 264"
          role="img"
          aria-label={ariaLabel}
        >
          <title>{ariaLabel}</title>
          <defs>
            <linearGradient id={polyGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(29, 92, 88, 0.30)" />
              <stop offset="55%" stopColor="rgba(46, 128, 121, 0.22)" />
              <stop offset="100%" stopColor="rgba(212, 162, 60, 0.30)" />
            </linearGradient>
          </defs>

          <circle
            className={radarStyles.dialRing}
            cx={RADAR_CENTER.x}
            cy={RADAR_CENTER.y}
            r={RADAR_MAX_RADIUS + 8}
          />

          {/* Concentric pentagons */}
          {RADAR_RING_LEVELS.map((level) => (
            <polygon
              key={level}
              className={level === 1 ? radarStyles.gridRingOuter : radarStyles.gridRing}
              points={buildPentagonPolygonPoints(
                RADAR_CENTER.x,
                RADAR_CENTER.y,
                RADAR_MAX_RADIUS,
                [level, level, level, level, level],
              )}
            />
          ))}

          {/* Radial spokes */}
          {outerVertices.map((pt, idx) => (
            <line
              key={radar.axes[idx].key}
              className={radarStyles.spoke}
              x1={RADAR_CENTER.x}
              y1={RADAR_CENTER.y}
              x2={pt.x}
              y2={pt.y}
            />
          ))}

          <text
            className={radarStyles.scaleTick}
            x={RADAR_CENTER.x + 6}
            y={RADAR_CENTER.y - RADAR_MAX_RADIUS * 0.5 + 3}
          >
            50
          </text>
          <text
            className={radarStyles.scaleTick}
            x={RADAR_CENTER.x + 6}
            y={RADAR_CENTER.y - RADAR_MAX_RADIUS + 10}
          >
            100
          </text>

          {/* Translucent jade-gold synergy polygon */}
          <polygon
            className={radarStyles.dataPolygon}
            data-radar-polygon="true"
            points={dataPoints}
            fill={`url(#${polyGradId})`}
          />
          <circle
            className={radarStyles.originDot}
            cx={RADAR_CENTER.x}
            cy={RADAR_CENTER.y}
            r={2.2}
            aria-hidden="true"
          />

          {/* Vertex dots + crisp Chinese labels & tabular scores */}
          {radar.axes.map((axis, idx) => {
            const dot = computePentagonPoint(
              RADAR_CENTER.x,
              RADAR_CENTER.y,
              RADAR_MAX_RADIUS * (axis.score / 100),
              idx,
            );
            const anchor = RADAR_LABEL_ANCHORS[idx];
            const haloTone =
              axis.tone === "supportive"
                ? radarStyles.vertexHaloSupportive
                : axis.tone === "tense"
                  ? radarStyles.vertexHaloTense
                  : radarStyles.vertexHaloNeutral;
            const coreTone =
              axis.tone === "supportive"
                ? radarStyles.vertexCoreSupportive
                : axis.tone === "tense"
                  ? radarStyles.vertexCoreTense
                  : radarStyles.vertexCoreNeutral;
            const scoreTone =
              axis.tone === "supportive"
                ? radarStyles.axisScoreSupportive
                : axis.tone === "tense"
                  ? radarStyles.axisScoreTense
                  : radarStyles.axisScoreNeutral;

            const isActive = activeAxisKey === axis.key;
            return (
              <g
                key={axis.key}
                data-radar-vertex={axis.key}
                data-active={isActive ? "true" : "false"}
                className={`${radarStyles.vertexGroup}${isActive ? ` ${radarStyles.vertexGroupActive}` : ""}`}
                tabIndex={0}
                role="button"
                aria-pressed={selectedAxisKey === axis.key}
                aria-label={`${axis.label} ${axis.score} 分（${TONE_LABELS[axis.tone]}）：${axis.insight}`}
                onMouseEnter={() => setHoveredAxisKey(axis.key)}
                onMouseLeave={() => setHoveredAxisKey((cur) => (cur === axis.key ? null : cur))}
                onFocus={() => setHoveredAxisKey(axis.key)}
                onBlur={() => setHoveredAxisKey((cur) => (cur === axis.key ? null : cur))}
                onClick={() => toggleAxis(axis.key)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    toggleAxis(axis.key);
                  }
                }}
              >
                {isActive ? (
                  <circle
                    className={radarStyles.vertexFocusRing}
                    cx={dot.x}
                    cy={dot.y}
                    r={10}
                  />
                ) : null}
                <circle
                  className={`${radarStyles.vertexHalo} ${haloTone}`}
                  cx={dot.x}
                  cy={dot.y}
                  r={isActive ? 6.5 : 5}
                />
                <circle
                  className={coreTone}
                  cx={dot.x}
                  cy={dot.y}
                  r={isActive ? 3.5 : 2.8}
                />
                <text
                  className={radarStyles.axisLabel}
                  x={anchor.x}
                  y={anchor.y}
                  textAnchor={anchor.anchor}
                >
                  {axis.label}
                </text>
                <text
                  className={`${radarStyles.axisScore} ${scoreTone}`}
                  x={anchor.x}
                  y={anchor.scoreY}
                  textAnchor={anchor.anchor}
                >
                  {axis.score}
                </text>
              </g>
            );
          })}
        </svg>

        <div className={radarStyles.chartCaption} aria-hidden="true">
          <span className={radarStyles.legendDot}>
            <i className={`${radarStyles.legendSwatch} ${radarStyles.swatchSupportive}`} />
            契合 ≥68
          </span>
          <span className={radarStyles.legendDot}>
            <i className={`${radarStyles.legendSwatch} ${radarStyles.swatchNeutral}`} />
            均衡 49–67
          </span>
          <span className={radarStyles.legendDot}>
            <i className={`${radarStyles.legendSwatch} ${radarStyles.swatchTense}`} />
            磨合 ≤48
          </span>
        </div>
      </div>

      <div className={radarStyles.detailCol}>
        <div className={radarStyles.header}>
          <div className={radarStyles.titleGroup}>
            <h3 className={radarStyles.title}>五维关系协同雷达</h3>
          </div>
          <span className={radarStyles.pairBadge}>
            {radar.dayMasterPair.leftStem}
            {radar.dayMasterPair.leftElement ?? ""} × {radar.dayMasterPair.rightStem}
            {radar.dayMasterPair.rightElement ?? ""} · {radar.dayMasterPair.relationLabel}
          </span>
        </div>

        <p className={radarStyles.summary}>
          {activeAxis
            ? `已聚焦「${activeAxis.label}」（${activeAxis.score} 分 · ${TONE_LABELS[activeAxis.tone]}）：${activeAxis.insight}`
            : radar.summary}
        </p>

        <ul className={radarStyles.axisList}>
          {radar.axes.map((axis) => {
            const isActive = activeAxisKey === axis.key;
            const toneTagClass =
              axis.tone === "supportive"
                ? radarStyles.toneSupportive
                : axis.tone === "tense"
                  ? radarStyles.toneTense
                  : radarStyles.toneNeutral;
            const fillClass =
              axis.tone === "supportive"
                ? radarStyles.axisFillSupportive
                : axis.tone === "tense"
                  ? radarStyles.axisFillTense
                  : radarStyles.axisFillNeutral;
            return (
              <li
                key={axis.key}
                className={`${radarStyles.axisRow}${isActive ? ` ${radarStyles.axisRowActive}` : ""}`}
                data-radar-axis={axis.key}
                data-tone={axis.tone}
                data-active={isActive ? "true" : "false"}
                role="button"
                tabIndex={0}
                aria-pressed={selectedAxisKey === axis.key}
                onMouseEnter={() => setHoveredAxisKey(axis.key)}
                onMouseLeave={() => setHoveredAxisKey((cur) => (cur === axis.key ? null : cur))}
                onFocus={() => setHoveredAxisKey(axis.key)}
                onBlur={() => setHoveredAxisKey((cur) => (cur === axis.key ? null : cur))}
                onClick={() => toggleAxis(axis.key)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    toggleAxis(axis.key);
                  }
                }}
              >
                <div className={radarStyles.axisRowTop}>
                  <span className={radarStyles.axisName}>{axis.label}</span>
                  <span className={`${radarStyles.toneTag} ${toneTagClass}`}>
                    {TONE_LABELS[axis.tone]}
                  </span>
                  <div className={radarStyles.axisTrack} aria-hidden="true">
                    <span
                      className={`${radarStyles.axisFill} ${fillClass}`}
                      style={{ width: `${axis.score > 0 ? Math.max(axis.score, 3) : 0}%` }}
                    />
                  </div>
                  <span className={radarStyles.axisValue}>{axis.score}</span>
                </div>
                <p className={radarStyles.axisInsight}>{axis.insight}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export function BaziCompatibilityPanel({
  value,
  chart,
  partnerChart,
  datetime,
  gender,
  onDatetimeChange,
  onGenderChange,
  onPurchase,
  loading,
  open,
  onOpenChange,
  onCopyInviteLink,
  inviteCopied,
  inviteBanner,
  onDismissInviteBanner,
}: Props) {
  const [pairTab, setPairTab] = useState<"compare" | "relations" | "reading" | "charts">("compare");
  const [pairCardStatus, setPairCardStatus] = useState<string>("");
  const [pairCardBusy, setPairCardBusy] = useState(false);
  const hasResult = Boolean(value && chart && partnerChart);
  const relationshipRadar = useMemo(
    () => (value && chart && partnerChart ? deriveRelationshipRadar(value, chart, partnerChart) : null),
    [value, chart, partnerChart],
  );
  const handleDownloadPairCard = async () => {
    if (!value || !chart || !partnerChart || pairCardBusy) return;
    setPairCardBusy(true);
    setPairCardStatus("正在生成 3:4 双人合盘卡…");
    try {
      const ok = await downloadPairShareCardPng({
        score: value.score,
        headline: value.headline,
        leftPillars: orderedPillars(chart).map((p) => p.pillar),
        rightPillars: orderedPillars(partnerChart).map((p) => p.pillar),
        leftDayMaster: chart.raw.dayMaster,
        rightDayMaster: partnerChart.raw.dayMaster,
        highlights: value.evidence.length ? value.evidence : value.suggestions,
      });
      setPairCardStatus(ok ? "已保存 3:4 双人合盘卡 (PNG)" : "当前环境不支持导出图片");
    } catch {
      setPairCardStatus("导出失败，请稍后重试");
    } finally {
      setPairCardBusy(false);
    }
  };
  const relationGroups = (value?.relations ?? [])
    ? BAZI_RELATION_GROUPS
        .map((group) => ({
          group,
          items: (value?.relations ?? []).filter((relation) => getBaziRelationGroup(relation.type) === group),
        }))
        .filter((bucket) => bucket.items.length > 0)
    : [];

  return (
    <details className="bazi-compatibility-disclosure" open={open} onToggle={(event) => onOpenChange?.(event.currentTarget.open)}>
      <summary>
        <span className="bazi-compatibility-disclosure__mark">02</span>
        <strong>八字双人合盘</strong>
        <span className="bazi-compatibility-disclosure__hint">比较两人的日主、夫妻宫与五行互动</span>
        <span className="bazi-compatibility-disclosure__toggle" aria-hidden="true">+</span>
      </summary>

      <section className="bazi-compatibility-panel" aria-label="八字双人合盘">
        <header className="bazi-compatibility-hero">
          <div className="bazi-compatibility-hero__copy"><span className="bazi-compatibility-kicker">RELATION LAB / 八字关系实验室</span><h2>把两张盘，读成一段关系</h2><p>先看结构，再看分数。合盘只提供可复盘的互动线索，不替你决定关系。</p></div>
          <div className="bazi-compatibility-hero__actions">
            {onCopyInviteLink ? (
              <button
                className="bazi-invite-btn"
                type="button"
                onClick={onCopyInviteLink}
                title="生成 1 对 1 私密邀请链接，发给好友填生日即出合盘"
              >
                {inviteCopied ? "已复制邀请链接 ✓" : "邀 TA 合盘"}
              </button>
            ) : null}
            {hasResult ? (
              <button
                className="bazi-invite-btn"
                type="button"
                disabled={pairCardBusy}
                onClick={() => void handleDownloadPairCard()}
                title="保存 3:4 高清双柱对照卡片 (PNG)"
              >
                {pairCardBusy ? "生成中…" : "双人合盘卡 (PNG)"}
              </button>
            ) : null}
            <button className="bazi-compatibility-cta" type="button" onClick={onPurchase} disabled={loading || !hasResult}><span>{loading ? "正在处理" : "解锁 Agent 深度分析"}</span><small>{loading ? "请稍候" : !hasResult ? "请先填写第二人出生时间" : "双盘深度解读 · 扣平台额度"}</small></button>
          </div>
        </header>

        {pairCardStatus ? (
          <p className="bazi-invite-banner" role="status">
            <span>{pairCardStatus}</span>
          </p>
        ) : null}

        {inviteBanner ? (
          <div className="bazi-invite-banner" role="status">
            <strong>✦ 好友合盘邀请已载入</strong>
            <span>{inviteBanner}</span>
            {onDismissInviteBanner ? (
              <button
                type="button"
                className="bazi-invite-banner__close"
                aria-label="关闭合盘邀请提示"
                onClick={onDismissInviteBanner}
              >
                ×
              </button>
            ) : null}
          </div>
        ) : null}

        <section className="bazi-compatibility-editor" aria-label="第二人资料">
          <div className="bazi-compatibility-editor__title"><span className="bazi-compatibility-section-number">01</span><div><strong>补充第二人资料</strong><small>时辰越准，盘面对照越清晰</small></div></div>
          <div className="bazi-compatibility-editor__fields"><label><span>出生日期与时间</span><input type="datetime-local" value={datetime} onChange={(event) => onDatetimeChange(event.target.value)} /></label><label><span>性别</span><select value={gender} onChange={(event) => onGenderChange(event.target.value as Gender)}><option value="male">男</option><option value="female">女</option></select></label></div>
        </section>

        {!hasResult ? (
          <div className="bazi-compatibility-empty"><span className="bazi-compatibility-empty__glyph">✦</span><div><strong>等待第二张盘面</strong><p>填写出生日期与时间后，系统会生成免费规则版合盘。</p></div></div>
        ) : (
          <>
            <div className="studio-subbar" role="tablist" aria-label="合盘视图切换">
              <button type="button" role="tab" aria-selected={pairTab === "compare"} className={pairTab === "compare" ? "is-active" : ""} onClick={() => setPairTab("compare")}>上下对照</button>
              <button type="button" role="tab" aria-selected={pairTab === "relations"} className={pairTab === "relations" ? "is-active" : ""} onClick={() => setPairTab("relations")}>关系信号</button>
              <button type="button" role="tab" aria-selected={pairTab === "reading"} className={pairTab === "reading" ? "is-active" : ""} onClick={() => setPairTab("reading")}>依据与建议</button>
              <button type="button" role="tab" aria-selected={pairTab === "charts"} className={pairTab === "charts" ? "is-active" : ""} onClick={() => setPairTab("charts")}>双方完整盘面</button>
            </div>

            <section className={`bazi-compatibility-overview studio-pane${pairTab === "compare" ? " is-active" : ""}`} aria-label="关系总览">
              <div className="bazi-compatibility-score">
                <span className="bazi-compatibility-score__label">结构评分</span>
                <strong>{value?.score ?? 0}</strong>
                <span className="bazi-compatibility-score__unit">/ 100</span>
                <p>{value?.headline}</p>
                <i aria-hidden="true"><b style={{ width: `${value?.score ?? 0}%` }} /></i>
                <div className="bazi-compatibility-trinity-links" aria-label="关系延伸工具">
                  <a
                    className="bazi-compatibility-trinity-link"
                    href={buildAssessmentHandoffUrl({
                      mode: "bazi-pair",
                      focus: "relationship",
                      assessmentId: "attachment-style",
                      topic: `双人合盘 ${value?.score ?? 0} 分（${chart!.raw.dayMaster} × ${partnerChart!.raw.dayMaster}）`,
                      summary: value?.headline,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    测亲密依恋风格 ↗
                  </a>
                  <span className="bazi-compatibility-trinity-divider" aria-hidden="true">·</span>
                  <a
                    className="bazi-compatibility-trinity-link"
                    href={buildShengtianHandoffUrl({
                      mode: "bazi-pair",
                      topic: `关系互动抉择（合盘参考 ${value?.score ?? 0} 分）`,
                      chart: `第一人 ${chart!.raw.dayMaster}日主 × 第二人 ${partnerChart!.raw.dayMaster}日主 · ${value?.headline ?? ""}`,
                      seed: `我正在梳理一段重要关系的互动模式与未来取舍（八字合盘线索：${value?.headline ?? ""}）。请帮我从现实沟通成本、核心边界与长期匹配度推演不同选择的时间线。`,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    带入胜天半子推演 →
                  </a>
                </div>
              </div>
              {relationshipRadar ? <RelationshipSynergyRadar radar={relationshipRadar} /> : null}
              <PairPillarTable left={chart!} right={partnerChart!} />
            </section>

            <section className={`bazi-compatibility-relations studio-pane${pairTab === "relations" ? " is-active" : ""}`} aria-label="关系信号">
              {relationGroups.length ? <div className="bazi-relation-groups">{relationGroups.map((bucket) => <details className="bazi-relation-group" key={bucket.group} open><summary><strong>{bucket.group}</strong><span>{bucket.items.length}</span></summary><ul className="bazi-relation-list">{bucket.items.map((relation, index) => <li className={`bazi-relation-row is-${relation.tone}`} key={`${relation.type}-${relation.left}-${relation.right}-${index}`}><b className="bazi-relation-row__symbols">{relation.type}</b><span className="bazi-relation-row__pair">{relation.left} × {relation.right}</span><small className="bazi-relation-row__detail">{relation.detail}</small></li>)}</ul></details>)}</div> : <div className="bazi-compatibility-relations__none">四柱之间暂未发现已登记的六合、冲克、刑害破关系，先从现实互动观察。</div>}
            </section>

            <section className={`bazi-compatibility-reading studio-pane${pairTab === "reading" ? " is-active" : ""}`} aria-label="合盘解读">
              <div className="bazi-compatibility-reading__column"><div className="bazi-compatibility-section-heading"><div><div><strong>盘面依据</strong><small>为什么会得到这个判断</small></div></div></div>{value?.evidence.length ? <ol>{value.evidence.map((item) => <li key={item}>{item}</li>)}</ol> : <p>当前四柱互动较平和，暂未触发额外强信号，请结合上下对照与五维雷达综合观察。</p>}</div>
              <div className="bazi-compatibility-reading__column bazi-compatibility-reading__column--advice"><div className="bazi-compatibility-section-heading"><div><div><strong>现实建议</strong><small>把线索变成可执行的动作</small></div></div></div>{value?.suggestions.length ? <ol>{value.suggestions.map((item) => <li key={item}>{item}</li>)}</ol> : <p>建议从日常沟通节奏、分工边界与共同小目标开始观察双方配合度。</p>}</div>
              <small className="bazi-compatibility-disclaimer">{value?.disclaimer}</small>
            </section>

            <section className={`bazi-compatibility-charts studio-pane${pairTab === "charts" ? " is-active" : ""}`} aria-label="双方完整八字盘">
              <div className="bazi-compatibility-charts__stack">
                <details className="bazi-compatibility-chart"><summary><span>第一人 · {chart!.raw.dayMaster} 日主</span><b>展开盘面 +</b></summary><BaziPanel chart={chart!} /></details>
                <details className="bazi-compatibility-chart"><summary><span>第二人 · {partnerChart!.raw.dayMaster} 日主</span><b>展开盘面 +</b></summary><BaziPanel chart={partnerChart!} /></details>
              </div>
              <ProvenanceBlock system="bazi" />
            </section>
          </>
        )}
      </section>
    </details>
  );
}
