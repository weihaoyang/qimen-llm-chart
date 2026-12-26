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
export const PalaceCard = memo(function PalaceCard({
  palace,
  hiddenStem,
  isSelected,
  onSelect,
}: PalaceCardProps) {
  const statusFlags = [
    palace.isZhiFu ? "值符" : null,
    palace.isZhiShi ? "值使" : null,
    palace.isPostHorse ? "驿马" : null,
    palace.voidness.hasVoidness ? "空亡" : null,
  ].filter((value): value is string => Boolean(value));

  return (
    <button
      type="button"
      className={cn(
        "palace-card",
        isSelected && "is-selected",
        palace.position === 5 && "is-center",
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
            {palace.innerOuter && palace.innerOuter !== "无" ? <span>{palace.innerOuter}</span> : null}
          </div>
          <div className="palace-card__status">
            {[palace.gatePressure && palace.gatePressure !== "无" ? palace.gatePressure : null, ...statusFlags]
              .filter((flag): flag is string => Boolean(flag))
              .map((flag) => (
                <strong key={flag}>{flag}</strong>
              ))}
          </div>
        </div>

        <div className="palace-card__primary">
          <div className="palace-card__primary-item palace-card__primary-item--star">
            <span>星</span>
            <strong>{palace.star}</strong>
          </div>
          <div className="palace-card__primary-item palace-card__primary-item--gate">
            <span>门</span>
            <strong>{palace.gate}</strong>
          </div>
          <div className="palace-card__primary-item palace-card__primary-item--deity">
            <span>神</span>
            <strong>{palace.deity}</strong>
          </div>
        </div>
      </div>

      <dl className="palace-card__facts">
        <div className="palace-card__fact palace-card__fact--heaven">
          <dt>天</dt>
          <dd>{Array.isArray(palace.heavenlyStem) ? palace.heavenlyStem.join("/") : palace.heavenlyStem}</dd>
        </div>
        <div className="palace-card__fact palace-card__fact--earth">
          <dt>地</dt>
          <dd>{Array.isArray(palace.earthlyStem) ? palace.earthlyStem.join("/") : palace.earthlyStem}</dd>
        </div>
        <div className="palace-card__fact palace-card__fact--hidden">
          <dt>暗</dt>
          <dd>{hiddenStem ?? "无"}</dd>
        </div>
        <div className="palace-card__fact palace-card__fact--branch">
          <dt>支</dt>
          <dd>{Array.isArray(palace.earthBranch) ? palace.earthBranch.join("/") : palace.earthBranch}</dd>
        </div>
        <div className="palace-card__fact palace-card__fact--status">
          <dt>势</dt>
          <dd>{palace.status?.star ?? "无"} / {palace.status?.gate ?? "无"}</dd>
        </div>
      </dl>

    </button>
  );
});
