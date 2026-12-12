import { NextResponse } from "next/server";
import { ACCEPTED, admin, appUrl, sendBatch, senderFor } from "@/lib/email/server";
import { messageEmail, ticketEmail, type MessageChurch, type MessageEvent } from "@/lib/email/designs";

export const dynamic = "force-dynamic";

/**
 * Round 17: email a ticket the moment someone registers (event page, outreach card, flyer QR), or a Maybe's event
 * details. Anyone may ask, but the database only hands over something made in the last 30 minutes, and each goes once.
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { church?: string; event?: string; ticket?: string; contact?: string };
  let db;
  try { db = admin(); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  type Ev = MessageEvent;
  let x: { churchId: string; email: string; firstName: string; event: Ev; ticket?: string; status?: string; regId?: string; contactId?: string; help?: { transport?: string; childcare?: boolean; reminders?: boolean } } | null = null;
  if (b.ticket && b.church && b.event) {
    const { data } = await db.rpc("ticket_to_send", { p_church: b.church, p_event: b.event, p_ticket: String(b.ticket).slice(0, 64) });
    x = data;
  } else if (b.contact) {
    const { data } = await db.rpc("details_to_send", { p_contact: String(b.contact).slice(0, 60) });
    x = data;
  }
  if (!x?.email) return NextResponse.json({ sent: false });
  const ref = x.regId ? `ticket:${x.regId}` : `details:${x.contactId}`;
  const { count } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("ref", ref).in("status", [...ACCEPTED, "skipped"]);
  if (count) return NextResponse.json({ sent: false, already: true });

  const [{ data: c }, sender] = await Promise.all([db.from("churches").select("name, slug, profile").eq("id", x.churchId).single(), senderFor(db, x.churchId, null)]);
  if (!c) return NextResponse.json({ sent: false });
  const profile = (c.profile ?? {}) as Omit<MessageChurch, "name" | "slug">;
  const church: MessageChurch = { name: c.name as string, slug: c.slug as string, color: profile.color, logo: profile.logo, accent: profile.accent,
    email: profile.email, phone: profile.phone, address: profile.address, city: profile.city, state: profile.state, socials: profile.socials };
  const base = appUrl();
  const mail = x.ticket
    ? ticketEmail(church, base, x.event, x.firstName || "there", x.ticket, { status: x.status, help: x.help })
    : messageEmail(church, base, { title: `${x.event.title}: the details`, design: "event", event: x.event,
        body: `Hello {first_name},\n\nIt was lovely meeting you today! Here are the details for ${x.event.title}. We'd love to see you there.\n\nRegister free with the button above, and bring a friend.\n\nWith love,\n${church.name}` }, x.firstName || "there");
  const r = await sendBatch(db, x.churchId, x.ticket ? "ticket" : "outreach", [{ to: x.email, mail }], sender, ref);
  return NextResponse.json({ sent: r.sent > 0, error: r.error });
}
