/**
 * Round 13: the weekly pastor's brief. Short enough to read in two minutes, for each pastor's own area:
 * three people to call, last Sunday in a line, new testimonies, one department to check on, what's waiting on them,
 * and what's coming up. Built from Traqi's own records, no AI.
 */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { Person } from "./types";
import { driftList, type Drift } from "./drift";
import { attendance } from "./metrics";
import { notificationsFor } from "./domain";
import { daysToBirthday, fullName } from "./format";

const DAY = 864e5;
export type Brief = {
  call: Drift[]; sunday: string; testimonies: { count: number; highlight?: string }; department?: { id: string; name: string; why: string };
  waiting: { count: number; kinds: string[] }; coming: string[];
  /** Round 15: this week's altar call responses and how many were reached. */
  altar?: { count: number; reached: number; believers: number };
};

export function briefFor(s: SeedState, a: Access, me: Person, now = Date.now()): Brief {
  const drift = driftList(s, a, now);
  const att = attendance(s);
  const weekAgo = now - 7 * DAY;
  const firstTimers = s.cases.filter((c) => Date.parse(c.createdAt) > weekAgo);
  const reached = firstTimers.filter((c) => c.stage !== "new").length;
  const sunday = att.series.length
    ? `${att.last} at church, ${att.vsAvg >= 0 ? "up" : "down"} ${Math.abs(att.vsAvg)}% on the 4-week average. ${firstTimers.length} first-timer${firstTimers.length === 1 ? "" : "s"}, ${reached} reached.`
    : "No headcount recorded yet.";
  const ts = s.testimonies.filter((t) => Date.parse(t.at) > weekAgo);
  // The department to check on: the most drifting people (or overdue follow-ups) among those in their area
  const mine = s.groups.filter((g) => g.kind === "department" && (a.isLead || g.overseerId === me.id || a.leads.has(g.id)));
  const counts = mine.map((g) => ({ g, n: drift.filter((d) => g.memberIds.includes(d.person.id)).length })).sort((x, y) => y.n - x.n);
  const dept = counts[0]?.n ? { id: counts[0].g.id, name: counts[0].g.name, why: `${counts[0].n} ${counts[0].n === 1 ? "person is" : "people are"} drifting` } : undefined;
  const notes = notificationsFor(s, a, me);
  const kinds = [...new Set(notes.map((n) => /fund|budget|spending/i.test(n.title) ? "budgets" : /welfare/i.test(n.title) ? "welfare" : /event/i.test(n.title) ? "events" : /role|join|step/i.test(n.title) ? "people" : "other"))];
  const leaders = s.people.filter((p) => !p.inactive && !p.isChild && (p.isLeader || s.groups.some((g) => g.leaderIds.includes(p.id))));
  const coming = [
    ...leaders.filter((p) => { const d = daysToBirthday(p.birthday); return d !== null && d < 7; }).map((p) => `${fullName(p)}'s birthday`),
    ...leaders.filter((p) => { const d = daysToBirthday(p.anniversary); return d !== null && d < 7; }).map((p) => `${fullName(p)}'s anniversary`),
    ...s.events.filter((e) => e.status === "published" && Date.parse(e.start) > now && Date.parse(e.start) < now + 7 * DAY).map((e) => e.title),
  ].slice(0, 6);
  const ar = s.altarResponses.filter((r) => Date.parse(r.at) > weekAgo && r.family !== "giving");
  const altar = ar.length ? { count: ar.length, reached: ar.filter((r) => r.outcomes.some((o) => ["reached", "met", "prayed"].includes(o.outcome))).length, believers: ar.filter((r) => r.choices.includes("salvation")).length } : undefined;
  return { altar, call: drift.filter((d) => d.level !== "watch").slice(0, 3).concat(drift.filter((d) => d.level === "watch")).slice(0, 3), sunday,
    testimonies: { count: ts.length, highlight: ts.find((t) => t.share !== "private")?.summary }, department: dept, waiting: { count: notes.length, kinds }, coming };
}
/** Pastors get the brief; heads get their own drifting list. */
export const getsBrief = (a: Pick<Access, "isPastoral">) => a.isPastoral;
