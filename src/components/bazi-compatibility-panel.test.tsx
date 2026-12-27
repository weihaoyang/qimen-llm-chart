/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildBaziChartFromProfile } from "@/lib/bazi/chart";
import { normalizeProfileInput } from "@/lib/profile/normalize";
import type { ProfileInput } from "@/lib/profile";
import { buildBaziCompatibility } from "@/lib/bazi/compatibility";
import { BaziCompatibilityPanel } from "./bazi-compatibility-panel";

const profile = (datetime: string, gender: ProfileInput["gender"]): ProfileInput => ({
  calendarMode: "solar",
  datetime,
  timeZone: "Asia/Shanghai",
  gender,
  timeBasis: "civil",
});

const left = buildBaziChartFromProfile(normalizeProfileInput(profile("1990-05-20T14:30", "male")));
const right = buildBaziChartFromProfile(normalizeProfileInput(profile("1992-11-08T09:15", "female")));

afterEach(cleanup);

describe("BaziCompatibilityPanel", () => {
  it("renders the relationship overview and keeps full charts behind explicit disclosure", () => {
    render(
      <BaziCompatibilityPanel
        value={buildBaziCompatibility(left, right)}
        chart={left}
        partnerChart={right}
        datetime="1992-11-08T09:15"
        gender="female"
        onDatetimeChange={vi.fn()}
        onGenderChange={vi.fn()}
        onPurchase={vi.fn()}
        loading={false}
        open
      />,
    );

    expect(screen.getByText("把两张盘，读成一段关系")).toBeTruthy();
    expect(screen.getByText("上下对照")).toBeTruthy();
    expect(screen.getByText("关系信号")).toBeTruthy();
    expect(screen.getByText("双方完整盘面")).toBeTruthy();
    expect(screen.getAllByText("展开盘面 +")).toHaveLength(2);
    expect(screen.getByDisplayValue("1992-11-08T09:15")).toBeTruthy();

    // 5-Axis Relationship Synergy SVG Radar renders inside overview
    expect(screen.getByText("五维关系协同雷达")).toBeTruthy();
    expect(screen.getByRole("img", { name: /五维关系协同雷达图/ })).toBeTruthy();
    for (const axisLabel of ["情绪共振", "沟通节拍", "价值互补", "边界安全", "长期协作"]) {
      expect(screen.getAllByText(axisLabel).length).toBeGreaterThanOrEqual(2);
    }

    // Unified V12 outbound links use from=qmdj (never legacy from=zhiji or bloated seed)
    const assessLink = screen.getByRole("link", { name: /测亲密依恋风格/ });
    const assessUrl = new URL(assessLink.getAttribute("href") ?? "");
    expect(assessUrl.origin).toBe("https://assessment.singseq.com");
    expect(assessUrl.searchParams.get("from")).toBe("qmdj");
    expect(assessUrl.searchParams.get("test")).toBe("attachment-style");
    expect(assessLink.getAttribute("href")).not.toContain("from=zhiji");

    const shengtianLink = screen.getByRole("link", { name: /带入胜天半子推演/ });
    const shengtianHref = shengtianLink.getAttribute("href") ?? "";
    const shengtianUrl = new URL(shengtianHref);
    expect(shengtianUrl.origin).toBe("https://shengtian.singseq.com");
    expect(shengtianUrl.searchParams.get("from")).toBe("qmdj");
    expect(shengtianUrl.searchParams.get("mode")).toBe("bazi-pair");
    expect(shengtianUrl.searchParams.get("seed")).toBeNull();
    expect(shengtianHref.length).toBeLessThan(500);
  });

  it("shows a clear second-chart empty state before calculation with zero misleading 0 分 links", () => {
    render(
      <BaziCompatibilityPanel
        value={null}
        chart={left}
        partnerChart={null}
        datetime=""
        gender="female"
        onDatetimeChange={vi.fn()}
        onGenderChange={vi.fn()}
        onPurchase={vi.fn()}
        loading={false}
        open
      />,
    );

    expect(screen.getByText("等待第二张盘面")).toBeTruthy();
    expect(screen.getByText("填写出生日期与时间后，系统会生成免费规则版合盘。")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /测亲密依恋风格/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /带入胜天半子推演/ })).toBeNull();
    expect(
      (screen.getByRole("button", { name: /解锁 Agent 深度分析/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("couples interactive 5-axis SVG radar vertices with insight rows and allows dismissing invite banner", () => {
    const onDismiss = vi.fn();
    const { container } = render(
      <BaziCompatibilityPanel
        value={buildBaziCompatibility(left, right)}
        chart={left}
        partnerChart={right}
        datetime="1992-11-08T09:15"
        gender="female"
        onDatetimeChange={vi.fn()}
        onGenderChange={vi.fn()}
        onPurchase={vi.fn()}
        loading={false}
        open
        inviteBanner="第一人：1990-05-20 14:30（男）"
        onDismissInviteBanner={onDismiss}
      />,
    );

    const vertex = container.querySelector('[data-radar-vertex="boundarySafety"]') as Element;
    expect(vertex).not.toBeNull();
    fireEvent.click(vertex);
    expect(vertex.getAttribute("data-active")).toBe("true");
    expect(vertex.getAttribute("class") ?? "").not.toContain("undefined");
    const row = container.querySelector('[data-radar-axis="boundarySafety"]') as HTMLElement;
    expect(row?.getAttribute("data-active")).toBe("true");
    expect(container.textContent).toContain("已聚焦「边界安全」");

    // Keyboard Enter/Space toggles focus on insight rows too
    const valueRow = container.querySelector('[data-radar-axis="valueComplement"]') as HTMLElement;
    expect(valueRow.getAttribute("role")).toBe("button");
    expect(valueRow.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(valueRow, { key: "Enter" });
    expect(valueRow.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent).toContain("已聚焦「价值互补」");

    fireEvent.click(screen.getByRole("button", { name: "关闭合盘邀请提示" }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
