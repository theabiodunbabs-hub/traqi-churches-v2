/**
 * Invite challenges: competitions on one event for who invites the most people. Separate from the soul-winning Challenge.
 * The live site works the boards out in the database (round 11: event_leaderboard); the same rules here serve the demo and tests.
 */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { ChurchEvent, EventChallenge, Registration } from "./types";
import type { SheetSpec } from "./download";
import { DIRECT_LABEL, directKind, type DirectKind } from "./invites";
import { canCreateEvents } from "./domain";
import { committeeRights, managesEvent } from "./event-mgmt";
import { fullName } from "./format";

/** May create or change an event's challenges: anyone who can create or edit the event, including the committee head. */
export const runsChallenges = (s: SeedState, e: ChurchEvent, a: Access) => canCreateEvents(a) || managesEvent(s, e, a);
/** Sees the names behind the direct totals, and can correct a wrong one: the committee and the event's editors. */
export const seesDirectNames = (s: SeedState, e: ChurchEvent, a: Access) => runsChallenges(s, e, a) || committeeRights(e, a).sees;

/** The Lagos date of a moment, as the rest of the app uses. */
const dayOf = (iso: string) => new Date(Date.parse(iso) + 36e5).toISOString().slice(0, 10);

export const challengeState = (c: EventChallenge, today: string): "closed" | "coming" | "open" | "ended" =>
  c.status === "closed" ? "closed" : today < c.start ? "coming" : today > c.end ? "ended" : "open";

/** Confirmed registrations inside the challenge's dates (and earlier ones, when it was set that way). */
export function challengeRegs(regs: Registration[], c: EventChallenge) {
  return regs.filter((r) => r.eventId === c.eventId && r.status === "confirmed" && dayOf(r.at) <= c.end && (c.includeEarlier || dayOf(r.at) >= c.start));
}

/** A person on the board (ranked), or an unranked line: Direct invite, or an outreach (round 17). */
export type BoardRow = { name: string; dept?: string; direct?: boolean; outreach?: boolean; me?: boolean; registered: number; checkedIn: number; rank?: number; inRank?: number };
export type Board = {
  /** The event has begun, so check-ins count. */
  started: boolean;
  rows: BoardRow[];
  direct: { total: number; checkedIn: number; kinds: Record<DirectKind, number> };
  total: number;
  trend: { d: string; n: number; invited: number }[];
};

/** Ties share a rank; whoever got there first is listed first. */
export function leaderboard(s: Pick<SeedState, "registrations" | "people" | "groups" | "events"> & Partial<Pick<SeedState, "outreaches">>, c: EventChallenge, meId?: string, now = Date.now()): Board {
  const e = s.events.find((x) => x.id === c.eventId);
  const started = !!e && Date.parse(e.start) <= now;
  const regs = challengeRegs(s.registrations, c);
  const by = new Map<string, { id?: string; name: string; kind: "p" | "o" | "d"; reg: number; inn: number; last: string }>();
  const kinds: Record<DirectKind, number> = { before: 0, blank: 0, unmatched: 0, no: 0, waiting: 0, walkin: 0 };
  let directIn = 0;
  const trend = new Map<string, { d: string; n: number; invited: number }>();
  for (const r of regs) {
    const k = r.outreachId && !r.invitedById ? null : directKind(r);
    if (k) { kinds[k]++; if (r.checkins.length) directIn++; }
    const t = trend.get(dayOf(r.at)) ?? { d: dayOf(r.at), n: 0, invited: 0 };
    t.n++; if (r.invitedById) t.invited++; trend.set(t.d, t);
    // Who gets it: the inviter; an outreach's recorder when the challenge says so; else the outreach or Direct invite (unranked)
    const credit = r.invitedById ?? (r.outreachId && c.outreachCounts && r.recordedById ? r.recordedById : undefined);
    const key = credit ? `p:${credit}` : r.outreachId ? `o:${r.outreachId}` : "d";
    const p = credit ? s.people.find((x) => x.id === credit) : undefined;
    const name = credit ? (p ? fullName(p) : r.invitedByName ?? "Someone") : r.outreachId ? (s.outreaches?.find((o) => o.id === r.outreachId)?.name ?? "Outreach") : "Direct invite";
    const x = by.get(key) ?? { id: credit, name, kind: credit ? "p" : r.outreachId ? "o" : "d", reg: 0, inn: 0, last: "" };
    x.reg++; if (r.checkins.length && started) x.inn++; if (r.at > x.last) x.last = r.at;
    by.set(key, x);
  }
  const deptOf = (id?: string) => {
    const g = id ? s.groups.find((x) => x.memberIds.includes(id) || x.leaderIds.includes(id)) : undefined;
    return g ? (g.parentId ? s.groups.find((x) => x.id === g.parentId)?.name : undefined) ?? g.name : undefined;
  };
  const list = [...by.values()];
  const ppl = list.filter((x) => x.kind === "p");
  const rows: BoardRow[] = list.map((x) => ({
    name: x.name, dept: deptOf(x.id), direct: x.kind === "d" || undefined, outreach: x.kind === "o" || undefined, me: !!meId && x.id === meId, registered: x.reg, checkedIn: x.inn, last: x.last,
    rank: x.kind === "p" ? 1 + ppl.filter((y) => y.reg > x.reg).length : undefined,
    inRank: x.kind === "p" && x.inn > 0 ? 1 + ppl.filter((y) => y.inn > x.inn).length : undefined,
  })).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || Number(!!a.outreach) - Number(!!b.outreach) || b.registered - a.registered || a.last.localeCompare(b.last) || a.name.localeCompare(b.name)).map(({ last: _l, ...x }) => x);
  return { started, rows, total: regs.length, trend: [...trend.values()].sort((a, b) => a.d.localeCompare(b.d)),
    direct: { total: Object.values(kinds).reduce((a, b) => a + b, 0), checkedIn: directIn, kinds } };
}

