// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PagedGrid, StudioShell } from "./studio-shell";

describe("StudioShell & PagedGrid", () => {
  afterEach(() => cleanup());

  it("supports WAI-ARIA keyboard arrow/Home/End navigation across tabs", () => {
    render(
      <StudioShell
        ariaLabel="测试工作台"
        title="测试标题"
        tabs={[
          { id: "a", label: "视图一", content: <div>内容一</div> },
          { id: "b", label: "视图二", content: <div>内容二</div> },
          { id: "c", label: "视图三", content: <div>内容三</div> },
        ]}
      />,
    );

    const tablist = screen.getByRole("tablist");
    const tabs = screen.getAllByRole("tab");
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(tablist, { key: "ArrowRight" });
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(tablist, { key: "End" });
    expect(tabs[2]).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(tablist, { key: "Home" });
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
  });

  it("paginates items while keeping all pages mounted in DOM", () => {
    const items = ["甲", "乙", "丙", "丁", "戊"];
    const { container } = render(
      <PagedGrid
        items={items}
        pageSize={2}
        renderItem={(item) => <span key={item} className="demo-item">{item}</span>}
      />,
    );

    expect(container.querySelectorAll(".demo-item")).toHaveLength(5);
    expect(screen.getByText("第 1 / 3 页 · 共 5 项")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "下一页 ›" }));
    expect(screen.getByText("第 2 / 3 页 · 共 5 项")).toBeInTheDocument();
  });
});
