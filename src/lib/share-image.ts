/**
 * The landscape invite: 1920 x 1080 for screens, in one of three looks. Left: the flyer, whole. Right: the official link,
 * a very big QR code, and "Scan to register".
 *
 * shareImage: a ready-to-post image for WhatsApp status and Instagram: the flyer (or the event's colours),
 * the title, theme, date, venue and a QR code to the registration page. Made in the browser.
 */
import QRCode from "qrcode";
import type { ChurchEvent, EventColors, EventLook } from "./types";
import type { InviteFace } from "./invites";
import { daysOf, themeOf } from "./events";
import { colorsOf, headline, lookOf, paletteFrom, textOn } from "./event-page";

const loadOnce = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = rej; i.src = src; });
/** A picture that can be drawn and saved. If the browser kept a copy that can't be, it's fetched again as plain data. */
const load = (src: string) => loadOnce(src).catch(async () => loadOnce(URL.createObjectURL(await (await fetch(src, { mode: "cors", cache: "reload" })).blob())));

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const words = text.split(/\s+/); const lines: string[] = []; let line = "";
  for (const w of words) { const t = line ? `${line} ${w}` : w; if (ctx.measureText(t).width > max && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}

export async function shareImage(e: ChurchEvent, church: { name: string; color?: string; logo?: string }, url: string, size: "story" | "square" | "landscape" = "story", look?: EventLook,
  /** The sharer's picture, on their own share image (never on official ones). */ face?: InviteFace | null): Promise<Blob> {
  if (size === "landscape") return landscapeInvite(e, church, url, look ?? e.landscapeLook ?? lookOf(e));
  const W = 1080, H = size === "story" ? 1920 : 1080;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;
  const color = church.color ?? "#4f46e5";
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0f0d1a"); g.addColorStop(0.55, color); g.addColorStop(1, "#f59e0b");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // The flyer fills the top when there is one
  const pic = face?.photo ? await load(face.photo).catch(() => null) : null;
  const square = size === "square";
  let y = square ? 70 : 120;
  if (e.flyer) {
    try {
      const img = await load(e.flyer);
      const boxH = square ? 400 : pic ? 880 : 1020, boxW = W - 160;
      const s = Math.min(boxW / img.width, boxH / img.height);
      const w = img.width * s, h = img.height * s;
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 60;
      ctx.drawImage(img, (W - w) / 2, y, w, h); ctx.restore();
      y += h + (square ? 56 : 70);
    } catch { /* no flyer: use the colours */ }
  }
  ctx.fillStyle = "#fff";
  ctx.font = "600 34px system-ui, sans-serif";
  ctx.globalAlpha = 0.8; ctx.fillText(church.name.toUpperCase(), 80, y); ctx.globalAlpha = 1;
  y += 40;
  if (!e.flyer) {
    y += 160;
    ctx.font = "700 112px system-ui, sans-serif";
    for (const l of wrap(ctx, e.title, W - 160).slice(0, 4)) { y += 118; ctx.fillText(l, 80, y); }
    const th = themeOf(e);
    if (th) { ctx.font = "italic 500 48px Georgia, serif"; ctx.globalAlpha = 0.9; for (const l of wrap(ctx, `“${th}”`, W - 160).slice(0, 2)) { y += 70; ctx.fillText(l, 80, y); } ctx.globalAlpha = 1; }
  } else {
    ctx.font = "700 64px system-ui, sans-serif";
    for (const l of wrap(ctx, e.title, W - 160).slice(0, square ? 1 : 2)) { y += 72; ctx.fillText(l, 80, y); }
  }
  const days = daysOf(e);
  const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long" });
  y += 70;
  ctx.font = "600 42px system-ui, sans-serif";
  ctx.fillText(days.length > 1 ? `${fmt(days[0].date)} to ${fmt(days.at(-1)!.date)}` : fmt(days[0].date), 80, y);
  if (e.venue || e.mode === "virtual") { y += 58; ctx.font = "400 38px system-ui, sans-serif"; ctx.globalAlpha = 0.85; ctx.fillText(e.mode === "virtual" ? "Online" : e.venue!.slice(0, 48), 80, y); ctx.globalAlpha = 1; }

  // QR and link at the bottom
  const q = square ? 220 : 300, qy = H - q - (square ? 70 : 80), tx = 80 + q + 40;
  const qr = await load(await QRCode.toDataURL(url, { margin: 1, width: q, color: { dark: "#111111", light: "#ffffff" } }));
  ctx.fillStyle = "#fff"; roundRect(ctx, 80, qy, q, q, 28); ctx.fill();
  ctx.drawImage(qr, 92, qy + 12, q - 24, q - 24);
  // The sharer's picture: a frosted card above the code (status), or beside it (square)
  const room = W - tx - 80 - (pic && square ? 210 : 0);
  ctx.fillStyle = "#fff"; ctx.font = `700 ${square ? 38 : 46}px system-ui, sans-serif`; ctx.fillText("Register free", tx, qy + (square ? 74 : 110));
  ctx.globalAlpha = 0.85;
  const link = url.replace(/^https?:\/\//, "");
  fitFont(ctx, link, 500, "system-ui, sans-serif", 34, 16, room);
  ctx.fillText(link, tx, qy + (square ? 124 : 170));
  ctx.globalAlpha = 1;
  if (pic && face) {
    if (square) {
      fitFont(ctx, `${face.name} invites you`, 600, "system-ui, sans-serif", 28, 16, room); ctx.fillText(`${face.name} invites you`, tx, qy + 172);
      drawFace(ctx, pic, W - 80 - 180, qy + 20, 180, face.frame);
    } else {
      const cardY = qy - 214;
      ctx.fillStyle = "rgba(255,255,255,.16)"; roundRect(ctx, 80, cardY, W - 160, 178, 44); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.3)"; ctx.lineWidth = 2; ctx.stroke();
      drawFace(ctx, pic, 104, cardY + 19, 140, face.frame);
      ctx.fillStyle = "#fff"; fitFont(ctx, face.name, 700, "system-ui, sans-serif", 52, 26, W - 160 - 220); ctx.fillText(face.name, 276, cardY + 86);
      ctx.font = "400 34px system-ui, sans-serif"; ctx.globalAlpha = 0.85; ctx.fillText("is inviting you", 276, cardY + 134); ctx.globalAlpha = 1;
    }
  }
  return new Promise((res) => c.toBlob((b) => res(b!), "image/png"));
}

/** A person's picture in a circle, or a square with soft corners, with a white edge. */
function drawFace(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, size: number, frame: InviteFace["frame"]) {
  const path = (inset: number) => { const s = size - inset * 2; if (frame === "square") roundRect(ctx, x + inset, y + inset, s, s, s * 0.24); else { ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, s / 2, 0, Math.PI * 2); ctx.closePath(); } };
  ctx.save(); ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 24; ctx.fillStyle = "#fff"; path(0); ctx.fill(); ctx.restore();
  ctx.save(); path(6); ctx.clip();
  const s = Math.max(size / img.naturalWidth, size / img.naturalHeight);
  ctx.drawImage(img, x + (size - img.naturalWidth * s) / 2, y + (size - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------------- The landscape invite, for screens ----------------
export const LANDSCAPE = { w: 1920, h: 1080, half: 960, qr: 810 };

/** The picture for the left half: the flyer, else the event's first picture or slide. */
export function landscapePicture(e: ChurchEvent): string | undefined {
  const m = headline(e);
  return e.flyer || (m.kind === "carousel" ? m.slides[0] : undefined) || e.page?.media?.slides?.[0] || e.gallery?.[0] || e.page?.host?.photos?.[0];
}
/** The colours for a look: the event's own when it's the page's look, else the same main colour reshaped. */
export function landscapeColors(e: ChurchEvent, look: EventLook, churchColor = "#4f46e5"): EventColors {
  if (look === lookOf(e)) return colorsOf(e, churchColor);
  return paletteFrom(e.page?.main ?? e.page?.colors?.button ?? churchColor, look);
}
const FONTS: Record<EventLook, { d: string; b: string; w: number }> = {
  cinematic: { d: '"Inter Tight Variable", system-ui, sans-serif', b: '"Figtree Variable", system-ui, sans-serif', w: 800 },
  editorial: { d: '"Fraunces Variable", Georgia, serif', b: '"Instrument Sans Variable", system-ui, sans-serif', w: 600 },
  bold: { d: '"Archivo Variable", system-ui, sans-serif', b: '"Archivo Variable", system-ui, sans-serif', w: 900 },
};
/** The largest size (down to `min`) at which the words fit the width. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, family: string, max: number, min: number, width: number) {
  let px = max;
  for (; px > min; px -= 1) { ctx.font = `${weight} ${px}px ${family}`; if (ctx.measureText(text).width <= width) break; }
  ctx.font = `${weight} ${px}px ${family}`;
  return px;
}

async function landscapeInvite(e: ChurchEvent, church: { name: string; color?: string; logo?: string }, url: string, look: EventLook): Promise<Blob> {
  const { w: W, h: H, half, qr: Q } = LANDSCAPE;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;
  const col = landscapeColors(e, look, church.color);
  const f = FONTS[look];
  try { await Promise.all([document.fonts.load(`${f.w} 60px ${f.d}`), document.fonts.load(`500 40px ${f.b}`)]); } catch { /* the device's own letters */ }
  const ground = look === "bold" ? col.section : col.bg;
  const fg = textOn(ground);

  // The whole picture, in the colours of the look
  ctx.fillStyle = ground; ctx.fillRect(0, 0, W, H);
  if (look === "cinematic") {
    for (const [x, y, r, k] of [[W * 0.96, H * 0.05, 820, col.button], [W * 0.55, H * 1.02, 760, col.icon]] as [number, number, number, string][]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `${k}66`); g.addColorStop(1, `${k}00`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
  }

  // Left half: the flyer, never cropped, over a soft copy of itself; else the title, date and place
  const src = landscapePicture(e);
  let img: HTMLImageElement | null = null;
  if (src) { try { img = await load(src); } catch { img = null; } }
  if (img) {
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, half, H); ctx.clip();
    if (look === "editorial") { ctx.fillStyle = col.section; ctx.fillRect(0, 0, half, H); }
    else {
      // Shrunk very small then drawn large: a soft copy on every browser
      const t = document.createElement("canvas"); t.width = 24; t.height = 27;
      const tx = t.getContext("2d")!;
      const s = Math.max(24 / img.naturalWidth, 27 / img.naturalHeight);
      tx.drawImage(img, (24 - img.naturalWidth * s) / 2, (27 - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.drawImage(t, -60, -60, half + 120, H + 120);
      ctx.fillStyle = look === "bold" ? "rgba(255,255,255,.18)" : "rgba(5,4,12,.42)"; ctx.fillRect(0, 0, half, H);
    }
    ctx.restore();
    const pad = look === "editorial" ? 72 : look === "bold" ? 60 : 0;
    const s = Math.min((half - pad * 2) / img.naturalWidth, (H - pad * 2) / img.naturalHeight);
    const w = img.naturalWidth * s, h = img.naturalHeight * s, x = (half - w) / 2, y = (H - h) / 2;
    ctx.save(); ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = look === "bold" ? 0 : 50;
    if (look === "bold") { ctx.fillStyle = "#111111"; ctx.fillRect(x - 12, y - 12, w + 24, h + 24); }
    ctx.drawImage(img, x, y, w, h); ctx.restore();
    if (look === "editorial") { ctx.strokeStyle = fg; ctx.globalAlpha = 0.35; ctx.lineWidth = 2; ctx.strokeRect(x - 18, y - 18, w + 36, h + 36); ctx.globalAlpha = 1; }
  } else leftWords(ctx, e, church.name, col, look);

  // Between the halves
  if (look === "editorial") { ctx.fillStyle = fg; ctx.globalAlpha = 0.25; ctx.fillRect(half, 70, 2, H - 140); ctx.globalAlpha = 1; }
  if (look === "bold") { ctx.fillStyle = "#111111"; ctx.fillRect(half - 8, 0, 16, H); }

  // Right half: the link on top, the QR code, then "Scan to register"
  const cx = half + (W - half) / 2, qx = cx - Q / 2, qy = 134;
  const link = url.replace(/^https?:\/\//, "");
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (look === "bold") {
    fitFont(ctx, link, 900, f.b, 60, 22, W - half - 150);
    ctx.fillStyle = "#111111"; ctx.fillRect(half + 8, 0, W - half - 8, 108);
    ctx.fillStyle = "#ffffff"; ctx.fillText(link, cx, 56);
  } else {
    fitFont(ctx, link, look === "editorial" ? 700 : 800, look === "editorial" ? f.d : f.b, 62, 22, W - half - 110);
    ctx.fillStyle = fg; ctx.fillText(link, cx, 70);
  }
  // Dark on white, with its quiet zone, so any phone reads it from the back of the room
  ctx.save();
  if (look === "cinematic") { ctx.shadowColor = `${col.button}88`; ctx.shadowBlur = 80; }
  ctx.fillStyle = "#ffffff";
  if (look === "editorial") ctx.fillRect(qx, qy, Q, Q); else { roundRect(ctx, qx, qy, Q, Q, look === "bold" ? 8 : 40); ctx.fill(); }
  ctx.restore();
  if (look === "bold") { ctx.strokeStyle = "#111111"; ctx.lineWidth = 14; ctx.strokeRect(qx - 7, qy - 7, Q + 14, Q + 14); }
  if (look === "editorial") { ctx.strokeStyle = fg; ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.strokeRect(qx, qy, Q, Q); ctx.globalAlpha = 1; }
  const code = document.createElement("canvas");
  await QRCode.toCanvas(code, url, { margin: 3, width: Q - 24, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(code, qx + 12, qy + 12, Q - 24, Q - 24);
  ctx.imageSmoothingEnabled = true;
  const cy = qy + Q + (H - qy - Q) / 2 + 4;
  if (look === "editorial") { ctx.font = `italic 500 68px ${f.d}`; ctx.fillStyle = fg; ctx.fillText("Scan to register", cx, cy); }
  else if (look === "bold") { ctx.font = `900 64px ${f.d}`; ctx.fillStyle = textOn(col.section); ctx.fillText("SCAN TO REGISTER", cx, cy + 4); }
  else { ctx.font = `800 64px ${f.d}`; ctx.fillStyle = fg; ctx.fillText("Scan to register", cx, cy); }
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't make the picture"))), "image/png"));
}

/** No picture: the title, theme, date and place in the event's colours. */
function leftWords(ctx: CanvasRenderingContext2D, e: ChurchEvent, church: string, col: EventColors, look: EventLook) {
  const { h: H, half } = LANDSCAPE;
  const f = FONTS[look];
  const panel = look === "bold" ? col.bg : col.section;
  ctx.fillStyle = panel; ctx.fillRect(0, 0, half, H);
  const ink = textOn(panel), x = 90, width = half - 180;
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  const title = look === "bold" ? e.title.toUpperCase() : e.title;
  let px = 132, lines: string[] = [];
  for (; px > 44; px -= 4) { ctx.font = `${f.w} ${px}px ${f.d}`; lines = wrap(ctx, title, width); if (lines.length <= 4 && lines.every((l) => ctx.measureText(l).width <= width)) break; }
  const theme = themeOf(e), days = daysOf(e);
  const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const when = days.length > 1 ? `${fmt(days[0].date)} to ${fmt(days.at(-1)!.date)}` : fmt(days[0].date);
  const where = e.mode === "virtual" ? "Online" : e.venues?.[0]?.name ?? e.venue ?? "";
  ctx.font = `500 40px ${f.b}`;
  const themeLines = theme ? wrap(ctx, theme, width).slice(0, 2) : [];
  const whenLines = wrap(ctx, when, width);
  const tall = 60 + lines.length * px * 1.02 + (themeLines.length ? 30 + themeLines.length * 52 : 0) + 60 + whenLines.length * 52 + (where ? 54 : 0);
  let y = Math.max(110, (H - tall) / 2 + 30);
  ctx.fillStyle = col.icon; ctx.font = `700 30px ${f.b}`; ctx.fillText(church.toUpperCase().slice(0, 42), x, y); y += 30;
  ctx.fillStyle = ink; ctx.font = `${f.w} ${px}px ${f.d}`;
  for (const l of lines) { y += px * 1.02; ctx.fillText(l, x, y); }
  if (themeLines.length) { y += 30; ctx.font = `${look === "bold" ? "700" : "italic 500"} 42px ${look === "editorial" ? f.d : f.b}`; ctx.globalAlpha = 0.85; for (const l of themeLines) { y += 52; ctx.fillText(l, x, y); } ctx.globalAlpha = 1; }
  y += 50; ctx.fillStyle = col.icon; ctx.fillRect(x, y - 18, 90, 6); y += 14;
  ctx.fillStyle = ink; ctx.font = `700 40px ${f.b}`;
  for (const l of whenLines) { y += 52; ctx.fillText(l, x, y); }
  if (where) { y += 54; ctx.font = `400 38px ${f.b}`; ctx.globalAlpha = 0.85; ctx.fillText(where.slice(0, 44), x, y); ctx.globalAlpha = 1; }
}
