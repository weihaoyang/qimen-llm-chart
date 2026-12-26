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
