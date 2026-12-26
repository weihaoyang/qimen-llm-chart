import type { Gender } from "@/lib/profile";

export type PairInviteMode = "bazi" | "human-design" | "astro";

export type PairInvitePayload = {
  mode?: PairInviteMode;
  datetime: string;
  gender: Gender;
  timeZone: string;
};

const ISO_MINUTE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const buildPairInviteUrl = ({
  origin,
  mode = "bazi",
  datetime,
  gender,
  timeZone,
}: PairInvitePayload & { origin: string }): string => {
  const base = origin.replace(/\/+$/, "");
  const params = new URLSearchParams({
    mode,
    invite: "1",
    p1d: datetime.slice(0, 16),
    p1g: gender,
    p1z: timeZone || "Asia/Shanghai",
  });
  return `${base}/paipan?${params.toString()}`;
};

export const parsePairInvite = (search: string): PairInvitePayload | null => {
  const params = new URLSearchParams(search);
  if (params.get("invite") !== "1") return null;
  const rawDatetime = params.get("p1d")?.trim() ?? "";
  if (!ISO_MINUTE_RE.test(rawDatetime)) return null;
  const rawGender = params.get("p1g")?.trim();
  const gender: Gender = rawGender === "female" ? "female" : "male";
  const timeZone = params.get("p1z")?.trim() || "Asia/Shanghai";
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
