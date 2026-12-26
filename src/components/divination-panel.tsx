"use client";

import { useState, type CSSProperties } from "react";
import type { AstroChart } from "@/lib/astro/types";
import { buildHumanDesignChartFromDatetime } from "@/lib/human-design/chart";
import { buildHumanDesignComposite, type HumanDesignComposite } from "@/lib/human-design/composite";
import type { HumanDesignChart } from "@/lib/human-design/types";
import { buildHumanDesignTransit, type HumanDesignTransit } from "@/lib/human-design/transit";
import type { TarotReading, TarotSpreadId } from "@/lib/tarot/types";
import { AstroWheel } from "./astro-wheel";
import { HumanDesignBodygraph } from "./human-design-bodygraph";
import { InputNotice } from "./input-notice";
import { ProvenanceBlock } from "./provenance-block";
import { PagedGrid, StudioShell } from "./studio-shell";

type Props =
  | { kind: "astro"; value: AstroChart; onCopyJson?: () => void; jsonCopied?: boolean; onRequestLocation?: () => void; onCopyInviteLink?: () => void; inviteCopied?: boolean; inviteBanner?: string | null; onDismissInviteBanner?: () => void }
  | { kind: "human-design"; value: HumanDesignChart; onCopyJson?: () => void; jsonCopied?: boolean; onCopyInviteLink?: () => void; inviteCopied?: boolean; inviteBanner?: string | null; onDismissInviteBanner?: () => void; initialTab?: "graph" | "activations" | "overlay" }
  | { kind: "tarot"; value: TarotReading; onRedraw?: () => void; onCopyJson?: () => void; jsonCopied?: boolean; onSpreadChange?: (spreadId: TarotSpreadId) => void };

const astroStats = [["太阳", "sun"], ["月亮", "moon"], ["上升", "ascendant"]] as const;
const displayPoint = (point: AstroChart["sun"]) => (point.degree === null ? "待补资料" : point.sign + " " + point.degree + "°");
const planetLabels: Record<string, string> = { sun: "太阳", earth: "地球", moon: "月亮", north_node: "北交点", south_node: "南交点", mercury: "水星", venus: "金星", mars: "火星", jupiter: "木星", saturn: "土星", uranus: "天王星", neptune: "海王星", pluto: "冥王星" };

