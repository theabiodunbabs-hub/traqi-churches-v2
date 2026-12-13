/**
 * Round 17: outreach for an event. Anyone on the team (member or not) opens one link, records each person met,
 * and Traqi files them: a registration and ticket for the event, a follow-up for the church, salvation or prayer.
 * The database does the same in outreach_capture; these rules serve the demo, the app and the tests.
 */
import type { SeedState } from "./seed";
import type { ChurchEvent, OpenTo, Outreach, OutreachContact, OutreachHelp, Person, PrayerRequest, Registration } from "./types";
import { intlPhone, phoneKey } from "./phone";
import { nextTicket } from "./event-mgmt";
import { categoriesFor } from "./event-page";
import { autoPick } from "./metrics";

export const OPEN_TO: { key: OpenTo; label: (event?: string) => string; hint: string }[] = [
  { key: "coming", label: (e) => (e ? `Coming to ${shortTitle(e)}` : "Coming to the event"), hint: "Registers them and sends their ticket" },
  { key: "maybe", label: () => "Maybe", hint: "Sends the details and a reminder" },
  { key: "church", label: () => "Visiting the church", hint: "The follow-up team invites them" },
  { key: "prayer", label: () => "Prayer", hint: "The prayer team prays and calls" },
  { key: "salvation", label: () => "Gave their life to Christ", hint: "New believer follow-up" },
];
/** "Charisma Conference 2026" → "Charisma": short enough for a chip. */
export const shortTitle = (t: string) => t.replace(/[:–—-].*$/, "").replace(/\b(19|20)\d{2}\b/g, "").replace(/\b(conference|convention|programme|program|event)\b/gi, "").replace(/\s+/g, " ").trim() || t;

/** What the card sends. `id` is made on the phone, so sending twice (after a lost signal) saves once. */
export type Entry = {
  id: string; openTo: OpenTo[] | ["none"];
  firstName?: string; lastName?: string; phone?: string; whatsapp?: string; email?: string; gender?: "M" | "F"; area?: string;
  children?: number; help?: OutreachHelp; prayerPoint?: string; consent?: boolean; withId?: string;
};
export type CaptureResult =
  | { kind: "counted" }
  | { kind: "saved"; name: string; ticket?: string; status?: Registration["status"]; already?: boolean; again?: boolean; email?: string; phone: string; whatsapp: string; link?: string };

export const EMAIL_OK = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const digits = (s?: string) => (s ?? "").replace(/\D/g, "");

/** The same checks the database makes, so the card can say what's missing before sending. */
export function checkEntry(e: Entry): string | null {
  const open = e.openTo as string[];
  if (open.includes("none")) return null;
  // In the order the form asks: who they are, then what they said
  if ((e.firstName ?? "").trim().length < 1) return "Enter their first name.";
  if ((e.lastName ?? "").trim().length < 1) return "Enter their last name.";
  if (digits(e.phone).length < 10) return "Enter a phone number with at least 10 digits.";
  if (e.whatsapp && digits(e.whatsapp).length < 10) return "Enter a WhatsApp number with at least 10 digits, or tick Same as phone number.";
  if (!open.length) return "Tap what they said: at least one.";
  if (open.includes("coming") && open.includes("maybe")) return "Choose Coming or Maybe, not both.";
  if (e.email && !EMAIL_OK.test(e.email.trim())) return "That email doesn't look right.";
  if (!e.consent) return "Ask if the church may contact them, then tick the box.";
  return null;
}

// ---------------------------------------------------------------- The link
const lagosDay = (t = Date.now()) => new Date(t + 36e5).toISOString().slice(0, 10);
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** The team link works from the day before the outreach to the day after, unless the lead paused it. */
export const linkOpen = (o: Outreach, today = lagosDay()) => !o.paused && today >= shift(o.date, -1) && today <= shift(o.date, 1);
/** A volunteer's own list ("My people") stays open until a week after the event (or the outreach). */
export function listOpen(o: Outreach, e: ChurchEvent | undefined, today = lagosDay()) {
  const end = (e?.end ?? o.date).slice(0, 10);
  return today <= shift(end > o.date ? end : o.date, 7);
}

