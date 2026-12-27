"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Check, ClipboardCopy, Code2, Copy, Download, FileText, ImageDown, LayoutList, Layers, X } from "lucide-react";
import { useDialogAccessibility } from "@/lib/a11y/dialog";
import { downloadChartShareCardPng } from "@/lib/share/share-card";
import styles from "./chart-materials.module.css";

type MaterialTab = "detail" | "text" | "json" | "literature";
type TextViewMode = "formatted" | "raw";

const TABS: Array<{ key: Exclude<MaterialTab, "detail">; label: string; icon: typeof FileText }> = [
  { key: "text", label: "结构化文本", icon: FileText },
  { key: "json", label: "JSON", icon: Code2 },
  { key: "literature", label: "文献", icon: BookOpen },
];

type ParsedEntry =
  | { kind: "kv"; key: string; rawKey: string; value: string }
  | { kind: "text"; content: string };

type ParsedSection = {
  id: string;
  title: string;
  entries: ParsedEntry[];
};

const humanizeKey = (rawKey: string): string => {
  if (rawKey === "四柱_年") return "年柱";
  if (rawKey === "四柱_月") return "月柱";
  if (rawKey === "四柱_日") return "日柱";
  if (rawKey === "四柱_时") return "时柱";
  if (rawKey === "解析后的本地时间") return "本地时间";
  return rawKey.replaceAll("_", " · ");
};

const parseStructuredSections = (raw: string): ParsedSection[] => {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const lines = trimmed.split(/\r?\n/);
  const sections: ParsedSection[] = [];
  let current: ParsedSection | null = null;

  const ensureSection = (title = "盘面摘录") => {
    if (!current) {
      current = { id: `mat-sec-${sections.length}`, title, entries: [] };
      sections.push(current);
    }
    return current;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      current = {
        id: `mat-sec-${sections.length}`,
        title: headingMatch[1].trim(),
        entries: [],
      };
      sections.push(current);
      continue;
    }

    const kvMatch = line.match(/^([^:：]{1,32})[:：]\s*(.*)$/);
    if (kvMatch) {
      const rawKey = kvMatch[1].trim();
      const value = kvMatch[2].trim();
      ensureSection().entries.push({
        kind: "kv",
        rawKey,
        key: humanizeKey(rawKey),
        value,
      });
      continue;
    }

    ensureSection().entries.push({ kind: "text", content: line });
  }

  return sections;
};

type ParsedLiteratureCard = {
  title: string;
  body: string[];
};

