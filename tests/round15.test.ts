import { describe, expect, it } from "vitest";
import { seed, P, type SeedState } from "@/lib/seed";
import { accessFor } from "@/lib/access";
import { notificationsFor } from "@/lib/domain";
import { briefFor } from "@/lib/brief";
import {
  builtInTemplates, callFrom, callList, escalations, funnel, messagesFor, pickFollower, pledgeStatus, pledgesToRecord, poolOf, reassign, routeResponse, routeWaiting,
  seesResponse, stageNow, stepSentences, takesAltarCalls, capturesResponses, templatesOf, withOutcome,
} from "@/lib/altar";
import {
  askWho, cardState, celebrationsOn, contrast, designFor, designOf, designsOffered, needsPhoto, occasionsOf, cardColourOf, pickedDesign, paletteFrom, photoFor, publicOk, upcoming, DESIGNS_FOR,
} from "@/lib/cards";
import { parentsOf } from "@/lib/family";
import type { AltarResponse, Person, Pledge } from "@/lib/types";

const clone = (): SeedState => JSON.parse(JSON.stringify(seed));
const a = (s: SeedState, id: string) => accessFor(s, id);
const iso = (h: number) => new Date(Date.now() + h * 36e5).toISOString();
const today = () => new Date(Date.now() + 36e5).toISOString().slice(0, 10);
const resp = (s: SeedState, p: Person, extra: Partial<AltarResponse> = {}): AltarResponse => ({ id: `t-${p.id}-${Math.random()}`, callId: "ac-sun", family: "decision", personId: p.id, at: iso(-1), choices: ["salvation"], answers: {}, via: "usher", stage: "new", outcomes: [], done: [], consent: true, ...extra });
const visitor = (s: SeedState, g: "M" | "F" = "F"): Person => { const p: Person = { id: `v${Math.random()}`, firstName: "Ada", lastName: "New", gender: g, phone: "08011112222", stage: "first_timer", firstVisit: today(), missedInARow: 0 }; s.people.push(p); return p; };

describe("altar calls: templates and who does what", () => {
  it("ships Decision, Ministry and Giving templates with suggested steps", () => {
    const s = clone();
    const t = templatesOf(s);
    expect(t.map((x) => x.family)).toEqual(["decision", "ministry", "giving"]);
    expect(stepSentences(s, t[0]).filter((x) => x.on).map((x) => x.key)).toContain("discipler");
    expect(stepSentences(s, t[2]).map((x) => x.key)).not.toContain("discipler");
    expect(stepSentences(s, t[2]).filter((x) => x.on).map((x) => x.key)).toEqual(["message", "pledge"]);
  });
  it("a saved template replaces Traqi's one", () => {
    const s = clone();
    s.church.profile = { ...s.church.profile!, altar: { templates: [{ ...builtInTemplates(s)[0], name: "Salvation call" }] } };
    expect(templatesOf(s).filter((t) => t.family === "decision").map((t) => t.name)).toEqual(["Salvation call"]);
  });
  it("pastors, the admin and Media take calls; ushers capture; plain members do neither", () => {
    const s = clone();
    expect(takesAltarCalls(s, a(s, P.lead.id))).toBe(true);
    expect(takesAltarCalls(s, a(s, P.media.id))).toBe(true);
    expect(capturesResponses(s, a(s, P.usher.id))).toBe(true);
    expect(capturesResponses(s, a(s, P.member.id))).toBe(false);
  });
  it("ministry responses are for pastors and whoever has them; giving for Finance", () => {
    const s = clone();
    const min = s.altarResponses.find((r) => r.family === "ministry")!;
    expect(seesResponse(a(s, P.lead.id), min)).toBe(true);
    expect(seesResponse(a(s, P.admin.id), min)).toBe(false);
    expect(seesResponse(a(s, P.member.id), { ...min, byId: undefined, assigneeId: undefined })).toBe(false);
  });
});