/** traqi.church/heirs/charisma26/outreach, or traqi.church/heirs/outreach/ojota-market for an outing with no event. */
export function outreachPath(churchSlug: string, o: Outreach, e?: ChurchEvent) {
  return e ? `/${churchSlug}/${e.slug}/outreach` : `/${churchSlug}/outreach/${o.slug ?? o.id}`;
}
/** The QR for the team carries the code, so scanning goes straight in. */
export const teamQr = (base: string, path: string, o: Outreach) => `${base}${path}?c=${o.code ?? ""}`;
/** The QR for printed flyers: the event's own registration page, tagged to the outreach. */
export const flyerLink = (base: string, churchSlug: string, e: ChurchEvent, o: Outreach) => `${base}/${churchSlug}/${e.slug}?from=${o.id}`;

/** Four digits, not used by another outreach for the same event. */
export function newCode(taken: string[]) {
  for (let i = 0; i < 50; i++) { const c = String(1000 + Math.floor(Math.random() * 9000)); if (!taken.includes(c)) return c; }
  return String(Date.now()).slice(-4);
}
export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 40) || "outreach";

// ---------------------------------------------------------------- Who follows up
/** The church's prayer department, by name (Prayer, Intercessors, Prayer Band). */
export const prayerGroup = (s: Pick<SeedState, "groups">) => s.groups.find((g) => g.kind === "department" && /prayer|intercess/i.test(g.name));
/**
 * One follow-up person, from the team that fits what they chose: salvation or church → the follow-up team (plus the
 * outreach's extra followers); prayer only → the prayer team; coming or maybe only → nobody formal: the person who
 * registered them follows them up.
 */
export function followPool(s: SeedState, o: Outreach, open: OpenTo[], contactPool: (s: SeedState, x?: Outreach["extraFollowers"]) => string[]): { pool: string[]; registrar: boolean } {
  if (open.includes("salvation") || open.includes("church")) return { pool: contactPool(s, o.extraFollowers), registrar: false };
  if (open.includes("prayer")) {
    const g = s.groups.find((x) => x.id === o.prayerGroupId) ?? prayerGroup(s);
    const team = g ? [...g.leaderIds, ...g.memberIds] : [];
    return { pool: team.length ? team : contactPool(s, o.extraFollowers), registrar: false };
  }
  return { pool: [], registrar: true };
}

// ---------------------------------------------------------------- Saving (the demo's outreach_capture)
export type Recorder = { personId?: string; volunteerId: string; name: string; phone: string };
export type CaptureWrite = { contact?: OutreachContact; registration?: Registration; outreach?: Outreach; prayer?: PrayerRequest; result: CaptureResult };

