import path from "node:path";
import QRCode from "qrcode";
import { GlobalFonts, Image, createCanvas, loadImage } from "@napi-rs/canvas";
import { TICKET_H, TICKET_QR, TICKET_W, drawTicket, ticketStatusText } from "@/lib/ticket-draw";
import { categoryColor } from "@/lib/event-page";
import { whenText } from "@/lib/events";
import type { TicketRow } from "@/lib/ticket-lookup";

let fonts = false;
function useFonts() {
  if (fonts) return;
  const dir = path.join(process.cwd(), "src/assets/fonts");
  GlobalFonts.registerFromPath(path.join(dir, "figtree-latin-wght-normal.woff2"), "Figtree Variable");
  GlobalFonts.registerFromPath(path.join(dir, "bricolage-grotesque-latin-standard-normal.woff2"), "Bricolage Grotesque Variable");
  fonts = true;
}

/** The ticket picture on the server (PNG), the same drawing as the Image button on the event page. */
export async function ticketPng(t: TicketRow, format: "png" | "jpeg" = "png"): Promise<Buffer> {
  useFonts();
  const p = t.profile as { color?: string; logo?: string };
  const cat = t.event.categories?.find((c) => c.id === t.category);
  const color = categoryColor(cat, t.event, p.color ?? "#4f46e5");
  const c = createCanvas(TICKET_W, TICKET_H);
  const qr = new Image(); qr.src = await QRCode.toBuffer(t.ticket, { width: TICKET_QR, margin: 1, color: { dark: "#151226", light: "#ffffff" } });
  let logo: Image | null = null;
  if (p.logo && /^https:\/\//.test(p.logo)) { try { logo = await loadImage(p.logo); } catch { logo = null; } }
  drawTicket(c.getContext("2d") as unknown as CanvasRenderingContext2D,
    { event: t.event.title, when: whenText(t.event), venue: t.event.mode === "virtual" ? "Online" : t.event.venue, name: t.name, code: t.ticket,
      status: ticketStatusText(t.status), label: cat?.name, church: { name: t.churchName, logo: p.logo, color } },
    qr as unknown as CanvasImageSource, logo as unknown as CanvasImageSource | null);
  // JPEG for links and emails: WhatsApp only previews pictures under about 300 KB
  return format === "jpeg" ? c.encode("jpeg", 82) : c.encode("png");
}
