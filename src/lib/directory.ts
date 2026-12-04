/**
 * The People page for everyone (round 14): who sees whom, and whose number. The live site works this out in the database
 * (people_directory, connect_suggestions); the same rules here serve the demo and the tests.
 *
 *  - Members: the key people (pastors, admin, Membership and Follow-up heads), the church line, their Connect group.
 *  - Workers: their department too. Heads and leads widen to Leaders and the Entire Church.
 *  - A number shows for: yourself; your department; your Connect group; heads and leads see every number; anyone with
 *    people.contacts; a key person who switched on "Show my number". Never children.
 */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { Circle, ChurchProfile, Person } from "./types";
import { roleActive } from "./access";
import { nearness } from "./areas";
import { fullName } from "./format";

export type DirScope = "key" | "dept" | "connect" | "niche" | "leaders" | "church" | "search";
export type DirEntry = {
  id: string; firstName: string; lastName: string; photo?: string;
  /** Always this order: 0 Lead Pastor, 1 pastor, 2 admin, 3 head of department, 4 assistant or Connect/niche lead, 5 worker, 6 member. */ rank: number;
  key: boolean; titles: string[]; depts: string[]; connect?: string; niches: { name: string; role?: string }[]; skills?: string[]; phone?: string;
};
export type ConnectSuggestion = { personId: string; name: string; area: string; at?: string };

type S = Pick<SeedState, "people" | "groups" | "roles" | "assignments" | "circles" | "circleMembers" | "church">;

// ---------------- Words ----------------
export const CONNECT_NAMES = ["Connect", "Cell", "Cluster", "Home Fellowship", "House Fellowship", "Life Group", "Small Group"];
export const connectName = (p?: Partial<ChurchProfile>) => p?.connect?.name?.trim() || "Connect";
export const nicheName = (p?: Partial<ChurchProfile>) => p?.niche?.name?.trim() || "Professional Niche";
export const nicheOn = (p?: Partial<ChurchProfile>) => !!p?.niche?.on;
/** Ready-made fields of work, each with roles to suggest. */
export const NICHE_FIELDS: { name: string; roles: string[] }[] = [
  { name: "Healthcare", roles: ["Doctor", "Nurse", "Pharmacist", "Lab scientist", "Physiotherapist", "Dentist"] },
  { name: "Banking & Finance", roles: ["Banker", "Accountant", "Auditor", "Financial analyst", "Insurance"] },
  { name: "Technology", roles: ["Developer", "Data analyst", "IT support", "Product manager", "Designer"] },
  { name: "Creative & Media", roles: ["Photographer", "Video editor", "Writer", "Musician", "Graphic designer"] },
  { name: "Education", roles: ["Teacher", "Lecturer", "School owner", "Tutor"] },
  { name: "Law", roles: ["Lawyer", "Paralegal", "Judge"] },
  { name: "Engineering & Construction", roles: ["Civil engineer", "Electrical engineer", "Architect", "Builder", "Quantity surveyor"] },
  { name: "Business & Trade", roles: ["Business owner", "Trader", "Sales", "Marketing"] },
  { name: "Public Service", roles: ["Civil servant", "Military", "Police", "Politician"] },
  { name: "Agriculture", roles: ["Farmer", "Agronomist", "Agro-processor"] },
  { name: "Energy", roles: ["Oil and gas", "Renewable energy", "Power engineer"] },
  { name: "Real Estate", roles: ["Agent", "Developer", "Property manager"] },
  { name: "Crypto & Forex", roles: ["Trader", "Analyst"] },
  { name: "Students", roles: ["Secondary school", "University", "Postgraduate"] },
];
export const JOIN_REASONS = ["Closest to my house", "The meeting day suits me", "Family or friends there", "I like the vibe", "Other"];

// ---------------- Who is who ----------------
const live = (p?: Person) => !!p && !p.isChild && !p.inactive && !p.removed;
const holders = (s: S, ...keys: string[]) => {
  const ids = new Set(s.roles.filter((r) => keys.includes(r.key)).map((r) => r.id));
  return new Set(s.assignments.filter((a) => ids.has(a.roleId) && roleActive(a)).map((a) => a.personId));
};
const deptGroups = (s: S) => s.groups.filter((g) => !g.tags?.includes("family"));
const activeIn = (s: S, personId: string, kind?: Circle["kind"]) => s.circleMembers.filter((m) => m.personId === personId && m.status === "active" && (!kind || s.circles.find((c) => c.id === m.circleId)?.kind === kind));
export const myConnect = (s: S, personId: string) => { const m = activeIn(s, personId, "connect")[0]; return m ? s.circles.find((c) => c.id === m.circleId) : undefined; };
export const myNiches = (s: S, personId: string) => activeIn(s, personId, "niche").map((m) => ({ circle: s.circles.find((c) => c.id === m.circleId)!, role: m.nicheRole })).filter((x) => x.circle);
export const leadsCircle = (s: S, personId: string, circleId?: string) => s.circleMembers.some((m) => m.personId === personId && m.status === "active" && (m.role === "lead" || m.role === "assistant") && (!circleId || m.circleId === circleId));