export function capture(s: SeedState, o: Outreach, by: Recorder, x: Entry, ids: { contact: string; reg: string }, pool: (s: SeedState, x?: Outreach["extraFollowers"]) => string[], now = new Date()): CaptureWrite {
  const err = checkEntry(x);
  if (err) throw new Error(err);
  if (!linkOpen(o, lagosDay(now.getTime()))) throw new Error("This outreach link has closed.");
  if ((x.openTo as string[]).includes("none")) return { outreach: { ...o, reached: (o.reached ?? 0) + 1 }, result: { kind: "counted" } };
  // Sent twice after a lost signal: the first save stands
  const same = s.outreachContacts.find((c) => c.id === x.id);
  if (same) return { result: { kind: "saved", name: same.name, ticket: same.ticket, again: true, email: same.email, phone: same.phone, whatsapp: same.whatsapp ?? same.phone } };
  const recent = s.outreachContacts.filter((c) => c.outreachId === o.id && c.by?.volunteerId === by.volunteerId && !c.withId && now.getTime() - Date.parse(c.at) < 10 * 6e4);
  if (!x.withId && recent.length >= 40) throw new Error("You've added 40 people in 10 minutes. Wait a few minutes, then carry on.");

  const country = s.church.country;
  let open = x.openTo as OpenTo[];
  const first = x.firstName!.trim(), last = x.lastName!.trim(), name = `${first} ${last}`;
  const phone = intlPhone(x.phone, country), whatsapp = x.whatsapp?.trim() ? intlPhone(x.whatsapp, country) : phone;
  const email = x.email?.trim().toLowerCase() || undefined;
  const key = phoneKey(phone, country);

  // Met twice at this outreach (same phone): one person with everything they said, and whatever the new answers need
  // (Coming registers them now, a new prayer point reaches the Prayer page)
  const prev = s.outreachContacts.find((c) => c.outreachId === o.id && phoneKey(c.phone, country) === key);
  const cid = prev?.id ?? ids.contact;
  if (prev) {
    open = [...new Set([...(prev.openTo ?? []), ...open])];
    if (open.includes("coming")) open = open.filter((k) => k !== "maybe");
  }

  const known = s.people.find((p) => phoneKey(p.phone, country) === key || (!!whatsapp && phoneKey(p.phone, country) === phoneKey(whatsapp, country)));
  // Coming: a registration for the event, unless they're registered already
  let registration: Registration | undefined; let ticket: string | undefined; let status: Registration["status"] | undefined; let already = false;
  const e = o.eventId ? s.events.find((v) => v.id === o.eventId) : undefined;
  if (open.includes("coming") && e) {
    if (e.status !== "published") throw new Error(`Registration for ${e.title} isn't open yet.`);
    const regs = s.registrations.filter((r) => r.eventId === e.id);
    const dup = regs.find((r) => !r.byRegId && (phoneKey(r.phone, country) === key || phoneKey(r.phone, country) === phoneKey(whatsapp, country)));
    if (dup) { ticket = dup.ticket; status = dup.status; already = true; registration = undefined; }
    else {
      const taken = regs.filter((r) => r.status === "confirmed").reduce((n, r) => n + 1 + (r.guests ?? 0), 0);
      status = e.needsApproval ? "pending" : e.capacity && taken + 1 > e.capacity ? "waitlist" : "confirmed";
      ticket = nextTicket(e, s.registrations);
      const cat = categoriesFor(e).find((c) => !c.private);
      registration = {
        id: ids.reg, eventId: e.id, personId: known?.id, firstName: first, lastName: last, name,
        phone: whatsapp, altPhone: whatsapp !== phone ? phone : undefined, email,
        guests: 0, days: [], answers: {}, ticket, status, checkins: [], sessions: [], at: now.toISOString(), type: "individual", category: cat?.id,
        source: "outreach", outreachId: o.id, contactId: cid, recordedById: by.personId, recordedByName: by.name,
      };
    }
  }
  // Gave their life to Christ or visiting the church comes first, then prayer, then the person who registered them.
  // Only one person calls them; met again, they keep the person already following them up.
  const { pool: team, registrar: toRegistrar } = followPool(s, o, open, pool);
  const keep = prev?.assigneeId;
  const registrar = !keep && toRegistrar;
  const who = keep ? { id: keep } : !registrar ? autoPick(s, { id: by.personId ?? "new", firstName: first, lastName: last, gender: x.gender, location: x.area } as unknown as Person, team) : undefined;
  const point = x.prayerPoint?.trim() || undefined;
  const regId = registration?.id ?? (already ? s.registrations.find((r) => r.eventId === e?.id && r.ticket === ticket)?.id : undefined);
  const contact: OutreachContact = prev ? {
    ...prev, openTo: open, email: prev.email ?? email, whatsapp: prev.whatsapp ?? (whatsapp !== phone ? whatsapp : undefined), area: prev.area ?? (x.area?.trim() || undefined), gender: prev.gender ?? x.gender,
    children: Math.max(prev.children ?? 0, x.children ?? 0) || undefined, help: x.help && Object.values(x.help).some(Boolean) ? { ...prev.help, ...x.help } : prev.help,
    prayerPoint: !point ? prev.prayerPoint : !prev.prayerPoint || prev.prayerPoint.includes(point) ? prev.prayerPoint ?? point : `${prev.prayerPoint}\n${point}`,
    registrationId: prev.registrationId ?? regId, ticket: prev.ticket ?? ticket, assigneeId: prev.assigneeId ?? who?.id,
    followUp: registrar ? prev.followUp : undefined, personId: prev.personId ?? known?.id,
  } : {
    id: ids.contact, name, firstName: first, lastName: last, phone, whatsapp: whatsapp !== phone ? whatsapp : undefined, email, gender: x.gender, area: x.area?.trim() || undefined,
    openTo: open, children: x.children || undefined, help: x.help && Object.values(x.help).some(Boolean) ? x.help : undefined, prayerPoint: x.prayerPoint?.trim() || undefined,
    outreachId: o.id, eventId: e?.id, byId: by.personId ?? "", by: by.personId ? undefined : { volunteerId: by.volunteerId, name: by.name, phone: by.phone },
    withId: x.withId, at: now.toISOString(), consent: true, status: "new", assigneeId: who?.id, followUp: registrar ? "registrar" : undefined,
    registrationId: regId, ticket, personId: known?.id,
  };
  // Prayer: the request goes to the Prayer page too, so the prayer team prays even when someone else makes the call
  let prayer: PrayerRequest | undefined;
  if (open.includes("prayer")) {
    const had = s.prayers.find((p) => p.contactId === cid);
    if (!had) prayer = { id: `pry-${cid}`, personId: contact.personId, body: contact.prayerPoint ?? "Asked for prayer at the outreach.", at: now.toISOString(), prayed: [], contactId: cid, from: { outreachId: o.id, outreach: o.name, name: contact.name, by: by.name } };
    else if (contact.prayerPoint && had.body !== contact.prayerPoint) prayer = { ...had, body: contact.prayerPoint };
  }
  return { contact, registration, prayer, result: { kind: "saved", name: contact.name, ticket: contact.ticket ?? ticket, status, already, again: !!prev || undefined, email: contact.email, phone: contact.phone, whatsapp: contact.whatsapp ?? contact.phone } };
}

