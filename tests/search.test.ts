import { describe, expect, it } from "vitest";
import { seed, P, type SeedState } from "@/lib/seed";
import { accessFor } from "@/lib/access";
import { DEFAULT_TERMS } from "@/lib/words";
import { actionsFor, read, search, startPoints, suggest, visible, type Ctx } from "@/lib/search";

const clone = (): SeedState => JSON.parse(JSON.stringify(seed));
const ALL = ["/first-timers", "/outreach", "/altar", "/drift", "/prayer", "/welfare", "/counselling", "/testimonies", "/celebrations", "/attendance", "/children", "/finance",
  "/events", "/challenges", "/departments", "/classes", "/budgets", "/equipment", "/gate", "/messages", "/settings/templates", "/settings/church", "/settings/roles",
  "/settings/email", "/settings/branches", "/activity", "/invitations"];
const ctx = (who = P.lead.id, pages = ALL, canAdd = true, now = new Date("2026-12-16T12:00:00Z")): Ctx => {
  const s = clone();
  return { s, a: accessFor(s, who), meId: who, pages: new Set(pages), canAdd, terms: DEFAULT_TERMS, now };
};
const first = (q: string, c = ctx()) => search(q, c).actions[0]?.action.key;
/** Someone with people to follow up, and an usher: some actions are theirs. */
const followerId = () => seed.cases.find((k) => k.assigneeId)!.assigneeId!;

describe("round 19: smart search reads people's own words", () => {
  it("joins phrases and files synonyms", () => {
    expect(read("How do I add a First-Timer??").canon).toEqual(["add", "firsttimer"]);
    expect(read("how do I add a first timer").howto).toBe(true);
    expect(read("abeg I wan pray").canon).toEqual(["prayer"]);
  });

  // Real phrasings, typos and Nigerian phrasing, each with the first result expected
  const cases: [string, string][] = [
    ["add first timer", "add-first-timer"], ["new comer", "add-first-timer"], ["add a visitor", "add-first-timer"], ["how I go add new person", "add-first-timer"],
    ["frist timer", "add-first-timer"], ["guest came today", "add-first-timer"],
    ["my follow ups", "my-followups"], ["who should I call", "my-followups"],
    ["new outreach", "new-outreach"], ["evangelism", "new-outreach"], ["outreach link", "outreach-link"], ["qr code for team", "outreach-link"],
    ["altar call", "altar"], ["gave their life to christ", "altar"], ["born again", "altar"],
    ["who never come", "drifting"], ["quiet members", "drifting"], ["absentees", "drifting"],
    ["prayer request", "prayer"], ["pray for me", "prayer"], ["abeg I wan pray", "prayer"], ["intercesion", "prayer"],
    ["I need help", "welfare"], ["welfare", "welfare"], ["financial help", "welfare"],
    ["book counselling", "counselling"], ["talk to pastor", "counselling"], ["counseling", "counselling"],
    ["share testimony", "testimony"], ["praise report", "testimony"],
    ["birthday card", "celebrations"], ["anniversary", "celebrations"], ["birthday photo", "celebration-photo"],
    ["record attendance", "record-attendance"], ["headcount", "record-attendance"], ["attendence", "record-attendance"],
    ["check in", "checkin"], ["scan ticket", "checkin"],
    ["kids", "children"], ["pickup code", "children"],
    ["record offering", "offering"], ["tithe", "offering"], ["collection", "offering"],
    ["create an event", "new-event"], ["new programme", "new-event"], ["who registered", "events"],
    ["invite challenge", "challenge"], ["leaderboard", "challenge"],
    ["departments", "departments"], ["choir", "departments"],
    ["foundation class", "classes"], ["enrol", "classes"],
    ["request funds", "budget"], ["imprest", "budget"], ["budjet", "budget"],
    ["borrow chairs", "equipment"], ["inventory", "equipment"], ["gate pass", "gatepass"],
    ["send message", "announce"], ["anouncement", "announce"], ["send am to everybody", "announce"], ["broadcast sms", "announce"],
    ["inbox", "inbox"], ["whatsapp templates", "templates"],
    ["change logo", "church-profile"], ["church colour", "church-profile"], ["make admin", "roles"], ["who can", "roles"],
    ["sender name", "email-sender"], ["add branch", "branches"], ["who changed", "activity"], ["join link", "invite"],
  ];
  it.each(cases)("%s → %s", (q, key) => {
    const who = key === "my-followups" ? followerId() : key === "checkin" ? P.media.id : P.lead.id;
    expect(first(q, ctx(who))).toBe(key);
  });

  it("types its way there: the start of a word is enough", () => {
    expect(first("atten")).toBe("record-attendance");
    expect(first("couns")).toBe("counselling");
  });
});

