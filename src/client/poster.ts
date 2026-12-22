import type { YearbookEntry } from "../shared/yearbook.ts";
import { formatDuration } from "../shared/stats.ts";

const W = 1080;
const H = 1350;
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", Arial, sans-serif';

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function monthName(key: string): string {
  return `${MONTH_NAMES[parseInt(key.slice(5, 7), 10) - 1] ?? ""} ${key.slice(0, 4)}`.trim();
}

/** 1080x1350 PNG poster for one yearbook entry. */
export function yearbookPoster(entry: YearbookEntry): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  if (!g) return Promise.resolve(null);
  const PAPER = "#f7f3ea";
  const INK = "#0e0d0c";
  const ACCENT = "#ff6a33";
  const MUTED = "rgba(247,243,234,0.55)";
  const LINE = "rgba(247,243,234,0.14)";

  g.fillStyle = INK;
  g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(160, 120, 20, 160, 120, 640);
  glow.addColorStop(0, "rgba(255,106,51,0.34)");
  glow.addColorStop(1, "rgba(255,106,51,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, W, 720);
  g.strokeStyle = LINE;
  g.lineWidth = 3;
  roundRect(g, 48, 48, W - 96, H - 96, 48);
  g.stroke();

  g.textBaseline = "alphabetic";
  g.fillStyle = PAPER;
  g.font = `700 44px ${FONT}`;
  g.fillText("Banked", 96, 150);
  const wordWidth = g.measureText("Banked").width;
  g.fillStyle = ACCENT;
  g.beginPath();
  g.arc(96 + wordWidth + 14, 136, 8, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = MUTED;
  g.font = `700 24px ${FONT}`;
  g.fillText("YEARBOOK", W - 96 - g.measureText("YEARBOOK").width, 146);

  g.fillStyle = PAPER;
  g.font = `750 206px ${FONT}`;
  g.fillText(String(entry.year), 86, 384);

  g.fillStyle = ACCENT;
  g.fillRect(96, 432, 120, 8);
  g.fillStyle = MUTED;
  g.font = `700 28px ${FONT}`;
  g.fillText("MINUTES BANKED", 96, 500);
  g.fillStyle = PAPER;
  g.font = `750 126px ${FONT}`;
  g.fillText(formatDuration(entry.minutes), 92, 622);

  const cells: [string, string][] = [
    ["RUNS", String(entry.runs)],
    ["MEASURED KM", entry.km > 0 ? entry.km.toFixed(1) : "0.0"],
    ["PERFECT WEEKS", String(entry.perfectWeeks)],
    ["COUNTRIES", String(entry.countries)],
    ["CITIES", String(entry.cities)],
    ["LONGEST STREAK", `${entry.longestStreak}d`],
  ];
  const gx = 96;
  const gy = 716;
  const cw = (W - 192) / 3;
  const ch = 184;
  cells.forEach(([label, value], i) => {
    const x = gx + (i % 3) * cw;
    const y = gy + Math.floor(i / 3) * ch;
    g.fillStyle = MUTED;
    g.font = `700 22px ${FONT}`;
    g.fillText(label, x, y);
    g.fillStyle = PAPER;
    g.font = `730 64px ${FONT}`;
    g.fillText(value, x, y + 82);
  });

  g.strokeStyle = LINE;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(96, 1110);
  g.lineTo(W - 96, 1110);
  g.stroke();
  const best = entry.bestMonth ? monthName(entry.bestMonth) : "none yet";
  g.fillStyle = PAPER;
  g.font = `700 34px ${FONT}`;
  g.fillText(`Best month: ${best}${entry.bestMonth ? ` · ${formatDuration(entry.bestMonthMinutes)}` : ""}`, 96, 1178);
  g.fillStyle = entry.seasonEarned ? ACCENT : MUTED;
  g.font = `700 28px ${FONT}`;
  g.fillText(entry.seasonEarned ? "Season medal earned" : "Season medal in progress", 96, 1232);
  g.fillStyle = MUTED;
  g.font = `600 24px ${FONT}`;
  g.fillText("Time first. Minutes never lie.", 96, 1288);

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));
}