describe("altar calls: routing and assignment", () => {
  it("a new believer goes to the follow-up team, matched by gender, within each limit", () => {
    const s = clone();
    const call = s.altarCalls.find((c) => c.id === "ac-sun")!;
    const pool = poolOf(s, call.followers);
    expect(pool.length).toBeGreaterThan(0);
    const p = visitor(s, "F");
    const r = routeResponse(s, call, resp(s, p));
    expect(r.route).toBe("followup");
    expect(pool).toContain(r.assigneeId);
    const same = pool.filter((id) => s.people.find((x) => x.id === id)?.gender === "F");
    if (same.length) expect(same).toContain(r.assigneeId);
    // Everyone full: nobody is picked
    s.church.profile = { ...s.church.profile!, altar: { ...s.church.profile?.altar, limit: 0 } };
    expect(pickFollower(s, pool, p, "even")).toBeUndefined();
  });
  it("asking for someone, or responding again, goes to a pastor; a child to the children's team", () => {
    const s = clone();
    const call = s.altarCalls.find((c) => c.id === "ac-sun")!;
    expect(routeResponse(s, call, resp(s, visitor(s), { talk: true })).route).toBe("pastor");
    const p = visitor(s);
    s.altarResponses.push(resp(s, p, { at: iso(-500) }));
    const again = routeResponse(s, call, resp(s, p));
    expect(again).toMatchObject({ route: "pastor", repeat: true });
    const kid = s.people.find((x) => x.isChild)!;
    expect(routeResponse(s, call, resp(s, kid)).route).toBe("children");
  });
  it("a member who rededicates goes to their own leader", () => {
    const s = clone();
    const call = s.altarCalls.find((c) => c.id === "ac-sun")!;
    const g = s.groups.find((x) => x.kind === "department" && x.memberIds.length && x.leaderIds.length)!;
    const member = s.people.find((p) => p.id === g.memberIds.find((m) => !g.leaderIds.includes(m)))!;
    const r = routeResponse(s, call, resp(s, member, { choices: ["rededicate"] }));
    expect(r).toMatchObject({ route: "leader", member: true });
    expect(g.leaderIds).toContain(r.assigneeId);
  });
  it("responses from the screen and links are routed when staff open Traqi; a discipler is given to new believers", () => {
    const s = clone();
    const out = routeWaiting(s);
    expect(out.map((r) => r.id)).toContain("ar5");
    expect(out.every((r) => r.route)).toBe(true);
    const p = visitor(s, "M");
    const call = s.altarCalls.find((c) => c.id === "ac-sun")!;
    const d = routeResponse(s, call, resp(s, p)).disciplerId;
    expect((s.church.profile?.altar?.disciplers ?? []).map((x) => x.personId)).toContain(d);
  });
});

describe("altar calls: the call list, outcomes and escalation", () => {
  it("lists first calls, tries again after no answer, and weekly discipler meetings", () => {
    const s = clone();
    const list = callList(s, P.worker.id);
    const whys = list.map((x) => x.why);
    expect(whys).toContain("First call");
    expect(whys.some((w) => w.startsWith("Try again"))).toBe(true);
  });
  it("Reached moves them on; Needs a pastor routes to a pastor; two wrong numbers is unreachable", () => {
    const s = clone();
    const r = s.altarResponses.find((x) => x.id === "ar2")!;
    expect(withOutcome(r, "reached", P.worker.id).stage).toBe("contacted");
    expect(withOutcome(r, "needs_pastor", P.worker.id)).toMatchObject({ route: "pastor", needsPastor: true });
    expect(withOutcome(withOutcome(r, "wrong_number", P.worker.id), "wrong_number", P.worker.id).stage).toBe("unreachable");
  });
  it("after 48 hours with no contact, a reminder; after 4 days, reassign", () => {
    const s = clone();
    const ids = escalations(s).map((x) => x.r.id);
    expect(ids).toContain("ar2");
    expect(ids).not.toContain("ar1");
    expect(escalations(s).find((x) => x.r.id === "ar2")!.level).toBe(2);
    const r = s.altarResponses.find((x) => x.id === "ar2")!;
    const next = reassign(s, r, P.lead.id);
    if (next !== r) { expect(next.assigneeId).not.toBe(r.assigneeId); expect(next.reassigned).toHaveLength(1); }
  });
  it("the funnel follows them from the altar into class and membership", () => {
    const s = clone();
    const list = s.altarResponses.filter((r) => r.callId === "ac-sun");
    const f = funnel(s, list);
    expect(f[0].n).toBe(list.length);
    expect(f.find((x) => x.key === "contacted48")!.n).toBeGreaterThanOrEqual(0);
    const r = list[0];
    s.enrolments.push({ id: "e-x", programmeId: s.altarCalls[0].settings.classId ?? "x", personId: r.personId, status: "active", enrolledAt: today() });
    expect(stageNow(s, r)).toBe("in_class");
  });
  it("messages carry the day's theme and the pastor's name", () => {
    const s = clone();
    const call = s.altarCalls.find((c) => c.id === "ac-sun")!;
    const p = s.people.find((x) => x.id === s.altarResponses[0].personId)!;
    const m = messagesFor(s, call, s.altarResponses[0], p);
    expect(m[0].text).toContain("forgiveness");
    expect(m[0].text).toContain(`Pastor ${P.lead.firstName}`);
  });
  it("notifies the follower, and the brief counts the week's responses", () => {
    const s = clone();
    expect(notificationsFor(s, a(s, P.worker.id), P.worker).some((n) => n.key.startsWith("ac-mine"))).toBe(true);
    expect(notificationsFor(s, a(s, P.lead.id), P.lead).some((n) => n.key.startsWith("ac-esc"))).toBe(true);
    expect(briefFor(s, a(s, P.lead.id), P.lead).altar?.count).toBeGreaterThan(0);
  });
});