/** The demo's outreach_seen: someone at this outreach with this phone, or registered for its event. */
export function seenBefore(s: SeedState, o: Outreach, phone: string, volunteerId: string) {
  if (digits(phone).length < 10) return null;
  const key = phoneKey(intlPhone(phone, s.church.country), s.church.country);
  const c = s.outreachContacts.find((x) => x.outreachId === o.id && phoneKey(x.phone, s.church.country) === key);
  const registered = !!o.eventId && s.registrations.some((r) => r.eventId === o.eventId && phoneKey(r.phone, s.church.country) === key);
  if (!c && !registered) return null;
  const by = c ? c.by?.name ?? s.people.find((p) => p.id === c.byId)?.firstName : undefined;
  return { firstName: c?.firstName ?? c?.name.split(" ")[0], by, mine: c?.by?.volunteerId === volunteerId, at: c?.at, openTo: c?.openTo as string[] | undefined, registered };
}

// ---------------------------------------------------------------- What the outreach did
export const reachedOf = (s: SeedState, o: Outreach) => s.outreachContacts.filter((c) => c.outreachId === o.id).length + (o.reached ?? 0);
export const has = (c: OutreachContact, k: OpenTo) => !!c.openTo?.includes(k);
/** The registration an outreach contact made, or the one they already had. */
export const regOf = (s: SeedState, c: OutreachContact) => s.registrations.find((r) => r.id === c.registrationId) ?? (c.ticket ? s.registrations.find((r) => r.eventId === c.eventId && r.ticket === c.ticket) : undefined);
export const came = (r?: Registration) => !!r && r.checkins.length > 0;

