import { describe, expect, it } from "vitest";
import {
  buildGuestCbtCookieHeader,
  createGuestCbtRateLimiter,
  extractGuestClientIp,
  isHttpsRequest,
} from "./guest-cbt";

describe("guest-cbt security guard", () => {
  it("ignores spoofed leftmost X-Forwarded-For entries and prefers trusted ingress headers", () => {
    const spoofedXff = new Request("http://localhost/api/agent", {
      headers: { "x-forwarded-for": "1.1.1.1, 2.2.2.2, 203.0.113.42" },
    });
    expect(extractGuestClientIp(spoofedXff)).toBe("203.0.113.42");

    const withTrustedHops = new Request("http://localhost/api/agent", {
      headers: { "x-forwarded-for": "1.1.1.1, 198.51.100.88, 10.0.0.5" },
    });
    expect(extractGuestClientIp(withTrustedHops, { TRUSTED_PROXY_HOPS: "2" })).toBe("198.51.100.88");

    const withRealIp = new Request("http://localhost/api/agent", {
      headers: {
        "x-forwarded-for": "9.9.9.9, 8.8.8.8",
        "x-real-ip": "198.51.100.9",
      },
    });
    expect(extractGuestClientIp(withRealIp)).toBe("198.51.100.9");

    const withCfIp = new Request("http://localhost/api/agent", {
      headers: {
        "x-forwarded-for": "9.9.9.9",
        "x-real-ip": "10.0.0.2",
        "cf-connecting-ip": "203.0.113.77",
      },
    });
    // Without TRUST_CF_CONNECTING_IP=1, spoofable cf-connecting-ip is ignored in favor of x-real-ip
    expect(extractGuestClientIp(withCfIp)).toBe("10.0.0.2");
    expect(extractGuestClientIp(withCfIp, { TRUST_CF_CONNECTING_IP: "1" })).toBe("203.0.113.77");
  });

  it("enforces per-IP limit despite rotated leftmost XFF and bounds cache size via LRU eviction", () => {
    const limiter = createGuestCbtRateLimiter({
      windowMs: 60_000,
      maxPerIp: 2,
      maxEntries: 50,
    });
    const now = 1_700_000_000_000;

    // Attacker rotates leftmost spoofed IP while rightmost proxy-appended IP stays constant
    expect(
      limiter.allow(
        new Request("http://localhost/api/agent", {
          headers: { "x-forwarded-for": "10.1.1.1, 198.51.100.12" },
        }),
        now,
      ),
    ).toBe(true);
    expect(
      limiter.allow(
        new Request("http://localhost/api/agent", {
          headers: { "x-forwarded-for": "10.2.2.2, 198.51.100.12" },
        }),
        now + 100,
      ),
    ).toBe(true);
    expect(
      limiter.allow(
        new Request("http://localhost/api/agent", {
          headers: { "x-forwarded-for": "10.3.3.3, 198.51.100.12" },
        }),
        now + 200,
      ),
    ).toBe(false);

    // Flood with 200 distinct IPs — hard LRU cap keeps memory strictly bounded at maxEntries
    for (let i = 0; i < 200; i += 1) {
      limiter.allow(
        new Request("http://localhost/api/agent", {
          headers: { "x-real-ip": `203.0.113.${i}` },
        }),
        now + 300 + i,
      );
    }
    expect(limiter.size).toBeLessThanOrEqual(50);
  });

  it("adds Secure attribute to guest CBT cookie on HTTPS or x-forwarded-proto=https requests", () => {
    const httpReq = new Request("http://localhost:3000/api/agent");
    expect(isHttpsRequest(httpReq)).toBe(false);
    expect(buildGuestCbtCookieHeader(httpReq)).not.toContain("; Secure");

    const proxiedHttpsReq = new Request("http://127.0.0.1:3000/api/agent", {
      headers: { "x-forwarded-proto": "https" },
    });
    expect(isHttpsRequest(proxiedHttpsReq)).toBe(true);
    expect(buildGuestCbtCookieHeader(proxiedHttpsReq)).toContain("; Secure");
    expect(buildGuestCbtCookieHeader(proxiedHttpsReq)).toContain("HttpOnly");
    expect(buildGuestCbtCookieHeader(proxiedHttpsReq)).toContain("SameSite=Lax");

    const directHttpsReq = new Request("https://qmdj.singseq.com/api/agent");
    expect(isHttpsRequest(directHttpsReq)).toBe(true);
    expect(buildGuestCbtCookieHeader(directHttpsReq)).toContain("; Secure");
  });
});
