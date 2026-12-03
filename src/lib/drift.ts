/**
 * Round 13: the drifting-away warning. Catches the slide before someone goes quiet, from signals Traqi already has:
 * attendance against the person's own usual pattern, missed department meetings, a stalled class, follow-up calls that
 * go unanswered. Life events (a welfare need) raise care priority, not suspicion; a recent testimony counts the other way.
 * Children, people marked away, and people whose attendance isn't recorded are never flagged.
 */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { Person } from "./types";
import { isAway } from "./domain";
import { progress } from "./domain";
import { headsOf } from "./heads";

const DAY = 864e5;
export type DriftLevel = "watch" | "drifting" | "call";
export const DRIFT: Record<DriftLevel, { label: string; tone: "glow" | "alert" | "brand"; rank: number }> = {
  watch: { label: "Watch", tone: "brand", rank: 1 }, drifting: { label: "Drifting", tone: "glow", rank: 2 }, call: { label: "Needs a call now", tone: "alert", rank: 3 },
};
export type Drift = { person: Person; score: number; level: DriftLevel; reasons: string[]; care: boolean; carerId?: string };

/** Sundays (by date) that have happened, newest first. */
function sundays(s: SeedState, now: number) {
  const dates = [...new Set(s.meetings.filter((m) => m.kind === "sunday" && Date.parse(m.end) < now).map((m) => m.date.slice(0, 10)))].sort().reverse();
  return dates.map((d) => ({ date: d, ids: new Set(s.meetings.filter((m) => m.kind === "sunday" && m.date.slice(0, 10) === d).map((m) => m.id)) }));
}

/** One person's drift, or null when there's nothing to say (or they shouldn't be flagged at all). */
export function driftOf(s: SeedState, p: Person, now = Date.now(), cache?: { suns: ReturnType<typeof sundays>; came: Map<string, Set<string>> }): Drift | null {
  if (p.isChild || p.inactive || p.removed || p.outsider || !p.tracked || p.stage === "first_timer") return null;
  const suns = cache?.suns ?? sundays(s, now);
  if (suns.length < 4) return null;
  const came = cache?.came.get(p.id) ?? new Set(s.attendance.filter((a) => a.personId === p.id).map((a) => a.meetingId));
  const attended = (i: number) => [...suns[i].ids].some((id) => came.has(id));
  const away = (i: number) => isAway(s, p.id, suns[i].date);
  const recent = [0, 1, 2, 3].filter((i) => !away(i));
  const before = [4, 5, 6, 7, 8, 9, 10, 11].filter((i) => i < suns.length && !away(i));
  if (!recent.length) return null;
  const rateNow = recent.filter(attended).length / recent.length;
  const rateBefore = before.length ? before.filter(attended).length / before.length : rateNow;
  const reasons: string[] = []; let score = 0;
  const missedNow = recent.filter((i) => !attended(i)).length;
  // Against their own pattern: someone who came every week now coming once matters more than a monthly regular
  if (rateBefore >= 0.5 && rateNow <= rateBefore - 0.4) {
    score += rateNow === 0 ? 4 : 3;
    reasons.push(`Missed ${missedNow} of the last ${recent.length} Sundays, used to come ${rateBefore >= 0.85 ? "every week" : "most weeks"}`);
  } else if (rateBefore >= 0.5 && rateNow < rateBefore) { score += 1; reasons.push(`Coming less often (${Math.round(rateNow * 100)}% of Sundays lately)`); }
  // Department meetings said "No" to, or missed in roll call
  const groups = s.groups.filter((g) => g.memberIds.includes(p.id) || g.leaderIds.includes(p.id));
  const noRsvps = s.rsvps.filter((r) => r.personId === p.id && r.answer === "no" && now - Date.parse(r.at) < 45 * DAY).length;
  const rollMissed = s.attendance.filter((a) => a.personId === p.id && a.method === "rollcall" && a.status === "absent" && now - Date.parse(a.at) < 45 * DAY).length;
  if (groups.length && noRsvps + rollMissed >= 2) { score += 2; reasons.push(`Missed ${noRsvps + rollMissed} ${groups[0].name} meetings`); }
  // A class that stalled
  const stalled = s.enrolments.filter((e) => e.personId === p.id && e.status === "active").find((e) => {
    const last = s.attendance.filter((a) => a.personId === p.id && s.sessions.some((x) => x.id === a.meetingId && x.programmeId === e.programmeId)).map((a) => a.at).sort().at(-1) ?? e.enrolledAt;
    return now - Date.parse(last) > 30 * DAY && !progress(s, e).ready;
  });
  if (stalled) { score += 1; reasons.push(`No class progress in a month (${s.programmes.find((x) => x.id === stalled.programmeId)?.name ?? "class"})`); }
  // Calls that go unanswered
  const unanswered = s.cases.filter((c) => c.personId === p.id).flatMap((c) => c.contacts).filter((c) => c.reached === false && now - Date.parse(c.at) < 30 * DAY).length;
  if (unanswered >= 2) { score += 2; reasons.push(`${unanswered} calls not answered`); }
  // A recent testimony is a good sign
  if (s.testimonies.some((t) => t.personId === p.id && now - Date.parse(t.at) < 30 * DAY)) score -= 2;
  // Life events raise care priority, not the score
  const care = s.welfare.some((w) => w.personId === p.id && now - Date.parse(w.createdAt) < 60 * DAY);
  if (care) reasons.push("Has a recent care need");
  if (score < 2) return null;
  const level: DriftLevel = score >= 6 || (care && score >= 4) ? "call" : score >= 4 ? "drifting" : "watch";
  return { person: p, score, level, reasons, care, carerId: carerFor(s, p) };
}

