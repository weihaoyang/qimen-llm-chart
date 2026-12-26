export type ShareCardRow = {
  label: string;
  value: string;
};

const LABEL_MAP: Record<string, string> = {
  四柱_年: "年柱",
  四柱_月: "月柱",
  四柱_日: "日柱",
  四柱_时: "时柱",
  解析后的本地时间: "本地时间",
};

export const extractShareCardLines = (structuredText: string, maxLines = 10): ShareCardRow[] => {
  const rows: ShareCardRow[] = [];
  for (const raw of structuredText.split(/\r?\n/)) {
    if (rows.length >= maxLines) break;
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("---") || line.startsWith("```")) continue;
    const kv = line.match(/^([^:：]{1,22})[:：]\s*(.+)$/);
    if (kv) {
      const rawKey = kv[1].trim().replace(/^[-*]\s*/, "");
      const value = kv[2].trim();
      if (!value || value === "无" || value === "—") continue;
      rows.push({
        label: LABEL_MAP[rawKey] ?? rawKey.replaceAll("_", " · "),
        value: value.length > 42 ? `${value.slice(0, 41)}…` : value,
      });
    } else if (line.length >= 4 && rows.length < maxLines) {
      rows.push({
        label: "要点",
        value: line.length > 46 ? `${line.slice(0, 45)}…` : line,
      });
    }
  }
  return rows;
};

const loadImage = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

/**
 * Generates a crisp 1080x1440 (3:4 Xiaohongshu / WeChat friendly) Horological Lacquer
 * & Ivory Parchment chart share card PNG purely client-side and triggers download.
 */
