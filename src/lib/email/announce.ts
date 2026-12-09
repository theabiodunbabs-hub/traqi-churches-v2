/**
 * Server-only (round 16): who a message from Messages reaches, and delivering it by Email (from the church's own
 * address) and In Traqi (each person's Inbox). WhatsApp is sent by the sender's own phone, so only the list is returned.
 */
import { appUrl, EMAIL_RE, sendBatch, senderFor, type DB } from "./server";
import { personalise, type EmailDesign } from "./templates";
import { messageEmail, type MessageChurch, type MessageEvent } from "./designs";

export type Audience = { type: "all" | "group" | "stage" | "programme" | "event" | "people"; id?: string; ids?: string[] };
export type OutgoingMessage = { id: string; title: string; body: string; audience: Audience; channels: ("email" | "app" | "whatsapp")[]; emails?: string[]; /** Hold the email until the 7:00 AM job. */ hold?: boolean; template?: EmailDesign; eventId?: string };
export type Recipient = { personId?: string; email?: string; firstName: string; name: string; phone?: string };

const clean = (e?: string | null) => (e ?? "").trim().toLowerCase();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The same audiences as the Messages page, worked out again on the server. Children, people who left and people
 * removed are never included. People who switched off announcements are left out of messages to many, but a message
 * to chosen people always reaches them. Typed-in email addresses are added once each.
 */
export async function recipients(db: DB, c: string, a: Audience, emails: string[] = []): Promise<Recipient[]> {
  const out: Recipient[] = [];
  if (a.type === "event") {
    const { data } = await db.from("registrations").select("person_id, data").eq("church_id", c).eq("event_id", a.id ?? "");
    for (const r of data ?? []) {
      const d = (r.data ?? {}) as { status?: string; email?: string; name?: string; firstName?: string; phone?: string };
      if (d.status !== "confirmed") continue;
      out.push({ personId: (r.person_id as string) ?? undefined, email: d.email, firstName: d.firstName || String(d.name ?? "").split(" ")[0], name: d.name ?? "", phone: d.phone });
    }
  } else {
    let ids: string[] | null = null;
    if (a.type === "group") ids = ((await db.from("group_members").select("person_id").eq("church_id", c).eq("group_id", a.id ?? "")).data ?? []).map((r) => r.person_id as string);
    if (a.type === "programme") ids = ((await db.from("enrolments").select("person_id").eq("church_id", c).eq("programme_id", a.id ?? "")).data ?? []).map((r) => r.person_id as string).filter(Boolean);
    if (a.type === "people") ids = (a.ids ?? []).filter((x) => UUID.test(x)).slice(0, 2000);
    if (!ids || ids.length) {
      let q = db.from("people").select("id, email, phone, first_name, last_name, prefs, extra").eq("church_id", c).is("inactive", null).eq("is_child", false);
      if (a.type === "stage") q = q.eq("stage", a.id ?? "");
      if (ids && ids.length <= 300) q = q.in("id", ids);
      const { data } = await q.limit(20000);
      const keep = ids ? new Set(ids) : null;
      for (const p of data ?? []) {
        if (keep && !keep.has(p.id as string)) continue;
        if ((p.extra as { removed?: unknown } | null)?.removed) continue;
        if (a.type !== "people" && (p.prefs as { noAnnouncements?: boolean } | null)?.noAnnouncements) continue;
        out.push({ personId: p.id as string, email: (p.email as string) ?? undefined, firstName: p.first_name as string, name: `${p.first_name} ${p.last_name}`, phone: (p.phone as string) ?? undefined });
      }
    }
  }
  // Typed-in addresses: someone in the church with that address is greeted by their own name, as in the preview
  const typed = emails.map((x) => x.trim()).filter((x) => EMAIL_RE.test(x)).slice(0, 500);
  const known = new Map<string, string>();
  if (typed.length) {
    const { data } = await db.from("people").select("email, first_name").eq("church_id", c).in("email", [...new Set([...typed, ...typed.map(clean)])]);
    for (const p of data ?? []) if (p.email) known.set(clean(p.email as string), (p.first_name as string) ?? "");
  }
  for (const e of typed) out.push({ email: e, firstName: known.get(clean(e)) ?? "", name: e });
  // Once per person, and once per email address
  const seenP = new Set<string>(), seenE = new Set<string>();
  return out.filter((r) => {
    if (r.personId) { if (seenP.has(r.personId)) return false; seenP.add(r.personId); }
    const e = clean(r.email);
    if (e && seenE.has(e)) { if (!r.personId) return false; r.email = undefined; }
    if (e) seenE.add(e);
    return true;
  });
}