/** Whoever already cares for them: the head of their department, else its overseeing pastor, else their follow-up worker. */
export function carerFor(s: SeedState, p: Person) {
  const g = s.groups.find((x) => (x.memberIds.includes(p.id) && !x.leaderIds.includes(p.id)) && headsOf(s, x.id).length);
  if (g) return headsOf(s, g.id).find((x) => x !== p.id);
  const led = s.groups.find((x) => x.leaderIds.includes(p.id) && x.overseerId);
  if (led) return led.overseerId;
  return s.cases.find((c) => c.personId === p.id)?.assigneeId;
}

/** Everyone drifting that this person may see: pastors their whole scope; heads their own departments' people. */
export function driftList(s: SeedState, a: Access, now = Date.now()) {
  if (s.church.profile?.drift?.off) return [];
  const suns = sundays(s, now);
  const came = new Map<string, Set<string>>();
  s.attendance.forEach((x) => { const set = came.get(x.personId) ?? new Set(); set.add(x.meetingId); came.set(x.personId, set); });
  const pool = a.isPastoral || a.isAdmin ? a.visiblePeople()
    : s.people.filter((p) => s.groups.some((g) => (a.leads.has(g.id) || (g.parentId && a.leads.has(g.parentId))) && g.memberIds.includes(p.id)) && p.id !== a.personId);
  return pool.map((p) => driftOf(s, p, now, { suns, came })).filter((d): d is Drift => !!d)
    .sort((x, y) => DRIFT[y.level].rank - DRIFT[x.level].rank || Number(y.care) - Number(x.care) || y.score - x.score);
}

/** Whole families sliding together: "The Adeyemi family has missed 3 Sundays together." */
export function familyDrift(s: SeedState, list: Drift[]) {
  const by = new Map<string, Drift[]>();
  list.forEach((d) => { if (d.person.householdId) by.set(d.person.householdId, [...(by.get(d.person.householdId) ?? []), d]); });
  return [...by].filter(([, ds]) => ds.length >= 2).map(([h, ds]) => ({ household: s.households.find((x) => x.id === h), people: ds.map((d) => d.person) }));
}