export function rankOf(s: S, id: string): number {
  if (holders(s, "lead").has(id)) return 0;
  if (holders(s, "pastor").has(id)) return 1;
  if (holders(s, "admin").has(id)) return 2;
  // Heads of department come straight after the admin; Connect and niche leads after them
  if (deptGroups(s).some((g) => g.leaderIds.includes(id))) return 3;
  if (s.groups.some((g) => g.assistants?.some((a) => a.personId === id)) || s.circleMembers.some((m) => m.personId === id && m.status === "active" && (m.role === "lead" || m.role === "assistant"))) return 4;
  if (deptGroups(s).some((g) => g.memberIds.includes(id) || g.leaderIds.includes(id))) return 5;
  return 6;
}
export const isKeyPerson = (s: S, id: string) => holders(s, "lead", "pastor", "admin").has(id)
  || s.groups.some((g) => g.leaderIds.includes(id) && g.tags?.some((t) => t === "membership" || t === "followup"));
/** A unit counts as its department. */
const deptRoots = (s: S, id: string) => new Set(deptGroups(s).filter((g) => g.memberIds.includes(id) || g.leaderIds.includes(id)).map((g) => g.parentId ?? g.id));
/** The departments someone serves in (a unit counts as its department), from the groups list, not the directory. */
export const myDepts = (s: S, id: string) => { const r = deptRoots(s, id); return deptGroups(s).filter((g) => r.has(g.id)); };
export const sharesDept = (s: S, a: string, b: string) => { const x = deptRoots(s, a); return [...deptRoots(s, b)].some((r) => x.has(r)); };
export const sharesConnect = (s: S, a: string, b: string) => { const c = myConnect(s, a); return !!c && myConnect(s, b)?.id === c.id; };
/** Heads a department or unit, or leads a Connect group or niche. */
export const headsAnything = (s: S, id: string) => deptGroups(s).some((g) => g.leaderIds.includes(id)) || s.circleMembers.some((m) => m.personId === id && m.status === "active" && m.role === "lead");

export function titlesOf(s: S, id: string): string[] {
  const roleIds = new Set(s.assignments.filter((a) => a.personId === id && roleActive(a)).map((a) => a.roleId));
  const roles = s.roles.filter((r) => roleIds.has(r.id) && r.key !== "member" && r.key !== "worker").map((r) => r.name).sort();
  const heads = deptGroups(s).filter((g) => g.leaderIds.includes(id)).map((g) => g.headTitle?.trim() || `Head, ${g.name}`).sort();
  const assists = s.groups.flatMap((g) => (g.assistants ?? []).filter((a) => a.personId === id).map((a) => a.title?.trim() || `Assistant, ${g.name}`)).sort();
  const leads = s.circleMembers.filter((m) => m.personId === id && m.status === "active" && m.role === "lead").map((m) => s.circles.find((c) => c.id === m.circleId)).filter((c): c is Circle => !!c)
    .map((c) => `${c.kind === "connect" ? connectName(s.church.profile) : "Niche"} Lead, ${c.name}`).sort();
  return [...new Set([...roles, ...heads, ...assists, ...leads])];
}

/** How this viewer may look at people. */
export function viewerOf(s: S, a: Pick<Access, "personId" | "seesEveryone" | "perms">) {
  const everyone = a.seesEveryone || a.perms.get("people.view") === "church";
  return { everyone, heads: everyone || headsAnything(s, a.personId), contacts: a.perms.get("people.contacts") === "church" };
}

export function entryFor(s: S, p: Person, a: Pick<Access, "personId" | "seesEveryone" | "perms">): DirEntry {
  const v = viewerOf(s, a);
  const showSkills = p.prefs?.inSkillSearch !== false || p.id === a.personId;
  const phone = p.id === a.personId || v.contacts || v.heads || sharesDept(s, a.personId, p.id) || sharesConnect(s, a.personId, p.id) || (!!p.prefs?.showNumber && isKeyPerson(s, p.id));
  const depts = [...new Set(deptGroups(s).filter((g) => g.memberIds.includes(p.id) || g.leaderIds.includes(p.id)).flatMap((g) => [g.name, ...(g.parentId ? [s.groups.find((x) => x.id === g.parentId)?.name ?? ""] : [])]).filter(Boolean))].sort();
  return {
    id: p.id, firstName: p.firstName, lastName: p.lastName, photo: p.photo, rank: rankOf(s, p.id), key: isKeyPerson(s, p.id), titles: titlesOf(s, p.id), depts,
    connect: myConnect(s, p.id)?.name, niches: myNiches(s, p.id).map((n) => ({ name: n.circle.name, ...(n.role ? { role: n.role } : {}) })).sort((x, y) => x.name.localeCompare(y.name)),
    ...(showSkills && p.skills ? { skills: p.skills } : {}), ...(phone ? { phone: p.phone } : {}),
  };
}
const searchText = (e: DirEntry, p: Person) => [e.firstName, e.lastName, e.connect, ...e.titles, ...e.depts, ...e.niches.flatMap((n) => [n.name, n.role]), ...(p.prefs?.inSkillSearch !== false ? p.skills ?? [] : [])].filter(Boolean).join(" ").toLowerCase();

