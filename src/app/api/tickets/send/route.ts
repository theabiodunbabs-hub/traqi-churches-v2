import { NextResponse } from "next/server";
import { ACCEPTED, admin, appUrl, sendBatch, senderFor } from "@/lib/email/server";
import { messageEmail, ticketEmail, type MessageChurch, type MessageEvent } from "@/lib/email/designs";
import { ticketImageUrl, ticketUrl } from "@/lib/ticket-key";
import { findTicket } from "@/lib/ticket-lookup";
import { whenText } from "@/lib/events";

export const dynamic = "force-dynamic";

type Help = { transport?: string; childcare?: boolean; reminders?: boolean };
const churchOf = (c: { name: string; slug: string; profile: Record<string, unknown> }): MessageChurch => {
  const p = c.profile as Omit<MessageChurch, "name" | "slug">;
  return { name: c.name, slug: c.slug, color: p.color, logo: p.logo, accent: p.accent, email: p.email, phone: p.phone, address: p.address, city: p.city, state: p.state, socials: p.socials };
};

/**
 * Round 17: a new ticket (event page, outreach card, flyer QR) or a Maybe's event details.
 * Anyone may ask, but only for something made in the last 30 minutes, and each email goes once.
 * For a ticket it also returns the ticket's own link, for the WhatsApp message.
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { church?: string; event?: string; ticket?: string; contact?: string; linkOnly?: boolean };
  let db;
  try { db = admin(); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  const base = appUrl();

  if (b.ticket && b.church && b.event) {
    const t = await findTicket(db, b.church, b.event, String(b.ticket).slice(0, 64));
    if (!t || !t.at || Date.parse(t.at) < Date.now() - 30 * 60e3) return NextResponse.json({ sent: false });
    const link = ticketUrl(base, t.churchSlug, t.event.slug, t.ticket);
    if (!t.email || b.linkOnly) return NextResponse.json({ sent: false, link });
    const ref = `ticket:${t.id}`;
    const { count } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("ref", ref).in("status", [...ACCEPTED, "skipped"]);
    if (count) return NextResponse.json({ sent: false, already: true, link });
    let help: Help | null = null;
    if (t.contactId) { const { data } = await db.from("outreach_contacts").select("data").eq("church_id", t.churchId).eq("id", t.contactId).maybeSingle(); help = (data?.data as { help?: Help } | null)?.help ?? null; }
    const church = churchOf({ name: t.churchName, slug: t.churchSlug, profile: t.profile });
    const ev = { title: t.event.title, start: t.event.start, end: t.event.end, venue: t.event.venue, mode: t.event.mode, slug: t.event.slug } as MessageEvent;
    const mail = ticketEmail(church, base, ev, t.firstName || "there", t.ticket,
      { status: t.status, help, when: whenText(t.event), link, image: ticketImageUrl(base, t.churchSlug, t.event.slug, t.ticket) });
    const [sender] = await Promise.all([senderFor(db, t.churchId, null)]);
    const r = await sendBatch(db, t.churchId, "ticket", [{ to: t.email, mail }], sender, ref);
    return NextResponse.json({ sent: r.sent > 0, error: r.error, link });
  }

  if (b.contact) {
    const { data: x } = await db.rpc("details_to_send", { p_contact: String(b.contact).slice(0, 60) }) as { data: { churchId: string; contactId: string; firstName: string; email: string; event: MessageEvent } | null };
    if (!x?.email) return NextResponse.json({ sent: false });
    const ref = `details:${x.contactId}`;
    const { count } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("ref", ref).in("status", [...ACCEPTED, "skipped"]);
    if (count) return NextResponse.json({ sent: false, already: true });
    const [{ data: c }, sender] = await Promise.all([db.from("churches").select("name, slug, profile").eq("id", x.churchId).single(), senderFor(db, x.churchId, null)]);
    if (!c) return NextResponse.json({ sent: false });
    const church = churchOf({ name: c.name as string, slug: c.slug as string, profile: (c.profile ?? {}) as Record<string, unknown> });
    const mail = messageEmail(church, base, { title: `${x.event.title}: the details`, design: "event", event: x.event,
      body: `Hello {first_name},\n\nIt was lovely meeting you today! Here are the details for ${x.event.title}. We'd love to see you there.\n\nRegister free with the button above, and bring a friend.\n\nWith love,\n${church.name}` }, x.firstName || "there");
    const r = await sendBatch(db, x.churchId, "outreach", [{ to: x.email, mail }], sender, ref);
    return NextResponse.json({ sent: r.sent > 0, error: r.error });
  }
  return NextResponse.json({ sent: false });
}
