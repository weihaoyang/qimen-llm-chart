// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChartMaterials } from "./chart-materials";

describe("ChartMaterials", () => {
  afterEach(() => cleanup());

  it("opens the materials dialog and closes from the backdrop", () => {
    render(<ChartMaterials text="结构化盘面" json={'{"format":"qmdj-test"}'} literature="文献" />);
    // 触发器必须一眼看出"这是复制入口"（第一次用的人不会知道「盘面资料」是复制）
    fireEvent.click(screen.getByRole("button", { name: "复制盘面资料" }));
    expect(screen.getByRole("dialog", { name: "盘面资料" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "复制到剪贴板" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "下载为文件" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("dialog", { name: "盘面资料" }).querySelector("header button") as HTMLElement);
    expect(screen.queryByRole("dialog", { name: "盘面资料" })).not.toBeInTheDocument();
  });

  it("renders structured dossier cards, view toggle, and highlighted JSON", () => {
    const sampleText = [
      "### 总览",
      "四柱_年: 丙午",
      "四柱_月: 庚子",
      "四柱_日: 甲戌",
      "四柱_时: 己巳",
      "阴阳遁: 阳遁",
      '五不遇时: {"isWuBuYuShi":false}',
      "",
      "### 宫位 1",
      "卦名: 坎",
      "是否空亡: false",
    ].join("\n");

    render(<ChartMaterials text={sampleText} json={'{"format":"qmdj-test","count":9}'} literature={"### 奇门旨归\n值符加时干。"} />);
    fireEvent.click(screen.getByRole("button", { name: "复制盘面资料" }));

    expect(screen.getByText("年柱")).toBeInTheDocument();
    expect(screen.getByText("丙午")).toBeInTheDocument();
    expect(screen.getByText("宫位 1 · 坎")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "原文" }));
    expect(screen.getByText(/四柱_年: 丙午/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "JSON" }));
    expect(screen.getByText('"qmdj-test"')).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "文献" }));
    expect(screen.getByText("奇门旨归")).toBeInTheDocument();
  });
});
