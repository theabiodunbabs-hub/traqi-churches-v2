/**
 * Who invited each registrant. The live site works this out in the database (round 10: invite_attrib);
 * the same rules here serve the demo and the tests, and the screens read registrations through these helpers.
 *  1. the link they came with;  2. an exact name that belongs to one person (credited at once);
 *  3. the single closest name (that person is asked Yes or No);  4. otherwise direct.
 */
import type { SeedState } from "./seed";
import type { ChurchEvent, InviteFrame, Person, Registration } from "./types";
import { inviteSlug } from "./invite-code";
import { fullName } from "./format";
import { phoneKey } from "./phone";

/** Names compared without capitals, accents, punctuation or order. */
export const inviteNorm = (t: string) => t.replace(/['’`]/g, "").split(/[\s\-.,_/]+/).map(inviteSlug).filter(Boolean).sort().join(" ");

function trigrams(s: string) {
  const out = new Set<string>();
  s.split(/[^a-z0-9]+/).filter(Boolean).forEach((w) => { const t = `  ${w} `; for (let i = 0; i < t.length - 2; i++) out.add(t.slice(i, i + 3)); });
  return out;
}
/** The database's own spelling-tolerant score (pg_trgm similarity), to three places. */
export function nameScore(a: string, b: string) {
  const x = trigrams(inviteNorm(a)), y = trigrams(inviteNorm(b));
  let hit = 0; x.forEach((g) => { if (y.has(g)) hit++; });
  const all = x.size + y.size - hit;
  return all ? Math.round((hit / all) * 1000) / 1000 : 0;
}
export const MIN_SCORE = 0.5;

export type InviteFields = Pick<Registration, "inviteAsked" | "invitedById" | "invitedVia" | "invitedByName" | "inviteAsk">;
type Named = Pick<Person, "id" | "firstName" | "lastName" | "inviteCode" | "inactive" | "removed">;

/** What to keep on a registration, from a link or a typed name. `self`: the records belonging to whoever is registering. */
export function attribute(people: Named[], input: { code?: string | null; typed?: string | null }, self: string[], at = new Date().toISOString()): InviteFields {
  const base: InviteFields = { inviteAsked: true };
  const pool = people.filter((p) => !p.inactive && !p.removed);
  const name = (p: Named) => `${p.firstName} ${p.lastName}`;
  const code = input.code?.trim().toLowerCase();
  const owner = code ? pool.find((p) => p.inviteCode === code) : undefined;
  if (owner) return self.includes(owner.id) ? base : { ...base, invitedById: owner.id, invitedVia: "link", invitedByName: name(owner) };
  const typed = (input.typed ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!typed) return base;
  const k = inviteNorm(typed);
  if (!k) return { ...base, invitedByName: typed };
  const exact = pool.filter((p) => inviteNorm(name(p)) === k);
  if (exact.length === 1) return self.includes(exact[0].id) ? base : { ...base, invitedById: exact[0].id, invitedVia: "exact", invitedByName: name(exact[0]) };
  if (exact.length > 1) return { ...base, invitedByName: typed };
  const scored = pool.map((p) => ({ p, s: nameScore(name(p), typed) })).filter((x) => x.s >= MIN_SCORE).sort((a, b) => b.s - a.s);
  if (!scored.length || (scored[1] && scored[1].s === scored[0].s)) return { ...base, invitedByName: typed };
  const top = scored[0].p;
  if (self.includes(top.id)) return base;
  return { ...base, invitedByName: typed, inviteAsk: { personId: top.id, name: name(top), typed, status: "waiting", at } };
}
/** The records that belong to someone registering: their account, their phone, their email. */
export function selfIds(people: Person[], r: { phone?: string; email?: string }, personId?: string, country?: string) {
  const k = phoneKey(r.phone, country), mail = r.email?.trim().toLowerCase();
  return people.filter((p) => p.id === personId || (k.length === 10 && phoneKey(p.phone, country) === k) || (!!mail && p.email?.toLowerCase() === mail)).map((p) => p.id);
}
/** Someone registered along with others can't be their own inviter. */
export const shareAttribution = (f: InviteFields, personId?: string): InviteFields =>
  personId && (f.invitedById === personId || f.inviteAsk?.personId === personId) ? { inviteAsked: true } : f;

// ---------------- Their picture on their invite ----------------
// Private until its owner shares that event's invite; then on for that event, unless they switch it off.
export type InviteFace = { name: string; photo?: string; frame?: InviteFrame };
/** Choices by person and event: true or false; nothing there means never shared. */
export type InviteFaces = Record<string, boolean>;
export const faceKey = (personId: string, eventId: string) => `${personId}|${eventId}`;
/** What the person's own share pictures carry: on by default once they have a picture. */
export const faceOn = (p: Pick<Person, "photo">, choice?: boolean) => !!p.photo && choice !== false;
/** What anyone else sees on their link: only when they've made it public for this event. */
export const facePublic = (p: Pick<Person, "photo">, choice?: boolean) => !!p.photo && choice === true;
export const inviteFace = (p: Pick<Person, "firstName" | "lastName" | "photo" | "prefs">, show: boolean): InviteFace =>
  ({ name: fullName(p), ...(show && p.photo ? { photo: p.photo, frame: p.prefs?.inviteFrame === "square" ? "square" as const : "circle" as const } : {}) });

// ---------------- Reading it back ----------------

/** Credited to someone, or one of the kinds of direct registration. */
export type DirectKind = "before" | "blank" | "unmatched" | "no" | "waiting" | "walkin";
export const DIRECT_LABEL: Record<DirectKind, string> = {
  before: "Registered before invites began", blank: "Left blank", unmatched: "Not matched", no: "Said No", waiting: "Waiting for an answer", walkin: "Walk-in with no inviter",
};
export function directKind(r: Registration): DirectKind | null {
  if (r.invitedById) return null;
  if (r.inviteAsk?.status === "waiting") return "waiting";
  if (r.inviteAsk?.status === "no") return "no";
  if (!r.inviteAsked) return "before";
  if (r.invitedByName || r.invitedVia === "manager") return "unmatched";
  return r.walkIn ? "walkin" : "blank";
}
export const VIA_LABEL: Record<NonNullable<Registration["invitedVia"]>, string> = { link: "by link", exact: "by name", confirmed: "confirmed", manager: "set by the team" };
/** "Invited by Tunde Adebayo", or what we have, in a line. */
export function inviterLine(r: Registration): string {
  if (r.invitedById) return `Invited by ${r.invitedByName ?? "someone"}${r.invitedVia && r.invitedVia !== "link" ? ` (${VIA_LABEL[r.invitedVia]})` : ""}`;
  const k = directKind(r)!;
  if (k === "waiting") return `Typed “${r.invitedByName}”. Asking ${r.inviteAsk!.name}`;
  if (k === "no") return `Typed “${r.inviteAsk!.typed}”. ${r.inviteAsk!.name} said No`;
  if (k === "unmatched" && r.invitedByName) return `Typed “${r.invitedByName}”. Not matched`;
  return "";
}

// ---------------- "You invited Ada Obi for Rise 2026. Yes or No?" ----------------
export type InviteAskItem = { regId: string; eventId: string; event: string; name: string; typed?: string; at: string; more?: number };
export type InviteCredit = { regId: string; eventId: string; event: string; name: string; via?: Registration["invitedVia"]; at: string };
export type InviteFeed = { asks: InviteAskItem[]; credits: InviteCredit[] };

/** The demo's version of my_invite_asks. */
export function demoFeed(s: Pick<SeedState, "registrations" | "events">, meId: string, now = Date.now()): InviteFeed {
  const title = (id: string) => s.events.find((e) => e.id === id)?.title ?? "an event";
  const groups = new Map<string, Registration[]>();
  s.registrations.filter((r) => r.inviteAsk?.personId === meId && r.inviteAsk.status === "waiting").forEach((r) => { const g = r.byRegId ?? r.id; groups.set(g, [...(groups.get(g) ?? []), r]); });
  return {
    asks: [...groups.values()].map((list) => {
      const r = list.find((x) => !x.byRegId) ?? list[0];
      return { regId: r.id, eventId: r.eventId, event: title(r.eventId), name: r.name, typed: r.inviteAsk!.typed, at: r.inviteAsk!.at, more: list.length - 1 };
    }),
    credits: s.registrations.filter((r) => r.invitedById === meId && now - Date.parse(r.at) < 14 * 864e5).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50)
      .map((r) => ({ regId: r.id, eventId: r.eventId, event: title(r.eventId), name: r.name, via: r.invitedVia, at: r.at })),
  };
}
/** Yes or No, for everyone registered together. Only the person asked, once. Returns the registrations that changed. */
export function answerDemo(regs: Registration[], regId: string, me: Pick<Person, "id" | "firstName" | "lastName">, yes: boolean, at = new Date().toISOString()): Registration[] {
  const r = regs.find((x) => x.id === regId);
  if (!r || r.inviteAsk?.personId !== me.id) throw new Error("This question isn't for you");
  if (r.inviteAsk.status !== "waiting") throw new Error("You've already answered");
  const g = r.byRegId ?? r.id;
  return regs.filter((x) => x.eventId === r.eventId && (x.byRegId ?? x.id) === g && x.inviteAsk?.personId === me.id && x.inviteAsk.status === "waiting").map((x) => ({
    ...x, inviteAsk: { ...x.inviteAsk!, status: yes ? "yes" as const : "no" as const, answeredAt: at },
    ...(yes ? { invitedById: me.id, invitedVia: "confirmed" as const, invitedByName: fullName(me) } : {}),
  }));
}
/** A correction by the committee or an editor (nobody: direct). */
export function setInviterDemo(r: Registration, p?: Pick<Person, "id" | "firstName" | "lastName">): Registration {
  if (p && r.personId === p.id) throw new Error("Someone can't be their own inviter");
  const { invitedById: _a, invitedByName: _b, inviteAsk: _c, ...rest } = r;
  return { ...rest, inviteAsked: true, invitedVia: "manager", ...(p ? { invitedById: p.id, invitedByName: fullName(p) } : {}) };
}

/** How an event's registrations came, for the briefing and the registrations list. */
export function inviteSummary(s: Pick<SeedState, "registrations">, e: Pick<ChurchEvent, "id">) {
  const regs = s.registrations.filter((r) => r.eventId === e.id && r.status === "confirmed");
  const by = new Map<string, { id: string; name: string; n: number }>();
  const direct: Record<DirectKind, number> = { before: 0, blank: 0, unmatched: 0, no: 0, waiting: 0, walkin: 0 };
  regs.forEach((r) => {
    const k = directKind(r);
    if (k) { direct[k]++; return; }
    const x = by.get(r.invitedById!) ?? { id: r.invitedById!, name: r.invitedByName ?? "Someone", n: 0 };
    x.n++; by.set(x.id, x);
  });
  const top = [...by.values()].sort((a, b) => b.n - a.n);
  return { total: regs.length, invited: top.reduce((n, x) => n + x.n, 0), inviters: top.length, top, direct, directTotal: Object.values(direct).reduce((a, b) => a + b, 0) };
}
