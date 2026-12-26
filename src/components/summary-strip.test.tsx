// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildChart } from "@/lib/qimen/chart";
import { SummaryStrip } from "./summary-strip";

describe("SummaryStrip", () => {
  afterEach(() => cleanup());

  it("renders selected palace focus card and fires onAskPalace with grounded stems", () => {
    const chart = buildChart({
      datetime: "2026-12-26T17:30",
      timeZone: "Asia/Shanghai",
    });
    const onAskPalace = vi.fn();
    render(<SummaryStrip chart={chart} selectedPalace={6} onAskPalace={onAskPalace} />);

    expect(screen.getByText("6宫 · 乾")).toBeInTheDocument();
    const askBtn = screen.getByRole("button", { name: "问此宫 ↗" });
    fireEvent.click(askBtn);

    expect(onAskPalace).toHaveBeenCalledTimes(1);
    const prompt = onAskPalace.mock.calls[0]?.[0] as string;
    expect(prompt).toContain("第 6 宫");
    expect(prompt).toContain("乾宫");
    expect(prompt).not.toContain("门宫无");
  });

  it("falls back to zhiShi palace when selectedPalace is not set", () => {
    const chart = buildChart({
      datetime: "2026-12-26T17:30",
      timeZone: "Asia/Shanghai",
    });
    render(<SummaryStrip chart={chart} />);
    const zhiShiPos = chart.raw.zhiShi.position;
    const zhiShiPalace = chart.palaceMap[zhiShiPos];
    expect(screen.getByText(`${zhiShiPos}宫 · ${zhiShiPalace.trigram}`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "问此宫 ↗" })).not.toBeInTheDocument();
  });
});