const parseLiteratureBlocks = (raw: string): ParsedLiteratureCard[] => {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const blocks = trimmed.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  return blocks.map((block, index) => {
    const lines = block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const first = lines[0] ?? "";
    const headingMatch = first.match(/^#{1,4}\s+(.+)$/) ?? first.match(/^[\[【](.+?)[\]】]\s*(.*)$/);
    if (headingMatch && lines.length > 1) {
      return {
        title: headingMatch[1].trim(),
        body: [headingMatch[2]?.trim(), ...lines.slice(1)].filter(Boolean),
      };
    }
    if (first.length <= 42 && lines.length > 1 && !first.includes("。")) {
      return {
        title: first.replace(/^[-*•]\s*/, ""),
        body: lines.slice(1),
      };
    }
    return {
      title: blocks.length > 1 ? `文献摘录 ${index + 1}` : "关联文献上下文",
      body: lines,
    };
  });
};

const formatBytes = (text: string): string => {
  if (!text) return "0 B";
  const bytes = new TextEncoder().encode(text).length;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

function ExpandableTagList({ items, tone = "neutral" }: { items: string[]; tone?: "neutral" | "good" | "muted" }) {
  const [expanded, setExpanded] = useState(false);
  const limit = 10;
  const visible = expanded ? items : items.slice(0, limit);
  const remaining = items.length - limit;

  return (
    <div className={styles.tagList}>
      {visible.map((item, idx) => (
        <span
          key={`${item}-${idx}`}
          className={
            tone === "good"
              ? `${styles.tag} ${styles.tagGood}`
              : tone === "muted"
                ? `${styles.tag} ${styles.tagMuted}`
                : styles.tag
          }
        >
          {item}
        </span>
      ))}
      {remaining > 0 ? (
        <button
          type="button"
          className={styles.expandBtn}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? "收起" : `+${remaining} 项`}
        </button>
      ) : null}
    </div>
  );
}

const tryParseJson = (value: string): { ok: true; data: unknown } | { ok: false } => {
  if (!((value.startsWith("[") && value.endsWith("]")) || (value.startsWith("{") && value.endsWith("}")))) {
    return { ok: false };
  }
  try {
    return { ok: true, data: JSON.parse(value) };
  } catch {
    return { ok: false };
  }
};

function FormattedValue({ rawKey, value }: { rawKey: string; value: string }) {
  if (!value || value === "无" || value === "[]" || value === "{}") {
    return <span className={styles.emptyVal}>—</span>;
  }

  if (value === "true") {
    return <span className={`${styles.boolPill} ${styles.boolTrue}`}>是</span>;
  }
  if (value === "false") {
    return <span className={`${styles.boolPill} ${styles.boolFalse}`}>否</span>;
  }

  const parsedResult = tryParseJson(value);
  if (parsedResult.ok) {
    const parsed = parsedResult.data;

    if (Array.isArray(parsed)) {
      if (parsed.length === 0) {
        return <span className={styles.emptyVal}>—</span>;
      }
      if (parsed.every((item) => typeof item === "string" || typeof item === "number")) {
        const isFailed = rawKey.includes("未成立");
        return (
          <ExpandableTagList
            items={parsed.map(String)}
            tone={isFailed ? "muted" : "neutral"}
          />
        );
      }
      const patternSummaries = parsed
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
        .map((item) => {
          const name = typeof item.name === "string" ? item.name : typeof item.id === "string" ? item.id : "";
          const strength = typeof item.strength === "string" && item.strength !== "无" ? item.strength : "";
          const pos = Array.isArray(item.positions) && item.positions.length
            ? `${item.positions.join("/")}宫`
            : typeof item.position === "number"
              ? `${item.position}宫`
              : "";
          const desc = typeof item.description === "string" && item.description !== "无" ? item.description : "";
          return { name, strength, pos, desc };
        })
        .filter((item) => item.name);

      if (patternSummaries.length > 0) {
        const isBad = rawKey.includes("凶");
        return (
          <div className={styles.patternChips}>
            {patternSummaries.map((item, idx) => (
              <div
                key={`${item.name}-${idx}`}
                className={`${styles.patternChip} ${isBad ? styles.patternChipBad : styles.patternChipGood}`}
                title={item.desc || undefined}
              >
                <strong>{item.name}</strong>
                {item.strength ? <em>{item.strength}</em> : null}
                {item.pos ? <span>{item.pos}</span> : null}
              </div>
            ))}
          </div>
        );
      }
    }

    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      if ("isWuBuYuShi" in record) {
        return record.isWuBuYuShi
          ? <span className={`${styles.boolPill} ${styles.boolWarn}`}>五不遇时</span>
          : <span className={`${styles.boolPill} ${styles.boolFalse}`}>否</span>;
      }
      if ("hasJiXing" in record) {
        return record.hasJiXing
          ? <span className={`${styles.boolPill} ${styles.boolWarn}`}>{String(record.type ?? "击刑")}</span>
          : <span className={`${styles.boolPill} ${styles.boolFalse}`}>无击刑</span>;
      }
      if ("relation" in record || "description" in record) {
        const rel = typeof record.relation === "string" && record.relation !== "无" ? record.relation : "";
        const desc = typeof record.description === "string" && record.description !== "无" ? record.description : "";
        const name = typeof record.name === "string" && record.name !== "无" ? record.name : "";
        return (
          <span className={styles.inlineStructured}>
            {name ? <strong>{name}</strong> : null}
            {rel ? <em className={styles.miniTag}>{rel}</em> : null}
            {desc ? <span>{desc}</span> : null}
          </span>
        );
      }
      const pairs = Object.entries(record).filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== "无");
      if (pairs.length === 0) return <span className={styles.emptyVal}>—</span>;
      return (
        <div className={styles.miniKvWrap}>
          {pairs.slice(0, 6).map(([k, v]) => (
            <span key={k} className={styles.miniKv}>
              <small>{k}</small>
              <b>{typeof v === "object" ? JSON.stringify(v) : String(v)}</b>
            </span>
          ))}
        </div>
      );
    }
  }

  return <span className={styles.scalarVal}>{value}</span>;
}

