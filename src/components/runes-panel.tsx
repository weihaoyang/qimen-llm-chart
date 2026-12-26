"use client";

import type { CSSProperties } from "react";
import { AETTIR, RUNE_ORDER_NOTE, SPREADS, SPREAD_IDS, type SpreadId } from "@/lib/runes/data";
import type { RuneReading } from "@/lib/runes/draw";
import { NINE_WORLDS } from "@/lib/runes/nine-worlds";
import { ProvenanceBlock } from "./provenance-block";
import { PagedGrid, StudioShell } from "./studio-shell";

export function RunesPanel({ reading, onSpreadChange, onRedraw, onCopyJson, jsonCopied }: { reading: RuneReading; onSpreadChange?: (id: SpreadId) => void; onRedraw?: () => void; onCopyJson?: () => void; jsonCopied?: boolean }) {
  return (
    <StudioShell
      className="divination-panel--runes"
      ariaLabel="卢恩符文"
      title="卢恩符文"
      badge={reading.spread.name}
      meta={`${reading.draws.length} 枚符文`}
      onCopyJson={onCopyJson}
      jsonCopied={jsonCopied}
      actions={
        onRedraw ? (
          <button type="button" className="studio-bar__action studio-bar__action--gold" onClick={onRedraw}>
            ↻ 重新抽取
          </button>
        ) : null
      }
      controls={
        <div className="rune-selector" role="group" aria-label="选择牌阵">
          {SPREAD_IDS.map((id) => (
            <button key={id} type="button" className={id === reading.spreadId ? "is-active" : undefined} aria-pressed={id === reading.spreadId} onClick={() => onSpreadChange?.(id)}>
              {SPREADS[id].name}<small>{SPREADS[id].short}</small>
            </button>
          ))}
        </div>
      }
      tabs={[
        {
          id: "board",
          label: "符阵",
          count: reading.draws.length,
          content: (
            <PagedGrid
              items={reading.draws}
              pageSize={3}
              className="rune-board rune-board--compact"
              label="符文卡片分页"
              renderItem={(draw, index) => {
                const position = reading.spread.positions[index];
                return (
                  <article className={`rune-card ${draw.orientation === "reversed" ? "is-reversed" : ""}`} key={`${position.name}-${draw.rune.id}`} style={{ "--rune-cols": Math.min(3, reading.draws.length) } as CSSProperties}>
                    <div className="rune-card__top"><small>{position.name}</small><em>{AETTIR[draw.rune.aett].name.split("'")[0]}</em></div>
                    <svg className="rune-card__glyph" viewBox="0 0 40 64" role="img" aria-label={`${draw.rune.name}（${draw.orientation === "reversed" ? "逆位" : "正位"}）`}>
                      <g transform={draw.orientation === "reversed" ? "rotate(180 20 32)" : undefined}>
                        <path d={draw.rune.path} />
                      </g>
                    </svg>
                    <strong>{draw.rune.name} <b>{draw.rune.char}</b></strong>
                    <span className="rune-card__meta">{draw.orientation === "reversed" ? "逆位" : "正位"} · 读音 {draw.rune.sound} · {draw.rune.lore}</span>
                    <p className="rune-card__keywords">{draw.rune.keywords.join(" · ")}</p>
                    <p className="rune-card__meaning">{draw.orientation === "reversed" ? draw.rune.reversed : draw.rune.upright}</p>
                    <p className="rune-card__advice">建议：{draw.rune.advice}</p>
                  </article>
                );
              }}
            />
          ),
        },
        {
          id: "worlds",
          label: "北欧九界",
          count: NINE_WORLDS.length,
          content: (
            <>
              <div className="nine-worlds">
                {(["上", "中", "下"] as const).map((level) => (
                  <div className="nine-worlds__level" key={level}>
                    <b>{level}</b>
                    <div>
                      {NINE_WORLDS.filter((world) => world.level === level).map((world) => (
                        <span key={world.id}><i>{world.nameZh}</i><small>{world.name} · {world.residents}</small></span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="divination-panel__note"><span>字序</span>{RUNE_ORDER_NOTE}</p>
            </>
          ),
        },
        {
          id: "sources",
          label: "出处",
          content: (
            <>
              <p className="divination-panel__note"><span>BOUNDARY</span>符文名称依据后世语言材料重建；组名、牌义及诺恩与过去现在未来的对应为现代解释（数据移植自 MIT 项目 evoluteur/rune-reading）；抽符为反思提示，不是预测，也不作医疗、心理或现实裁决。</p>
              <ProvenanceBlock system="runes" />
            </>
          ),
        },
      ]}
    />
  );
}
