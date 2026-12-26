import type { Gender } from "@/lib/profile";

export type PairInviteMode = "bazi" | "human-design" | "astro";

export type PairInvitePayload = {
  mode?: PairInviteMode;
  datetime: string;
  gender: Gender;
  timeZone: string;
};

const ISO_MINUTE_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const SAFE_TZ_RE = /^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+){0,2}$/;
const DEFAULT_TIME_ZONE = "Asia/Shanghai";

function isValidCalendarMinute(value: string): boolean {
  const match = ISO_MINUTE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return false;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day >= 1 && day <= maxDay;
}

function sanitizeTimeZone(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || trimmed.length > 64 || !SAFE_TZ_RE.test(trimmed)) {
    return DEFAULT_TIME_ZONE;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return trimmed;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

function sanitizeOrigin(origin: string): string {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.origin;
    }
  } catch {
    /* fallback below */
  }
  return "https://qmdj.singseq.com";
}

export const buildPairInviteUrl = ({
  origin,
  mode = "bazi",
  datetime,
  gender,
  timeZone,
}: PairInvitePayload & { origin: string }): string => {
  const base = sanitizeOrigin(origin);
  const params = new URLSearchParams({
    mode,
    invite: "1",
    p1d: datetime.slice(0, 16),
    p1g: gender === "female" ? "female" : "male",
    p1z: sanitizeTimeZone(timeZone),
  });
  return `${base}/paipan?${params.toString()}`;
};

export const parsePairInvite = (search: string): PairInvitePayload | null => {
  const params = new URLSearchParams(search);
  if (params.get("invite") !== "1") return null;
  const rawDatetime = params.get("p1d")?.trim() ?? "";
  if (!isValidCalendarMinute(rawDatetime)) return null;
  const rawGender = params.get("p1g")?.trim();
  const gender: Gender = rawGender === "female" ? "female" : "male";
  const timeZone = sanitizeTimeZone(params.get("p1z"));
  const rawMode = params.get("mode")?.trim();
  return {
    datetime: rawDatetime,
    gender,
    timeZone,
    ...(rawMode === "human-design" || rawMode === "astro" ? { mode: rawMode as PairInviteMode } : {}),
  };
};

export const stripPairInviteParams = (
  pathname: string,
  search: string,
  hash = "",
): string => {
  const params = new URLSearchParams(search);
  params.delete("invite");
  params.delete("p1d");
  params.delete("p1g");
  params.delete("p1z");
  const qs = params.toString();
  return `${pathname}${qs ? `?${qs}` : ""}${hash}`;
};
