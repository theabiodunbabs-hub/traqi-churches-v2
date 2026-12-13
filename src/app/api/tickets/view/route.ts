import { NextResponse } from "next/server";
import { admin } from "@/lib/email/server";
import { ticketKey } from "@/lib/ticket-key";
import { findTicket } from "@/lib/ticket-lookup";
import { timingSafeEqual } from "node:crypto";

export const dynamic = "force-dynamic";

/** A ticket's own page asks for its ticket here. Only with the right key (from the email or the WhatsApp message). */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const church = q.get("church") ?? "", event = q.get("event") ?? "", ticket = (q.get("t") ?? "").slice(0, 64), k = q.get("k") ?? "";
  if (!church || !event || !ticket || !k) return NextResponse.json({ found: false });
  let ok = false;
  try { const want = Buffer.from(ticketKey(church, ticket)), got = Buffer.from(k); ok = want.length === got.length && timingSafeEqual(want, got); } catch { ok = false; }
  if (!ok) return NextResponse.json({ found: false });
  let db;
  try { db = admin(); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  const t = await findTicket(db, church, event, ticket);
  if (!t) return NextResponse.json({ found: false });
  return NextResponse.json({ found: true, ticket: { name: t.name, ticket: t.ticket, status: t.status, category: t.category } }, { headers: { "Cache-Control": "no-store" } });
}
