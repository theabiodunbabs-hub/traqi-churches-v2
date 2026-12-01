/**
 * Who decides when something needs a head of department, and who stands in when there is none:
 * the unit's head, else its department's head, else the admins, else the Lead Pastor, else a pastor.
 * Never the person who raised it. The database applies the same rule (round 12: head_for, acts_as_head).
 */
import type { SeedState } from "./seed";
import { roleActive } from "./access";
import type { RoleKey } from "./types";

type S = Pick<SeedState, "people" | "groups" | "roles" | "assignments" | "events">;
/** In the church now. Someone this person can't see is taken to be. */
const here = (s: S, id: string) => { const p = s.people.find((x) => x.id === id); return !p || (!p.inactive && !p.removed); };

/** People holding one of these roles now. */
export function roleHolders(s: S, ...keys: RoleKey[]): string[] {
  const ids = new Set(s.roles.filter((r) => keys.includes(r.key)).map((r) => r.id));
  return [...new Set(s.assignments.filter((a) => ids.has(a.roleId) && roleActive(a) && here(s, a.personId)).map((a) => a.personId))];
}
export const headsOf = (s: S, groupId?: string) => (s.groups.find((g) => g.id === groupId)?.leaderIds ?? []).filter((id) => here(s, id));
export const parentOf = (s: S, groupId?: string) => s.groups.find((g) => g.id === groupId)?.parentId;
/** Heads this unit or department, or the department the unit belongs to. */
export const isHeadOf = (s: S, groupId: string | undefined, personId: string) => !!groupId && (headsOf(s, groupId).includes(personId) || headsOf(s, parentOf(s, groupId)).includes(personId));
/** Is there a head at all (besides someone)? */
export const hasHead = (s: S, groupId: string | undefined, besides?: string) => [...headsOf(s, groupId), ...headsOf(s, parentOf(s, groupId))].some((x) => x !== besides);

const first = (lists: string[][], not?: string) => lists.map((l) => l.filter((x) => x !== not)).find((l) => l.length) ?? [];
/** Who it goes to. */
export const headFor = (s: S, groupId: string | undefined, byId?: string): string[] =>
  first([headsOf(s, groupId), headsOf(s, parentOf(s, groupId)), roleHolders(s, "admin"), roleHolders(s, "lead"), roleHolders(s, "pastor")], byId);
/** Whether someone may act as the head: a head, whoever it falls to when there is none, or whoever they delegated it to. */
export function actsAsHead(s: S, personId: string, groupId: string | undefined, byId?: string, delegatedToId?: string) {
  if (personId === byId) return false;
  return isHeadOf(s, groupId, personId) || headFor(s, groupId, byId).includes(personId) || (personId === delegatedToId && !hasHead(s, groupId, byId));
}
/** Standing in for a missing head, so may pass it on to the right person. */
export const standsIn = (s: S, personId: string, groupId: string | undefined, byId?: string) => personId !== byId && !hasHead(s, groupId, byId) && headFor(s, groupId, byId).includes(personId);

/** The committee's reviewers for an event's budgets. */
export function committeeReviewers(s: S, eventId?: string): string[] {
  const c = s.events.find((e) => e.id === eventId)?.committee;
  if (!c) return [];
  return [...new Set([c.headId, c.assistantId, c.financeLeadId, ...c.members.filter((m) => m.perms?.includes("budget")).map((m) => m.personId)].filter((x): x is string => !!x && here(s, x)))];
}
/** Who reviews this one: the committee's reviewers, or the admin when it has none (besides whoever raised it). */
export const committeeFor = (s: S, eventId: string | undefined, byId?: string) => first([committeeReviewers(s, eventId), roleHolders(s, "admin"), roleHolders(s, "lead"), roleHolders(s, "pastor")], byId);
export const committeeHasReviewer = (s: S, eventId: string | undefined, besides?: string) => committeeReviewers(s, eventId).some((x) => x !== besides);

/** In this department or unit: a member, or in its department, or in one of its units. */
export const inGroup = (s: S, groupId: string | undefined, personId: string) => !!groupId
  && s.groups.some((g) => (g.id === groupId || g.parentId === groupId || g.id === parentOf(s, groupId)) && (g.memberIds.includes(personId) || g.leaderIds.includes(personId)));
