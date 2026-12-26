"use client";

import type { CSSProperties } from "react";
import type { HarmonicChart } from "@/lib/harmonic/chart";
import { HarmonicWheel } from "./harmonic-wheel";
import { ProvenanceBlock } from "./provenance-block";
import { PagedGrid, StudioShell } from "./studio-shell";

const PRESETS = [1, 4, 5, 7, 9, 16, 24, 36];

export function HarmonicPanel({ value, onHarmonicChange, onCopyJson, jsonCopied }: { value: HarmonicChart; onHarmonicChange?: (value: number) => void; onCopyJson?: () => void; jsonCopied?: boolean }) {
  const all = [...value.points, ...value.angles];
  return (
    <StudioShell
      className="divination-panel--harmonic"
      ariaLabel="谐波占星"
      title="泛音星盘"
      badge={`H${value.harmonic}`}
      meta={`360°/${value.harmonic} ≈ ${(360 / value.harmonic).toFixed(1)}° · 容许度 ${value.orb}°`}
      onCopyJson={onCopyJson}
      jsonCopied={jsonCopied}
      controls={
        <div className="harmonic-selector" role="group" aria-label="选择谐波数">
          {PRESETS.map((harmonic) => (
            <button key={harmonic} type="button" className={harmonic === value.harmonic ? "is-active" : undefined} aria-pressed={harmonic === value.harmonic} onClick={() => onHarmonicChange?.(harmonic)}>H{harmonic}</button>
          ))}
          <label className="harmonic-selector__custom">自定义<input type="number" min={1} max={36} value={value.harmonic} onChange={(event) => onHarmonicChange?.(Number(event.target.value))} aria-label="自定义谐波数" /></label>
        </div>
      }
      tabs={[
        {
          id: "wheel",
          label: "谐波圆盘",
          content: (
            <div className="bodygraph-layout">
              <div className="bodygraph-stage"><HarmonicWheel harmonic={value.harmonic} points={all} /></div>
              <aside className="bodygraph-inspector">
                <h3>第 {value.harmonic} 谐波</h3>
                <p className="visual-lead">间隔 {Number((360 / value.harmonic).toFixed(2))}° 叠合 · 容许度 {value.orb}° · {all.length} 点位</p>
                <div className="visual-aspects">
                  {value.conjunctions.slice(0, 8).map((item) => (
                    <div key={`${item.a}-${item.b}`}><b>{item.a} / {item.b}</b><span>{item.harmonicOrb}° · 母盘 {item.natalAngle}° ±{item.natalOrb}°</span></div>
                  ))}
                  {!value.conjunctions.length ? <div><b>无叠合</b><span>容许度 {value.orb}° 内没有合相</span></div> : null}
                </div>
              </aside>
            </div>
          ),
        },
        {
          id: "positions",
          label: "折算落点",
          count: all.length,
          content: (
            <PagedGrid
              items={all}
              pageSize={10}
              className="harmonic-table"
              label="谐波点位分页"
              renderItem={(point, index) => (
                <div className="harmonic-row" key={point.name} style={{ "--item-index": index } as CSSProperties}>
                  <b>{point.name}</b>
                  <span>{point.natalLongitude.toFixed(2)}°</span>
                  <strong>{point.sign} {point.degree}°</strong>
                </div>
              )}
            />
          ),
        },
        {
          id: "sources",
          label: "出处",
          content: (
            <>
              <p className="divination-panel__note"><span>BOUNDARY</span>{value.disclaimer}</p>
              <ProvenanceBlock system="harmonic" />
            </>
          ),
        },
      ]}
    />
  );
}
