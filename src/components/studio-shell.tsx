"use client";

import { useState, type ReactNode } from "react";

export type StudioTabItem = {
  id: string;
  label: string;
  count?: number | string;
  content: ReactNode;
};

type StudioShellProps = {
  className?: string;
  ariaLabel: string;
  title: string;
  badge?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  controls?: ReactNode;
  tabs: StudioTabItem[];
  defaultTabId?: string;
  onCopyJson?: () => void;
  jsonCopied?: boolean;
};

/**
 * 统一的一屏零滚动黑漆朱印工作室壳层。
 * 通过点击顶部标签切换不同视图，避免整页或面板上下长滚动；
 * 未激活面板通过 `.studio-pane:not(.is-active)` 隐藏，兼顾无滚动布局与既有测试兼容。
 */
export function StudioShell({
  className = "",
  ariaLabel,
  title,
  badge,
  meta,
  actions,
  controls,
  tabs,
  defaultTabId,
  onCopyJson,
  jsonCopied,
}: StudioShellProps) {
  const [activeId, setActiveId] = useState<string>(defaultTabId ?? tabs[0]?.id ?? "");
  const resolvedActiveId = tabs.some((item) => item.id === activeId) ? activeId : (tabs[0]?.id ?? "");

  return (
    <section className={`divination-panel divination-panel--tabbed ${className}`.trim()} aria-label={ariaLabel}>
      <header className="studio-bar" aria-label={`${title}视图切换`}>
        <div className="studio-bar__identity">
          <h2 className="studio-bar__primary">{title}</h2>
          {badge ? <span className="studio-bar__pill">{badge}</span> : null}
          {meta ? <span className="studio-bar__meta">{meta}</span> : null}
        </div>
        <div className="studio-bar__right">
          {tabs.length > 1 ? (
            <nav
              className="studio-tabs"
              role="tablist"
              aria-label={`${title}功能切换`}
              onKeyDown={(event) => {
                const currentIdx = tabs.findIndex((item) => item.id === resolvedActiveId);
                if (currentIdx < 0) return;
                let nextIdx = -1;
                if (event.key === "ArrowRight") nextIdx = (currentIdx + 1) % tabs.length;
                else if (event.key === "ArrowLeft") nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
                else if (event.key === "Home") nextIdx = 0;
                else if (event.key === "End") nextIdx = tabs.length - 1;
                if (nextIdx >= 0) {
                  event.preventDefault();
                  setActiveId(tabs[nextIdx].id);
                  const btns = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                  btns[nextIdx]?.focus();
                }
              }}
            >
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  tabIndex={resolvedActiveId === tab.id ? 0 : -1}
                  aria-selected={resolvedActiveId === tab.id}
                  className={resolvedActiveId === tab.id ? "studio-tabs__btn is-active" : "studio-tabs__btn"}
                  onClick={() => setActiveId(tab.id)}
                >
                  <span>{tab.label}</span>
                  {tab.count !== undefined ? <small>{tab.count}</small> : null}
                </button>
              ))}
            </nav>
          ) : null}
          {actions}
          {onCopyJson ? (
            <button type="button" className="studio-bar__action" onClick={onCopyJson} aria-label="复制 JSON">
              JSON {jsonCopied ? "✓" : "⧉"}
            </button>
          ) : null}
        </div>
      </header>

      {controls ? <div className="studio-controls">{controls}</div> : null}

      <div className="studio-stage">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={resolvedActiveId === tab.id ? "studio-pane is-active" : "studio-pane"}
            data-pane={tab.id}
          >
            {tab.content}
          </div>
        ))}
      </div>
    </section>
  );
}

type PagedGridProps<T> = {
  items: T[];
  pageSize: number;
  className?: string;
  header?: ReactNode;
  empty?: ReactNode;
  label?: string;
  renderItem: (item: T, index: number) => ReactNode;
};

/**
 * 零滚动交互分页容器：把长列表/长表拆分为按页点击切换，
 * 非当前页通过 `.studio-page:not(.is-active)` 隐藏。
 */
export function PagedGrid<T>({
  items,
  pageSize,
  className = "",
  header,
  empty,
  label,
  renderItem,
}: PagedGridProps<T>) {
  const [page, setPage] = useState(0);
  if (items.length === 0) {
    return <>{empty ?? null}</>;
  }
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pages = Array.from({ length: pageCount }, (_, pIdx) =>
    items.slice(pIdx * pageSize, (pIdx + 1) * pageSize),
  );

  return (
    <div className="studio-paged">
      <div className={`studio-paged__body ${header ? className : ""}`.trim()}>
        {header}
        {pages.map((chunk, pIdx) => (
          <div
            key={pIdx}
            className={
              pIdx === safePage
                ? `studio-page is-active ${header ? "studio-page--rows" : className}`.trim()
                : `studio-page ${header ? "studio-page--rows" : className}`.trim()
            }
          >
            {chunk.map((item, idx) => renderItem(item, pIdx * pageSize + idx))}
          </div>
        ))}
      </div>
      {pageCount > 1 ? (
        <div className="studio-pager" role="navigation" aria-label={label ?? "分页切换"}>
          <span className="studio-pager__info">
            第 {safePage + 1} / {pageCount} 页 · 共 {items.length} 项
          </span>
          <div className="studio-pager__controls">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              ‹ 上一页
            </button>
            <button
              type="button"
              disabled={safePage >= pageCount - 1}
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            >
              下一页 ›
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
