/**
 * Round 13: children and family. Households with roles, family links (spouse, parent, guardian, sibling),
 * the family tree, age groups, pickup codes, and who may see which layer of a child's record.
 */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { AgeGroup, Person, Relationship } from "./types";
import { birthdayParts } from "./format";
import { isHeadOf } from "./heads";

export const DEFAULT_AGE_GROUPS: AgeGroup[] = [
  { id: "creche", name: "Crèche", from: 0, to: 2 }, { id: "toddlers", name: "Toddlers / Beginners", from: 3, to: 5 }, { id: "juniors", name: "Juniors", from: 6, to: 8 },
  { id: "preteens", name: "Pre-teens", from: 9, to: 12 }, { id: "teens", name: "Teens Church", from: 13, to: 17 },
];
export const ageGroups = (s: SeedState) => s.church.profile?.children?.ageGroups?.length ? s.church.profile.children.ageGroups : DEFAULT_AGE_GROUPS;

/** Age in whole years; null when the birthday has no year. */
export function ageOf(birthday?: string, on = new Date()) {
  const b = birthdayParts(birthday);
  if (!b?.year) return null;
  let a = on.getFullYear() - b.year;
  if (on.getMonth() + 1 < b.month || (on.getMonth() + 1 === b.month && on.getDate() < b.day)) a--;
  return a;
}
export const ageGroupOf = (s: SeedState, p: Pick<Person, "birthday">) => { const a = ageOf(p.birthday); return a === null ? undefined : ageGroups(s).find((g) => a >= g.from && a <= g.to); };

// ---------------- Links ----------------
const live = (r: Relationship) => r.status === "confirmed";
export const linksOf = (s: SeedState, id: string) => s.relationships.filter((r) => r.a === id || r.b === id);
export const other = (r: Relationship, id: string) => (r.a === id ? r.b : r.a);
export function spouseOf(s: SeedState, id: string) { const r = s.relationships.find((x) => live(x) && x.kind === "spouse" && (x.a === id || x.b === id)); return r ? s.people.find((p) => p.id === other(r, id)) : undefined; }
export function childrenOf(s: SeedState, id: string) {
  const ids = new Set(s.relationships.filter((r) => live(r) && (r.kind === "parent" || r.kind === "guardian") && r.a === id).map((r) => r.b));
  const me = s.people.find((p) => p.id === id);
  if (me?.householdId && (me.householdRole === "head" || me.householdRole === "spouse" || !me.householdRole) && !me.isChild)
    s.people.filter((p) => p.householdId === me.householdId && p.isChild).forEach((p) => ids.add(p.id));
  return s.people.filter((p) => ids.has(p.id) && !p.removed);
}
export function parentsOf(s: SeedState, id: string) {
  const ids = new Set(s.relationships.filter((r) => live(r) && (r.kind === "parent" || r.kind === "guardian") && r.b === id).map((r) => r.a));
  const me = s.people.find((p) => p.id === id);
  if (me?.isChild && me.householdId) s.people.filter((p) => p.householdId === me.householdId && !p.isChild && (p.householdRole === "head" || p.householdRole === "spouse")).forEach((p) => ids.add(p.id));
  return s.people.filter((p) => ids.has(p.id) && !p.removed);
}
export function siblingsOf(s: SeedState, id: string) {
  const ps = parentsOf(s, id).map((p) => p.id);
  const ids = new Set<string>(s.relationships.filter((r) => live(r) && r.kind === "sibling" && (r.a === id || r.b === id)).map((r) => other(r, id)));
  ps.forEach((p) => childrenOf(s, p).forEach((k) => ids.add(k.id)));
  ids.delete(id);
  return s.people.filter((p) => ids.has(p.id) && !p.removed);
}
export const isParentOf = (s: SeedState, parentId: string, childId: string) => childrenOf(s, parentId).some((k) => k.id === childId);

/** The family tree around one person: parents above, spouse beside, children below, siblings alongside. */
export function treeOf(s: SeedState, id: string) {
  const me = s.people.find((p) => p.id === id);
  const parents = parentsOf(s, id);
  return { me, spouse: spouseOf(s, id), parents, grandparents: parents.flatMap((p) => parentsOf(s, p.id)), siblings: siblingsOf(s, id), children: childrenOf(s, id),
    grandchildren: childrenOf(s, id).flatMap((k) => childrenOf(s, k.id)), household: me?.householdId ? s.households.find((h) => h.id === me.householdId) : undefined,
    home: me?.householdId ? s.people.filter((p) => p.householdId === me.householdId && p.id !== id && !p.removed) : [] };
}
export const pendingLinksFor = (s: SeedState, me: string) => s.relationships.filter((r) => r.status === "pending" && r.byId !== me && (r.a === me || r.b === me));
export const REL_WORD: Record<Relationship["kind"], string> = { spouse: "Spouse", parent: "Parent", guardian: "Guardian", sibling: "Sibling" };

