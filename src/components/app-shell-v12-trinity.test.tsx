// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TRINITY_STORAGE_KEY } from "@/lib/trinity-context";
import { AppShell } from "./app-shell";

vi.mock("@/vendor/react-iztro", () => ({
  Iztrolabe: () => <div data-testid="iztrolabe" />,
}));

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

if (typeof Element !== "undefined" && !Element.prototype.scrollTo) {
  Element.prototype.scrollTo = () => {};
}

const originalMatchMedia = window.matchMedia;

function mockMobileViewport(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query === "(max-width: 720px)" ? matches : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe("AppShell V12 Unified Mobile Shell & TrinityContext Flywheel", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("qmdj-guided-tour-seen", "1");
    window.history.replaceState(null, "", "/paipan");
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    window.matchMedia = originalMatchMedia;
    window.history.replaceState(null, "", "/paipan");
  });

  it("auto-opens CBT Sanctuary on 心理倾诉 with calm-focus stage, zero circular GAD-7 CTA, forward Shengtian CTA, dialog focus, and guest 1-turn CBT notice", async () => {
    mockMobileViewport(true);
    window.history.replaceState(
      null,
      "",
      "/paipan?tab=cbt&from=assessment&mood=anxious&scale=gad7&score=14/21",
    );

    render(
      <AppShell
        platformConfig={{
          baseUrl: "https://platform.singseq.com",
          productCode: "qimen",
        }}
      />,
    );

    const dialog = await screen.findByRole("dialog", { name: "盘面分析台" }, { timeout: 30000 });
    expect(within(dialog).getByRole("tab", { name: "心理倾诉" })).toHaveAttribute("aria-selected", "true");
    expect(within(dialog).getByRole("button", { name: "焦虑" })).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).getByRole("button", { name: /静心工具/ })).toHaveAttribute("aria-expanded", "true");
    expect(within(dialog).getByRole("region", { name: "静心疗愈工具面板" })).toBeInTheDocument();

    // P0 calm-focus stage attribute prevents breathing ring from being crushed on mobile
    const rootEl = dialog.querySelector('[data-agent-conversation="root"]');
    expect(rootEl).toHaveAttribute("data-calm-focus", "true");

    // P1: Focused CBT Sanctuary intake hides irrelevant divination modes ('出生校时', '重新排盘')
    expect(within(dialog).queryByRole("tab", { name: "出生校时" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("tab", { name: "重新排盘" })).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole("tab")).toHaveLength(3 + 4); // 3 conversation tabs + 4 calm tool tabs

    // P1: Chat composer stays accessible even during calm-focus so distressed users can type immediately
    expect(within(dialog).getByLabelText("发送给 Agent 的问题")).toBeInTheDocument();

    // P2: Private CBT Sanctuary header hides Qimen PNG 分享 button & focuses dialog container cleanly
    expect(within(dialog).queryByRole("button", { name: /分享/ })).not.toBeInTheDocument();
    const historyBtn = within(dialog).getByRole("button", { name: "历史" });
    expect(document.activeElement).not.toBe(historyBtn);

    // Warm contextual reception banner
    expect(
      within(dialog).getByText("已承接你在测评中心的 [GAD-7 14/21] 状态 · 先做 19 秒 4-7-8 呼吸降噪"),
    ).toBeInTheDocument();

    // P1: NO circular GAD-7 CTA when arriving from Assessment Center; instead offer post-breathing Shengtian link once BELOW calm-tools-panel
    expect(
      within(dialog).queryByRole("link", { name: /3 分钟量化此刻负荷 \(WHO-5 \/ GAD-7\)/ }),
    ).not.toBeInTheDocument();
    const forwardLinks = within(dialog).getAllByRole("link", {
      name: /带着平稳状态去胜天半子理清现实抉择/,
    });
    expect(forwardLinks).toHaveLength(1);
    const calmPanel = within(dialog).getByRole("region", { name: "静心疗愈工具面板" });
    expect(
      calmPanel.compareDocumentPosition(forwardLinks[0]) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const forwardUrlStr = forwardLinks[0].getAttribute("href") ?? "";
    expect(forwardUrlStr.length).toBeLessThan(800);
    expect(forwardUrlStr).not.toContain("isWuBuYuShi");
    const forwardUrl = new URL(forwardUrlStr);
    expect(forwardUrl.origin).toBe("https://shengtian.singseq.com");
    expect(forwardUrl.searchParams.get("from")).toBe("qmdj");
    expect(forwardUrl.searchParams.get("mood")).toBe("anxious");
    expect(forwardUrl.searchParams.get("scale")).toBe("gad7");
    expect(forwardUrl.searchParams.get("score")).toBe("14/21");
    // P2: Uncharted Assessment -> CBT arrival omits default wall-clock Qimen mode/chart
    expect(forwardUrl.searchParams.get("mode")).toBeNull();
    expect(forwardUrl.searchParams.get("chart")).toBeNull();

    // P2: Unauthenticated CBT offers 1 free guest grounding reflection turn instead of a hard login wall
    expect(dialog.textContent).toContain("免登录可免费体验 1 轮 CBT 情绪降噪引导");

    // Non-medical disclaimer & 24h crisis hotlines remain prominent
    expect(dialog.textContent).toContain("12356");
    expect(dialog.textContent).toContain("400-161-9995");
    expect(dialog.textContent).toContain("非医疗诊断");

    // Persisted to sessionStorage and cleaned from URL
    const stored = JSON.parse(sessionStorage.getItem(TRINITY_STORAGE_KEY) ?? "{}");
    expect(stored.scale).toBe("gad7");
    expect(stored.score).toBe("14/21");
    expect(window.location.search).toBe("");
  }, 60000);

  it("shows organic distressed CBT Assessment load CTA exactly once (no duplicates, no orphaned middot)", async () => {
    mockMobileViewport(true);

    render(
      <AppShell
        platformConfig={{
          baseUrl: "https://platform.singseq.com",
          productCode: "qimen",
        }}
      />,
    );

    expect(await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "CBT静室" }));
    const dialog = await screen.findByRole("dialog", { name: "盘面分析台" });

    // Select distressed mood organically (not from assessment)
    fireEvent.click(within(dialog).getByRole("button", { name: "焦虑" }));
    const loadLinks = within(dialog).getAllByRole("link", {
      name: /3 分钟量化此刻负荷 \(WHO-5 \/ GAD-7\)/,
    });
    expect(loadLinks).toHaveLength(1);
    const loadUrl = new URL(loadLinks[0].getAttribute("href") ?? "");
    expect(loadUrl.origin).toBe("https://assessment.singseq.com");
    expect(loadUrl.searchParams.get("test")).toBe("gad7");
    expect(loadUrl.searchParams.get("from")).toBe("qmdj");
    expect(loadUrl.searchParams.get("mood")).toBe("anxious");
  }, 60000);

  it("auto-applies inbound birthDate/birthTime/gender & switches to Bazi with live outbound Trinity CTAs", async () => {
    mockMobileViewport(true);
    window.history.replaceState(
      null,
      "",
      "/paipan?birthDate=1996-08-15&birthTime=14:30&gender=male&view=bazi",
    );

    const { container } = render(
      <AppShell
        platformConfig={{
          baseUrl: "https://platform.singseq.com",
          productCode: "qimen",
        }}
      />,
    );

    expect(await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 })).toBeInTheDocument();
    expect(container.querySelector('.page-shell[data-mode="bazi"]')).not.toBeNull();
    expect(container.querySelector("#mobile-chart-time")?.textContent).toContain("1996-08-15 14:30");

    // P1: Bazi keeps Trinity CTAs inside the scroll flow (.bazi-trinity-bar) without a duplicate pinned strip clipping 流年
    expect(container.querySelector(".mobile-trinity-strip")).toBeNull();
    const baziBar = container.querySelector<HTMLElement>(".bazi-trinity-bar");
    expect(baziBar).not.toBeNull();

    // P1: Bazi pair sub-tab starts clean ("等待第二张盘面") without bogus 0 分 or from=zhiji links
    fireEvent.click(screen.getByRole("tab", { name: "合盘" }));
    expect(screen.getByText("等待第二张盘面")).toBeInTheDocument();
    expect(container.querySelector('a[href*="from=zhiji"]')).toBeNull();

    const mbtiLink = within(baziBar!).getByRole("link", { name: /用当前八字盲测 MBTI 命中率/ });
    const mbtiUrl = new URL(mbtiLink.getAttribute("href") ?? "");
    expect(mbtiUrl.origin).toBe("https://assessment.singseq.com");
    expect(mbtiUrl.searchParams.get("view")).toBe("bazi");
    expect(mbtiUrl.searchParams.get("from")).toBe("qmdj");
    expect(mbtiUrl.searchParams.get("birthDate")).toBe("1996-08-15");
    expect(mbtiUrl.searchParams.get("birthTime")).toBe("14:30");
    expect(mbtiUrl.searchParams.get("gender")).toBe("male");
    expect(mbtiUrl.searchParams.get("dayMaster")).toBeTruthy();

    const shengtianLink = within(baziBar!).getByRole("link", { name: /带此盘局去胜天半子推演现实抉择/ });
    const stUrl = new URL(shengtianLink.getAttribute("href") ?? "");
    expect(stUrl.origin).toBe("https://shengtian.singseq.com");
    expect(stUrl.searchParams.get("from")).toBe("qmdj");
    expect(stUrl.searchParams.get("birthDate")).toBe("1996-08-15");
    expect(stUrl.searchParams.get("dayMaster")).toBeTruthy();
  }, 60000);

  it("displays a sleek dismissible Shengtian topic banner inside AI Sheet when arriving from shengtian", async () => {
    mockMobileViewport(true);
    window.history.replaceState(
      null,
      "",
      `/paipan?from=shengtian&topic=${encodeURIComponent("3个Offer怎么选")}`,
    );

    render(
      <AppShell
        platformConfig={{
          baseUrl: "https://platform.singseq.com",
          productCode: "qimen",
        }}
      />,
    );

    const dialog = await screen.findByRole("dialog", { name: "盘面分析台" }, { timeout: 30000 });
    expect(within(dialog).getByText("「3个Offer怎么选」")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "关闭胜天半子议题提示" }));
    expect(within(dialog).queryByText("「3个Offer怎么选」")).not.toBeInTheDocument();
  }, 60000);

  it("moves Qimen summary details into 盘面详表 Bottom Sheet and houses Trinity Switcher + ICP colophon in 工具 menu on mobile", async () => {
    mockMobileViewport(true);

    const { container } = render(
      <AppShell
        platformConfig={{
          baseUrl: "https://platform.singseq.com",
          productCode: "qimen",
        }}
      />,
    );

    expect(await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 })).toBeInTheDocument();

    // Main mobile Qimen canvas keeps 9-palace grid pure without sprawling SummaryStrip below it
    expect(container.querySelector(".qimen-board-info")).toBeNull();

    // Above-the-fold mobile Trinity conversion strip is visible on Qimen without scrolling
    const strip = container.querySelector<HTMLElement>(".mobile-trinity-strip");
    expect(strip).not.toBeNull();
    const stripMbtiLink = within(strip!).getByRole("link", { name: /八字盲测 MBTI/ });
    const stripMbtiUrl = new URL(stripMbtiLink.getAttribute("href") ?? "");
    expect(stripMbtiUrl.toString()).toBe("https://assessment.singseq.com/?view=bazi&from=qmdj");
    // P0: Default wall-clock Qimen mode must NOT pass current clock timestamp as user's birthDate/birthTime/dayMaster
    expect(stripMbtiUrl.searchParams.get("birthDate")).toBeNull();
    expect(stripMbtiUrl.searchParams.get("birthTime")).toBeNull();
    expect(stripMbtiUrl.searchParams.get("dayMaster")).toBeNull();
    const stripStLink = within(strip!).getByRole("link", { name: /带此盘去胜天半子/ });
    const stripStHref = stripStLink.getAttribute("href") ?? "";
    expect(stripStHref.length).toBeLessThan(800);
    expect(stripStHref).not.toContain("isWuBuYuShi");
    const stripStUrl = new URL(stripStHref);
    expect(stripStUrl.origin).toBe("https://shengtian.singseq.com");
    expect(stripStUrl.searchParams.get("birthDate")).toBeNull();

    // Bottom TabBar has 盘面详表, CBT静室, AI解盘, 改时间
    const tabBar = screen.getByRole("navigation", { name: "排盘操作" });
    expect(within(tabBar).getByText("盘面详表")).toBeInTheDocument();
    expect(within(tabBar).getByRole("button", { name: "CBT静室" })).toBeInTheDocument();
    expect(within(tabBar).getByRole("button", { name: /AI 解盘/ })).toBeInTheDocument();
    expect(within(tabBar).getByRole("button", { name: /改时间/ })).toBeInTheDocument();

    // Tapping 盘面详表 opens Bottom Sheet with SummaryStrip & clean non-polluted Trinity CTAs
    fireEvent.click(within(tabBar).getByRole("button", { name: "复制盘面资料" }));
    const materialsDialog = await screen.findByRole("dialog", { name: "盘面资料" });
    expect(within(materialsDialog).getByLabelText("局数与节气总览")).toBeInTheDocument();
    expect(within(materialsDialog).getByLabelText("值符值使与驿马")).toBeInTheDocument();
    const sheetMbtiLink = within(materialsDialog).getByRole("link", { name: /八字盲测 MBTI 命中率/ });
    expect(sheetMbtiLink.getAttribute("href")).toBe("https://assessment.singseq.com/?view=bazi&from=qmdj");
    fireEvent.click(within(materialsDialog).getByRole("button", { name: "关闭盘面资料" }));

    // Top-right 生态/工具 popover houses Unified Trinity Switcher + ICP Colophon
    fireEvent.click(screen.getByRole("button", { name: "生态/工具" }));
    const menu = screen.getByRole("menu", { name: "工具箱" });
    expect(menu.textContent).toContain("知几 · 当前");
    expect(menu.textContent).toContain("测评中心");
    expect(menu.textContent).toContain("胜天半子");
    expect(menu.textContent).toContain("鄂ICP备2026026686号-1");
    expect(menu.textContent).toContain("contact@singseq.com");

    // Billing link inside ProductAccountCenter always points to platform.singseq.com/account?product=qimen
    const billingLink = container.querySelector<HTMLAnchorElement>('a[href*="/account?product="]');
    expect(billingLink?.getAttribute("href")).toBe("https://platform.singseq.com/account?product=qimen");
  }, 60000);

  it("restores CBT Sanctuary open state across page reload and forwards trinityContext in /api/agent POST body", async () => {
    mockMobileViewport(true);
    window.history.replaceState(
      null,
      "",
      `/paipan?tab=cbt&from=assessment&mood=anxious&scale=gad7&score=14/21&profileNote=${encodeURIComponent("易过度推演最坏情况")}`,
    );

    const firstRender = render(
      <AppShell
        platformConfig={{
          baseUrl: "https://platform.singseq.com",
          productCode: "qimen",
        }}
      />,
    );

    const firstDialog = await screen.findByRole("dialog", { name: "盘面分析台" }, { timeout: 30000 });
    expect(within(firstDialog).getByText(/GAD-7 14\/21/)).toBeInTheDocument();
    expect(window.location.search).toBe("");

    // Simulate full browser reload on cleaned /paipan URL (sessionStorage persists)
    firstRender.unmount();

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === "/api/agent") {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(`${JSON.stringify({ type: "message_start", id: "m1" })}\n`));
            controller.enqueue(encoder.encode(`${JSON.stringify({ type: "text_delta", text: "我看到你现在 GAD-7 偏高，先一起慢下来。" })}\n`));
            controller.enqueue(encoder.encode(`${JSON.stringify({ type: "message_done" })}\n`));
            controller.close();
          },
        });
        return new Response(stream, { status: 200, headers: { "Content-Type": "application/x-ndjson" } });
      }
      return new Response(JSON.stringify({ error: "unauthenticated" }), { status: 401 });
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      render(
        <AppShell
          platformConfig={{
            baseUrl: "https://platform.singseq.com",
            productCode: "qimen",
          }}
        />,
      );

      // P1: Reload restores CBT Sanctuary open with banner & counseling tab active
      const reloadedDialog = await screen.findByRole("dialog", { name: "盘面分析台" }, { timeout: 30000 });
      expect(within(reloadedDialog).getByRole("tab", { name: "心理倾诉" })).toHaveAttribute("aria-selected", "true");
      expect(within(reloadedDialog).getByText(/GAD-7 14\/21/)).toBeInTheDocument();

      // P0: Sending a CBT message genuinely posts trinityContext in POST /api/agent body
      const input = within(reloadedDialog).getByLabelText("发送给 Agent 的问题");
      fireEvent.change(input, { target: { value: "我一直在想最坏的结果" } });
      fireEvent.click(within(reloadedDialog).getByRole("button", { name: /免费体验 CBT/ }));

      await vi.waitFor(() => {
        const agentCall = fetchMock.mock.calls.find(([url]) => url === "/api/agent");
        expect(agentCall).toBeDefined();
        const body = JSON.parse(String(agentCall?.[1]?.body ?? "{}")) as {
          conversationMode?: string;
          trinityContext?: Record<string, unknown>;
        };
        expect(body.conversationMode).toBe("counseling");
        expect(body.trinityContext).toMatchObject({
          from: "assessment",
          mood: "anxious",
          scale: "gad7",
          score: "14/21",
          profileNote: "易过度推演最坏情况",
        });
      });

      // Explicitly closing CBT Sanctuary via × prevents forced reopen on a subsequent reload
      fireEvent.click(within(reloadedDialog).getByRole("button", { name: "关闭盘面分析" }));
      expect(screen.queryByRole("dialog", { name: "盘面分析台" })).not.toBeInTheDocument();
      cleanup();

      render(
        <AppShell
          platformConfig={{
            baseUrl: "https://platform.singseq.com",
            productCode: "qimen",
          }}
        />,
      );
      expect(await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 })).toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "盘面分析台" })).not.toBeInTheDocument();
    } finally {
      globalThis.fetch = originalFetch;
    }
  }, 60000);

  it("clears transient tab/view on manual mode switch so reloading does not hijack Qimen back to Bazi", async () => {
    mockMobileViewport(true);
    window.history.replaceState(
      null,
      "",
      "/paipan?tab=bazi&from=assessment&birthDate=1996-08-15&birthTime=14:30&gender=male",
    );

    const first = render(
      <AppShell
        platformConfig={{
          baseUrl: "https://platform.singseq.com",
          productCode: "qimen",
        }}
      />,
    );

    expect(await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 })).toBeInTheDocument();
    expect(first.container.querySelector('.page-shell[data-mode="bazi"]')).not.toBeNull();
    expect(window.location.search).toBe("?mode=bazi");

    // Manually switch to 奇门
    fireEvent.click(screen.getByRole("tab", { name: "奇门" }));
    expect(first.container.querySelector('.page-shell[data-mode="qimen"]')).not.toBeNull();
    expect(window.location.search).toBe("");

    const storedAfterSwitch = JSON.parse(sessionStorage.getItem(TRINITY_STORAGE_KEY) ?? "{}");
    expect(storedAfterSwitch.tab).toBeUndefined();
    expect(storedAfterSwitch.view).toBeUndefined();
    expect(storedAfterSwitch.birthDate).toBe("1996-08-15");

    // Simulate full browser reload on /paipan
    first.unmount();
    const reloaded = render(
      <AppShell
        platformConfig={{
          baseUrl: "https://platform.singseq.com",
          productCode: "qimen",
        }}
      />,
    );

    expect(await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 })).toBeInTheDocument();
    expect(reloaded.container.querySelector('.page-shell[data-mode="qimen"]')).not.toBeNull();
    expect(reloaded.container.querySelector('.page-shell[data-mode="bazi"]')).toBeNull();
  }, 60000);

  it("renders a concise instant value preview card in Desktop AI sidebar with 1-click free CBT entry", async () => {
    mockMobileViewport(false);

    render(
      <AppShell
        platformConfig={{
          baseUrl: "https://platform.singseq.com",
          productCode: "qimen",
        }}
      />,
    );

    expect(await screen.findByRole("heading", { name: "知几" }, { timeout: 30000 })).toBeInTheDocument();
    const previewCard = screen.getByRole("region", { name: "盘面速览与免费静心体验" });
    expect(previewCard).toBeInTheDocument();
    expect(previewCard.textContent).toContain("当前盘面速览");
    expect(previewCard.textContent).toContain("免登录体验 1 轮 CBT");

    // Clicking the preview CTA switches to CBT counseling, opens 4-7-8 breathing, and hides 分享图
    fireEvent.click(within(previewCard).getByRole("button", { name: /免费体验 CBT/ }));
    expect(screen.getByRole("tab", { name: "心理倾诉" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "静心疗愈工具面板" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /分享/ })).not.toBeInTheDocument();
  }, 60000);
});
