// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildChart } from "@/lib/qimen/chart";
import type { KlinePoint, KlineSeries } from "@/lib/qimen/kline";
import type { NormalizedQimenChart } from "@/lib/qimen/types";
import { AgentConversation } from "./agent-conversation";
import { AppShell } from "./app-shell";
import { ChartWorkbenchEntry } from "./app-shell-entry";
import { FirstRunGuide } from "./first-run-guide";
import { KlinePanel } from "./kline-panel";
import { PalaceCard } from "./palace-card";
import { PalaceGrid } from "./palace-grid";

vi.mock("@/vendor/react-iztro", () => ({
  Iztrolabe: () => <div data-testid="iztrolabe" />,
}));

vi.mock("recharts", async () => {
  const actual = await vi.importActual<typeof import("recharts")>("recharts");
  const react = await import("react");
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactElement }) =>
      react.cloneElement(children as ReactElement<{ width?: number; height?: number }>, {
        width: 800,
        height: 320,
      }),
  };
});

beforeAll(() => {
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

beforeEach(() => {
  localStorage.setItem("qmdj-guided-tour-seen", "1");
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState({}, "", "/paipan");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Zhiji live bug regressions and R3 cross-product handoff", () => {
  it("PalaceGrid and PalaceCard render 中元 without the 中元元 duplicate typo", () => {
    const baseChart = buildChart({
      datetime: "2026-06-21T12:00",
      timeZone: "Asia/Shanghai",
    });

    const zhongYuanChart: NormalizedQimenChart = {
      ...baseChart,
      raw: {
        ...baseChart.raw,
        yuan: "中元",
      },
    };

    const { container } = render(
      <PalaceGrid chart={zhongYuanChart} selectedPalace={null} onSelectPalace={vi.fn()} />,
    );

    expect(container.textContent).toContain("中元");
    expect(container.textContent).not.toContain("中元元");

    for (const pos of [1, 2, 3, 4, 5, 6, 7, 8, 9] as const) {
      const card = render(
        <PalaceCard
          palace={zhongYuanChart.palaceMap[pos]}
          hiddenStem={zhongYuanChart.hiddenStemsByPalace[pos]}
          isSelected={false}
          onSelect={vi.fn()}
        />,
      );
      expect(card.container.textContent).not.toContain("中元元");
      card.unmount();
    }
  });

  it("FirstRunGuide renders bold <strong>右侧就是 AI 对话区</strong> with zero literal markdown **", () => {
    const { container } = render(
      <FirstRunGuide
        open={true}
        profileSummary="北京 · 2026-12-25 12:00"
        onDismiss={vi.fn()}
        onOpenTimeSettings={vi.fn()}
      />,
    );

    const strongEl = screen.getByText("右侧就是 AI 对话区");
    expect(strongEl.tagName).toBe("STRONG");
    expect(container.textContent).not.toContain("**");
  });

  it("ChartWorkbenchEntry defaults initial chart time to the current year instead of 2000-01-01", async () => {
    vi.stubEnv("PLATFORM_BASE_URL", "https://platform.singseq.com");
    vi.stubEnv("PLATFORM_PRODUCT_CODE", "qimen");
    vi.stubEnv("PLATFORM_OAUTH_CLIENT_ID", "8766d44c460e495994ec6f2011cfcbf2");

    const currentYear = String(new Date().getFullYear());
    const { container } = render(<ChartWorkbenchEntry />);

    await waitFor(
      () => {
        const timeEl = container.querySelector("#desktop-chart-time");
        expect(timeEl).not.toBeNull();
        expect(timeEl?.textContent ?? "").toContain(currentYear);
        expect(timeEl?.textContent ?? "").not.toContain("2000-01-01");
      },
      { timeout: 30000 },
    );

    expect(container.textContent).not.toContain("中元元");
    expect(container.querySelector(".first-run-guide")?.textContent ?? "").not.toContain("**");
    expect(container.textContent).not.toContain("无可用额度");
    expect(container.textContent).toContain("鄂ICP备2026026686号-1");
    expect(container.textContent).toContain("contact@singseq.com");
  }, 60000);

  it("shows a clear login CTA instead of 无可用额度 when unauthenticated, and links to Shengtian", () => {
    const onLogin = vi.fn();
    const { container } = render(
      <AgentConversation
        mode="qimen"
        structuredText="阳遁三局 · 值符天辅 · 值使杜门"
        jsonPayload='{"ju":"阳遁3局"}'
        agentAngles={[
          {
            label: "事业决策",
            question: "当前岗位去留如何判断？",
            description: "结合盘面线索评估岗位去留",
            evidence: ["值符", "值使"],
          },
        ]}
        agentQuestion="今年是否适合换工作"
        defaultAgentQuestion="请分析当前局象"
        agentResult=""
        agentResultCopied={false}
        agentModel={null}
        agentLoading={false}
        agentError={null}
        agentConversation={[]}
        agentFollowUps={[]}
        agentUsageAvailable={0}
        agentUsageConsumed={0}
        platformStatus="unauthenticated"
        literatureContext=""
        copyState="idle"
        onAgentQuestionChange={vi.fn()}
        onAgentAnalyze={vi.fn()}
        onCopyResult={async () => {}}
        onCopyText={async () => {}}
        onCopyJson={async () => {}}
        onLogin={onLogin}
      />,
    );

    expect(container.textContent).not.toContain("无可用额度");
    const loginButtons = screen.getAllByRole("button", { name: /登录/ });
    expect(loginButtons.length).toBeGreaterThan(0);
    fireEvent.click(loginButtons[0]);
    expect(onLogin).toHaveBeenCalled();

    const handoffLink = screen.getByRole("link", { name: /带入胜天半子/ }) as HTMLAnchorElement;
    const url = new URL(handoffLink.href);
    expect(url.origin).toBe("https://shengtian.singseq.com");
    expect(url.searchParams.get("from")).toBe("zhiji");
    expect(url.searchParams.get("mode")).toBe("qimen");
    expect(url.searchParams.get("seed") || url.searchParams.get("topic")).toBeTruthy();
  });

  it("KlinePanel exposes a valid 带入胜天半子 · 推演现实方案 → handoff link", () => {
    const points: KlinePoint[] = Array.from({ length: 10 }, (_, index) => {
      const year = 2022 + index;
      const close = 50 + index;
      return {
        index,
        datetime: `${year}-01-01T00:00`,
        open: close - 2,
        high: close + 3,
        low: close - 3,
        close,
        score: close,
        delta: 2,
        phase: "上行",
        label: `Y${year}`,
        keyPoint: "关键转折",
        prediction: "稳步推进现实方案。",
        evidence: ["大运乙卯", "流年丙午"],
      };
    });

    const series: KlineSeries = {
      kind: "life",
      title: "人生 K 线",
      disclaimer: "传统文化参考",
      methodology: "条件趋势参考",
      points,
      keyPoints: [],
      sourceCount: 10,
    };

    render(
      <KlinePanel
        life={series}
        relationship={{ ...series, kind: "relationship" }}
        aiContent="当前周期适合稳健推进现实抉择"
        loading={false}
        onAnalyze={vi.fn()}
        now={new Date("2026-06-01T00:00:00Z")}
      />,
    );

    const handoffLink = screen.getByRole("link", { name: /带入胜天半子/ }) as HTMLAnchorElement;
    const url = new URL(handoffLink.href);
    expect(url.origin).toBe("https://shengtian.singseq.com");
    expect(url.searchParams.get("from")).toBe("zhiji");
    expect(url.searchParams.get("seed")).toBeTruthy();
  });

  it("AppShell consumes inbound ?from=shengtian&topic=... with reference notice", async () => {
    window.history.replaceState(
      {},
      "",
      `/paipan?from=shengtian&topic=${encodeURIComponent("是否应该接受B轮创业公司Offer")}`,
    );

    const { container } = render(
      <AppShell
        platformConfig={{
          baseUrl: "https://platform.singseq.com",
          productCode: "qimen",
          clientId: "8766d44c460e495994ec6f2011cfcbf2",
        }}
        initialNowIso={new Date().toISOString()}
      />,
    );

    await waitFor(
      () => {
        expect(container.textContent).toContain("胜天半子");
        expect(container.textContent).toContain("传统文化");
      },
      { timeout: 30000 },
    );

    const cleaned = new URLSearchParams(window.location.search);
    expect(cleaned.has("from")).toBe(false);
    expect(cleaned.has("topic")).toBe(false);
  }, 60000);
});
