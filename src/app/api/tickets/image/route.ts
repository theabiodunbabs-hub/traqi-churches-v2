import { timingSafeEqual } from "node:crypto";
import { admin } from "@/lib/email/server";
import { ticketKey } from "@/lib/ticket-key";
import { findTicket } from "@/lib/ticket-lookup";
import { ticketPng } from "@/lib/ticket-image";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The ticket as a picture, for the email and the WhatsApp preview. Only with the ticket's key. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const church = q.get("church") ?? "", event = q.get("event") ?? "", ticket = (q.get("t") ?? "").slice(0, 64), k = q.get("k") ?? "";
  const nope = () => new Response("Not found", { status: 404 });
  if (!church || !event || !ticket || !k) return nope();
  try { const want = Buffer.from(ticketKey(church, ticket)), got = Buffer.from(k); if (want.length !== got.length || !timingSafeEqual(want, got)) return nope(); } catch { return nope(); }
  const t = await findTicket(admin(), church, event, ticket);
  if (!t) return nope();
  const jpeg = q.get("f") !== "png";
  const pic = await ticketPng(t, jpeg ? "jpeg" : "png");
  return new Response(new Uint8Array(pic), { headers: { "Content-Type": jpeg ? "image/jpeg" : "image/png", "Cache-Control": "public, max-age=600" } });
}