const isWideValue = (rawKey: string, value: string): boolean => {
  if (value.startsWith("[") && value.endsWith("]") && value.length <= 24) return false;
  if (value.startsWith("{") && value.endsWith("}") && value.includes("isWuBuYuShi")) return false;
  if (value.startsWith("{") && value.endsWith("}") && value.includes("hasJiXing") && value.includes("false")) return false;
  if (value.length > 26) return true;
  if (value.startsWith("[") || value.startsWith("{")) return true;
  if (rawKey.includes("口径") || rawKey.includes("寄宫") || rawKey.includes("术语") || rawKey.includes("算法") || rawKey.includes("版本") || rawKey.includes("克应")) {
    return true;
  }
  return false;
};

function renderHighlightedJson(formattedJson: string): ReactNode[] {
  const tokenRegex = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}\[\],:])/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let keyCounter = 0;

  for (const match of formattedJson.matchAll(tokenRegex)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      nodes.push(formattedJson.slice(lastIndex, start));
    }
    const token = match[0];
    let cls = styles.jsonPunct;
    if (token.startsWith('"')) {
      cls = match[2] ? styles.jsonKey : styles.jsonString;
    } else if (token === "true" || token === "false") {
      cls = styles.jsonBool;
    } else if (token === "null") {
      cls = styles.jsonNull;
    } else if (/^-?\d/.test(token)) {
      cls = styles.jsonNumber;
    }
    nodes.push(<span key={keyCounter++} className={cls}>{token}</span>);
    lastIndex = start + token.length;
  }

  if (lastIndex < formattedJson.length) {
    nodes.push(formattedJson.slice(lastIndex));
  }
  return nodes;
}

/**
 * 盘面资料抽屉：把**当前盘面**的结构化文本 / JSON / 文献上下文以精排档案或源码形式查阅、复制或下载。
 * 无论处于精排视图还是原文视图，复制与下载始终输出完整的无损原始资料。
 */
