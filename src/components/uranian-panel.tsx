"use client";

import { dialPosition, formatDial } from "@/lib/uranian/dial";
import type { UranianChart } from "@/lib/uranian/chart";
import { ProvenanceBlock } from "./provenance-block";
import { PagedGrid, StudioShell } from "./studio-shell";

const MODULI = [90, 45, 22.5] as const;
const SIZE = 380;
const CENTER = SIZE / 2;
const RIM = 150;
const LABEL_R = 172;
const DEG = Math.PI / 180;

export function UranianPanel({
  chart,
  onModulusChange,
  onOrbChange,
  onCopyJson,
  jsonCopied,
}: {
  chart: UranianChart;
  onModulusChange?: (modulus: number) => void;
  onOrbChange?: (orb: number) => void;
  onCopyJson?: () => void;
  jsonCopied?: boolean;
}) {
  const { modulus, orb } = chart.settings;
  const angleFor = (position: number) => (position / modulus) * 360 - 90;
  const pointOn = (position: number, radius: number) => {
    const a = angleFor(position) * DEG;
    return { x: CENTER + radius * Math.cos(a), y: CENTER + radius * Math.sin(a), a: angleFor(position) };
  };
  const ticks = Array.from({ length: 18 }, (_, index) => (modulus / 18) * index);

  return (
    <StudioShell
      className="divination-panel--uranian"
      ariaLabel="汉堡学派"
      title={`汉堡学派 · ${modulus}° 盘`}
      badge={`${chart.bodies.length} 天体`}
      meta={`±${orb}° · ${chart.input.hasPlace ? "含升降轴" : "无出生地"}`}
      onCopyJson={onCopyJson}
      jsonCopied={jsonCopied}
      controls={
        <div className="uranian-controls">
          <div className="rune-selector" role="group" aria-label="选择盘面">
            {MODULI.map((value) => (
              <button key={value} type="button" className={value === modulus ? "is-active" : undefined} aria-pressed={value === modulus} onClick={() => onModulusChange?.(value)}>
                {value}° 盘
              </button>
            ))}
          </div>
          <label className="uranian-orb">
            容许度
            <input
              type="number"
              min={0.25}
              max={3}
              step={0.25}
              value={orb}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (Number.isFinite(next) && next > 0 && next <= 3) onOrbChange?.(next);
              }}
            />
            <em>度</em>
          </label>
        </div>
      }
      tabs={[
        {
          id: "dial",
          label: "圆盘与八虚星",
          content: (
            <div className="uranian-layout">
              <div className="uranian-stage">
                <svg className="uranian-dial" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`${modulus}度盘`}>
                  <circle className="uranian-dial__rim" cx={CENTER} cy={CENTER} r={RIM} />
                  <circle className="uranian-dial__inner" cx={CENTER} cy={CENTER} r={RIM - 26} />
                  {ticks.map((tick) => {
                    const outer = pointOn(tick, RIM);
                    const inner = pointOn(tick, RIM - 8);
                    const major = Math.abs(tick / (modulus / 6) - Math.round(tick / (modulus / 6))) < 1e-6;
                    const label = pointOn(tick, RIM + 10);
                    return (
                      <g key={`tick-${tick}`}>
                        <line className={`uranian-dial__tick${major ? " is-major" : ""}`} x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} />
                        {major ? (
                          <text className="uranian-dial__ticklabel" x={label.x} y={label.y} transform={`rotate(${label.a} ${label.x} ${label.y})`} textAnchor="middle" dominantBaseline="middle">
                            {tick}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                  {chart.bodies.map((body, index) => {
                    const position = dialPosition(body.longitude, modulus);
                    const marker = pointOn(position, RIM - 13 - (index % 3) * 8);
                    const label = pointOn(position, LABEL_R);
                    return (
                      <g key={body.id} className={`uranian-marker uranian-marker--${body.kind}`}>
                        <line className="uranian-marker__stem" x1={marker.x} y1={marker.y} x2={label.x} y2={label.y} />
                        <circle className="uranian-marker__dot" cx={marker.x} cy={marker.y} r={3.5} />
                        <text className="uranian-marker__label" x={label.x} y={label.y} transform={`rotate(${label.a} ${label.x} ${label.y})`} textAnchor="middle" dominantBaseline="middle">
                          {body.glyph}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="uranian-side">
                <div className="divination-section-heading"><span>八虚星 · TRANSNEPTUNIAN</span><small>Witte 4 · Sieggrün 4</small></div>
                <div className="uranian-table">
                  {chart.tnps.map((row) => (
                    <div className="uranian-row" key={row.id}>
                      <b>{row.code}</b>
                      <span>{row.nameZh}<small>{row.name}</small></span>
                      <strong>{row.zodiac.label}</strong>
                      <em>{row.dialLabel}</em>
                      <p>{row.principles.join(" · ")}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ),
        },
        {
          id: "midpoints",
          label: "中点",
          count: chart.totals.midpoints,
          content: (
            <PagedGrid
              items={chart.midpoints}
              pageSize={10}
              className="uranian-list"
              label="中点分页"
              empty={<div className="empty-state"><b>无中点命中</b><span>当前容许度 ±{orb}° 内没有天体落在其它天体的中点上，可放宽容许度。</span></div>}
              renderItem={(entry) => (
                <div className="uranian-list__item" key={`mid-${entry.a.id}-${entry.b.id}`}>
                  <span className="uranian-list__axis">{formatDial(entry.axis)}</span>
                  <b>{entry.a.name}/{entry.b.name}</b>
                  <span>=</span>
                  <div className="uranian-list__hits">
                    {entry.occupied.map((hit) => (
                      <em key={hit.body.id}>{hit.body.name}<small>±{hit.orb}°</small></em>
                    ))}
                  </div>
                </div>
              )}
            />
          ),
        },
        {
          id: "sums",
          label: "和点",
          count: chart.totals.sums,
          content: (
            <PagedGrid
              items={chart.sums}
              pageSize={10}
              className="uranian-list"
              label="和点分页"
              empty={<div className="empty-state"><b>无和点命中</b><span>当前容许度 ±{orb}° 内没有天体落在两体和点上。</span></div>}
              renderItem={(entry) => (
                <div className="uranian-list__item" key={`sum-${entry.a.id}-${entry.b.id}`}>
                  <span className="uranian-list__axis">{formatDial(entry.axis)}</span>
                  <b>{entry.a.name}+{entry.b.name}</b>
                  <span>=</span>
                  <div className="uranian-list__hits">
                    {entry.occupied.map((hit) => (
                      <em key={hit.body.id}>{hit.body.name}<small>±{hit.orb}°</small></em>
                    ))}
                  </div>
                </div>
              )}
            />
          ),
        },
        {
          id: "diffs",
          label: "差点与等式",
          count: chart.totals.differences + chart.totals.equations,
          content: (
            <PagedGrid
              items={[
                ...chart.differences.map((entry) => ({ kind: "diff" as const, entry })),
                ...chart.equations.map((entry, idx) => ({ kind: "eq" as const, entry, idx })),
              ]}
              pageSize={10}
              className="uranian-list"
              label="差点与等式分页"
              empty={<div className="empty-state"><b>无命中</b><span>当前容许度 ±{orb}° 内无差点或和点等式命中。</span></div>}
              renderItem={(row, i) =>
                row.kind === "diff" ? (
                  <div className="uranian-list__item" key={`diff-${row.entry.a.id}-${row.entry.b.id}-${i}`}>
                    <span className="uranian-list__axis">{formatDial(row.entry.axis)}</span>
                    <b>{row.entry.a.name}−{row.entry.b.name}</b>
                    <span>=</span>
                    <div className="uranian-list__hits">
                      {row.entry.occupied.map((hit) => (
                        <em key={hit.body.id}>{hit.body.name}<small>±{hit.orb}°</small></em>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="uranian-list__item" key={`eq-${row.idx}`}>
                    <span className="uranian-list__axis">{formatDial(row.entry.axis)}</span>
                    <b>{row.entry.left[0].name}+{row.entry.left[1].name} = {row.entry.right[0].name}+{row.entry.right[1].name}</b>
                    <div className="uranian-list__hits"><em>±{row.entry.orb}°</em></div>
                  </div>
                )
              }
            />
          ),
        },
        {
          id: "sources",
          label: "出处",
          content: (
            <>
              <p className="divination-panel__note"><span>BOUNDARY</span>{chart.disclaimer}八虚星轨道要素与解算移植自 GPL 的 Astrolog（Matrix 要素）；八虚星并非真实天体，其原则归类属该体系象征解释。</p>
              <ProvenanceBlock system="uranian" />
            </>
          ),
        },
      ]}
    />
  );
}
