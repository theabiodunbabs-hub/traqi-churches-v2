/**
 * The ticket picture, drawn by one piece of code in the browser (Image, PDF, Send) and on the server
 * (the email and the WhatsApp preview), so a ticket looks the same wherever someone sees it.
 * Only canvas drawing here: the caller brings the canvas, the QR picture and the logo.
 */
export type TicketInfo = { event: string; when: string; venue?: string; name: string; code: string; status: string; label?: string; church: { name: string; logo?: string; color: string } };

/** The words under the ticket code. */
export const ticketStatusText = (st?: string) => (st === "confirmed" ? "Confirmed" : st === "waitlist" ? "Waiting list" : st === "pending" ? "Waiting for approval" : "Registered");

export const TICKET_W = 1600, TICKET_H = 700, TICKET_QR = 300;
const DISPLAY = '"Bricolage Grotesque Variable", "Fraunces Variable", Georgia, serif';
const SANS = '"Figtree Variable", system-ui, sans-serif';

type Ctx = CanvasRenderingContext2D;
type Pic = CanvasImageSource;

function fit(ctx: Ctx, text: string, weight: number, max: number, start: number, family: string) {
  let size = start;
  do { ctx.font = `${weight} ${size}px ${family}`; size -= 2; } while (ctx.measureText(text).width > max && size > 18);
  return size + 2;
}
export function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function mark(ctx: Ctx, x: number, y: number, size: number, church: TicketInfo["church"], logo: Pic | null) {
  if (logo) { ctx.save(); rounded(ctx, x, y, size, size, size * 0.22); ctx.clip(); ctx.drawImage(logo, x, y, size, size); ctx.restore(); return; }
  ctx.fillStyle = "rgba(255,255,255,.18)"; rounded(ctx, x, y, size, size, size * 0.22); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = `700 ${size * 0.4}px ${SANS}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(church.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase(), x + size / 2, y + size / 2 + 2);
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
}

/** A classic admission ticket: event on the left, a tear line, and the QR stub on the right. Canvas is TICKET_W × TICKET_H. */
export function drawTicket(ctx: Ctx, t: TicketInfo, qr: Pic, logo: Pic | null) {
  const W = TICKET_W, H = TICKET_H, stub = 470;
  ctx.fillStyle = "#f4f3f8"; ctx.fillRect(0, 0, W, H);
  // Card with notches at the tear line
  ctx.save();
  rounded(ctx, 30, 30, W - 60, H - 60, 44); ctx.clip();
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(30, 30, W - stub, H);
  g.addColorStop(0, t.church.color); g.addColorStop(1, "#151226");
  ctx.fillStyle = g; ctx.fillRect(30, 30, W - stub - 30, H - 60);
  ctx.restore();
  ctx.fillStyle = "#f4f3f8";
  ctx.beginPath(); ctx.arc(W - stub, 30, 34, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(W - stub, H - 30, 34, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#c9c6d9"; ctx.lineWidth = 4; ctx.setLineDash([14, 14]);
  ctx.beginPath(); ctx.moveTo(W - stub, 80); ctx.lineTo(W - stub, H - 80); ctx.stroke(); ctx.setLineDash([]);

  // Left: church, event, when, where, category, name
  const L = 100, maxW = W - stub - L - 70;
  mark(ctx, L, 90, 76, t.church, logo);
  ctx.fillStyle = "rgba(255,255,255,.85)"; fit(ctx, t.church.name.toUpperCase(), 600, maxW - 100, 26, SANS); ctx.fillText(t.church.name.toUpperCase(), L + 100, 140);
  ctx.fillStyle = "#fff";
  fit(ctx, t.event, 700, maxW, 70, DISPLAY); ctx.fillText(t.event, L, 260);
  ctx.font = `500 32px ${SANS}`; ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillText(t.when, L, 320);
  if (t.venue) { fit(ctx, t.venue, 400, maxW, 28, SANS); ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fillText(t.venue, L, 366); }
  ctx.fillStyle = "rgba(255,255,255,.7)"; fit(ctx, (t.label || "Admit one").toUpperCase(), 600, maxW, 22, SANS); ctx.fillText((t.label || "Admit one").toUpperCase(), L, 500);
  ctx.fillStyle = "#fff"; fit(ctx, t.name || "Guest", 700, maxW, 52, DISPLAY); ctx.fillText(t.name || "Guest", L, 560);

  // Right stub: QR, code, status
  const sx = W - stub + (stub - 30 - TICKET_QR) / 2;
  ctx.drawImage(qr, sx, 120, TICKET_QR, TICKET_QR);
  ctx.textAlign = "center"; ctx.fillStyle = "#151226";
  fit(ctx, t.code, 700, TICKET_QR + 40, 40, SANS); ctx.fillText(t.code, sx + 150, 482);
  ctx.fillStyle = "#6b6885"; ctx.font = `500 24px ${SANS}`; ctx.fillText(t.status, sx + 150, 524);
  ctx.fillStyle = "#9a97b0"; ctx.font = `500 20px ${SANS}`; ctx.fillText("Show this at the door", sx + 150, 600);
  ctx.textAlign = "left";
}
