// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PROVENANCE } from "@/lib/provenance/registry";
import { loadAllMaterials, mergeMaterials } from "@/lib/provenance/materials/manifest";
import type { ProvenanceMaterialSet } from "@/lib/provenance/types";
import { provenanceSearchText } from "./provenance-block";
import { AppShell } from "./app-shell";
import * as vedicEngine from "@/lib/vedic/chart";
import * as qizhengEngine from "@/lib/qizheng/chart";

// Keep the workbench wiring test focused on mode switching and data injection;
// the vendor chart renderer has its own contract and is covered by the Ziwei
// panel tests.
vi.mock("@/vendor/react-iztro", () => ({
  Iztrolabe: () => <div data-testid="iztrolabe" />,
}));

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
}

// 材料本体（整段原文）已拆到按需模块，资料库打开后才异步取回；测试里先 await 一份完整语料。
let PROVENANCE_MATERIALS: ProvenanceMaterialSet = {};
beforeAll(async () => {
  PROVENANCE_MATERIALS = await loadAllMaterials();
});

describe("AppShell", () => {
  afterEach(() => { cleanup(); localStorage.clear(); });

  // 默认把「已自动走过分步指引」标上，避免自动弹层干扰其余用例；
  // 专门验证自动引导的用例会自行清掉这个标记。
  beforeEach(() => { localStorage.setItem("qmdj-guided-tour-seen", "1"); });

  it("keeps other modes usable and shows a clear error if Vedic ephemeris fails", async () => {
    const spy = vi.spyOn(vedicEngine, "buildVedicChart").mockImplementation(() => { throw new Error("星历缺少有效的火星位置"); });
    try {
      render(<AppShell platformConfig={{ baseUrl: "https://platform.singseq.com", productCode: "qimen" }} />);
      expect(await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "下一页体系标签" }));
      fireEvent.click(screen.getByRole("button", { name: "下一页体系标签" }));
      fireEvent.click(screen.getByRole("tab", { name: "吠陀分盘" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("星历缺少有效的火星位置");
    } finally { spy.mockRestore(); }
  }, 60000);

  it("shows a clear error if Qizheng solar data is unavailable", async () => {
    const spy = vi.spyOn(qizhengEngine, "buildQizhengChart").mockImplementation(() => { throw new Error("星历缺少有效的太阳位置"); });
    try {
      render(<AppShell platformConfig={{ baseUrl: "https://platform.singseq.com", productCode: "qimen" }} />);
      expect(await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "下一页体系标签" }));
      fireEvent.click(screen.getByRole("tab", { name: "七政四余" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("星历缺少有效的太阳位置");
    } finally { spy.mockRestore(); }
  }, 60000);

  it("keeps single-chart and sequence analysis in the chart product", async () => {
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    expect(await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /管理员.*邀请码/ })).not.toBeInTheDocument();
    expect(document.querySelector('[data-layout="chart-agent-sidebar"]')).not.toBeInTheDocument();
    expect(document.querySelector('[data-layout="chart-analysis-drawer"]')).toBeInTheDocument();
    expect(screen.queryByText(/云端同步失败，已保留本地草稿/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("新的排盘时间")).not.toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: "对话方式" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /盘面总览/ })).toBeInTheDocument();
    // AI 面板已收敛：桌面非三盘模式下 AI 常驻右侧对话区，不再有重复的「盘面分析」抽屉按钮
    expect(screen.queryByRole("button", { name: /盘面分析/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "发送给 Agent 的问题" })).toBeInTheDocument();
    expect(screen.queryByText("开始人生议题访谈")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^改时间/ }));
    expect(screen.getByRole("tab", { name: "单张" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "序列" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "复制盘面资料" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "发送给 Agent 的问题" })).toBeInTheDocument();
  }, 60000);

  it("wires the normalized Ziwei chart into the visible workbench panel", async () => {
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("tab", { name: "紫微" }));

    expect(await screen.findByRole("heading", { name: "命盘结构识别" })).toBeInTheDocument();
    expect(screen.getAllByText(/命宫三方四正/).length).toBeGreaterThan(0);
  }, 60000);

  it("exposes the 从八字逆推生日 entry point in the BaZi workspace", async () => {
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("tab", { name: "八字" }));

    // The reverse engine (deriveBirthDatesFromBazi) and its panel shipped fully
    // built but were never rendered, so the feature was unreachable. Pin the
    // entry point and its controls so it cannot regress back into dead code.
    expect(screen.getByText("从八字逆推生日")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /开始逆推/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /带入当前盘面四柱/ })).toBeInTheDocument();
  }, 60000);

  // The 胜天半子 surface used to be selected by a `product` prop that defaulted
  // to `"shengtian"`; the only route renders the chart surface, so the whole
  // branch was unreachable and has been collapsed. Nothing enforced that until
  // now — a `product` prop could be reintroduced, or the retired copy pasted
  // back in, and every existing assertion would still pass.
  //
  // This is a *retirement* guard, not a feature test: it pins what must stay
  // gone. Verified by rendering the shell before the collapse and after — all
  // seven tabs plus the parameter popover, byte-identical once the framework's
  // per-mount random `data-uuid` is normalised away.
  it("renders only the chart surface, with none of the retired 胜天半子 copy or panes", async () => {
    const { container } = render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });

    // A scan that silently matches nothing is worse than no scan, so pin the
    // population first: the chart modes plus the classic 大六壬 board.
    // 标签条现在是翻页按钮，因此逐页收集 data-tabkey 再断言总数与唯一性。
    const tabKeySet = new Set<string>();
    const prevPage = screen.getByRole("button", { name: "上一页体系标签" });
    while (!(prevPage as HTMLButtonElement).disabled) fireEvent.click(prevPage);
    for (;;) {
      container.querySelectorAll("[data-tabkey]").forEach((node) => {
        tabKeySet.add(node.getAttribute("data-tabkey") ?? "");
      });
      const nextPage = screen.getByRole("button", { name: "下一页体系标签" }) as HTMLButtonElement;
      if (nextPage.disabled) break;
      fireEvent.click(nextPage);
    }
    const tabKeys = [...tabKeySet];
    expect(tabKeys).toHaveLength(23);
    // 每个标签的 key 必须唯一：重复会让 React 报 duplicate key（并可能漏渲染标签）。
    expect(new Set(tabKeys).size).toBe(tabKeys.length);
    expect(tabKeys.filter((key) => /kline|decision|agent/i.test(key))).toEqual([]);

    // The retired surface's panes must not come back.
    expect(container.querySelector(".page-shell")?.className).toBe("page-shell product-chart");
    expect(container.querySelector(".qmdj-footer__compact")).not.toBeNull();
    expect(container.querySelector(".observatory-hero__manifesto")).toBeNull();
    expect(container.querySelector(".observatory-hero__workspace")).toBeNull();

    // ...and neither may its retired copy. Checked on the whole rendered text so
    // a future branch cannot smuggle it back in behind a new element, while
    // allowing the explicit R3 胜天半子 cross-product ecosystem handoff link.
    const text = container.textContent ?? "";
    for (const retired of ["以身入局", "重构命运", "人生决策控制室", "关键决策树", "K 线观测"]) {
      expect(text).not.toContain(retired);
    }
    expect(screen.getAllByRole("link", { name: /胜天半子/ }).length).toBeGreaterThan(0);
  }, 60000);

  it("renames a saved 出生档案 profile", async () => {
    localStorage.setItem("qmdj-birth-library", JSON.stringify([
      { id: "seed-1", name: "旧名", profile: { calendarMode: "solar", datetime: "1990-01-01T12:00", timeZone: "Asia/Shanghai", gender: "male", timeBasis: "civil" } },
    ]));
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("button", { name: "出生档案" }));

    fireEvent.click(screen.getByRole("button", { name: "重命名旧名" }));
    fireEvent.change(screen.getByRole("textbox", { name: "重命名旧名" }), { target: { value: "新名" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(screen.queryByRole("button", { name: "重命名旧名" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重命名新名" })).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem("qmdj-birth-library") || "[]") as Array<{ name: string }>;
    expect(stored[0]?.name).toBe("新名");
  }, 60000);

  it("imports a 出生档案 JSON export into the library", async () => {
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("button", { name: "出生档案" }));

    const payload = JSON.stringify({
      format: "qmdj-birth-library-v1",
      profiles: [
        { id: "imp-1", name: "导入甲", profile: { calendarMode: "solar", datetime: "1985-05-05T08:00", timeZone: "Asia/Shanghai", gender: "female", timeBasis: "civil" } },
      ],
    });
    const input = screen.getByLabelText("导入出生档案文件");
    Object.defineProperty(input, "files", {
      value: [new File([payload], "lib.json", { type: "application/json" })],
      configurable: true,
    });
    fireEvent.change(input);

    expect(await screen.findByText(/已导入 1 条/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重命名导入甲" })).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem("qmdj-birth-library") || "[]") as Array<{ name: string }>;
    expect(stored.map((item) => item.name)).toEqual(["导入甲"]);
  }, 60000);

  it("filters 出生档案 by name and birthday and shows an empty state", async () => {
    localStorage.setItem("qmdj-birth-library", JSON.stringify([
      { id: "s-1", name: "小明", profile: { calendarMode: "solar", datetime: "1990-01-01T12:00", timeZone: "Asia/Shanghai", gender: "male", timeBasis: "civil" } },
      { id: "s-2", name: "小红", profile: { calendarMode: "solar", datetime: "2000-12-31T20:00", timeZone: "Asia/Shanghai", gender: "female", timeBasis: "civil" } },
    ]));
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("button", { name: "出生档案" }));
    const search = screen.getByLabelText("搜索出生档案");

    fireEvent.change(search, { target: { value: "小红" } });
    expect(screen.getByRole("button", { name: "重命名小红" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "重命名小明" })).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "1990" } });
    expect(screen.getByRole("button", { name: "重命名小明" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "重命名小红" })).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "查无此人" } });
    expect(screen.getByText(/没有匹配/)).toBeInTheDocument();
  }, 60000);

  it("moves the last-used 出生档案 profile to the front", async () => {
    localStorage.setItem("qmdj-birth-library", JSON.stringify([
      { id: "r-1", name: "甲", profile: { calendarMode: "solar", datetime: "1990-01-01T12:00", timeZone: "Asia/Shanghai", gender: "male", timeBasis: "civil" } },
      { id: "r-2", name: "乙", profile: { calendarMode: "solar", datetime: "1992-02-02T09:00", timeZone: "Asia/Shanghai", gender: "female", timeBasis: "civil" } },
    ]));
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("button", { name: "出生档案" }));

    fireEvent.click(screen.getByRole("button", { name: /^乙/ }));
    const stored = JSON.parse(localStorage.getItem("qmdj-birth-library") || "[]") as Array<{ name: string }>;
    expect(stored.map((item) => item.name)).toEqual(["乙", "甲"]);
  }, 60000);

  it("overwrites a saved 出生档案 profile with the current chart input", async () => {
    localStorage.setItem("qmdj-birth-library", JSON.stringify([
      { id: "o-1", name: "待更新", profile: { calendarMode: "solar", datetime: "1990-01-01T12:00", timeZone: "Asia/Shanghai", gender: "male", timeBasis: "civil" } },
    ]));
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("button", { name: "出生档案" }));

    fireEvent.click(screen.getByRole("button", { name: "更新待更新" }));
    expect(screen.getByText(/用当前盘面资料覆盖/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "覆盖" }));

    expect(screen.getByText(/已用当前盘面资料更新「待更新」/)).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem("qmdj-birth-library") || "[]") as Array<{ name: string; profile: { datetime: string } }>;
    expect(stored[0]?.name).toBe("待更新");
    expect(stored[0]?.profile.datetime).not.toBe("1990-01-01T12:00");
    expect(stored[0]?.profile.datetime).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  }, 60000);

  it("asks before deleting a 出生档案 profile", async () => {
    localStorage.setItem("qmdj-birth-library", JSON.stringify([
      { id: "d-1", name: "需要确认", profile: { calendarMode: "solar", datetime: "1990-01-01T12:00", timeZone: "Asia/Shanghai", gender: "male", timeBasis: "civil" } },
    ]));
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("button", { name: "出生档案" }));

    fireEvent.click(screen.getByRole("button", { name: "删除需要确认" }));
    expect(screen.getByText(/确认删除/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "取消删除" }));
    expect(screen.getByRole("button", { name: "重命名需要确认" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "删除需要确认" }));
    fireEvent.click(screen.getByRole("button", { name: "删除" }));
    expect(screen.getByText(/已删除「需要确认」/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("qmdj-birth-library") || "[]")).toEqual([]);
  }, 60000);

  it("reports when saving reuses an existing 出生档案 name", async () => {
    localStorage.setItem("qmdj-birth-library", JSON.stringify([
      { id: "n-1", name: "甲", profile: { calendarMode: "solar", datetime: "1990-01-01T12:00", timeZone: "Asia/Shanghai", gender: "male", timeBasis: "civil" } },
    ]));
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("button", { name: "出生档案" }));
    const nameInput = screen.getByLabelText("姓名");

    fireEvent.change(nameInput, { target: { value: "乙" } });
    fireEvent.click(screen.getByRole("button", { name: "保存当前" }));
    expect(screen.getByText(/已保存「乙」/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("qmdj-birth-library") || "[]")).toHaveLength(2);

    fireEvent.change(nameInput, { target: { value: "甲" } });
    fireEvent.click(screen.getByRole("button", { name: "保存当前" }));
    expect(screen.getByText(/已覆盖同名档案「甲」/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("qmdj-birth-library") || "[]")).toHaveLength(2);
  }, 60000);

  it("warns when renaming to an existing 出生档案 name", async () => {
    localStorage.setItem("qmdj-birth-library", JSON.stringify([
      { id: "e-1", name: "甲", profile: { calendarMode: "solar", datetime: "1990-01-01T12:00", timeZone: "Asia/Shanghai", gender: "male", timeBasis: "civil" } },
      { id: "e-2", name: "乙", profile: { calendarMode: "solar", datetime: "1992-02-02T09:00", timeZone: "Asia/Shanghai", gender: "female", timeBasis: "civil" } },
    ]));
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("button", { name: "出生档案" }));

    fireEvent.click(screen.getByRole("button", { name: "重命名乙" }));
    fireEvent.change(screen.getByRole("textbox", { name: "重命名乙" }), { target: { value: "甲" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(screen.getByText(/与既有档案同名/)).toBeInTheDocument();
  }, 60000);

  it("pins a 出生档案 profile to the front", async () => {
    localStorage.setItem("qmdj-birth-library", JSON.stringify([
      { id: "p-1", name: "甲", profile: { calendarMode: "solar", datetime: "1990-01-01T12:00", timeZone: "Asia/Shanghai", gender: "male", timeBasis: "civil" } },
      { id: "p-2", name: "乙", profile: { calendarMode: "solar", datetime: "1992-02-02T09:00", timeZone: "Asia/Shanghai", gender: "female", timeBasis: "civil" } },
    ]));
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("button", { name: "出生档案" }));

    fireEvent.click(screen.getByRole("button", { name: "置顶乙" }));
    expect(screen.getByText(/已置顶「乙」/)).toBeInTheDocument();
    expect(localStorage.getItem("qmdj-birth-library-pin")).toBe("p-2");
    expect(document.querySelectorAll(".birth-library-item")[0]?.textContent).toContain("乙");

    fireEvent.click(screen.getByRole("button", { name: "取消置顶乙" }));
    expect(localStorage.getItem("qmdj-birth-library-pin")).toBeNull();
  }, 60000);

  it("opens the 资料库 drawer with full-text search over the provenance registry", async () => {
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });

    // 资料库与当前盘面无关：任何模式下都应有入口
    fireEvent.click(screen.getByRole("button", { name: "资料库" }));

    const dialog = await screen.findByRole("dialog", { name: "出处与原文资料库" });
    expect(dialog).toBeInTheDocument();

    // 材料本体按需载入完成后（加载中先显示「正在载入原文…」），
    // 只出现在某条目"资料本体"里的片段也能搜到（太乙卷三·推迫法）
    await waitFor(() => expect(screen.queryByText("正在载入原文…")).not.toBeInTheDocument(), { timeout: 30000 });
    fireEvent.change(screen.getByLabelText("检索出处与原文"), { target: { value: "前為外迫" } });
    const expected = PROVENANCE
      .map((entry) => mergeMaterials(entry, PROVENANCE_MATERIALS))
      .filter((entry) => provenanceSearchText(entry).includes("前為外迫")).length;
    expect(expected).toBeGreaterThan(0);
    expect(screen.getByText(`命中 ${expected} / ${PROVENANCE.length} 条`)).toBeInTheDocument();

    // Escape 键与关闭按钮都可退回盘面
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "出处与原文资料库" })).not.toBeInTheDocument();
  }, 60000);

  it("keeps first load clean and opens 引导 & 高亮指引 on demand via 使用说明", async () => {
    localStorage.removeItem("qmdj-first-run-guide-dismissed");
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });

    // 布局自解释：首屏不主动贴引导横幅，也不自动弹分步指引遮罩
    expect(screen.queryByRole("complementary", { name: "第一次使用引导" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "分步指引" })).not.toBeInTheDocument();

    // 当前时间是单独的状态，读屏仍可取到它
    const timeButton = screen.getByRole("button", { name: "改时间" });
    expect(timeButton).toHaveAccessibleDescription(/当前盘面时间.*\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    expect(screen.getByText("当前盘面时间")).toBeVisible();

    // 用户按需点击「使用说明」时才展开引导与高亮指引
    fireEvent.click(screen.getByRole("button", { name: "使用说明" }));
    const guide = screen.getByRole("complementary", { name: "第一次使用引导" });
    expect(guide).toBeInTheDocument();
    expect(guide.textContent ?? "").toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);

    fireEvent.click(screen.getByRole("button", { name: "高亮指引" }));
    const tour = screen.getByRole("dialog", { name: "分步指引" });
    expect(tour).toBeInTheDocument();
    expect(screen.getByText("1 / 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "跳过" }));
    expect(screen.queryByRole("dialog", { name: "分步指引" })).not.toBeInTheDocument();

    // 「现在就去改时间」直接打开排盘资料面板
    fireEvent.click(screen.getByRole("button", { name: "现在就去改时间" }));
    expect(screen.getByRole("tab", { name: "单张" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "取消" }));

    // 关闭后收起引导
    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    expect(screen.queryByRole("complementary", { name: "第一次使用引导" })).not.toBeInTheDocument();
  }, 60000);

  it("在非奇门体系里也能直接前后推移排盘时间", async () => {
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    fireEvent.click(screen.getByRole("tab", { name: "八字" }));

    const stepper = await screen.findByRole("group", { name: "快速调整排盘时间" });
    expect(stepper).toBeInTheDocument();
    expect(screen.getByLabelText("盘面时间快速调整").textContent ?? "").toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    for (const label of ["− 时辰", "+ 时辰", "− 1天", "+ 1天"]) {
      expect(screen.getByRole("button", { name: label })).toBeEnabled();
    }
  }, 60000);

  it("consolidates secondary utilities and Trinity links into an Escape-closable 工具 popover menu", async () => {
    const { container } = render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });

    // Strict DESIGN.md subtraction gates: <= 5 top-level desktop anchors, no dead agent-entry
    // node, no duplicate desktop qimen-handoff-card, and single primary login control in header.
    const hero = container.querySelector("header.observatory-hero");
    expect(hero).not.toBeNull();
    expect(hero?.children.length).toBeLessThanOrEqual(5);
    expect(container.querySelector(".observatory-hero__agent-entry")).toBeNull();
    expect(container.querySelector(".qimen-handoff-card")).toBeNull();

    const toolsTrigger = screen.getByRole("button", { name: "工具" });
    expect(toolsTrigger).toHaveAttribute("aria-haspopup", "menu");
    expect(toolsTrigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toolsTrigger);
    expect(toolsTrigger).toHaveAttribute("aria-expanded", "true");

    const menu = screen.getByRole("menu", { name: "工具箱" });
    expect(menu).toHaveClass("is-open");
    expect(menu.textContent).toContain("复制盘面资料");
    expect(menu.textContent).toContain("出生档案");
    expect(menu.textContent).toContain("用户中心与额度");
    expect(menu.textContent).toContain("资料库");
    expect(menu.textContent).toContain("使用说明");
    expect(menu.textContent).toContain("手机 App");
    expect(menu.textContent).toContain("测评中心");
    expect(menu.textContent).toContain("胜天半子");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(toolsTrigger).toHaveAttribute("aria-expanded", "false");
    expect(menu).not.toHaveClass("is-open");
  }, 60000);

  it("renders native mobile H5 swipe strip, single-row Horological Time Bar, and merged single-header AI sheet at <= 720px", async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(max-width: 720px)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    try {
      const { container } = render(<AppShell platformConfig={{
        baseUrl: "https://platform.singseq.com",
        productCode: "qimen",
      }} />);

      expect(await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 })).toBeInTheDocument();
      expect(container.querySelector('.page-shell[data-shell="mobile"]')).not.toBeNull();

      // 1. All 23 tabs in one native horizontal swipe strip without ‹ › / 1/8 pagination chrome
      expect(container.querySelectorAll("[data-tabkey]")).toHaveLength(23);
      expect(screen.queryByRole("button", { name: "上一页体系标签" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "下一页体系标签" })).not.toBeInTheDocument();

      // 2. Single-row 40px Horological Time Bar with ‹ 时辰 | timestamp ▾ | 时辰 ›
      expect(container.querySelector(".mobile-hero .chart-toolbar__readout")).toBeNull();
      const timeBar = container.querySelector(".mobile-time-bar");
      expect(timeBar).not.toBeNull();
      expect(screen.getByRole("button", { name: "上一时辰" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "下一时辰" })).toBeInTheDocument();
      const centerTimeBtn = container.querySelector<HTMLButtonElement>("#mobile-chart-time");
      expect(centerTimeBtn).not.toBeNull();

      // Tapping center opens the time picker sheet containing ±1天 controls
      fireEvent.click(centerTimeBtn!);
      expect(await screen.findByRole("dialog", { name: "调整盘面" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "− 1天" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "+ 1天" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "取消" }));

      // 3. Bottom dock keeps accessible names and opens single-header merged AI sheet
      expect(screen.getByRole("button", { name: "复制盘面资料" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /盘面分析/ }));
      const aiDialog = await screen.findByRole("dialog", { name: "盘面分析台" });
      expect(aiDialog).toHaveAttribute("data-mobile-sheet", "true");
      expect(aiDialog.querySelector(".chart-analysis-drawer__header")).toBeNull();
      expect(aiDialog.querySelectorAll("header")).toHaveLength(1);
      expect(screen.getByRole("heading", { name: "AI 解盘" })).toBeInTheDocument();
      expect(within(aiDialog).getByRole("button", { name: "关闭盘面分析" })).toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  }, 60000);
});
