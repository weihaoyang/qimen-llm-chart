// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ChartWorkbenchEntry } from "./app-shell-entry";

vi.mock("@/components/app-shell", () => ({
  AppShell: ({
    platformConfig,
    initialNowIso,
  }: {
    platformConfig: Record<string, string | undefined>;
    initialNowIso?: string;
  }) => (
    <>
      <output data-testid="platform-config">{JSON.stringify(platformConfig)}</output>
      <output data-testid="initial-now">{initialNowIso ?? ""}</output>
    </>
  ),
}));

describe("ChartWorkbenchEntry", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it("passes the registered OAuth client id into the browser workbench", () => {
    vi.stubEnv("PLATFORM_BASE_URL", "https://platform.singseq.com");
    vi.stubEnv("PLATFORM_PRODUCT_CODE", "qimen");
    vi.stubEnv("PLATFORM_OAUTH_CLIENT_ID", "registered-qimen-client");

    render(<ChartWorkbenchEntry />);

    expect(JSON.parse(screen.getByTestId("platform-config").textContent ?? "{}")).toEqual({
      baseUrl: "https://platform.singseq.com",
      productCode: "qimen",
      clientId: "registered-qimen-client",
    });

    const initialNowIso = screen.getByTestId("initial-now").textContent ?? "";
    expect(Number.isFinite(Date.parse(initialNowIso))).toBe(true);
  });
});
