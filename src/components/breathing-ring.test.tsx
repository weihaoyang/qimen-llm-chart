// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as soundscape from "@/lib/wellbeing/soundscape";
import { AgentConversation } from "./agent-conversation";
import { BreathingRing } from "./breathing-ring";
import { DailyPulseDrawer } from "./daily-pulse-drawer";

beforeAll(() => {
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("BreathingRing & Tranquil CBT Sanctuary", () => {
  it("cycles through inhale (4s) -> hold (7s) -> exhale (8s) -> round 2 and stops cleanly", () => {
    vi.useFakeTimers();
    const onStop = vi.fn();
    const { container } = render(<BreathingRing autoStart={true} onStop={onStop} />);

    const root = container.querySelector('[data-breathing-ring="root"]');
    expect(root).toHaveAttribute("data-phase", "inhale");
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("鼻吸气")).toBeInTheDocument();
    expect(screen.getByText(/第 1 轮/)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(root).toHaveAttribute("data-phase", "hold");
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getByText("轻屏息")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(7000);
    });
    expect(root).toHaveAttribute("data-phase", "exhale");
    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.getByText("慢呼气")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(root).toHaveAttribute("data-phase", "inhale");
    expect(screen.getByText(/第 2 轮/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "停止呼吸" }));
    expect(onStop).toHaveBeenCalledOnce();
    expect(root).toHaveAttribute("data-phase", "idle");
    expect(screen.getByRole("button", { name: "开始呼吸" })).toBeInTheDocument();
  });

  it("renders ultra-serene counseling deck by default and expands the 4-tab calm sanctuary", () => {
    const stopSpy = vi.fn();
    const startSpy = vi.spyOn(soundscape, "startSoundscape").mockReturnValue({ stop: stopSpy });

    const { container } = render(
      <AgentConversation
        mode="bazi"
        conversationMode="counseling"
        structuredText="甲子日 · 气机温和"
        jsonPayload='{"mode":"bazi"}'
        agentAngles={[]}
        agentQuestion=""
        defaultAgentQuestion="请分析当前局象"
        agentResult=""
        agentResultCopied={false}
        agentModel={null}
        agentLoading={false}
        agentError={null}
        agentConversation={[]}
        agentFollowUps={[]}
        agentUsageAvailable={5}
        agentUsageConsumed={0}
        platformStatus="authenticated"
        literatureContext=""
        copyState="idle"
        onAgentQuestionChange={vi.fn()}
        onAgentAnalyze={vi.fn()}
        onCopyResult={async () => {}}
        onCopyText={async () => {}}
        onCopyJson={async () => {}}
      />,
    );

    // Default serene state: mood pills + 1 toggle + visible crisis hotlines; panel collapsed
    expect(screen.getByRole("button", { name: "平静" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "低落" })).toBeInTheDocument();
    const calmToggle = screen.getByRole("button", { name: /静心工具 ✦/ });
    expect(calmToggle).toHaveAttribute("aria-expanded", "false");
    expect(container.querySelector("#calm-tools-panel")).toBeNull();
    expect(container.textContent).toContain("AI 情绪陪伴非医疗诊断");
    expect(container.textContent).toContain("12356");
    expect(container.textContent).toContain("400-161-9995");

    // Hairline utility footer links preserved (V12 Trinity CTAs)
    expect(screen.getByRole("link", { name: /3 分钟量化此刻负荷 \(WHO-5 \/ GAD-7\)/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /去胜天半子推演现实抉择/ })).toBeInTheDocument();

    // Open unified 4-tab calm panel -> renders BreathingRing by default
    fireEvent.click(calmToggle);
    expect(calmToggle).toHaveAttribute("aria-expanded", "true");
    expect(container.querySelector('[data-breathing-ring="root"]')).not.toBeNull();

    // Switch to 5-4-3-2-1 Grounding tab
    fireEvent.click(screen.getByRole("tab", { name: "5-4-3-2-1 着陆" }));
    expect(screen.getByText(/视觉 · 看见 5 样东西/)).toBeInTheDocument();

    // Switch to CBT Thought Record tab
    fireEvent.click(screen.getByRole("tab", { name: "CBT 思维记录" }));
    expect(screen.getByLabelText("客观事实")).toBeInTheDocument();

    // Switch to Soundscape tab and trigger Web Audio soundscape
    fireEvent.click(screen.getByRole("tab", { name: "减压声景" }));
    fireEvent.click(screen.getByRole("button", { name: /细雨粉噪/ }));
    expect(startSpy).toHaveBeenCalledWith("rain");

    fireEvent.click(screen.getByRole("button", { name: "静音停止" }));
    expect(stopSpy).toHaveBeenCalledOnce();
  });

  it("supports pause/resume and displays 3-round milestone feedback in BreathingRing", () => {
    vi.useFakeTimers();
    const { container } = render(<BreathingRing autoStart={true} />);
    const root = container.querySelector('[data-breathing-ring="root"]');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByText("2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "暂停" }));
    expect(root).toHaveAttribute("data-paused", "true");
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    // Countdown remains frozen while paused
    expect(screen.getByText("2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "继续" }));
    expect(root).toHaveAttribute("data-paused", "false");
    act(() => {
      vi.advanceTimersByTime(55000);
    });
    expect(screen.getByText(/已完成 3 轮深呼吸/)).toBeInTheDocument();
  });

  it("wires live acute crisis detection, grounding completion, and DailyPulseDrawer sync", () => {
    const onClose = vi.fn();
    render(
      <>
        <AgentConversation
          mode="bazi"
          conversationMode="counseling"
          structuredText="甲子日"
          jsonPayload='{"mode":"bazi"}'
          agentAngles={[]}
          agentQuestion=""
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
        />
        <DailyPulseDrawer open={true} onClose={onClose} dayPillar="甲子" onStartCounseling={vi.fn()} />
      </>,
    );

    // DailyPulseDrawer fixes duplicate mood labels ("专注/蓄力", "紧绷/略感") and closes on Escape
    expect(screen.getByText("蓄力")).toBeInTheDocument();
    expect(screen.getByText("略感")).toBeInTheDocument();
    expect(screen.getByText(/轻点上方心境完成今日打卡/)).toBeInTheDocument();

    // Live acute crisis alert triggers immediately on input even when unauthenticated
    fireEvent.change(screen.getByLabelText("发送给 Agent 的问题"), {
      target: { value: "我现在真的活不下去了" },
    });
    const alert = screen.getByRole("alert", { name: "即时心理危机援助提示" });
    expect(alert.textContent).toContain("12356");
    expect(alert.textContent).toContain("400-161-9995");

    // 5-4-3-2-1 Grounding reaches completion state instead of abrupt silent loop
    fireEvent.click(screen.getByRole("button", { name: /静心工具 ✦/ }));
    fireEvent.click(screen.getByRole("tab", { name: "5-4-3-2-1 着陆" }));
    for (let i = 0; i < 5; i += 1) {
      fireEvent.click(screen.getByRole("button", { name: /下一步|完成本轮/ }));
    }
    expect(screen.getByText(/已完成 5-4-3-2-1 感官着陆/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /带入心理倾诉/ })).toBeInTheDocument();

    // Saving CBT thought record syncs immediately into mounted DailyPulseDrawer
    fireEvent.click(screen.getByRole("tab", { name: "CBT 思维记录" }));
    fireEvent.change(screen.getByLabelText("客观事实"), { target: { value: "项目延期两天" } });
    fireEvent.change(screen.getByLabelText("自动想法"), { target: { value: "大家都会对我失望" } });
    fireEvent.click(screen.getByRole("button", { name: /保存并带入拆解/ }));
    expect(screen.getByText(/已保存至思维记录本并填入下方输入框/)).toBeInTheDocument();
    const pulseDialog = screen.getByRole("dialog", { name: /今日节律/ });
    expect(pulseDialog.textContent).toContain("我的思维记录本 (1)");
    expect(pulseDialog.textContent).toContain("项目延期两天");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
