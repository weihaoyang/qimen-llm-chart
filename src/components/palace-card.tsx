import { memo } from "react";
import type { Palace, Position } from "3meta";
import { cn } from "@/lib/utils";

type PalaceCardProps = {
  palace: Palace;
  hiddenStem?: string;
  isSelected: boolean;
  onSelect: (position: Position) => void;
};

/**
 * Nine of these render per chart, and the parameters drawer re-renders the whole
 * shell on every keystroke.
 *
 * The callback takes the position rather than being a per-card closure: with
 * `onSelect={() => onSelectPalace(position)}` the prop changed identity on every
 * parent render, so `memo` would compare unequal every time and never skip
 * anything. Taking the position from `palace` means the only props are the
 * palace object, two primitives, and the parent's `setSelectedPalace` setter,
 * which React keeps stable — so a keystroke that does not change the chart now
 * skips all nine cards.
 */
const PALACE_COMPASS: Record<Position, { direction: string; element: string }> = {
  4: { direction: "东南", element: "木" },
  9: { direction: "正南", element: "火" },
  2: { direction: "西南", element: "土" },
  3: { direction: "正东", element: "木" },
  5: { direction: "中宫", element: "土" },
  7: { direction: "正西", element: "金" },
  8: { direction: "东北", element: "土" },
  1: { direction: "正北", element: "水" },
  6: { direction: "西北", element: "金" },
};

const AUSPICIOUS_GATES = new Set(["开门", "休门", "生门"]);
const CAUTION_GATES = new Set(["死门", "惊门", "伤门"]);

const resolveGateTone = (gate: string): "auspicious" | "caution" | "neutral" | "muted" => {
  if (!gate || gate === "无门" || gate === "无") return "muted";
  if (AUSPICIOUS_GATES.has(gate)) return "auspicious";
  if (CAUTION_GATES.has(gate)) return "caution";
  return "neutral";
};

type StatusBadge = {
  label: string;
  kind: "zhifu" | "zhishi" | "horse" | "void" | "pressure";
};

export const PalaceCard = memo(function PalaceCard({
  palace,
  hiddenStem,
  isSelected,
  onSelect,
}: PalaceCardProps) {
  const isCenter = palace.position === 5;
  const compass = PALACE_COMPASS[palace.position];
  const badges: StatusBadge[] = [];
  if (palace.gatePressure && palace.gatePressure !== "无") {
    badges.push({ label: palace.gatePressure, kind: "pressure" });
  }
  if (palace.isZhiFu) badges.push({ label: "值符", kind: "zhifu" });
  if (palace.isZhiShi) badges.push({ label: "值使", kind: "zhishi" });
  if (palace.isPostHorse) badges.push({ label: "驿马", kind: "horse" });
  if (palace.voidness.hasVoidness) badges.push({ label: "空亡", kind: "void" });

  const heavenStem = Array.isArray(palace.heavenlyStem)
    ? palace.heavenlyStem.join("/")
    : palace.heavenlyStem;
  const earthStem = Array.isArray(palace.earthlyStem)
    ? palace.earthlyStem.join("/")
    : palace.earthlyStem;
  const earthBranch = Array.isArray(palace.earthBranch)
    ? palace.earthBranch.join("/")
    : palace.earthBranch;
  const starText = Array.isArray(palace.star) ? palace.star.join("") : String(palace.star);
  const gateTone = resolveGateTone(palace.gate);
  const isLongStar = starText.length >= 4;

  return (
    <button
      type="button"
      data-palace-position={palace.position}
      aria-pressed={isSelected}
      className={cn(
        "palace-card",
        isSelected && "is-selected",
        isCenter && "is-center",
        palace.isZhiFu && "is-zhifu",
        palace.isZhiShi && "is-zhishi",
        palace.isPostHorse && "is-posthorse",
        palace.voidness.hasVoidness && "has-voidness",
      )}
      onClick={() => onSelect(palace.position)}
    >
      <div className="palace-card__topline">
        <div className="palace-card__header">
          <div className="palace-card__identity">
            <p className="palace-card__index">{palace.position}宫</p>
            <h3>{palace.trigram}</h3>
            {isCenter ? (
              <span className="palace-card__compass">寄坤二</span>
            ) : (
              <>
                {palace.innerOuter && palace.innerOuter !== "无" ? <span>{palace.innerOuter}</span> : null}
                <span className="palace-card__compass">{compass.direction}·{compass.element}</span>
              </>
            )}
          </div>
          {badges.length > 0 ? (
            <div className="palace-card__status">
              {badges.map((badge) => (
                <strong key={`${badge.kind}-${badge.label}`} data-flag={badge.kind}>
                  {badge.label}
                </strong>
              ))}
            </div>
          ) : null}
        </div>

        {isCenter ? (
          <div className="palace-card__center-crest" aria-label="中五宫寄坤二">
            <span className="palace-card__center-seal">中宫太极</span>
            <strong className="palace-card__center-star">{palace.star}</strong>
            <span className="palace-card__center-note">天禽寄坤二 · 阴阳统御</span>
          </div>
        ) : (
          <div className="palace-card__primary">
            <div
              className="palace-card__primary-item palace-card__primary-item--star"
              data-long-star={isLongStar ? "true" : undefined}
            >
              <span>星</span>
              <strong title={starText}>
                {isLongStar ? (
                  <span className="palace-card__star-stack">
                    <span>{starText.slice(0, 2)}</span>
                    <span>{starText.slice(2)}</span>
                  </span>
                ) : (
                  starText
                )}
              </strong>
            </div>
            <div
              className="palace-card__primary-item palace-card__primary-item--gate"
              data-tone={gateTone}
            >
              <span>门</span>
              <strong>{palace.gate}</strong>
            </div>
            <div className="palace-card__primary-item palace-card__primary-item--deity">
              <span>神</span>
              <strong>{palace.deity}</strong>
            </div>
          </div>
        )}
      </div>

      <dl className="palace-card__facts">
        <div className="palace-card__fact palace-card__fact--heaven">
          <dt>天</dt>
          <dd>{heavenStem}</dd>
        </div>
        <div className="palace-card__fact palace-card__fact--earth">
          <dt>地</dt>
          <dd>{earthStem}</dd>
        </div>
        <div className="palace-card__fact palace-card__fact--hidden">
          <dt>暗</dt>
          <dd>{hiddenStem ?? "无"}</dd>
        </div>
        <div className="palace-card__fact palace-card__fact--branch">
          <dt>支</dt>
          <dd>{isCenter ? "中土" : earthBranch}</dd>
        </div>
        <div className="palace-card__fact palace-card__fact--status">
          <dt>势</dt>
          <dd>{isCenter ? "寄坤" : `${palace.status?.star ?? "无"} / ${palace.status?.gate ?? "无"}`}</dd>
        </div>
      </dl>

    </button>
  );
});