export function ChartMaterials({
  text,
  json,
  literature,
  modeTitle = "排盘",
  datetimeLabel = "",
  triggerClassName,
  triggerTabIndex,
  triggerLabel = "复制盘面资料",
  onTriggerClick,
  detailSlot,
  detailTabLabel = "盘面详表",
  defaultToDetail = false,
  footerSlot,
}: {
  text: string;
  json: string;
  literature: string;
  modeTitle?: string;
  datetimeLabel?: string;
  triggerClassName?: string;
  triggerTabIndex?: number;
  triggerLabel?: string;
  onTriggerClick?: () => void;
  detailSlot?: ReactNode;
  detailTabLabel?: string;
  defaultToDetail?: boolean;
  footerSlot?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<MaterialTab>(() => (detailSlot && defaultToDetail ? "detail" : "text"));
  const [textView, setTextView] = useState<TextViewMode>("formatted");
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState("");
  const [exportBusy, setExportBusy] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>("");
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);
  const closeDrawer = useCallback(() => setOpen(false), []);

  const resolvedTab: MaterialTab = tab === "detail" && !detailSlot ? "text" : tab;
  const availableTabs: Array<{ key: MaterialTab; label: string; icon: typeof FileText }> = detailSlot
    ? [{ key: "detail", label: detailTabLabel, icon: LayoutList }, ...TABS]
    : TABS;

  useDialogAccessibility({
    open,
    containerRef: drawerRef,
    onClose: closeDrawer,
  });

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const formattedJson = useMemo(() => {
    if (!json) return "";
    try {
      return JSON.stringify(JSON.parse(json), null, 2);
    } catch {
      return json;
    }
  }, [json]);

  const content = resolvedTab === "json" ? formattedJson : resolvedTab === "literature" ? literature : text;

  const sections = useMemo(() => parseStructuredSections(text), [text]);
  const literatureCards = useMemo(() => parseLiteratureBlocks(literature), [literature]);
  const highlightedJson = useMemo(
    () => (resolvedTab === "json" && formattedJson ? renderHighlightedJson(formattedJson) : null),
    [resolvedTab, formattedJson],
  );

  const lineCount = useMemo(() => (content ? content.split(/\r?\n/).length : 0), [content]);
  const metaSummary = useMemo(() => {
    if (resolvedTab === "detail") return `${modeTitle} · 详表与格局`;
    if (!content) return "暂无资料";
    const size = formatBytes(content);
    if (resolvedTab === "text" && sections.length > 0) {
      return `${sections.length} 区块 · ${size}`;
    }
    return `${lineCount} 行 · ${size}`;
  }, [content, resolvedTab, sections.length, lineCount, modeTitle]);

  const jumpToSection = (sectionId: string) => {
    setActiveSectionId(sectionId);
    const target = scrollBodyRef.current?.querySelector<HTMLElement>(`#${CSS.escape(sectionId)}`);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      <button
        type="button"
        className={triggerClassName ? `${styles.trigger} ${triggerClassName}` : styles.trigger}
        tabIndex={triggerTabIndex}
        aria-label={triggerLabel !== "复制盘面资料" ? "复制盘面资料" : undefined}
        title="复制或下载当前盘面的结构化文本 / JSON / 文献，可直接贴给 AI"
        onClick={() => {
          onTriggerClick?.();
          setNotice("");
          setCopied(false);
          setTab(detailSlot && defaultToDetail ? "detail" : "text");
          setOpen(true);
        }}
      >
        <ClipboardCopy size={16} aria-hidden="true" />
        <span>{triggerLabel}</span>
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div className={styles.overlay} role="presentation">
          <div className={styles.backdrop} aria-hidden="true" onClick={() => setOpen(false)} />
          <section ref={drawerRef} className={styles.drawer} role="dialog" aria-modal="true" aria-label="盘面资料">
            <header className={styles.header}>
              <div className={styles.headerTitle}>
                <span className={styles.sealMark} aria-hidden="true">档</span>
                <div>
                  <h2>盘面资料</h2>
                  <span className={styles.metaPill}>{metaSummary}</span>
                </div>
              </div>
              <button
                type="button"
                className={styles.closeBtn}
                aria-label="关闭盘面资料"
                onClick={() => setOpen(false)}
              >
                <X size={17} />
              </button>
            </header>

            <div className={styles.toolbar}>
              <nav className={styles.tabRail} aria-label="资料类型">
                {availableTabs.map(({ key, label, icon: Icon }) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={resolvedTab === key}
                    onClick={() => {
                      setTab(key);
                      setNotice("");
                      setCopied(false);
                    }}
                  >
                    <Icon size={13} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </nav>

              <div className={styles.actions}>
                {resolvedTab === "text" && sections.length > 0 ? (
                  <div className={styles.viewSwitch} role="group" aria-label="文本呈现方式">
                    <button
                      type="button"
                      aria-pressed={textView === "formatted"}
                      onClick={() => setTextView("formatted")}
                    >
                      精排
                    </button>
                    <button
                      type="button"
                      aria-pressed={textView === "raw"}
                      onClick={() => setTextView("raw")}
                    >
                      原文
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  className={`${styles.primaryAction} ${copied ? styles.copiedAction : ""}`}
                  aria-label="复制到剪贴板"
                  disabled={!content}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(content);
                      setCopied(true);
                      setNotice("已复制");
                    } catch {
                      setNotice("复制失败，请手动选择复制");
                    }
                  }}
                >
                  {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  {copied ? "已复制" : "复制"}
                </button>
                <button
                  type="button"
                  className={styles.secondaryAction}
                  aria-label="下载为文件"
                  disabled={!content}
                  onClick={() => {
                    const ext = tab === "json" ? "json" : "txt";
                    const url = URL.createObjectURL(
                      new Blob([content], {
                        type: tab === "json" ? "application/json" : "text/plain;charset=utf-8",
                      }),
                    );
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `知几-${tab}.${ext}`;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                    setNotice(`已下载 知几-${tab}.${ext}`);
                  }}
                >
                  <Download size={13} aria-hidden="true" />
                  下载
                </button>
                <button
                  type="button"
                  className={styles.secondaryAction}
                  aria-label="导出盘面分享图"
                  disabled={!text || exportBusy}
                  onClick={() => {
                    if (exportBusy) return;
                    setExportBusy(true);
                    setNotice("正在生成分享图…");
                    void downloadChartShareCardPng({
                      modeTitle,
                      datetimeLabel: datetimeLabel || new Date().toISOString().slice(0, 16).replace("T", " "),
                      structuredText: text,
                    })
                      .then((ok) => {
                        setNotice(ok ? "已保存分享图 PNG" : "当前环境不支持导出图片");
                      })
                      .catch(() => {
                        setNotice("导出失败，请稍后重试");
                      })
                      .finally(() => {
                        setExportBusy(false);
                      });
                  }}
                >
                  <ImageDown size={13} aria-hidden="true" />
                  {exportBusy ? "生成中…" : "分享图"}
                </button>
                {notice && !copied ? <span className={styles.statusNote} role="status">{notice}</span> : null}
                {copied ? <span className={styles.srOnly} role="status">{notice}</span> : null}
              </div>
            </div>

            {resolvedTab === "text" && textView === "formatted" && sections.length > 1 ? (
              <div className={styles.sectionNav} aria-label="快捷目录">
                <Layers size={12} className={styles.sectionNavIcon} aria-hidden="true" />
                {sections.map((section) => (
                  <button
                    key={section.id}
                    type="button"
                    className={
                      (activeSectionId || sections[0]?.id) === section.id
                        ? `${styles.sectionChip} ${styles.sectionChipActive}`
                        : styles.sectionChip
                    }
                    onClick={() => jumpToSection(section.id)}
                  >
                    {section.title}
                  </button>
                ))}
              </div>
            ) : null}

            <div className={styles.body} ref={scrollBodyRef}>
              {resolvedTab === "detail" && detailSlot ? (
                <div className={styles.detailStage}>{detailSlot}</div>
              ) : !content ? (
                <div className={styles.emptyState}>当前盘面暂无此项资料。</div>
              ) : resolvedTab === "text" && textView === "formatted" && sections.length > 0 ? (
                <div className={styles.dossierList}>
                  {sections.map((section) => {
                    const pillars = section.entries.filter(
                      (entry): entry is Extract<ParsedEntry, { kind: "kv" }> =>
                        entry.kind === "kv" &&
                        (entry.rawKey === "四柱_年" ||
                          entry.rawKey === "四柱_月" ||
                          entry.rawKey === "四柱_日" ||
                          entry.rawKey === "四柱_时"),
                    );
                    const otherEntries = section.entries.filter(
                      (entry) =>
                        !(
                          entry.kind === "kv" &&
                          (entry.rawKey === "四柱_年" ||
                            entry.rawKey === "四柱_月" ||
                            entry.rawKey === "四柱_日" ||
                            entry.rawKey === "四柱_时")
                        ),
                    );
                    const trigramEntry = otherEntries.find(
                      (entry): entry is Extract<ParsedEntry, { kind: "kv" }> =>
                        entry.kind === "kv" && entry.rawKey === "卦名",
                    );
                    const sectionTitle =
                      trigramEntry && section.title.startsWith("宫位")
                        ? `${section.title} · ${trigramEntry.value}`
                        : section.title;

                    return (
                      <article key={section.id} id={section.id} className={styles.dossierCard}>
                        <header className={styles.dossierCardHead}>
                          <h3>{sectionTitle}</h3>
                          <span>{section.entries.length} 项</span>
                        </header>

                        {pillars.length === 4 ? (
                          <div className={styles.pillarRibbon}>
                            {pillars.map((pillar) => (
                              <div key={pillar.rawKey} className={styles.pillarCell}>
                                <span>{pillar.key}</span>
                                <strong>{pillar.value}</strong>
                              </div>
                            ))}
                          </div>
                        ) : null}

                        <div className={styles.kvGrid}>
                          {otherEntries.map((entry, idx) => {
                            if (entry.kind === "text") {
                              return (
                                <p key={`txt-${idx}`} className={styles.freeLine}>
                                  {entry.content}
                                </p>
                              );
                            }
                            const wide = isWideValue(entry.rawKey, entry.value);
                            return (
                              <div
                                key={`${entry.rawKey}-${idx}`}
                                className={`${styles.kvRow} ${wide ? styles.kvRowWide : ""}`}
                              >
                                <span className={styles.kvKey}>{entry.key}</span>
                                <div className={styles.kvVal}>
                                  <FormattedValue rawKey={entry.rawKey} value={entry.value} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : resolvedTab === "json" ? (
                <div className={styles.codeCanvas}>
                  <pre className={styles.jsonPre}>{highlightedJson}</pre>
                </div>
              ) : resolvedTab === "literature" ? (
                <div className={styles.litList}>
                  {literatureCards.map((card, idx) => (
                    <article key={`lit-${idx}`} className={styles.litCard}>
                      <h3>{card.title}</h3>
                      <div className={styles.litBody}>
                        {card.body.map((line, lineIdx) => (
                          <p key={lineIdx}>{line}</p>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className={styles.rawCanvas}>
                  <pre className={styles.rawPre}>{content}</pre>
                </div>
              )}
              {footerSlot ? <div className={styles.trinityFooter}>{footerSlot}</div> : null}
            </div>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
