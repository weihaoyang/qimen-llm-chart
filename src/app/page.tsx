import { redirect } from "next/navigation";
import { sanitizeHandoffText } from "@/lib/handoff/cross-product";

type HomeProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const ALLOWED_FORWARD_KEYS: Readonly<Record<string, number>> = {
  from: 24,
  mode: 40,
  topic: 360,
  seed: 1600,
  chart: 240,
  assessment: 48,
  profile: 60,
  summary: 400,
  conversation: 24,
  focus: 32,
  invite: 8,
  p1d: 24,
  p1g: 12,
  p1z: 64,
};

export default async function Home({ searchParams }: HomeProps) {
  // qmdj is the standalone 知几 chart product. The product contract keeps
  // `/paipan` as its canonical entry, including local development.
  // Forward only allowlisted, sanitized inbound Trinity handoff or 1-to-1 pair
  // invite query parameters so root links (?from=assessment, ?from=shengtian,
  // ?invite=1) never lose context while blocking control-char/XSS/bloat injection.
  const resolved = searchParams ? await searchParams : undefined;
  const params = new URLSearchParams();
  if (resolved) {
    for (const [key, value] of Object.entries(resolved)) {
      const maxLength = ALLOWED_FORWARD_KEYS[key];
      if (!maxLength || value === undefined) continue;
      const firstValue = Array.isArray(value) ? value[0] : value;
      if (typeof firstValue !== "string") continue;
      const cleaned = sanitizeHandoffText(firstValue, maxLength, {
        singleLine: key !== "seed" && key !== "summary",
      });
      if (cleaned) params.set(key, cleaned);
    }
  }
  const query = params.toString();
  redirect(query ? `/paipan?${query}` : "/paipan");
}