export type OutreachStats = {
  reached: number; notInterested: number; coming: number; maybe: number; church: number; prayer: number; salvation: number;
  registered: number; came: number; flyer: number;
  areas: { name: string; met: number; coming: number; came: number }[];
  recorders: { name: string; met: number; coming: number; came: number }[];
};
export function outreachStats(s: SeedState, o: Outreach): OutreachStats {
  const cs = s.outreachContacts.filter((c) => c.outreachId === o.id);
  const regs = s.registrations.filter((r) => r.outreachId === o.id);
  const byKey = (key: (c: OutreachContact) => string) => {
    const m = new Map<string, { name: string; met: number; coming: number; came: number }>();
    for (const c of cs) {
      const name = key(c).replace(/\s+/g, " ").trim(); const k = name.toLowerCase();
      const x = m.get(k) ?? { name, met: 0, coming: 0, came: 0 };
      x.met++; if (has(c, "coming")) x.coming++; if (came(regOf(s, c))) x.came++; m.set(k, x);
    }
    return [...m.values()].sort((a, b) => b.met - a.met || a.name.localeCompare(b.name));
  };
  const recName = (c: OutreachContact) => { const p = s.people.find((x) => x.id === c.byId); return p ? `${p.firstName} ${p.lastName}` : c.by?.name ?? "Someone"; };
  return {
    reached: cs.length + (o.reached ?? 0), notInterested: o.reached ?? 0,
    coming: cs.filter((c) => has(c, "coming")).length, maybe: cs.filter((c) => has(c, "maybe")).length, church: cs.filter((c) => has(c, "church")).length,
    prayer: cs.filter((c) => has(c, "prayer")).length, salvation: cs.filter((c) => has(c, "salvation")).length,
    registered: regs.length, came: regs.filter(came).length, flyer: regs.filter((r) => r.source === "flyer").length,
    areas: byKey((c) => c.area || "Area not given"), recorders: byKey(recName),
  };
}

/** What people said would help them come, for the event's committee. */
export function needsList(s: SeedState, o: Outreach) {
  return s.outreachContacts.filter((c) => c.outreachId === o.id && has(c, "coming") && c.help && Object.values(c.help).some(Boolean))
    .map((c) => ({ name: c.name, phone: c.whatsapp ?? c.phone, area: c.area, children: c.children ?? 0, transport: c.help?.transport, childcare: !!c.help?.childcare, reminders: !!c.help?.reminders, other: c.help?.other }))
    .sort((a, b) => (a.transport ?? "~").localeCompare(b.transport ?? "~") || a.name.localeCompare(b.name));
}
/** Transport requests grouped by pick-up area. */
export const transportByArea = (rows: ReturnType<typeof needsList>) => {
  const m = new Map<string, number>();
  rows.filter((r) => r.transport).forEach((r) => m.set(r.transport!, (m.get(r.transport!) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

/** Registered through the outreach but didn't come: once the event has ended. */
export function missed(s: SeedState, o: Outreach, now = Date.now()) {
  const e = s.events.find((x) => x.id === o.eventId);
  if (!e || Date.parse(e.end) > now) return [];
  return s.registrations.filter((r) => r.outreachId === o.id && !came(r) && r.status === "confirmed");
}

/** The person who registered them follows up: their own people from outreaches, while the event is ahead (or just past). */
export function myPeople(s: SeedState, meId: string, now = Date.now()) {
  return s.outreachContacts.filter((c) => c.byId === meId && (has(c, "coming") || has(c, "maybe")) && c.eventId).filter((c) => {
    const e = s.events.find((x) => x.id === c.eventId);
    return e && Date.parse(e.end) + 7 * 864e5 > now;
  });
}
/** The day before the event: remind them. */
export function remindTomorrow(s: SeedState, meId: string, now = Date.now()) {
  const tomorrow = lagosDay(now + 864e5);
  return myPeople(s, meId, now).filter((c) => s.events.find((e) => e.id === c.eventId)?.start.slice(0, 10) === tomorrow);
}

export const waLink = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, "").replace(/^0/, "234")}?text=${encodeURIComponent(text)}`;
/** The WhatsApp ticket: a short confirmation and the ticket's own link, which WhatsApp shows as the ticket itself. */
export const ticketText = (name: string, e: Pick<ChurchEvent, "title" | "start" | "venue">, ticket: string, link: string, church: string) =>
  `Hello ${name.split(" ")[0]}, you're registered for ${e.title}! 🎉\n\nHere's your ticket (${ticket}). Show it at the door:\n${link}\n\n${church}`;
export const detailsText = (name: string, e: Pick<ChurchEvent, "title" | "start" | "venue">, link: string, church: string) =>
  `Hello ${name.split(" ")[0]}, lovely to meet you! Here are the details for ${e.title}: ${new Date(e.start).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Lagos" })}${e.venue ? `, ${e.venue}` : ""}. Register here: ${link}\n\n${church}`;
