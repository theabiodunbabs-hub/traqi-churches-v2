/**
 * Round 13: testimonies. Anyone logs one (for themselves or someone else); the admin and the pastorate see them all,
 * schedule them to a service or a programme's day and session, and the person confirms or suggests another date.
 */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { ChurchEvent, Person, Testimony } from "./types";
import { daysOf } from "./events";
import { SITE, officialLink } from "./invite-link";
import { fullName, shortDate } from "./format";

const DAY = 864e5;
export const DEFAULT_LABELS = ["Healing", "Provision", "Job", "Marriage", "Childbirth", "Salvation", "Deliverance", "Travel", "Academic", "Protection", "Other"];
export const labelsOf = (s: SeedState) => s.church.profile?.testimonies?.labels?.length ? s.church.profile.testimonies.labels : DEFAULT_LABELS;
export const VOICE_LIMIT = 180;

export const SHARE: Record<Testimony["share"], { icon: string; label: string; hint: string }> = {
  myself: { icon: "🎤", label: "I'll share it myself", hint: "At a Sunday service or a programme" },
  read_named: { icon: "📖", label: "Read it on my behalf, with my name", hint: "Someone reads it for you" },
  read_anon: { icon: "🙈", label: "Read it on my behalf, without my name", hint: "Anonymous to the congregation" },
  private: { icon: "🔒", label: "Keep it with the pastors only", hint: "Not shared publicly" },
};
export const TRIGGERS: { k: Testimony["triggers"][number]["kind"]; label: string }[] = [
  { k: "programme", label: "An encounter at a past special programme" }, { k: "prophetic", label: "A prophetic word on a Sunday" },
  { k: "pastor", label: "Faith-filled words from a pastor" }, { k: "prayer", label: "An answered prayer request" }, { k: "other", label: "Something else" },
];
export const STATUS: Record<Testimony["status"], { label: string; tone: "glow" | "brand" | "good" | "neutral" }> = {
  new: { label: "New", tone: "glow" }, scheduled: { label: "Scheduled", tone: "brand" }, shared: { label: "Shared", tone: "good" }, celebrated: { label: "Celebrated", tone: "neutral" },
};

/** The admin and the pastorate see every testimony and schedule them. */
export const handlesTestimonies = (a: Pick<Access, "isPastoral" | "isAdmin">) => a.isPastoral || a.isAdmin;
export const seesTestimony = (a: Pick<Access, "isPastoral" | "isAdmin" | "personId">, t: Testimony) => handlesTestimonies(a) || t.byId === a.personId || t.personId === a.personId;
export const wantsToShare = (t: Testimony) => t.share !== "private";
export const sharer = (t: Testimony) => (t.share === "myself" ? "self" : t.share === "private" ? "none" : "reader");

/** Programmes to choose from: the church's past special programmes, most recent first. */
export const pastProgrammes = (s: SeedState) => s.events.filter((e) => Date.parse(e.start) < Date.now()).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 30);
export const upcomingProgrammes = (s: SeedState) => s.events.filter((e) => e.status === "published" && Date.parse(e.end) > Date.now()).sort((a, b) => a.start.localeCompare(b.start));
export const pastSundays = (n = 12) => {
  const d = new Date(); d.setDate(d.getDate() - d.getDay());
  return Array.from({ length: n }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() - 7 * i); return x.toISOString().slice(0, 10); });
};
export const nextSundays = (n = 8) => {
  const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7));
  return Array.from({ length: n }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + 7 * i); return x.toISOString().slice(0, 10); });
};

/** For a multi-day programme: the days this person registered for (all days when they didn't say, or registered for every day). */
export function daysFor(s: SeedState, e: ChurchEvent, personId: string) {
  const all = daysOf(e).map((d) => d.date);
  const reg = s.registrations.find((r) => r.eventId === e.id && r.personId === personId && r.status !== "pending");
  if (!reg) return { registered: false, days: all };
  return { registered: true, days: reg.days?.length ? all.filter((d) => reg.days.includes(d)) : all };
}
/** How many are already sharing live in this slot, against the church's limit. */
export function slotLoad(s: SeedState, date: string, eventId?: string, sessionId?: string) {
  const n = s.testimonies.filter((t) => t.slot && t.slot.date === date && (t.slot.eventId ?? "") === (eventId ?? "") && (t.slot.sessionId ?? "") === (sessionId ?? "") && t.share === "myself" && t.status === "scheduled").length;
  return { n, limit: s.church.profile?.testimonies?.perService };
}
/** The message the person gets: when, where, and the registration link if they haven't registered. */
export function scheduledMessage(s: SeedState, t: Testimony) {
  if (!t.slot) return "";
  const e = s.events.find((x) => x.id === t.slot!.eventId);
  const sess = e && daysOf(e).flatMap((d) => d.sessions ?? []).find((x) => x.id === t.slot!.sessionId);
  const where = e ? `${e.title}, ${shortDate(t.slot.date)}${sess ? ` (${sess.title} session)` : ""}` : `the ${t.slot.meetingName ?? "Sunday service"} on ${shortDate(t.slot.date)}`;
  const who = t.share === "myself" ? "You're scheduled to share your testimony at" : "Your testimony will be read at";
  const reg = e && !daysFor(s, e, t.personId).registered ? ` Please register for the programme: ${officialLink(s.church.slug, e.slug)}` : "";
  return `${who} ${where}.${reg}`;
}
export const needsRegistration = (s: SeedState, t: Testimony) => { const e = s.events.find((x) => x.id === t.slot?.eventId); return !!e && !daysFor(s, e, t.personId).registered; };