export const downloadChartShareCardPng = async ({
  modeTitle,
  datetimeLabel,
  structuredText,
  siteUrl = "https://qmdj.singseq.com",
}: {
  modeTitle: string;
  datetimeLabel: string;
  structuredText: string;
  siteUrl?: string;
}): Promise<boolean> => {
  if (typeof document === "undefined") return false;
  const W = 1080;
  const H = 1440;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  // 1. Warm Ivory Parchment background
  ctx.fillStyle = "#f2ece0";
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural outer frame
  ctx.strokeStyle = "rgba(24, 33, 47, 0.16)";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 24);
  ctx.stroke();

  // 2. Dark Lacquer Masthead
  const headGrad = ctx.createLinearGradient(0, 36, 0, 260);
  headGrad.addColorStop(0, "#1d2737");
  headGrad.addColorStop(1, "#141b26");
  ctx.fillStyle = headGrad;
  drawRoundedRect(ctx, 36, 36, W - 72, 228, 24);
  ctx.fill();

  // Vermilion seal
  ctx.fillStyle = "#b43b2b";
  drawRoundedRect(ctx, 84, 88, 72, 72, 14);
  ctx.fill();
  ctx.fillStyle = "#fcf8ef";
  ctx.font = '700 42px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("几", 120, 126);

  // Brand + Mode Title
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f9f4e8";
  ctx.font = '700 46px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText(`知几 · ${modeTitle}`, 182, 130);

  ctx.fillStyle = "#e0c27d";
  ctx.font = '500 24px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(`排盘时间：${datetimeLabel}   ·   奇点序列 出品`, 182, 178);

  // Gold hairline accent
  ctx.fillStyle = "rgba(212, 168, 75, 0.55)";
  ctx.fillRect(84, 214, W - 168, 2);

  // 3. Ivory Content Card
  ctx.fillStyle = "#fffef9";
  drawRoundedRect(ctx, 72, 300, W - 144, 860, 20);
  ctx.fill();
  ctx.strokeStyle = "rgba(24, 33, 47, 0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Section header
  ctx.fillStyle = "#18212f";
  ctx.font = '700 30px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText("核心盘面摘要", 112, 362);

  ctx.fillStyle = "#7a5314";
  ctx.font = '600 21px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = "right";
  ctx.fillText("23 术数体系 · 在线排盘", W - 112, 360);
  ctx.textAlign = "left";

  ctx.fillStyle = "rgba(24, 33, 47, 0.12)";
  ctx.fillRect(112, 386, W - 224, 2);

  const rows = extractShareCardLines(structuredText, 10);
  let y = 446;
  const rowStep = 70;
  for (const row of rows) {
    // Key pill
    ctx.fillStyle = "#f4efe4";
    drawRoundedRect(ctx, 112, y - 34, 186, 46, 10);
    ctx.fill();

    ctx.fillStyle = "#544e43";
    ctx.font = '600 23px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(row.label.slice(0, 7), 205, y - 3);

    // Value
    ctx.textAlign = "left";
    ctx.fillStyle = "#18212f";
    ctx.font = '600 25px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(row.value, 322, y - 3);

    // Subtle divider
    ctx.fillStyle = "rgba(24, 33, 47, 0.06)";
    ctx.fillRect(112, y + 22, W - 224, 1);
    y += rowStep;
  }

  // 4. Bottom QR & CTA Footer
  ctx.fillStyle = "#18212f";
  drawRoundedRect(ctx, 72, 1196, W - 144, 176, 18);
  ctx.fill();

  const qrImg = await loadImage("/downloads/zhiji-android-qr.svg");
  if (qrImg) {
    ctx.fillStyle = "#fffef9";
    drawRoundedRect(ctx, 104, 1220, 128, 128, 12);
    ctx.fill();
    ctx.drawImage(qrImg, 112, 1228, 112, 112);
  }

  const textX = qrImg ? 260 : 112;
  ctx.fillStyle = "#fcf8ef";
  ctx.font = '700 30px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText("打开知几 · 免费在线排盘 & 双人合盘", textX, 1266);

  ctx.fillStyle = "#e0c27d";
  ctx.font = '600 24px ui-monospace, Consolas, monospace';
  ctx.fillText(siteUrl.replace(/^https?:\/\//, ""), textX, 1308);

  ctx.fillStyle = "#b8b1a2";
  ctx.font = '400 19px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText("奇点序列 · 术数解读仅供参考，请结合现实判断", textX, 1344);

  const dataUrl = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  const safeDate = datetimeLabel.replace(/[^0-9]/g, "").slice(0, 12) || "chart";
  link.download = `zhiji-${modeTitle}-${safeDate}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
};

const wrapChineseLines = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] => {
  const lines: string[] = [];
  let current = "";
  for (const ch of text) {
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = ch;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
};

/**
 * Generates a 1080x1440 (3:4) Daily Oracle & Rhythm poster PNG purely client-side.
 */
export const downloadOracleShareCardPng = async (pulse: {
  dateKey: string;
  dateLabel: string;
  dayPillar: string;
  rhythmTitle: string;
  suitable: readonly [string, string];
  avoid: readonly [string, string];
  oracle: {
    code: string;
    title: string;
    archetype: string;
    keyword: string;
    insight: string;
    microAction: string;
  };
}): Promise<boolean> => {
  if (typeof document === "undefined") return false;
  const W = 1080;
  const H = 1440;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  ctx.fillStyle = "#f2ece0";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(24, 33, 47, 0.16)";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 24);
  ctx.stroke();

  // Masthead
  ctx.fillStyle = "#18212f";
  drawRoundedRect(ctx, 36, 36, W - 72, 236, 24);
  ctx.fill();

  ctx.fillStyle = "#b43b2b";
  drawRoundedRect(ctx, 84, 90, 72, 72, 14);
  ctx.fill();
  ctx.fillStyle = "#fcf8ef";
  ctx.font = '700 42px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("签", 120, 128);

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f9f4e8";
  ctx.font = '700 44px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText(`知几 · 今日一签`, 182, 130);
  ctx.fillStyle = "#e0c27d";
  ctx.font = '500 24px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(`${pulse.dateLabel}  ·  ${pulse.dayPillar}日  ·  ${pulse.oracle.code}`, 182, 178);

  // Main Oracle Sheet
  ctx.fillStyle = "#fffef9";
  drawRoundedRect(ctx, 72, 308, W - 144, 854, 20);
  ctx.fill();
  ctx.strokeStyle = "rgba(24, 33, 47, 0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#8f2a1d";
  ctx.font = '600 24px ui-monospace, Consolas, monospace';
  ctx.fillText(`${pulse.oracle.archetype}   ·   ${pulse.oracle.keyword}`, 116, 376);

  ctx.fillStyle = "#18212f";
  ctx.font = '700 68px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText(pulse.oracle.title, 116, 468);

  ctx.fillStyle = "rgba(180, 59, 43, 0.35)";
  ctx.fillRect(116, 502, 160, 4);

  ctx.fillStyle = "#29251f";
  ctx.font = '500 32px "Noto Serif SC", "Songti SC", Georgia, serif';
  const insightLines = wrapChineseLines(ctx, pulse.oracle.insight, W - 232);
  let y = 574;
  for (const line of insightLines.slice(0, 5)) {
    ctx.fillText(line, 116, y);
    y += 54;
  }

  // Micro Action box
  ctx.fillStyle = "#f6f2e8";
  drawRoundedRect(ctx, 116, 846, W - 232, 146, 14);
  ctx.fill();
  ctx.fillStyle = "#7a5314";
  ctx.font = '700 22px "PingFang SC", system-ui, sans-serif';
  ctx.fillText("10 分钟微行动", 146, 892);
  ctx.fillStyle = "#18212f";
  ctx.font = '600 26px "PingFang SC", system-ui, sans-serif';
  const actionLines = wrapChineseLines(ctx, pulse.oracle.microAction, W - 292);
  ctx.fillText(actionLines[0] ?? "", 146, 940);
  if (actionLines[1]) ctx.fillText(actionLines[1], 146, 976);

  // Rhythm summary strip
  ctx.fillStyle = "#1d5c58";
  ctx.font = '600 23px "PingFang SC", system-ui, sans-serif';
  ctx.fillText(`宜：${pulse.suitable.join(" · ")}`, 116, 1054);
  ctx.fillStyle = "#8f2a1d";
  ctx.fillText(`忌：${pulse.avoid.join(" · ")}`, 116, 1102);

  // Footer
  ctx.fillStyle = "#18212f";
  drawRoundedRect(ctx, 72, 1196, W - 144, 176, 18);
  ctx.fill();
  const qrImg = await loadImage("/downloads/zhiji-android-qr.svg");
  if (qrImg) {
    ctx.fillStyle = "#fffef9";
    drawRoundedRect(ctx, 104, 1220, 128, 128, 12);
    ctx.fill();
    ctx.drawImage(qrImg, 112, 1228, 112, 112);
  }
  const textX = qrImg ? 260 : 112;
  ctx.fillStyle = "#fcf8ef";
  ctx.font = '700 30px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText("奇点序列 · 知几 × 测评中心 × 胜天半子", textX, 1266);
  ctx.fillStyle = "#e0c27d";
  ctx.font = '600 24px ui-monospace, Consolas, monospace';
  ctx.fillText("qmdj.singseq.com", textX, 1308);
  ctx.fillStyle = "#b8b1a2";
  ctx.font = '400 19px "PingFang SC", system-ui, sans-serif';
  ctx.fillText("自我觉察签文仅供参考，不构成确定预言或医疗建议", textX, 1344);

  const link = document.createElement("a");
  link.download = `zhiji-oracle-${pulse.dateKey}-${pulse.oracle.code}.png`;
  link.href = canvas.toDataURL("image/png");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
};

/**
 * Generates a 1080x1440 (3:4) Dual-Person Bazi Compatibility Share Card PNG.
 */
export const downloadPairShareCardPng = async ({
  score,
  headline,
  leftPillars,
  rightPillars,
  leftDayMaster,
  rightDayMaster,
  highlights,
}: {
  score: number;
  headline: string;
  leftPillars: readonly string[];
  rightPillars: readonly string[];
  leftDayMaster: string;
  rightDayMaster: string;
  highlights: readonly string[];
}): Promise<boolean> => {
  if (typeof document === "undefined") return false;
  const W = 1080;
  const H = 1440;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  ctx.fillStyle = "#f2ece0";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(24, 33, 47, 0.16)";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 24);
  ctx.stroke();

  // Header
  ctx.fillStyle = "#18212f";
  drawRoundedRect(ctx, 36, 36, W - 72, 244, 24);
  ctx.fill();
  ctx.fillStyle = "#b43b2b";
  drawRoundedRect(ctx, 84, 92, 72, 72, 14);
  ctx.fill();
  ctx.fillStyle = "#fcf8ef";
  ctx.font = '700 40px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("合", 120, 128);

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f9f4e8";
  ctx.font = '700 44px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText("知几 · 双人八字合盘卡", 182, 130);
  ctx.fillStyle = "#e0c27d";
  ctx.font = '500 24px "PingFang SC", system-ui, sans-serif';
  ctx.fillText(`第一人 ${leftDayMaster}日主  ×  第二人 ${rightDayMaster}日主`, 182, 180);

  // Score hero card
  ctx.fillStyle = "#fffef9";
  drawRoundedRect(ctx, 72, 314, W - 144, 846, 20);
  ctx.fill();
  ctx.strokeStyle = "rgba(24, 33, 47, 0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#7a5314";
  ctx.font = '600 22px ui-monospace, Consolas, monospace';
  ctx.fillText("STRUCTURE COMPATIBILITY SCORE", 116, 376);

  ctx.fillStyle = "#18212f";
  ctx.font = '700 84px Georgia, serif';
  ctx.fillText(String(score), 116, 470);
  ctx.fillStyle = "#6b655a";
  ctx.font = '500 32px Georgia, serif';
  ctx.fillText("/ 100", 232, 470);

  ctx.fillStyle = "#29251f";
  ctx.font = '600 28px "Noto Serif SC", "Songti SC", Georgia, serif';
  const headLines = wrapChineseLines(ctx, headline, W - 232);
  ctx.fillText(headLines[0] ?? "", 116, 526);
  if (headLines[1]) ctx.fillText(headLines[1], 116, 566);

  // Dual Pillars Grid
  const drawPillarRow = (label: string, pillars: readonly string[], rowY: number, bg: string) => {
    ctx.fillStyle = bg;
    drawRoundedRect(ctx, 116, rowY, W - 232, 110, 14);
    ctx.fill();
    ctx.fillStyle = "#544e43";
    ctx.font = '600 22px "PingFang SC", system-ui, sans-serif';
    ctx.fillText(label, 144, rowY + 64);
    const colStart = 320;
    const colGap = 160;
    pillars.slice(0, 4).forEach((pillar, idx) => {
      ctx.fillStyle = "#18212f";
      ctx.font = '700 38px "Noto Serif SC", "Songti SC", Georgia, serif';
      ctx.fillText(pillar, colStart + idx * colGap, rowY + 68);
    });
  };

  drawPillarRow(`第一人 · ${leftDayMaster}`, leftPillars, 610, "#fbf5e4");
  drawPillarRow(`第二人 · ${rightDayMaster}`, rightPillars, 740, "#fdf2f0");

  // Key signals
  ctx.fillStyle = "#18212f";
  ctx.font = '700 26px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText("核心互动线索", 116, 912);
  let hy = 964;
  ctx.font = '500 24px "PingFang SC", system-ui, sans-serif';
  ctx.fillStyle = "#33302b";
  for (const item of highlights.slice(0, 3)) {
    const line = item.length > 36 ? `${item.slice(0, 35)}…` : item;
    ctx.fillText(`· ${line}`, 116, hy);
    hy += 50;
  }

  // Footer
  ctx.fillStyle = "#18212f";
  drawRoundedRect(ctx, 72, 1196, W - 144, 176, 18);
  ctx.fill();
  const qrImg = await loadImage("/downloads/zhiji-android-qr.svg");
  if (qrImg) {
    ctx.fillStyle = "#fffef9";
    drawRoundedRect(ctx, 104, 1220, 128, 128, 12);
    ctx.fill();
    ctx.drawImage(qrImg, 112, 1228, 112, 112);
  }
  const textX = qrImg ? 260 : 112;
  ctx.fillStyle = "#fcf8ef";
  ctx.font = '700 30px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText("打开知几 · 1 对 1 邀 TA 合盘", textX, 1266);
  ctx.fillStyle = "#e0c27d";
  ctx.font = '600 24px ui-monospace, Consolas, monospace';
  ctx.fillText("qmdj.singseq.com/paipan?mode=bazi", textX, 1308);
  ctx.fillStyle = "#b8b1a2";
  ctx.font = '400 19px "PingFang SC", system-ui, sans-serif';
  ctx.fillText("奇点序列 · 合盘仅作互动观察线索，不替代双方现实沟通", textX, 1344);

  const link = document.createElement("a");
  link.download = `zhiji-bazi-pair-${score}.png`;
  link.href = canvas.toDataURL("image/png");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
};
