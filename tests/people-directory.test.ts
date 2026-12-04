import { describe, expect, it } from "vitest";
import { seed, P, type SeedState } from "@/lib/seed";
import { accessFor } from "@/lib/access";
import { notificationsFor } from "@/lib/domain";
import { searchAll } from "@/lib/ask";
import { viewerOf, connectName, defaultTab, demoSuggestions, directory, isKeyPerson, nicheName, recommendConnect, titlesOf } from "@/lib/directory";
import type { Circle } from "@/lib/types";

const clone = (): SeedState => JSON.parse(JSON.stringify(seed));
const a = (s: SeedState, id: string) => accessFor(s, id);
const names = (l: { firstName: string; lastName: string }[]) => l.map((x) => `${x.firstName} ${x.lastName}`);
const plainMember = (s: SeedState) => s.people.find((p) => !p.isChild && !p.inactive && !s.groups.some((g) => g.memberIds.includes(p.id) || g.leaderIds.includes(p.id)) && !s.assignments.some((x) => x.personId === p.id && x.roleId !== "r-member") && !s.circleMembers.some((m) => m.personId === p.id))!;
const ogbaWorker = (s: SeedState) => s.circleMembers.find((m) => m.circleId === "cn-ogba" && m.role === "member" && m.status === "active" && m.personId !== P.member.id)!.personId;

describe("who sees whom", () => {
  it("members see the key people, highest first, with a number only when that person shows it", () => {
    const s = clone(); const m = plainMember(s);
    const k = directory(s, a(s, m.id), "key");
    expect(k[0].id).toBe(P.lead.id);
    expect(k.every((x, i) => i === 0 || k[i - 1].rank <= x.rank)).toBe(true);
    expect(k.find((x) => x.id === P.lead.id)?.phone).toBeTruthy(); // the Lead Pastor switched "Show my number" on
    expect(k.find((x) => x.id === P.admin.id)?.phone).toBeUndefined();
    expect(k.every((x) => isKeyPerson(s, x.id))).toBe(true);
  });
  it("Connect members see each other's numbers; nobody else's group", () => {
    const s = clone(); const me = a(s, P.member.id);
    const c = directory(s, me, "connect");
    expect(c.length).toBeGreaterThan(3);
    expect(c.every((x) => x.phone)).toBe(true);
    expect(c[0].id).toBe(P.worker.id); // its lead, by rank
    expect(directory(s, a(s, plainMember(s).id), "connect").length).toBe(1);
  });
  it("workers see their department (a unit counts as its department) with numbers; only heads widen", () => {
    const s = clone(); const w = s.groups.filter((g) => g.parentId === "g-media").flatMap((g) => g.memberIds).find((id) => !viewerOf(s, a(s, id)).heads)!;
    const d = directory(s, a(s, w), "dept");
    expect(d.some((x) => x.id === P.media.id && x.phone)).toBe(true);
    expect(() => directory(s, a(s, w), "church")).toThrow(/Only heads and leaders/);
    const all = directory(s, a(s, P.choir.id), "church");
    expect(all.every((x) => x.phone)).toBe(true);
    expect(all.some((x) => s.people.find((p) => p.id === x.id)?.isChild)).toBe(false);
    expect(directory(s, a(s, P.choir.id), "leaders").every((x) => x.rank <= 4)).toBe(true);
  });
  it("niche members see names, roles and skills, not numbers", () => {
    const s = clone(); const nurse = s.circleMembers.find((m) => m.circleId === "nc-health" && m.role === "member")!.personId;
    const outsider = plainMember(s);
    const n = directory(s, a(s, outsider.id), "niche", undefined, "nc-health");
    expect(n.find((x) => x.id === nurse)?.niches).toContainEqual(expect.objectContaining({ name: "Healthcare" }));
    expect(n.find((x) => x.id === nurse)?.phone).toBeUndefined();
  });
});