/** A clean reading script: the summary and story, with the person's name removed when it's anonymous, and phone numbers taken out. */
export function scriptFor(t: Testimony, p?: Pick<Person, "firstName" | "lastName">) {
  let body = (t.details ?? "").replace(/\+?\d[\d\s-]{8,}\d/g, "[number removed]").trim();
  const anon = t.share === "read_anon";
  if (anon && p) for (const n of [fullName(p), p.firstName, p.lastName].filter((x) => x && x.length > 1)) body = body.replace(new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), "this member");
  const opener = anon ? "A member of our church writes:" : p ? `${fullName(p)} writes:` : "A member writes:";
  return `${opener} ${t.summary.trim().replace(/\.?$/, ".")}\n\n${body || "(Shared as a voice note.)"}\n\nLet's give God thanks!`;
}

/** Testimonies in a month: counts by label, and short summaries. */
export function fruit(s: SeedState, from: string, to: string) {
  const list = s.testimonies.filter((t) => t.at.slice(0, 10) >= from && t.at.slice(0, 10) <= to);
  const by = new Map<string, number>();
  list.forEach((t) => t.labels.forEach((l) => by.set(l, (by.get(l) ?? 0) + 1)));
  return { count: list.length, byLabel: [...by].sort((a, b) => b[1] - a[1]), summaries: list.filter((t) => t.share !== "private").slice(0, 6).map((t) => t.summary) };
}
export const thisMonth = () => { const d = new Date(); return { from: new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10), to: new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10) }; };
/** Testimonies that came from a programme: for its report, and planning the next one. */
export function eventFruit(s: SeedState, eventId: string) {
  const list = s.testimonies.filter((t) => t.triggers.some((x) => x.eventId === eventId));
  const by = new Map<string, number>();
  list.forEach((t) => t.labels.forEach((l) => by.set(l, (by.get(l) ?? 0) + 1)));
  return { count: list.length, byLabel: [...by].sort((a, b) => b[1] - a[1]), summaries: list.filter((t) => t.share !== "private").slice(0, 5).map((t) => t.summary) };
}
/** Fruit from Sundays' prophetic words and from each pastor. */
export function wordFruit(s: SeedState) {
  const sundays = new Map<string, number>(); const pastors = new Map<string, number>();
  s.testimonies.forEach((t) => t.triggers.forEach((x) => {
    if (x.kind === "prophetic" && x.date) sundays.set(x.date, (sundays.get(x.date) ?? 0) + 1);
    if (x.kind === "pastor" && x.pastorId) pastors.set(x.pastorId, (pastors.get(x.pastorId) ?? 0) + 1);
  }));
  return { sundays: [...sundays].sort((a, b) => b[0].localeCompare(a[0])), pastors: [...pastors].sort((a, b) => b[1] - a[1]) };
}

/** Sorted for the A4 collation: by date to share, then label. */
export function collate(s: SeedState, list: Testimony[]) {
  return [...list].sort((a, b) => (a.slot?.date ?? "9999").localeCompare(b.slot?.date ?? "9999") || (a.labels[0] ?? "").localeCompare(b.labels[0] ?? "") || a.at.localeCompare(b.at))
    .map((t) => ({ t, p: s.people.find((x) => x.id === t.personId) }));
}

/** Gentle prompt 2–4 weeks after a programme someone attended. */
export function promptAfterProgramme(s: SeedState, personId: string) {
  const regs = s.registrations.filter((r) => r.personId === personId && r.checkins?.length);
  return s.events.find((e) => regs.some((r) => r.eventId === e.id) && Date.now() - Date.parse(e.end) > 14 * DAY && Date.now() - Date.parse(e.end) < 28 * DAY
    && !s.testimonies.some((t) => t.personId === personId && t.triggers.some((x) => x.eventId === e.id)));
}