/** In Traqi: one Inbox row for each person on Traqi's list. */
export async function deliverInbox(db: DB, churchId: string, m: OutgoingMessage, fromId: string, people: Recipient[]) {
  const { data: c } = await db.from("churches").select("name").eq("id", churchId).maybeSingle();
  const church = (c?.name as string) ?? "";
  const at = new Date().toISOString();
  const rows = people.filter((r) => r.personId && r.personId !== fromId).map((r) => ({
    id: `${m.id}|${r.personId}`, church_id: churchId, person_id: r.personId, from_id: fromId, message_id: m.id,
    data: { ...(m.title.trim() ? { title: personalise(m.title, r.firstName, church) } : {}), body: personalise(m.body, r.firstName, church), at },
  }));
  let n = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("inbox").upsert(rows.slice(i, i + 500), { onConflict: "church_id,id", ignoreDuplicates: true });
    if (error) throw new Error(error.message.includes("inbox") || error.code === "42P01" ? "The Inbox isn't set up yet. Run traqi-database-round-16.sql in Supabase." : error.message);
    n += Math.min(500, rows.length - i);
  }
  return n;
}

/** Email: one personal copy each ("Hello Ada"), from the church's address, in the chosen design. */
export async function emailMessage(db: DB, churchId: string, m: OutgoingMessage, byId: string | null, people?: Recipient[]) {
  const [{ data: c }, list, sender] = await Promise.all([
    db.from("churches").select("name, slug, profile").eq("id", churchId).single(),
    people ? Promise.resolve(people) : recipients(db, churchId, m.audience, m.emails), senderFor(db, churchId, byId),
  ]);
  if (!c) throw new Error("Church not found");
  const profile = (c.profile ?? {}) as Omit<MessageChurch, "name" | "slug">;
  const church: MessageChurch = { name: c.name as string, slug: c.slug as string, color: profile.color, logo: profile.logo, accent: profile.accent,
    email: profile.email, phone: profile.phone, address: profile.address, city: profile.city, state: profile.state, socials: profile.socials };
  let event: MessageEvent | null = null;
  const evId = m.eventId ?? (m.audience.type === "event" ? m.audience.id : undefined);
  if (m.template === "event" && evId) {
    const { data } = await db.from("events").select("slug, data").eq("church_id", churchId).eq("id", evId).maybeSingle();
    if (data) event = { ...(data.data as MessageEvent), slug: data.slug as string };
  }
  let signedBy: string | undefined;
  if (byId) {
    const { data: p } = await db.from("people").select("first_name, last_name, prefs").eq("id", byId).maybeSingle();
    if (p) signedBy = ((p.prefs as { emailName?: string } | null)?.emailName || "").trim() || `${p.first_name} ${p.last_name}`;
  }
  const base = appUrl();
  const items = list.filter((r) => EMAIL_RE.test(r.email ?? "")).map((r) => ({
    to: r.email!, mail: messageEmail(church, base, { title: m.title, body: m.body, design: m.template ?? "bulletin", event, signedBy }, r.firstName),
  }));
  const res = await sendBatch(db, churchId, "message", items, sender, m.id);
  return { ...res, reach: items.length, noEmail: list.filter((r) => !EMAIL_RE.test(r.email ?? "")).length, from: sender.from };
}