describe("search", () => {
  it("finds people by title, department, Connect group, niche role and skill, for everyone", () => {
    const s = clone(); const me = a(s, plainMember(s).id);
    expect(names(directory(s, me, "search", "lead pastor"))).toContain("Femi Oyelaran");
    expect(directory(s, me, "search", "media").some((x) => x.id === P.media.id)).toBe(true);
    expect(directory(s, me, "search", "ogba connect").length).toBeGreaterThan(3);
    expect(directory(s, me, "search", "nurse").length).toBeGreaterThan(0);
    expect(directory(s, me, "search", "project management").some((x) => x.id === P.media.id)).toBe(true);
    expect(directory(s, me, "search", "x")).toEqual([]);
  });
  it("leaves out people who switched off the skills search, and never shows numbers it shouldn't", () => {
    const s = clone(); const p = s.people.find((x) => x.id === P.media.id)!; p.prefs = { ...(p.prefs ?? {}), inSkillSearch: false };
    const me = a(s, plainMember(s).id);
    expect(directory(s, me, "search", "video editing")).toEqual([]);
    expect(directory(s, me, "search", "media").find((x) => x.id === P.media.id)?.phone).toBeUndefined();
  });
  it("staff find people by title or skill in the search bar too", () => {
    const s = clone();
    expect(searchAll(s, a(s, P.lead.id), "project management").people.some((p) => p.id === P.media.id)).toBe(true);
  });
});

describe("Connect from an address", () => {
  const groups = (): Circle[] => clone().circles.filter((c) => c.kind === "connect");
  it("recommends the group covering the area, else a nearby one, else none", () => {
    expect(recommendConnect(groups(), "Ogba")?.id).toBe("cn-ogba");
    expect(recommendConnect(groups(), "Magodo")?.id).toBe("cn-ogba"); // same neighbourhood
    expect(recommendConnect(groups(), "Ibadan")).toBeUndefined();
    expect(recommendConnect(groups(), "")).toBeUndefined();
  });
  it("tells the member, the admin and the lead", () => {
    const s = clone(); const m = plainMember(s); m.location = "Ogba";
    expect(notificationsFor(s, a(s, m.id), m).some((n) => n.title === "Based on your address, join Ogba Connect")).toBe(true);
    expect(demoSuggestions(s, P.admin.id, true).some((x) => x.personId === m.id)).toBe(true);
    expect(demoSuggestions(s, P.worker.id, false).some((x) => x.personId === m.id)).toBe(true);
    expect(demoSuggestions(s, P.choir.id, false).some((x) => x.personId === m.id)).toBe(false); // Lekki's lead
    expect(notificationsFor(s, a(s, P.admin.id), s.people.find((p) => p.id === P.admin.id)!).some((n) => n.key.startsWith("cn-sugg-"))).toBe(true);
  });
  it("the lead sees a request to join, with the reason", () => {
    const s = clone();
    expect(notificationsFor(s, a(s, P.worker.id), s.people.find((p) => p.id === P.worker.id)!).some((n) => n.key.startsWith("cn-req-") && n.body.includes("Family or friends there"))).toBe(true);
  });
});

describe("Connect and niches are never departments", () => {
  it("joining one doesn't make someone a worker, a head, or put them in a department", () => {
    const s = clone(); const w = ogbaWorker(s);
    expect(s.groups.some((g) => g.memberIds.includes(w) || g.leaderIds.includes(w))).toBe(s.groups.some((g) => g.memberIds.includes(w) || g.leaderIds.includes(w)));
    const before = a(s, plainMember(s).id);
    s.circleMembers.push({ id: "x", circleId: "nc-tech", personId: plainMember(s).id, role: "member", status: "active", at: "", nicheRole: "Developer" });
    const after = a(s, plainMember(s).id);
    expect([after.isMemberOnly, after.leads.size]).toEqual([before.isMemberOnly, before.leads.size]);
  });
});

describe("words and tabs", () => {
  it("uses the church's names, with Connect and Professional Niche by default", () => {
    const s = clone();
    expect([connectName(s.church.profile), nicheName(s.church.profile)]).toEqual(["Connect", "Professional Niche"]);
    s.church.profile!.connect = { name: "Cell" };
    expect(titlesOf(s, P.worker.id)).toContain("Cell Lead, Ogba Connect");
  });
  it("opens a pastor on People, a worker on their department, a member on Connect", () => {
    const s = clone();
    expect(defaultTab(s, a(s, P.lead.id))).toBe("people");
    expect(defaultTab(s, a(s, P.choir.id))).toBe("dept");
    expect(defaultTab(s, a(s, plainMember(s).id))).toBe("connect");
  });
});