export type TNote = { key: string; title: string; body: string; href: string; tone: "alert" | "glow" | "brand" | "good"; at: string };
/** Reminders and alerts: the person (scheduled, please confirm; the day is near), whoever assigned it (they can't make it; not confirmed yet), and the pastorate (new ones). */
export function testimonyNotes(s: SeedState, a: Pick<Access, "personId" | "isPastoral" | "isAdmin">): TNote[] {
  const out: TNote[] = [];
  const now = Date.now();
  for (const t of s.testimonies) {
    const days = t.slot ? (Date.parse(`${t.slot.date}T09:00:00Z`) - now) / DAY : null;
    if (t.status === "scheduled" && t.slot && (t.personId === a.personId || (t.byId === a.personId && t.personId !== a.personId))) {
      if (!t.reply) out.push({ key: `ts-${t.id}-${t.slot.date}`, title: t.share === "myself" ? "You're scheduled to share your testimony" : "Your testimony is scheduled", body: `${shortDate(t.slot.date)}. Please confirm.`, href: `/testimonies?id=${t.id}`, tone: "brand", at: t.slot.at });
      else if (t.reply.status === "confirmed" && days !== null && days >= 0 && days <= 1) out.push({ key: `tr-${t.id}`, title: "Your testimony is tomorrow", body: scheduledMessage(s, t), href: `/testimonies?id=${t.id}`, tone: "glow", at: t.slot.at });
    }
    if (t.slot && t.slot.byId === a.personId && t.status === "scheduled") {
      if (t.reply?.status === "cant") out.push({ key: `tc-${t.id}-${t.reply.at}`, title: "Someone can't make their testimony slot", body: t.reply.suggest ? `They suggest ${shortDate(t.reply.suggest)}` : t.reply.note ?? "Choose another day", href: `/testimonies?id=${t.id}`, tone: "alert", at: t.reply.at });
      else if (!t.reply && days !== null && days >= 0 && days <= 2) out.push({ key: `tu-${t.id}`, title: "A testimony slot isn't confirmed yet", body: `${shortDate(t.slot.date)}: no reply. Fill the slot or follow up.`, href: `/testimonies?id=${t.id}`, tone: "alert", at: t.slot.at });
    }
  }
  if (handlesTestimonies(a)) {
    const fresh = s.testimonies.filter((t) => t.status === "new" && !t.slot);
    if (fresh.length) out.push({ key: `tn-${fresh.length}`, title: `${fresh.length} new testimon${fresh.length === 1 ? "y" : "ies"}`, body: "Read them and choose when they're shared.", href: "/testimonies", tone: "good", at: fresh[0].at });
  }
  return out;
}

// ---------------- Testimony links ----------------
/**
 * The public testimony link. With a programme, testimonies that come through it are marked as fruit of that programme.
 * The pastorate and the admin make any link; a programme's committee head and assistant make their programme's link.
 */
export const testimonyLink = (church: string, programme?: string, site = SITE) => `${site}/testify/${church.toLowerCase()}${programme ? `?p=${encodeURIComponent(programme.toLowerCase())}` : ""}`;
export const leadsCommittee = (e: ChurchEvent, personId: string) => !!e.committee && (e.committee.headId === personId || e.committee.assistantId === personId);
/** Programmes this person may make a testimony link for: published ones, newest first. */
export function linkProgrammes(s: SeedState, a: Pick<Access, "isPastoral" | "isAdmin" | "personId">) {
  return s.events.filter((e) => e.status === "published" && (handlesTestimonies(a) || leadsCommittee(e, a.personId))).sort((x, y) => y.start.localeCompare(x.start));
}
export const makesTestimonyLinks = (s: SeedState, a: Pick<Access, "isPastoral" | "isAdmin" | "personId">) => handlesTestimonies(a) || linkProgrammes(s, a).length > 0;
export const makesLinkFor = (a: Pick<Access, "isPastoral" | "isAdmin" | "personId">, e: ChurchEvent) => e.status === "published" && (handlesTestimonies(a) || leadsCommittee(e, a.personId));
/** The WhatsApp message that goes with the link. */
export function testimonyLinkMessage(church: string, url: string, e?: Pick<ChurchEvent, "title">) {
  return e
    ? `*${e.title}* 🙌\nWhat did God do for you during the programme? Share your testimony with the pastors of ${church}. It takes two minutes:\n${url}`
    : `*Share your testimony* 🙌\nHas God done something for you? Tell the pastors of ${church}. It takes two minutes:\n${url}`;
}