export function DivinationPanel(props: Props) {
  const { kind, value } = props;
  const [astroTab, setAstroTab] = useState<"wheel" | "planets" | "aspects">("wheel");
  const [hdTab, setHdTab] = useState<"graph" | "activations" | "overlay">(
    kind === "human-design" ? (props.initialTab ?? "graph") : "graph",
  );
  const [transit, setTransit] = useState<HumanDesignTransit | null>(null);
  const [partnerDatetime, setPartnerDatetime] = useState("");
  const [partnerChart, setPartnerChart] = useState<HumanDesignChart | null>(null);
  const [composite, setComposite] = useState<HumanDesignComposite | null>(null);
  const [compositeError, setCompositeError] = useState<string | null>(null);

  if (kind === "astro") {
    return (
      <section className="divination-panel divination-panel--astro divination-panel--tabbed" aria-label="星盘">
        <header className="studio-bar" aria-label="本命星盘视图切换">
          <div className="studio-bar__identity">
            <strong className="studio-bar__primary">本命星盘</strong>
            <span className="studio-bar__meta">☉ {displayPoint(value.sun)}</span>
            <span className="studio-bar__meta" aria-hidden="true">·</span>
            <span className="studio-bar__meta">☽ {displayPoint(value.moon)}</span>
          </div>
          <div className="studio-bar__right">
            <nav className="studio-tabs" role="tablist" aria-label="星盘功能切换">
              <button type="button" role="tab" aria-selected={astroTab === "wheel"} className={astroTab === "wheel" ? "studio-tabs__btn is-active" : "studio-tabs__btn"} onClick={() => setAstroTab("wheel")}>星盘图</button>
              <button type="button" role="tab" aria-selected={astroTab === "planets"} className={astroTab === "planets" ? "studio-tabs__btn is-active" : "studio-tabs__btn"} onClick={() => setAstroTab("planets")}>行星落点</button>
              <button type="button" role="tab" aria-selected={astroTab === "aspects"} className={astroTab === "aspects" ? "studio-tabs__btn is-active" : "studio-tabs__btn"} onClick={() => setAstroTab("aspects")}>四轴与相位</button>
            </nav>
            {props.onCopyInviteLink ? (
              <button
                type="button"
                className="studio-bar__action"
                onClick={props.onCopyInviteLink}
                title="生成 1 对 1 本命星盘私密分享链接"
              >
                {props.inviteCopied ? "已复制链接 ✓" : "邀 TA 看盘 🔗"}
              </button>
            ) : null}
            {props.onCopyJson ? (
              <button type="button" className="studio-bar__action" onClick={props.onCopyJson}>
                JSON {props.jsonCopied ? "✓" : "⧉"}
              </button>
            ) : null}
          </div>
        </header>

        <div className="studio-stage">
          {props.inviteBanner ? (
            <div className="bazi-invite-banner" role="status">
              <strong>✦ 好友星盘邀请已载入</strong>
              <span>{props.inviteBanner}</span>
              {props.onDismissInviteBanner ? (
                <button
                  type="button"
                  className="bazi-invite-banner__close"
                  aria-label="关闭邀请提示"
                  onClick={props.onDismissInviteBanner}
                >
                  ×
                </button>
              ) : null}
            </div>
          ) : null}
          <div className={astroTab === "wheel" ? "studio-pane is-active" : "studio-pane"} data-pane="wheel">
            {!value.complete ? (
              <InputNotice
                title="还差出生地：上升与十二宫暂无法计算"
                detail="行星与相位不受出生地影响；补上城市或经纬度后立即生成四轴与宫位。"
                onAction={props.onRequestLocation}
              />
            ) : null}
            <AstroWheel chart={value} showLots={false} />
          </div>

          <div className={astroTab === "planets" ? "studio-pane is-active" : "studio-pane"} data-pane="planets">
            <div className="divination-panel__stat-grid">
              {astroStats.map(([label, key], index) => {
                const point = value[key];
                return (
                  <div className="divination-stat" key={key} style={{ "--item-index": index } as CSSProperties}>
                    <small>{label}</small>
                    <strong>{displayPoint(point)}</strong>
                    <em>{point.house === null ? "未计算宫位" : "第" + point.house + "宫"}</em>
                  </div>
                );
              })}
            </div>
            <div className="divination-section-heading"><span>行星落点</span><small>{value.points.length || 0} 颗 · 回归黄道</small></div>
            <PagedGrid
              items={value.points}
              pageSize={6}
              className="astro-table"
              label="行星落点分页"
              empty={<div className="empty-state"><b>缺少出生地</b><span>补充城市或经纬度后计算上升点与宫位。</span></div>}
              renderItem={(point, index) => (
                <div className="astro-row" key={point.name} style={{ "--item-index": index } as CSSProperties}>
                  <span className="astro-row__marker" />
                  <b>{point.name}</b>
                  <span>{point.sign}</span>
                  <strong>{point.degree === null ? "—" : point.degree + "°"}</strong>
                  <small>{point.house === null ? "—" : "H" + point.house}</small>
                </div>
              )}
            />
          </div>

          <div className={astroTab === "aspects" ? "studio-pane is-active" : "studio-pane"} data-pane="aspects">
            <div className="astro-detail-grid">
              <div>
                <div className="divination-section-heading"><span>四轴</span><small>ASC / MC / DSC / IC</small></div>
                {Object.values(value.angles).map((point) => (
                  <div className="detail-line" key={point.name}><b>{point.name}</b><span>{displayPoint(point)}</span></div>
                ))}
                {value.lots.length ? (
                  <>
                    <div className="divination-section-heading"><span>阿拉伯点</span><small>{value.lots.length} 项 · {value.lots[0].sect}盘</small></div>
                    <div className="astro-table astro-table--lots">{value.lots.map((lot, index) => <div className="astro-row" key={lot.key} style={{ "--item-index": index } as CSSProperties}><span className="astro-row__marker" /><b>{lot.name}</b><span>{lot.sign}</span><strong>{lot.degree}°</strong><small>{lot.house === null ? "—" : "H" + lot.house}</small></div>)}</div>
                  </>
                ) : null}
              </div>
              <div>
                <div className="divination-section-heading"><span>相位</span><small>{value.aspects.length} 条</small></div>
                <PagedGrid
                  items={value.aspects.slice(0, 12)}
                  pageSize={6}
                  className="astro-aspects-list"
                  label="相位分页"
                  empty={<div className="detail-line"><span>暂无相位</span></div>}
                  renderItem={(aspect) => (
                    <div className="detail-line" key={aspect.body1 + aspect.body2 + aspect.type}><b>{aspect.symbol} {aspect.body1} / {aspect.body2}</b><span>{aspect.strength}%</span></div>
                  )}
                />
              </div>
            </div>
            {value.lots.length ? <p className="divination-panel__note"><span>公式</span>{value.lots.map((lot) => `${lot.name} = ${lot.formula}`).join("；")}</p> : null}
            <p className="divination-panel__note">{value.disclaimer}</p>
            <ProvenanceBlock system={kind} />
          </div>
        </div>
      </section>
    );
  }

  if (kind === "human-design") {
    const hdVariableLine = value.variables
      ? ([["消化", value.variables.digestion], ["环境", value.variables.environment], ["视角", value.variables.perspective], ["动机", value.variables.motivation]] as const)
          .map(([label, item]) => `${label} ${item.color}/${item.tone}/${item.base}`).join(" · ")
      : null;

    return (
      <section className="divination-panel divination-panel--human divination-panel--tabbed" aria-label="人类图">
        <header className="studio-bar" aria-label="人类图视图切换">
          <div className="studio-bar__identity">
            <strong className="studio-bar__primary">人类图</strong>
            <span className="studio-bar__pill">{value.type ?? "待推导"}</span>
            <span className="studio-bar__meta">{value.authority ?? "—"} · {value.profile ?? "—"}</span>
          </div>
          <div className="studio-bar__right">
            <nav className="studio-tabs" role="tablist" aria-label="人类图功能切换">
              <button type="button" role="tab" aria-selected={hdTab === "graph"} className={hdTab === "graph" ? "studio-tabs__btn is-active" : "studio-tabs__btn"} onClick={() => setHdTab("graph")}>能量图</button>
              <button type="button" role="tab" aria-selected={hdTab === "activations"} className={hdTab === "activations" ? "studio-tabs__btn is-active" : "studio-tabs__btn"} onClick={() => setHdTab("activations")}>通道与激活</button>
              <button type="button" role="tab" aria-selected={hdTab === "overlay"} className={hdTab === "overlay" ? "studio-tabs__btn is-active" : "studio-tabs__btn"} onClick={() => setHdTab("overlay")}>流日与合图</button>
            </nav>
            <button
              type="button"
              className="studio-bar__action studio-bar__action--gold"
              onClick={() => {
                setTransit(buildHumanDesignTransit(value, new Date()));
                setHdTab("overlay");
              }}
            >
              ↻ 叠加流日
            </button>
            {props.onCopyInviteLink ? (
              <button
                type="button"
                className="studio-bar__action"
                onClick={props.onCopyInviteLink}
                title="生成 1 对 1 人类图合图私密邀请链接"
              >
                {props.inviteCopied ? "已复制链接 ✓" : "邀 TA 合图 🔗"}
              </button>
            ) : null}
          </div>
        </header>

        <div className="studio-stage">
          {props.inviteBanner ? (
            <div className="bazi-invite-banner" role="status">
              <strong>✦ 好友人类图合图邀请已载入</strong>
              <span>{props.inviteBanner}</span>
              {props.onDismissInviteBanner ? (
                <button
                  type="button"
                  className="bazi-invite-banner__close"
                  aria-label="关闭邀请提示"
                  onClick={props.onDismissInviteBanner}
                >
                  ×
                </button>
              ) : null}
            </div>
          ) : null}
          <div className={hdTab === "graph" ? "studio-pane is-active" : "studio-pane"} data-pane="graph">
            <HumanDesignBodygraph chart={value} partner={partnerChart} />
          </div>

          <div className={hdTab === "activations" ? "studio-pane is-active" : "studio-pane"} data-pane="activations">
            <div className="hd-summary">
              <div><small>类型</small><strong>{value.type ?? "待推导"}</strong><span>{value.strategy ?? "—"}</span></div>
              <div><small>内在权威</small><strong>{value.authority ?? "—"}</strong><span>人生角色 {value.profile ?? "—"}</span></div>
              <div><small>定义</small><strong>{value.definition ?? "待推导"}</strong><span>{value.incarnationCrossType ?? "—"} · {value.channels.length} 通道</span></div>
            </div>
            <div className="divination-section-heading"><span>已定义中心与通道</span><small>{value.centers.filter((center) => center.defined).length} 中心 · {value.channels.length} 通道</small></div>
            <div className="hd-chip-row">{value.centers.filter((center) => center.defined).map((center) => <span key={center.name}>{center.name}</span>)}{value.channels.slice(0, 8).map((channel) => <span key={channel.name}>{channel.gates.join("-")}</span>)}</div>
            <div className="divination-section-heading"><span>双侧激活</span><small>{Object.keys(value.activations).length} 天体</small></div>
            <PagedGrid
              items={Object.entries(value.activations)}
              pageSize={6}
              className="hd-grid"
              label="双侧激活分页"
              empty={<div className="empty-state"><b>暂无激活数据</b><span>请检查日期与时间。</span></div>}
              renderItem={([name, activation], index) => (
                <div className="hd-cell" key={name} style={{ "--item-index": index } as CSSProperties}>
                  <b>{planetLabels[name] ?? name}</b>
                  <span className="hd-cell__side"><i />人格 {activation.personality.gate}.{activation.personality.line}</span>
                  <span className="hd-cell__side hd-cell__side--design"><i />设计 {activation.design.gate}.{activation.design.line}</span>
                </div>
              )}
            />
          </div>

          <div className={hdTab === "overlay" ? "studio-pane is-active" : "studio-pane"} data-pane="overlay">
            <p className="divination-panel__note"><span>轮回交叉</span>{value.incarnationCross ?? "待推导"}</p>
            {hdVariableLine ? <p className="divination-panel__note"><span>四变量</span>{hdVariableLine}</p> : null}
            {transit ? <p className="divination-panel__note"><span>流日 {transit.at}</span>激活门 {transit.gates.join(" / ")} · 新增通道 {transit.overlay.newChannels.map((channel) => `${channel.gates.join("-")} ${channel.name}`).join("、") || "无"} · 新增中心 {transit.overlay.newCenters.join("、") || "无"}</p> : null}
            <div className="divination-panel__composite">
              <label><span>合图对方出生时间</span><input type="datetime-local" value={partnerDatetime} onChange={(event) => { setPartnerDatetime(event.target.value); setCompositeError(null); }} aria-label="合图对方出生时间" /></label>
              <button type="button" className="divination-panel__action" disabled={!partnerDatetime} onClick={() => { try { const partner = buildHumanDesignChartFromDatetime(partnerDatetime, value.input.timeZone); setPartnerChart(partner); setComposite(buildHumanDesignComposite(value, partner)); setCompositeError(null); } catch { setPartnerChart(null); setComposite(null); setCompositeError("日期时间格式无效，请重新选择出生时间后再生成合图。"); } }}>生成合图</button>
            </div>
            {compositeError ? <p className="divination-panel__note" role="alert">{compositeError}</p> : null}
            {composite ? <p className="divination-panel__note"><span>合图</span>{composite.type} · {composite.authority} · 定义 {composite.definition} · 通道 {composite.channels.length}（新增 {composite.newChannels.map((channel) => channel.gates.join("-")).join("、") || "无"}）</p> : null}
            <p className="divination-panel__note">{value.disclaimer}</p>
            <ProvenanceBlock system={kind} />
          </div>
        </div>
      </section>
    );
  }

  return (
    <StudioShell
      className="divination-panel--tarot"
      ariaLabel="塔罗牌"
      title="塔罗牌"
      badge={value.spreadId === "decision" ? "决策三牌" : value.spreadId === "relationship" ? "关系三牌" : "当前主题"}
      onCopyJson={props.onCopyJson}
      jsonCopied={props.jsonCopied}
      actions={
        <>
          {props.onSpreadChange ? (
            <select className="studio-bar__select" aria-label="选择塔罗牌阵" value={value.spreadId} onChange={(event) => props.onSpreadChange?.(event.target.value as TarotSpreadId)}>
              <option value="three-card">当前主题</option>
              <option value="decision">决策三牌</option>
              <option value="relationship">关系三牌</option>
            </select>
          ) : null}
          {props.onRedraw ? (
            <button type="button" className="studio-bar__action studio-bar__action--gold" onClick={props.onRedraw}>
              ↻ 重新抽牌
            </button>
          ) : null}
        </>
      }
      tabs={[
        {
          id: "spread",
          label: "牌阵展开",
          content: (
            <div className="tarot-spread">
              {value.cards.map((card, index) => (
                <article className={"tarot-card " + (card.orientation === "逆位" ? "is-reversed" : "")} key={card.id} style={{ "--item-index": index } as CSSProperties}>
                  {card.orientation === "逆位" ? <span className="tarot-card__reversed-badge" aria-hidden="true">倒立</span> : null}
                  <div className="tarot-card__top"><small>{value.positions[index]}</small><em>{String(card.number).padStart(2, "0")}</em></div>
                  <div className="tarot-card__sigil" aria-hidden="true">{index === 0 ? "✦" : index === 1 ? "◈" : "✳"}</div>
                  <strong>{card.name}</strong>
                  <span data-orientation={card.orientation}>{card.orientation === "逆位" ? "倒立" : card.orientation} · 牌面核心词：{card.keyword}</span>
                  <p>{card.meaning}</p>
                  {card.sourceComparison ? <p>{card.sourceComparison}</p> : null}
                  <div className="tarot-card__footer">{card.arcana === "major" ? "大阿卡纳" : "小阿卡纳"}</div>
                </article>
              ))}
            </div>
          ),
        },
        {
          id: "sources",
          label: "说明与出处",
          content: (
            <>
              <p className="divination-panel__note">{value.disclaimer}</p>
              <ProvenanceBlock system={kind} />
            </>
          ),
        },
      ]}
    />
  );
}