/** Departments, added up from their people. */
export function byDepartment(rows: BoardRow[]) {
  const m = new Map<string, { name: string; registered: number; checkedIn: number; people: number }>();
  rows.filter((r) => !r.direct && !r.outreach).forEach((r) => {
    const k = r.dept ?? "No department";
    const x = m.get(k) ?? { name: k, registered: 0, checkedIn: 0, people: 0 };
    x.registered += r.registered; x.checkedIn += r.checkedIn; x.people++; m.set(k, x);
  });
  return [...m.values()].sort((a, b) => b.registered - a.registered || a.name.localeCompare(b.name));
}
/** Of the people invited, how many came. */
export const conversion = (r: { registered: number; checkedIn: number }) => (r.registered ? r.checkedIn / r.registered : 0);

export type ChallengeCard = { id: string; eventId: string; event: string; name: string; end: string; prize?: string; target?: number; registered: number; rank?: number };
/** Home: a card for each open challenge, with my rank and count (the demo's version of my_challenges). */
export function demoCards(s: SeedState, meId: string, now = Date.now()): ChallengeCard[] {
  const today = dayOf(new Date(now).toISOString());
  return s.eventChallenges.filter((c) => challengeState(c, today) === "open").flatMap((c) => {
    const e = s.events.find((x) => x.id === c.eventId && x.status === "published" && Date.parse(x.end) > now);
    if (!e) return [];
    const mine = leaderboard(s, c, meId, now).rows.find((r) => r.me);
    return [{ id: c.id, eventId: e.id, event: e.title, name: c.name, end: c.end, prize: c.prize, target: c.target, registered: mine?.registered ?? 0, rank: mine?.rank }];
  }).sort((a, b) => a.end.localeCompare(b.end));
}

export function challengeSheets(c: EventChallenge, b: Board): SheetSpec[] {
  return [
    { name: c.name.slice(0, 31), rows: b.rows, columns: [
      { key: "rank", label: "Rank", value: (r: BoardRow) => r.rank ?? "Not ranked", width: 12 }, { key: "name", label: "Name", value: (r: BoardRow) => r.name, width: 26 }, { key: "dept", label: "Department", value: (r: BoardRow) => r.dept ?? "", width: 24 },
      { key: "reg", label: "Registered", value: (r: BoardRow) => r.registered }, { key: "in", label: "Checked in", value: (r: BoardRow) => r.checkedIn }, { key: "inrank", label: "Check-in rank", value: (r: BoardRow) => r.inRank ?? "" },
      { key: "conv", label: "Came (%)", value: (r: BoardRow) => (b.started ? Math.round(conversion(r) * 100) : "") },
    ] } as SheetSpec,
    { name: "Departments", rows: byDepartment(b.rows), columns: [
      { key: "name", label: "Department", value: (r: { name: string }) => r.name, width: 28 }, { key: "people", label: "People inviting", value: (r: { people: number }) => r.people }, { key: "reg", label: "Registered", value: (r: { registered: number }) => r.registered }, { key: "in", label: "Checked in", value: (r: { checkedIn: number }) => r.checkedIn },
    ] } as SheetSpec,
    { name: "Direct invite", rows: (Object.keys(DIRECT_LABEL) as DirectKind[]).map((k) => ({ k: DIRECT_LABEL[k], n: b.direct.kinds[k] })), columns: [
      { key: "k", label: "Type", value: (r: { k: string }) => r.k, width: 32 }, { key: "n", label: "Registrations", value: (r: { n: number }) => r.n },
    ] } as SheetSpec,
  ];
}
