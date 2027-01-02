import { createBoundedTtlCache } from "@/lib/bounded-ttl-cache";

export const GUEST_CBT_COOKIE_NAME = "qmdj_cbt_guest_used";
export const GUEST_CBT_WINDOW_MS = 15 * 60_000;
export const GUEST_CBT_MAX_PER_IP = 5;
export const GUEST_CBT_MAX_TRACKED_IPS = 500;

const MAX_IP_KEY_LENGTH = 64;

const normalizeIpToken = (raw: string | null | undefined): string => {
  if (!raw) return "";
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return "";
  return cleaned.slice(0, MAX_IP_KEY_LENGTH);
};

/**
 * Derive the client IP from trusted ingress/proxy headers rather than trusting
 * the spoofable leftmost `X-Forwarded-For` entry.
 *
 * Precedence:
 * 1. Optional Cloudflare `cf-connecting-ip` ONLY when `TRUST_CF_CONNECTING_IP=1`
 *    (never trusted by default on non-Cloudflare k3s/nginx ingress).
 * 2. Single-value ingress headers overwritten by reverse proxies
 *    (`x-real-ip`, `x-envoy-external-address`, `x-vercel-forwarded-for`).
 * 3. Rightmost proxy-appended entry of `x-forwarded-for` (adjusted by optional
 *    `TRUSTED_PROXY_HOPS`, default 1) so attacker-prepended leftmost values are ignored.
 * 4. Runtime socket IP (`request.ip`) if available, falling back to `"local"`.
 */
export const extractGuestClientIp = (
  request: Request,
  env: Partial<NodeJS.ProcessEnv> = process.env,
): string => {
  if (env.TRUST_CF_CONNECTING_IP === "1") {
    const cfIp = normalizeIpToken(request.headers.get("cf-connecting-ip"));
    if (cfIp) return cfIp;
  }

  const directHeaders = [
    "x-real-ip",
    "x-envoy-external-address",
    "x-vercel-forwarded-for",
  ] as const;

  for (const headerName of directHeaders) {
    const candidate = normalizeIpToken(request.headers.get(headerName));
    if (candidate) return candidate;
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const parts = forwardedFor
      .split(",")
      .map((entry) => normalizeIpToken(entry))
      .filter(Boolean);
    if (parts.length > 0) {
      const rawHops = Number(env.TRUSTED_PROXY_HOPS);
      const trustedHops =
        Number.isInteger(rawHops) && rawHops >= 1 ? Math.min(rawHops, 10) : 1;
      const index = Math.max(0, parts.length - trustedHops);
      return parts[index] ?? parts[parts.length - 1];
    }
  }

  const socketIp =
    typeof (request as { ip?: unknown }).ip === "string"
      ? normalizeIpToken((request as { ip?: string }).ip)
      : "";
  return socketIp || "local";
};

export const isHttpsRequest = (request: Request): boolean => {
  const protoHeader = request.headers.get("x-forwarded-proto");
  if (protoHeader) {
    const rightmost = protoHeader
      .split(",")
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean)
      .at(-1);
    if (rightmost === "https") return true;
    if (rightmost === "http") return false;
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
};

export const buildGuestCbtCookieHeader = (request: Request): string => {
  const secureAttr = isHttpsRequest(request) ? "; Secure" : "";
  return `${GUEST_CBT_COOKIE_NAME}=1; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secureAttr}`;
};

export type GuestCbtRateLimiter = {
  allow(request: Request, now?: number, env?: Partial<NodeJS.ProcessEnv>): boolean;
  readonly size: number;
  clear(): void;
};

export const createGuestCbtRateLimiter = (options?: {
  windowMs?: number;
  maxPerIp?: number;
  maxEntries?: number;
}): GuestCbtRateLimiter => {
  const windowMs = options?.windowMs ?? GUEST_CBT_WINDOW_MS;
  const maxPerIp = options?.maxPerIp ?? GUEST_CBT_MAX_PER_IP;
  const maxEntries = options?.maxEntries ?? GUEST_CBT_MAX_TRACKED_IPS;
  const cache = createBoundedTtlCache<string, number[]>({
    ttlMs: windowMs,
    maxEntries,
  });

  return {
    allow(request, now = Date.now(), env = process.env) {
      const key = extractGuestClientIp(request, env);
      const recent = (cache.get(key) ?? []).filter((ts) => now - ts < windowMs);
      if (recent.length >= maxPerIp) {
        cache.set(key, recent);
        return false;
      }
      recent.push(now);
      cache.set(key, recent);
      return true;
    },
    get size() {
      return cache.size;
    },
    clear() {
      cache.clear();
    },
  };
};

const defaultGuestCbtRateLimiter = createGuestCbtRateLimiter();

export const allowGuestCbtByIp = (request: Request): boolean =>
  defaultGuestCbtRateLimiter.allow(request);

export const getGuestCbtTrackedIpCount = (): number =>
  defaultGuestCbtRateLimiter.size;

export const resetGuestCbtRateLimiterForTest = (): void => {
  defaultGuestCbtRateLimiter.clear();
};
