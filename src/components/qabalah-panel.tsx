"use client";

import { LETTERS, SEPHIROT, WORLDS } from "@/lib/qabalah/data";
import type { QabalahReading } from "@/lib/qabalah/chart";
import { ALPHABET, FINAL_TO_BASE } from "@/lib/qabalah/gematria";
import { ProvenanceBlock } from "./provenance-block";
import { PagedGrid, StudioShell } from "./studio-shell";

const FINALS = Object.keys(FINAL_TO_BASE);

export function QabalahPanel({
  reading,
  input,
  onInputChange,
  onCopyJson,
  jsonCopied,
}: {
  reading: QabalahReading;
  input: string;
  onInputChange?: (value: string) => void;
  onCopyJson?: () => void;
  jsonCopied?: boolean;
}) {
  const append = (glyph: string) => onInputChange?.(`${input}${glyph}`);

  return (
    <StudioShell
      className="divination-panel--qabalah"
      ariaLabel="赫尔墨斯卡巴拉"
      title="赫尔墨斯卡巴拉"
      badge={`标准值 ${reading.standard}`}
      meta={`数根 ${reading.digitalRoot}${reading.sephirah ? ` → 第 ${reading.sephirah.number} 辉 ${reading.sephirah.name}（${reading.sephirah.zh}）` : ""}`}
      onCopyJson={onCopyJson}
      jsonCopied={jsonCopied}
      controls={
        <div className="qabalah-input">
          <label>
            希伯来词（字母数术）
            <input
              type="text"
              dir="rtl"
              lang="he"
              value={input}
              placeholder="יהוה"
              onChange={(event) => onInputChange?.(event.target.value)}
            />
          </label>
          <div className="qabalah-palette" role="group" aria-label="字母面板">
            {ALPHABET.map((glyph) => (
              <button key={glyph} type="button" onClick={() => append(glyph)}>{glyph}</button>
            ))}
            {FINALS.map((glyph) => (
              <button key={glyph} type="button" className="is-final" onClick={() => append(glyph)}>{glyph}</button>
            ))}
            <button type="button" className="is-clear" onClick={() => onInputChange?.("")}>清空</button>
          </div>
        </div>
      }
      tabs={[
        {
          id: "worlds",
          label: "四界",
          count: WORLDS.length,
          content: (
            <div className="qabalah-worlds">
              {WORLDS.map((world) => (
                <article className="qabalah-world" key={world.id}>
                  <header><b>{world.name}</b><em>{world.hebrew}</em><span>{world.zh}</span></header>
                  <div className="qabalah-world__rows">
                    <p><span>元素</span>{world.element}</p>
                    <p><span>圣名位</span>{world.letter}</p>
                    <p><span>神名</span>{world.divineName} <em>{world.divineNameTranslit}</em></p>
                    <p><span>天使</span>{world.archangel}</p>
                    <p><span>天使序</span>{world.order}</p>
                    <p><span>辉位</span>{world.sephirot.join("、")}</p>
                    <p><span>灵魂层</span>{world.soul}</p>
                  </div>
                  <footer>{world.note}</footer>
                </article>
              ))}
            </div>
          ),
        },
        {
          id: "sephirot",
          label: "十辉",
          count: SEPHIROT.length,
          content: (
            <PagedGrid
              items={SEPHIROT}
              pageSize={5}
              className="qabalah-table"
              label="生命树十辉分页"
              header={
                <div className="qabalah-table__row qabalah-table__row--head">
                  <b>#</b><b>辉</b><b>神名</b><b>天使</b><b>天使序</b><b>柱 / 属性</b>
                </div>
              }
              renderItem={(sephirah) => (
                <div className={`qabalah-table__row${reading.sephirah?.number === sephirah.number ? " is-active" : ""}`} key={sephirah.number}>
                  <b>{sephirah.number}</b>
                  <span>{sephirah.name}<small>{sephirah.zh}</small></span>
                  <span>{sephirah.divineName}<small>{sephirah.divineNameTranslit}</small></span>
                  <span>{sephirah.archangel}</span>
                  <span>{sephirah.order}</span>
                  <em>{sephirah.pillar} · {sephirah.attribution} · {sephirah.world}</em>
                </div>
              )}
            />
          ),
        },
        {
          id: "letters",
          label: "二十二字母",
          count: LETTERS.length,
          content: (
            <PagedGrid
              items={LETTERS}
              pageSize={8}
              className="qabalah-letters"
              label="二十二字母分页"
              renderItem={(letter) => (
                <article className={`qabalah-letter qabalah-letter--${letter.kind === "母" ? "mother" : letter.kind === "双" ? "double" : "simple"}${reading.letters.some((hit) => hit.base === letter.glyph) ? " is-active" : ""}`} key={letter.glyph}>
                  <header><b>{letter.glyph}</b><em>{letter.value}</em></header>
                  <strong>{letter.name}</strong>
                  <span>{letter.zh} · {letter.kind}</span>
                  <i>{letter.attribution}</i>
                  <small>塔罗 {letter.tarot}（{letter.tarotNumber}）· 路径 {letter.path}</small>
                </article>
              )}
            />
          ),
        },
        {
          id: "gematria",
          label: "数术十三法",
          count: reading.methods.length,
          content: (
            <div className="qabalah-math">
              <div className="qabalah-math__col">
                <h4>逐字数值</h4>
                <div className="qabalah-chips">
                  {reading.letters.length ? reading.letters.map((letter, index) => (
                    <span className="qabalah-chip" key={`${letter.letter}-${index}`}>
                      <b>{letter.letter}</b>
                      <em>{letter.value}</em>
                      <small>{letter.name}</small>
                    </span>
                  )) : <span className="qabalah-empty">请输入或点选希伯来字母。</span>}
                </div>
                <p className="qabalah-note">标准值合计 <b>{reading.standard}</b> · 数根 <b>{reading.digitalRoot}</b>
                  {reading.sameValueLetters.length ? ` · 同值字母：${reading.sameValueLetters.map((letter) => `${letter.glyph}${letter.name}`).join("、")}` : " · 无同值字母"}
                </p>
                <p className="qabalah-note">Atbash：{reading.atbash || "—"} · Albam：{reading.albam || "—"}</p>
              </div>
              <div className="qabalah-math__col">
                <h4>十三法</h4>
                <div className="qabalah-methods">
                  {reading.methods.map((method) => (
                    <div className={`qabalah-method${method.method === "hechrachi" ? " is-active" : ""}`} key={method.method}>
                      <span>{method.label}</span>
                      <b>{method.value}</b>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ),
        },
        {
          id: "provenance",
          label: "出处",
          content: (
            <>
              <p className="divination-panel__note"><span>BOUNDARY</span>{reading.disclaimer}</p>
              <ProvenanceBlock system="qabalah" />
            </>
          ),
        },
      ]}
    />
  );
}