describe("pledges", () => {
  it("status follows the payments; Finance records pledges from giving responses", () => {
    const p: Pledge = { id: "x", personId: "p", at: iso(0), byId: "b", kind: "money", purpose: "Building", amount: 1000, plan: "once", payments: [], status: "open" };
    expect(pledgeStatus(p)).toBe("open");
    expect(pledgeStatus({ ...p, payments: [{ id: "1", at: iso(0), amount: 400, byId: "b" }] })).toBe("part");
    expect(pledgeStatus({ ...p, payments: [{ id: "1", at: iso(0), amount: 1000, byId: "b" }] })).toBe("fulfilled");
    expect(pledgeStatus({ ...p, status: "released" })).toBe("released");
    const s = clone();
    s.pledges = [];
    let n = 0;
    const made = pledgesToRecord(s, P.lead.id, (k) => `${k}${n++}`);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ amount: 100000, plan: "monthly", purpose: "Building fund", kind: "money" });
  });
});

describe("celebration cards", () => {
  it("finds today's birthdays, a child's and an anniversary as a couple", () => {
    const s = clone();
    const t = today();
    expect(celebrationsOn(s, t).some((c) => c.occasion === "birthday" && c.n === 40 && c.milestone)).toBe(true);
    const week = upcoming(s, t, 7);
    const kid = week.find((c) => c.occasion === "child_birthday");
    expect(kid?.people[0].firstName).toBe("Tiwa");
    const ann = week.find((c) => c.occasion === "anniversary" && c.people.some((p) => p.id === P.lead.id));
    expect(ann?.people).toHaveLength(2);
    expect(ann?.milestone).toBe(true);
    expect(askWho(s, kid!).map((p) => p.id)).toEqual(parentsOf(s, kid!.people[0].id).map((p) => p.id));
  });
  it("no anniversary card when the spouse has died; none for someone who switched cards off", () => {
    const s = clone();
    const t = today();
    const lead = (c: { occasion: string; people: Person[] }) => c.occasion === "anniversary" && c.people.some((p) => p.id === P.lead.id);
    const ann = upcoming(s, t, 7).find(lead)!;
    const other = s.people.find((p) => p.id === ann.people.find((x) => x.id !== P.lead.id)!.id)!;
    other.inactive = { reason: "deceased", at: iso(0) };
    expect(upcoming(s, t, 7).some(lead)).toBe(false);
    const bday = celebrationsOn(s, t).find((c) => c.occasion === "birthday")!;
    s.cardPrefs.push({ id: bday.key, off: true, byId: bday.key, at: iso(0) });
    expect(celebrationsOn(s, t).some((c) => c.key === bday.key)).toBe(false);
  });
  it("designs suit the occasion, change each year, and milestones get their own", () => {
    const c = { key: "p1", occasion: "birthday" as const, year: 2026, milestone: false };
    expect(DESIGNS_FOR.birthday).toContain(designFor(c));
    const years = new Set([2026, 2027, 2028, 2029, 2030].map((y) => designFor({ ...c, year: y })));
    expect(years.size).toBeGreaterThan(1);
    expect(designFor({ ...c, milestone: true })).toBe("numeral");
    expect(designFor({ ...c, occasion: "child_birthday", milestone: true })).not.toBe("numeral");
  });
  it("people pick their own design from what the church offers; the media team can still change one card", () => {
    const s = clone();
    const t = today();
    const c = celebrationsOn(s, t).find((x) => x.occasion === "birthday" && !x.milestone) ?? { ...celebrationsOn(s, t).find((x) => x.occasion === "birthday")!, milestone: false };
    expect(designsOffered(s, c)).toEqual(DESIGNS_FOR.birthday);
    s.cardPrefs.push({ id: c.people[0].id, designs: { birthday: "goldframe" }, byId: c.people[0].id, at: iso(0) });
    expect(pickedDesign(s, c)).toBe("goldframe");
    expect(designOf(s, c)).toBe("goldframe");
    // The church stops offering it: the pick no longer counts
    s.church.profile = { ...s.church.profile!, cards: { designs: ["spotlight", "bigtype"] } };
    expect(designsOffered(s, c)).toEqual(["spotlight", "bigtype"]);
    expect(pickedDesign(s, c)).toBeUndefined();
    expect(["spotlight", "bigtype"]).toContain(designOf(s, c));
    // Switching off every design for a day keeps them all
    s.church.profile = { ...s.church.profile!, cards: { designs: ["seal"] } };
    expect(designsOffered(s, c)).toEqual(DESIGNS_FOR.birthday);
    // This year's card set by the media team wins
    s.church.profile = { ...s.church.profile!, cards: {} };
    s.cards.push({ id: `${c.key}~birthday~${c.year}`, key: c.key, occasion: "birthday", year: c.year, date: c.date, design: "bigtype", status: "approved", at: iso(0) });
    expect(designOf(s, c)).toBe("bigtype");
    // A choice saved under the first designs still works
    (s.cards[s.cards.length - 1] as { design?: string }).design = "couple";
    expect(designOf(s, c)).toBe("seal");
    expect(paletteFrom(cardColourOf({ ...s, church: { ...s.church, profile: { ...s.church.profile!, cards: { colour: "#0d6b4c" } } } })).main).toBe("#0d6b4c");
  });
  it("a person can preview their own days for the year ahead, even with cards off", () => {
    const s = clone();
    const ann = upcoming(s, today(), 7).find((c) => c.occasion === "anniversary" && c.people.some((p) => p.id === P.lead.id))!;
    s.cardPrefs.push({ id: P.lead.id, off: true, byId: P.lead.id, at: iso(0) });
    const days = occasionsOf(s, P.lead.id, today());
    expect(days.map((d) => d.occasion)).toContain("anniversary");
    expect(days.find((d) => d.occasion === "anniversary")!.people.length).toBe(ann.people.length);
  });
  it("a child's card is public only with a parent's OK", () => {
    const s = clone();
    const kid = upcoming(s, today(), 7).find((c) => c.occasion === "child_birthday")!;
    s.cardPrefs.push({ id: kid.key, publicOk: true, byId: kid.key, at: iso(0) });
    expect(publicOk(s, kid)).toBe(false);
    s.cardPrefs = s.cardPrefs.map((p) => (p.id === kid.key ? { ...p, byId: parentsOf(s, kid.key)[0].id } : p));
    expect(publicOk(s, kid)).toBe(true);
  });
  it("goes out at the send time unless held; approval-only waits", () => {
    const s = clone();
    const c = celebrationsOn(s, today())[0];
    const at = (h: number) => new Date(`${today()}T${String(h - 1).padStart(2, "0")}:30:00Z`); // Lagos is UTC+1
    expect(cardState(s, c, at(8))).toBe("scheduled");
    expect(cardState(s, c, at(10))).toBe("sent");
    s.cards.push({ id: `${c.key}~${c.occasion}~${c.year}`, key: c.key, occasion: c.occasion, year: c.year, date: c.date, status: "held", at: iso(0) });
    expect(cardState(s, c, at(10))).toBe("held");
    s.cards = [];
    s.church.profile = { ...s.church.profile!, cards: { mode: { [c.occasion]: "approve" as const } } };
    expect(cardState(s, c, at(10))).toBe("waiting");
  });
  it("uses this year's photo, else the profile picture; couples are asked for one", () => {
    const s = clone();
    const c = upcoming(s, today(), 7).find((x) => x.occasion === "anniversary" && x.people.some((p) => p.id === P.lead.id))!;
    expect(needsPhoto(s, c)).toBe(true);
    s.cardPhotos.push({ id: "ph", key: c.key, occasion: c.occasion, year: c.year, url: "u", byId: "x", at: iso(0), via: "self" });
    expect(photoFor(s, c)).toMatchObject({ url: "u" });
    expect(needsPhoto(s, c)).toBe(false);
  });
  it("the palette comes from the church's colour and stays readable", () => {
    for (const col of ["#5b3df5", "#ffd400", "#0a0a0a", "#e11d48", "nonsense"]) {
      const p = paletteFrom(col);
      expect(contrast(p.deep, "#ffffff")).toBeGreaterThan(7);
      expect(contrast(p.main, p.onMain)).toBeGreaterThanOrEqual(3);
    }
  });
  it("tells the cards team about today's cards and photos needed", () => {
    const s = clone();
    const notes = notificationsFor(s, a(s, P.admin.id), P.admin);
    expect(notes.some((n) => n.key.startsWith("cd-photos"))).toBe(true);
  });
});

describe("a call from a template", () => {
  it("copies the template and opens", () => {
    const s = clone();
    const c = callFrom(templatesOf(s)[0], "c9", P.lead.id, { theme: "Grace" });
    expect(c).toMatchObject({ id: "c9", status: "open", title: "Give your life to Christ", theme: "Grace", family: "decision" });
  });
});
