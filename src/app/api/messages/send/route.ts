import { NextResponse } from "next/server";
import { ACCEPTED, admin, EMAIL_RE, signedIn } from "@/lib/email/server";
import { deliverInbox, emailMessage, recipients, type OutgoingMessage } from "@/lib/email/announce";


export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Messages › Announcements › Send (round 15). One message, by any of: In Traqi (each person's Inbox), Email (from the
 * church's own address) and WhatsApp (the list comes back; the sender's phone sends it).
 * The pastorate, the admin and messages.bulk send to anyone, including typed-in email addresses; a head only to their
 * own department. Email goes at once, at any hour, unless the sender chose to hold it until 7:00 AM (hold).
 */
export async function POST(req: Request) {
  const { churchId, message } = (await req.json().catch(() => ({}))) as { churchId?: string; message?: OutgoingMessage };
  let db;
  try { db = admin(); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  const who = await signedIn(db, req, churchId ?? "");
  if (!who) return NextResponse.json({ error: "Please sign in again" }, { status: 401 });
  const m = message;
  if (!m?.id || !m.body?.trim() || !m.audience?.type || !Array.isArray(m.channels) || !m.channels.length) return NextResponse.json({ error: "Add a message and choose how to send it" }, { status: 400 });
  if (m.channels.includes("email") && !m.title?.trim()) return NextResponse.json({ error: "Add a subject for the email" }, { status: 400 });
  m.title = String(m.title ?? "").slice(0, 200); m.body = String(m.body).slice(0, 10000);
  m.emails = (m.emails ?? []).map((e) => String(e).trim()).filter((e) => EMAIL_RE.test(e));

  // Who may send this
  let allowed = who.sendsToAll;
  if (!allowed && m.audience.type === "group" && m.audience.id) {
    const { data } = await db.from("group_members").select("is_leader").eq("church_id", churchId!).eq("group_id", m.audience.id).eq("person_id", who.me.id).maybeSingle();
    allowed = !!data?.is_leader;
  }
  if (!allowed) return NextResponse.json({ error: "You can only send to your own department" }, { status: 403 });
  if (m.emails.length && !who.sendsToAll) return NextResponse.json({ error: "Only the pastorate and the admin can email addresses outside the church list" }, { status: 403 });

  // Never twice
  const [{ count: emailed }, { count: delivered }] = await Promise.all([
    db.from("email_log").select("id", { count: "exact", head: true }).eq("ref", m.id).in("status", [...ACCEPTED, "skipped"]),
    db.from("inbox").select("id", { count: "exact", head: true }).eq("church_id", churchId!).eq("message_id", m.id),
  ]);
  if (emailed || delivered) return NextResponse.json({ error: "This message was already sent" }, { status: 409 });

  const people = await recipients(db, churchId!, m.audience, m.emails);
  const out: { reach: number; app?: number; email?: { sent: number; held: number; failed: number; reach: number; noEmail: number; from: string; error?: string }; scheduled?: boolean; whatsapp?: { name: string; phone: string }[]; errors: string[] } = { reach: people.length, errors: [] };

  if (m.channels.includes("app")) {
    try { out.app = await deliverInbox(db, churchId!, m, who.me.id, people); } catch (e) { out.errors.push((e as Error).message); }
  }
  if (m.channels.includes("email")) {
    if (m.hold) out.scheduled = true;
    else {
      try { out.email = await emailMessage(db, churchId!, m, who.me.id, people); if (out.email.error) out.errors.push(out.email.error); }
      catch (e) { out.errors.push((e as Error).message); }
    }
  }
  if (m.channels.includes("whatsapp")) out.whatsapp = people.filter((p) => p.phone && p.personId !== who.me.id).map((p) => ({ name: p.name, phone: p.phone! }));
  return NextResponse.json(out);
}