// ---------------- Families at a glance (Family Life) ----------------
/** Couples from spouse links (not guessed from shared homes); households with a married pair count once. */
export function couples(s: SeedState) {
  const seen = new Set<string>();
  return s.relationships.filter((r) => live(r) && r.kind === "spouse").filter((r) => { const k = [r.a, r.b].sort().join("|"); if (seen.has(k)) return false; seen.add(k); return true; })
    .map((r) => [s.people.find((p) => p.id === r.a), s.people.find((p) => p.id === r.b)] as const).filter(([a, b]) => a && b) as [Person, Person][];
}
export function familyGroups(s: SeedState) {
  const kids = s.people.filter((p) => p.isChild && !p.inactive && !p.removed);
  const parentsWith = (test: (age: number) => boolean) => [...new Set(kids.filter((k) => { const a = ageOf(k.birthday); return a !== null && test(a); }).flatMap((k) => parentsOf(s, k.id)))];
  const singleParents = s.people.filter((p) => !p.isChild && childrenOf(s, p.id).length > 0 && !spouseOf(s, p.id) && p.custom?.marital !== "married");
  return {
    toddlers: parentsWith((a) => a <= 5), teens: parentsWith((a) => a >= 13), singleParents,
    widowed: s.people.filter((p) => !p.isChild && /widow/i.test(p.custom?.maritalOther ?? "") && childrenOf(s, p.id).length > 0),
  };
}

// ---------------- Who sees what about a child ----------------
export type ChildLayer = "basic" | "family" | "safety" | "custody";
const headsTag = (s: SeedState, me: string, tag: string, assistants = true) => s.groups.some((g) => g.tags?.includes(tag as never) && (g.leaderIds.includes(me) || (assistants && g.assistants?.some((a) => a.personId === me))));
/** In Children's Church: its members (teachers and check-in team), heads and assistants, and members of its units. */
export const onChildrenTeam = (s: SeedState, me: string) => s.groups.some((g) => (g.tags?.includes("children") || s.groups.find((p) => p.id === g.parentId)?.tags?.includes("children")) && (g.memberIds.includes(me) || g.leaderIds.includes(me) || g.assistants?.some((a) => a.personId === me)));
/** Oversees Children's Church: its overseeing pastor, or the heads of the department that supervises it (often Family Life). */
export const overseesChildren = (s: SeedState, me: string) => s.groups.some((g) => g.tags?.includes("children") && (g.overseerId === me || (!!g.supervisorId && isHeadOf(s, g.supervisorId, me))));
export const childrenHead = (s: SeedState, a: Pick<Access, "personId" | "isLead">) => a.isLead || headsTag(s, a.personId, "children") || overseesChildren(s, a.personId);
/** Teaches this child's age group: a member of the unit set for that group (or of Children's Church when none is set). */
export function teaches(s: SeedState, me: string, child: Pick<Person, "birthday">) {
  const g = ageGroupOf(s, child);
  if (g?.unitId) { const u = s.groups.find((x) => x.id === g.unitId); return !!u && (u.memberIds.includes(me) || u.leaderIds.includes(me)); }
  return onChildrenTeam(s, me);
}
/**
 * Parents: everything (custody only what they wrote). Lead pastor: everything. Children's Church head (and whoever oversees it): everything.
 * Pastorate: basic and family. Teachers of the age group: basic, allergies and pickup. Check-in team: basic and an allergy icon.
 * Admin: basic and family. Family Life head: basic and family. Everyone else: nothing.
 */
export function childAccess(s: SeedState, a: Pick<Access, "personId" | "isLead" | "isPastoral" | "isAdmin">, child: Person, custodyShared = false): Record<ChildLayer, boolean> & { allergyIcon: boolean } {
  const me = a.personId;
  const parent = isParentOf(s, me, child.id);
  const head = a.isLead || headsTag(s, me, "children") || overseesChildren(s, me);
  const teacher = teaches(s, me, child);
  const team = onChildrenTeam(s, me);
  const family = headsTag(s, me, "family");
  const basic = parent || head || team || a.isPastoral || a.isAdmin || family;
  return {
    basic, family: parent || head || a.isPastoral || a.isAdmin || family,
    safety: parent || head || teacher, custody: a.isLead || headsTag(s, me, "children", false) || custodyShared,
    allergyIcon: basic,
  };
}
/** Emergency access to medical notes: pastors, and the Family Life head. Logged; the parents are told. */
export const emergencyAccess = (s: SeedState, a: Pick<Access, "personId" | "isPastoral">) => a.isPastoral || headsTag(s, a.personId, "family");

// ---------------- Pickup codes ----------------
/** Four letters and numbers that are easy to read aloud (no 0/O or 1/I). */
export function pickupCode(rand = Math.random) {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 4 }, () => A[Math.floor(rand() * A.length)]).join("");
}
export const today = () => new Date(Date.now() + 36e5).toISOString().slice(0, 10);
export const inToday = (s: SeedState) => s.childCheckins.filter((c) => c.date === today());

// ---------------- Coming of age ----------------
/** Teens who turned 13 (own login) and young people who turned 18 (their own adult record). */
export function comingOfAge(s: SeedState) {
  const kids = s.people.filter((p) => p.isChild && !p.removed);
  return { teens: kids.filter((k) => { const a = ageOf(k.birthday); return a !== null && a >= 13 && a < 18; }), adults: kids.filter((k) => (ageOf(k.birthday) ?? 0) >= 18) };
}
