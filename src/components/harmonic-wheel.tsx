"use client";

import type { HarmonicPoint } from "@/lib/harmonic/chart";

const CENTER = 200;
const RADIUS = 132;
const MIN_LABEL_GAP_DEG = 13;

/** 0° 白羊在左侧，度数逆时针增加（标准占星轮）。 */
const positionFor = (longitude: number, radius = RADIUS) => {
  const theta = ((180 - longitude) * Math.PI) / 180;
  return { x: CENTER + radius * Math.cos(theta), y: CENTER - radius * Math.sin(theta) };
};

/** 环形角度碰撞松弛：保持圆周实点精确落位，同时将相邻过密的星体标签轻轻推开，避免文字重叠。 */
const relaxLabelAngles = (points: HarmonicPoint[]) => {
  const indexed = points
    .map((point, index) => ({ index, angle: ((point.longitude % 360) + 360) % 360 }))
    .sort((a, b) => a.angle - b.angle);
  const n = indexed.length;
  if (n > 1) {
    const gap = Math.min(MIN_LABEL_GAP_DEG, 340 / n);
    for (let iter = 0; iter < 18; iter += 1) {
      for (let i = 0; i < n; i += 1) {
        const curr = indexed[i];
        const next = indexed[(i + 1) % n];
        let diff = next.angle - curr.angle;
        if (i === n - 1) diff += 360;
        if (diff < gap) {
          const push = (gap - diff) / 2;
          curr.angle = (curr.angle - push + 360) % 360;
          next.angle = (next.angle + push + 360) % 360;
        }
      }
    }
  }
  const result = new Array<number>(n);
  for (const item of indexed) result[item.index] = item.angle;
  return result;
};

export function HarmonicWheel({ harmonic, points }: { harmonic: number; points: HarmonicPoint[] }) {
  const labelAngles = relaxLabelAngles(points);
  return (
    <svg className="harmonic-svg" viewBox="0 0 400 400" role="img" aria-label={`第 ${harmonic} 谐波盘`}>
      <circle className="harmonic-svg__ring" cx={CENTER} cy={CENTER} r={RADIUS} />
      {Array.from({ length: 12 }, (_, index) => index * 30).map((longitude) => {
        const inner = positionFor(longitude, RADIUS - 11);
        const outer = positionFor(longitude, RADIUS + 4);
        return <line className="harmonic-svg__tick" key={longitude} x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} />;
      })}
      {points.map((point, index) => {
        const { x, y } = positionFor(point.longitude);
        const labelAngle = labelAngles[index] ?? point.longitude;
        const leaderStart = positionFor(point.longitude, RADIUS + 5);
        const leaderEnd = positionFor(labelAngle, RADIUS + 18);
        const label = positionFor(labelAngle, RADIUS + 27);
        return (
          <g className="harmonic-svg__body" key={point.name}>
            <line
              className="harmonic-svg__leader"
              x1={leaderStart.x}
              y1={leaderStart.y}
              x2={leaderEnd.x}
              y2={leaderEnd.y}
              stroke="rgba(24, 33, 47, 0.34)"
              strokeWidth="1"
            />
            <circle cx={x} cy={y} r={4.5} />
            <text x={label.x} y={label.y} textAnchor="middle" dominantBaseline="central">{point.name}</text>
          </g>
        );
      })}
    </svg>
  );
}
