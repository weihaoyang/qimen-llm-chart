// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    expect(screen.getByRole("combobox", { name: "对话方式" })).toBeInTheDocument();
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

    fireEvent.click(screen.getByRole("button", { name: "关闭资料库" }));
    expect(screen.queryByRole("dialog", { name: "出处与原文资料库" })).not.toBeInTheDocument();
  }, 60000);

  it("guides first-time users to 改时间 and 复制盘面资料", async () => {
    localStorage.removeItem("qmdj-first-run-guide-dismissed");
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });

    // 首次进入就能看到引导，且直接点名两个"找不到"的入口
    const guide = screen.getByRole("complementary", { name: "第一次使用引导" });
    expect(guide).toBeInTheDocument();
    expect(screen.getByText("第一次用？四步上手")).toBeInTheDocument();
    // 引导里直接写出「当前盘面是哪一份」
    expect(guide.textContent ?? "").toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    // 当前时间是单独的状态，不混进动作的名称，读屏仍可取到它。
    const timeButton = screen.getByRole("button", { name: "改时间" });
    expect(timeButton).toHaveAccessibleDescription(/当前盘面时间.*\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    expect(screen.getByText("当前盘面时间")).toBeVisible();
    // 「带我走一遍」= 分步高亮指引：把「在哪点」逐个指出来
    fireEvent.click(screen.getByRole("button", { name: /带我走一遍/ }));
    const tour = screen.getByRole("dialog", { name: "分步指引" });
    expect(tour).toBeInTheDocument();
    expect(screen.getByText(`1 / 4`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "跳过" }));
    expect(screen.queryByRole("dialog", { name: "分步指引" })).not.toBeInTheDocument();
    // 桌面端要点明「右侧就是 AI 对话区」，并给容易误解的入口加用途提示
    expect(screen.getByText(/右侧是 AI 对话区/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "出生档案" }).getAttribute("title") ?? "").toContain("导入 / 导出");
    // AI 面板已收敛：默认模式下不再有重复的「盘面分析」抽屉按钮
    expect(screen.queryByRole("button", { name: /盘面分析/ })).not.toBeInTheDocument();
    // 「现在就去改时间」是真按钮：点它应直接打开排盘资料面板
    fireEvent.click(screen.getByRole("button", { name: "现在就去改时间" }));
    expect(screen.getByRole("tab", { name: "单张" })).toBeInTheDocument();

    // 关闭后持久化隐藏，并用「使用说明」重新打开
    fireEvent.click(screen.getByRole("button", { name: "知道了，不再显示" }));
    expect(screen.queryByRole("complementary", { name: "第一次使用引导" })).not.toBeInTheDocument();
    expect(localStorage.getItem("qmdj-first-run-guide-dismissed")).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: "使用说明" }));
    expect(screen.getByRole("complementary", { name: "第一次使用引导" })).toBeInTheDocument();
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
    // 排盘时间就显示在步进器旁，四个推移按钮（−/+ 时辰、−/+ 1 天）都可用
    expect(screen.getByLabelText("盘面时间快速调整").textContent ?? "").toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    for (const label of ["− 时辰", "+ 时辰", "− 1天", "+ 1天"]) {
      expect(screen.getByRole("button", { name: label })).toBeEnabled();
    }
  }, 60000);

  it("首次进入自动走一次分步指引，且只自动一次", async () => {
    localStorage.removeItem("qmdj-guided-tour-seen");
    render(<AppShell platformConfig={{
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
    }} />);

    await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 });
    // 首次进入会自动弹出（延迟 1.2s 让页面先稳定），并记下"已走过"
    expect(await screen.findByRole("dialog", { name: "分步指引" }, { timeout: 5000 })).toBeInTheDocument();
    expect(localStorage.getItem("qmdj-guided-tour-seen")).toBe("1");
    expect(screen.getByText(`1 / ${4}`)).toBeInTheDocument();

    // 跳过之后不再出现（也不会在本次会话里重弹）
    fireEvent.click(screen.getByRole("button", { name: "跳过" }));
    expect(screen.queryByRole("dialog", { name: "分步指引" })).not.toBeInTheDocument();
  }, 60000);
});