describe("only what this person can do", () => {
  it("a member never sees staff actions, and is told who can", () => {
    const c = ctx(P.member.id, ["/prayer", "/welfare", "/counselling", "/testimonies", "/celebrations", "/events", "/classes", "/messages", "/invitations"], false);
    const keys = actionsFor(c).filter((x) => visible(c, x)).map((x) => x.key);
    expect(keys).not.toContain("add-first-timer");
    expect(keys).not.toContain("new-event");
    expect(keys).not.toContain("announce");
    expect(keys).not.toContain("church-profile");
    expect(first("pray for me", c)).toBe("prayer");
    const r = search("how do I add a first timer", c);
    expect(r.actions.some((f) => f.action.key === "add-first-timer")).toBe(false);
    expect(r.cant?.text).toMatch(/Ask your follow-up head/);
  });
  it("follows the menu: a page the person can't see brings no action", () => {
    const c = ctx(P.lead.id, ALL.filter((p) => p !== "/finance"));
    expect(search("record offering", c).actions.some((f) => f.action.key === "offering")).toBe(false);
  });
});

describe("records, the moment and suggestions", () => {
  it("finds the church's own things by name", () => {
    const c = ctx();
    const e = c.s.events.find((x) => x.status === "published")!;
    const word = e.title.split(" ")[0].toLowerCase();
    expect(search(word, c).records.some((r) => r.key === `e:${e.id}`)).toBe(true);
    const g = c.s.groups.find((x) => !x.tags?.includes("family"))!;
    const hit = search(g.name, c).records.find((r) => r.key === `g:${g.id}`)!;
    expect(hit.next?.[0]).toMatchObject({ label: "Message them", href: `/messages?group=${g.id}` });
  });
  it("Sunday morning puts check-in and attendance first", () => {
    const sun = ctx(P.media.id, ALL, true, new Date("2026-12-20T08:00:00Z"));
    expect(startPoints(sun).now.map((x) => x.key)).toEqual(expect.arrayContaining(["checkin", "record-attendance"]));
  });
  it("suggests how to finish the request while typing, with the church's groups", () => {
    const c = ctx();
    const s1 = suggest("add f", c, []);
    expect(s1.ghost).toBe("irst-timer");
    const g = c.s.groups.find((x) => !x.tags?.includes("family"))!;
    const s2 = suggest("message", c, []);
    expect(s2.list.length).toBeGreaterThan(1);
    expect(suggest(`message ${g.name.slice(0, 3)}`, c, []).list.some((x) => x.href === `/messages?group=${g.id}`)).toBe(true);
    expect(suggest("how many", c, ["How many came last Sunday?"]).list[0].text.toLowerCase()).toMatch(/^how many came last sunday/);
  });
  it("fixes a slip as you type", () => {
    const s = suggest("record atendance", ctx(), []);
    expect(s.fixed).toBe("record attendance");
    expect(s.list[0].text).toBe("record attendance");
  });
  it("is quick on a big church: 5,000 people, under 50 ms a search", () => {
    const c = ctx();
    const base = c.s.people[0];
    c.s.people = Array.from({ length: 5000 }, (_, i) => ({ ...base, id: `x${i}`, firstName: `Name${i}` }));
    const t0 = performance.now();
    for (const q of ["add first timer", "message choir", "charisma", "how do I request funds", "atten"]) { search(q, c); suggest(q, c, []); }
    expect((performance.now() - t0) / 5).toBeLessThan(50);
  });
});

describe("round 19: reading what kind of search it is", () => {
  it("'how many' is a question, 'how do I' asks for steps", () => {
    expect(read("how many came last Sunday")).toMatchObject({ question: true, howto: false });
    expect(read("how do I request funds")).toMatchObject({ question: false, howto: true });
    expect(read("how I go add new person").howto).toBe(true);
  });
  it("what's being typed wins over the moment: 'add f' on a midweek evening is still Add a first-timer", () => {
    const mid = ctx(P.lead.id, ALL, true, new Date("2026-12-17T19:30:00Z"));
    expect(search("add f", mid).actions[0].action.key).toBe("add-first-timer");
  });
});