/** Everything someone can be found by (skills only when they allow it). */
export const searchTextOf = (s: S, p: Person) => searchText(entryFor(s, p, { personId: "", seesEveryone: false, perms: new Map() }), p);

export const byRank = (x: DirEntry, y: DirEntry) => x.rank - y.rank || x.firstName.localeCompare(y.firstName) || x.lastName.localeCompare(y.lastName);

/** The demo's people_directory. Throws, as the database does, when the viewer may not widen. */
export function directory(s: S, a: Pick<Access, "personId" | "seesEveryone" | "perms">, scope: DirScope, q?: string, circleId?: string): DirEntry[] {
  const v = viewerOf(s, a);
  if ((scope === "leaders" || scope === "church") && !v.heads) throw new Error("Only heads and leaders can see this list");
  const words = (q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (scope === "search" && words.join("").length < 2) return [];
  const me = a.personId;
  return s.people.filter(live).filter((p) => {
    switch (scope) {
      case "key": return isKeyPerson(s, p.id);
      case "dept": return p.id === me || sharesDept(s, me, p.id);
      case "connect": return p.id === me || sharesConnect(s, me, p.id);
      case "niche": return activeIn(s, p.id, "niche").some((m) => (circleId ? m.circleId === circleId : activeIn(s, me, "niche").some((x) => x.circleId === m.circleId)));
      case "leaders": return rankOf(s, p.id) <= 4;
      case "church": return true;
      case "search": { const t = searchText(entryFor(s, p, { personId: "", seesEveryone: false, perms: new Map() }), p); return words.every((w) => t.includes(w)); }
    }
  }).map((p) => entryFor(s, p, a)).sort(byRank).slice(0, 600);
}

// ---------------- Connect from an address ----------------
/** The Connect group for an area: one that covers it, else the nearest. Nobody is added automatically. */
export function recommendConnect(circles: Circle[], area?: string): Circle | undefined {
  if (!area?.trim()) return undefined;
  let best: { c: Circle; n: number } | undefined;
  for (const c of circles.filter((x) => x.kind === "connect")) {
    const n = Math.max(0, ...(c.areas ?? []).map((x) => nearness(area, x)));
    if (n > 0 && (!best || n > best.n)) best = { c, n };
  }
  return best?.c;
}
/** The demo's connect_suggestions: everyone with an area and no group for whoever runs Connect; for a lead, those their areas suit. */
export function demoSuggestions(s: S & Pick<SeedState, "circleMembers">, viewerId: string, runsConnect: boolean): ConnectSuggestion[] {
  const mine = s.circles.filter((c) => c.kind === "connect" && leadsCircle(s, viewerId, c.id));
  return s.people.filter(live).filter((p) => p.location?.trim() && p.stage !== "first_timer" && p.stage !== "returning"
    && !s.circleMembers.some((m) => m.personId === p.id && s.circles.find((c) => c.id === m.circleId)?.kind === "connect")
    && (runsConnect || mine.some((c) => (c.areas ?? []).some((x) => nearness(p.location, x) === 2))))
    .map((p) => ({ personId: p.id, name: fullName(p), area: p.location!, at: p.confirmedAt ?? p.firstVisit })).sort((x, y) => x.name.localeCompare(y.name));
}

// ---------------- Who runs what ----------------
export const runsConnect = (a: Pick<Access, "isPastoral" | "isAdmin" | "can">) => a.isPastoral || a.isAdmin || a.can("groups.manage");
export const runsNiches = (s: S, a: Pick<Access, "isPastoral" | "isAdmin" | "personId">) => a.isPastoral || a.isAdmin || !!s.church.profile?.niche?.leadIds?.includes(a.personId);
export const managesCircle = (s: S, a: Pick<Access, "isPastoral" | "isAdmin" | "personId" | "can">, c: Circle) =>
  leadsCircle(s, a.personId, c.id) || c.createdById === a.personId || (c.kind === "connect" ? runsConnect(a) : runsNiches(s, a));

/** Which tab someone opens on: a pastor on People, a worker on their department, a member on Connect. */
export function defaultTab(s: S, a: Pick<Access, "personId" | "seesEveryone" | "perms" | "isPastoral">): "people" | "connect" | "dept" | "niche" {
  if (a.isPastoral || viewerOf(s, a).everyone) return "people";
  if (deptRoots(s, a.personId).size || headsAnything(s, a.personId)) return "dept";
  return "connect";
}
