import { describe, expect, it } from "vitest";
import { seed, P, type SeedState } from "@/lib/seed";
import { accessFor } from "@/lib/access";
import { notificationsFor, welfareAction, welfareVisible } from "@/lib/domain";
import { byDepartment, challengeRegs, challengeSheets, challengeState, conversion, demoCards, leaderboard, runsChallenges, seesDirectNames } from "@/lib/invite-challenge";
import { act, addsTo, changes, itemActions, pickable, placeholders, seesEquipment, snapshotItem, startStatus, waitsOn } from "@/lib/equipment";
import { actsAsHead, committeeFor, headFor, hasHead, isHeadOf, standsIn } from "@/lib/heads";
import { actionsFor, financeFor, pastorsFor, resumeStage, seesFund, sentTo, stageLabel, startStage } from "@/lib/funds";
import type { Equipment, EventChallenge, FundRequest, Registration } from "@/lib/types";

const clone = (): SeedState => JSON.parse(JSON.stringify(seed));
const a = (s: SeedState, id: string) => accessFor(s, id);
const person = (s: SeedState, id: string) => s.people.find((p) => p.id === id)!;
const iso = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
const day = (n: number) => iso(n).slice(0, 10);

describe("invite challenge boards", () => {
  let n = 0;
  const base = (): SeedState => ({ ...clone(), registrations: [], events: clone().events.map((e) => (e.id === "ev-youth" ? { ...e, start: iso(20), end: iso(22) } : e)) });
  const reg = (by: string | null, days: number, more: Partial<Registration> = {}): Registration => ({ id: `r${++n}`, eventId: "ev-youth", name: `G${n}`, phone: "", guests: 0, days: [], answers: {}, ticket: `T${n}`, status: "confirmed", checkins: [], at: iso(days), inviteAsked: true, ...(by ? { invitedById: by, invitedByName: "x" } : {}), ...more });
  const ch = (more: Partial<EventChallenge> = {}): EventChallenge => ({ id: "c", eventId: "ev-youth", name: "Week 1", start: day(-7), end: day(7), status: "open", createdById: "p1", at: iso(-7), ...more });
  it("ranks confirmed registrations; ties share a rank, earliest first", () => {
    const s = base(); const [x, y, z] = [P.worker.id, P.choir.id, P.media.id];
    s.registrations = [reg(x, -3), reg(x, -2), reg(x, -1), reg(y, -5), reg(y, -4), reg(z, -2), reg(z, -1), reg(y, -1, { status: "waitlist" }), reg(y, -1, { status: "pending" })];
    const b = leaderboard(s, ch(), y);
    expect(b.rows.map((r) => [r.rank, r.registered, !!r.me])).toEqual([[1, 3, false], [2, 2, true], [2, 2, false]]);
    expect(b.rows[1].name).toBe(`${P.choir.firstName} ${P.choir.lastName}`);
    expect(JSON.stringify(b)).not.toMatch(/\+234|@/);
  });
  it("overlapping challenges each count a registration in their dates; earlier ones only when included", () => {
    const s = base();
    s.registrations = [reg(P.worker.id, -20), reg(P.worker.id, -3), reg(P.worker.id, 0)];
    expect(challengeRegs(s.registrations, ch())).toHaveLength(2);
    expect(challengeRegs(s.registrations, ch({ start: day(-1), end: day(1) }))).toHaveLength(1);
    expect(challengeRegs(s.registrations, ch({ includeEarlier: true }))).toHaveLength(3);
  });
  it("keeps direct off the board unless included, and always shows its kinds", () => {
    const s = base();
    s.registrations = [reg(P.worker.id, -1), reg(null, -1), reg(null, -1, { inviteAsked: undefined }), reg(null, -1, { invitedByName: "Sister Bisi" }), reg(null, -1, { walkIn: true }), reg(null, -1, { inviteAsk: { personId: "x", name: "X", typed: "x", status: "waiting", at: "" } }), reg(null, -1, { inviteAsk: { personId: "x", name: "X", typed: "x", status: "no", at: "" } })];
    const off = leaderboard(s, ch());
    expect(off.rows).toHaveLength(1);
    expect(off.direct).toMatchObject({ total: 6, kinds: { before: 1, blank: 1, unmatched: 1, walkin: 1, waiting: 1, no: 1 } });
    const on = leaderboard(s, ch({ includeDirect: true }));
    expect(on.rows[0]).toMatchObject({ name: "Direct invite", direct: true, registered: 6, rank: 1 });
  });
  it("the checked-in board waits for the event to begin", () => {
    const s = base(); s.registrations = [reg(P.worker.id, -1, { checkins: [day(0)] })];
    expect(leaderboard(s, ch())).toMatchObject({ started: false, rows: [{ checkedIn: 0 }] });
    s.events = s.events.map((e) => ({ ...e, start: iso(-1) }));
    const b = leaderboard(s, ch());
    expect(b).toMatchObject({ started: true, rows: [{ checkedIn: 1, inRank: 1 }] });
    expect(conversion(b.rows[0])).toBe(1);
  });
  it("adds up departments and makes the download", () => {
    const s = clone(); const b = leaderboard(s, s.eventChallenges[2]);
    const d = byDepartment(b.rows);
    expect(d.reduce((t, x) => t + x.registered, 0)).toBe(b.rows.filter((r) => !r.direct).reduce((t, r) => t + r.registered, 0));
    expect(challengeSheets(s.eventChallenges[2], b).map((x) => x.name)).toEqual(["Grand challenge", "Departments", "Direct invite"]);
  });
  it("only creators and editors run challenges (and so choose direct); the committee also sees the names", () => {
    const s = clone(); const e = s.events.find((x) => x.id === "ev-youth")!;
    for (const id of [P.lead.id, P.media.id, e.createdById, e.committee!.headId!]) expect(runsChallenges(s, e, a(s, id)), id).toBe(true);
    expect(runsChallenges(s, e, a(s, P.member.id))).toBe(false);
    expect(seesDirectNames(s, e, a(s, P.member.id))).toBe(false);
    const onCommittee = e.committee!.members.find((m) => !m.perms?.length && m.personId !== e.committee!.headId && m.personId !== e.committee!.assistantId && !runsChallenges(s, e, a(s, m.personId)))?.personId;
    if (onCommittee) expect(seesDirectNames(s, e, a(s, onCommittee))).toBe(true);
  });
  it("says where each one is, and gives Home a card per open challenge", () => {
    expect(challengeState(ch(), day(0))).toBe("open"); expect(challengeState(ch({ start: day(1) }), day(0))).toBe("coming");
    expect(challengeState(ch({ end: day(-1) }), day(0))).toBe("ended"); expect(challengeState(ch({ status: "closed" }), day(0))).toBe("closed");
    expect(demoCards(clone(), P.worker.id).map((c) => c.name)).toEqual(expect.arrayContaining(["Week 1 challenge", "Youth challenge", "Grand challenge"]));
  });
});

describe("who stands in for a missing head", () => {
  it("unit head, parent head, then the admin; never the person who raised it", () => {
    const s = clone(); const g = s.groups.find((x) => x.id === "g-media")!; const unit = s.groups.find((x) => x.parentId === "g-media");
    expect(headFor(s, "g-media", P.worker.id)).toEqual([P.media.id]);
    if (unit) { unit.leaderIds = []; expect(headFor(s, unit.id, P.worker.id)).toEqual([P.media.id]); }
    g.leaderIds = [];
    expect(hasHead(s, "g-media")).toBe(false);
    expect(headFor(s, "g-media", P.worker.id)).toEqual([P.admin.id]);
    expect(headFor(s, "g-media", P.admin.id)).toEqual([P.lead.id]);
    expect(standsIn(s, P.admin.id, "g-media", P.worker.id)).toBe(true);
    expect(actsAsHead(s, P.member.id, "g-media", P.worker.id, P.member.id)).toBe(true); // delegated
    expect(actsAsHead(s, P.worker.id, "g-media", P.worker.id, P.worker.id)).toBe(false);
    g.leaderIds = [P.media.id];
    expect(actsAsHead(s, P.member.id, "g-media", P.worker.id, P.member.id)).toBe(false); // there is a head now
  });
  it("welfare, joining and follow-up reach the admin when there is no head", () => {
    const s = clone(); s.groups.forEach((g) => { g.leaderIds = []; }); s.assignments = s.assignments.filter((x) => x.roleId !== "r-follow-lead");
    const ad = a(s, P.admin.id);
    const w = { ...s.welfare[0], id: "w", personId: P.member.id, raisedById: P.member.id, private: false, route: ["dept", "welfare", "pastorate"] as const, deptGroupId: "g-media", minutes: [], assigneeId: undefined };
    expect(welfareAction(s, ad, { ...w, stage: "dept", route: [...w.route] })).toBe("minute");
    expect(welfareAction(s, ad, { ...w, stage: "welfare", route: [...w.route] })).toBe("minute");
    expect(welfareVisible(ad, { ...w, stage: "dept", route: [...w.route], personId: P.admin.id, raisedById: P.admin.id })).toBe(true); // their own, as the asker
    expect(welfareAction(s, ad, { ...w, stage: "dept", route: [...w.route], personId: P.admin.id })).toBeNull();
    expect(ad.decidesPlacement({ id: "x", personId: P.member.id, groupId: "g-choir", status: "open", at: new Date().toISOString() })).toBe(true);
    expect(ad.assignsCases).toBe(true);
    expect(a(clone(), P.admin.id).assignsCases).toBe(false);
    expect(a(clone(), P.admin.id).decidesPlacement({ id: "x", personId: P.member.id, groupId: "g-choir", status: "open", at: new Date().toISOString() })).toBe(false);
  });
});

describe("equipment", () => {
  const worker = (s: SeedState) => s.groups.find((g) => g.id === "g-media")!.memberIds.find((id) => !isHeadOf(s, "g-media", id))!;
  const item = (s: SeedState, more: Partial<Equipment> = {}): Equipment => ({ id: "x", groupId: "g-media", byId: worker(s), at: "", name: "Tripod", status: "pending", history: [], ...more });
  it("a head's item is listed at once; a member's waits for the head", () => {
    const s = clone();
    expect(startStatus(s, { personId: P.media.id }, "g-media")).toBe("approved");
    expect(startStatus(s, { personId: worker(s) }, "g-media")).toBe("pending");
    expect(itemActions(s, { personId: P.media.id }, item(s))).toEqual(expect.arrayContaining(["approve", "return", "reject"]));
    expect(itemActions(s, { personId: worker(s) }, item(s))).toEqual(["resend"]);
    expect(waitsOn(s, { personId: P.media.id }, item(s))).toBe(true);
    expect(() => act(s, { personId: worker(s) }, item(s), "approve")).toThrow(/head of department/);
    expect(() => act(s, { personId: P.media.id }, item(s), "return")).toThrow(/Say what/);
    expect(act(s, { personId: P.media.id }, item(s), "return", { text: "Add the model" }).status).toBe("returned");
    expect(act(s, { personId: P.media.id }, item(s), "approve")).toMatchObject({ status: "approved", approvedById: P.media.id });
  });
  it("a member's change waits; the old version stays until the head confirms", () => {
    const s = clone(); const x = item(s, { status: "approved", byId: P.media.id, model: "M1", condition: "Good" });
    const y = act(s, { personId: worker(s) }, x, "suggest", { fields: { name: "Tripod", condition: "Fair" } });
    expect(y).toMatchObject({ model: "M1", condition: "Good", status: "approved" });
    expect(changes(y).map((c) => c.k)).toEqual(["model", "condition"]);
    const z = act(s, { personId: P.media.id }, y, "confirm");
    expect(z).toMatchObject({ condition: "Fair" }); expect(z.model).toBeUndefined(); expect(z.pending).toBeUndefined();
    expect(act(s, { personId: P.media.id }, y, "refuse")).toMatchObject({ condition: "Good" });
    expect(act(s, { personId: worker(s) }, y, "withdraw").pending).toBeUndefined();
    expect(act(s, { personId: P.media.id }, x, "edit", { fields: { name: "Big tripod" } }).name).toBe("Big tripod");
    expect(act(s, { personId: P.media.id }, x, "retire").status).toBe("retired");
  });
  it("with no head, the admin decides or passes it on, never their own", () => {
    const s = clone(); s.groups.find((g) => g.id === "g-media")!.leaderIds = [];
    expect(itemActions(s, { personId: P.admin.id }, item(s))).toEqual(expect.arrayContaining(["approve", "delegate"]));
    const d = act(s, { personId: P.admin.id }, item(s), "delegate", { toId: P.choir.id });
    expect(itemActions(s, { personId: P.choir.id }, d)).toContain("approve");
    expect(itemActions(s, { personId: P.admin.id }, item(s, { byId: P.admin.id }))).not.toContain("approve");
    expect(itemActions(s, { personId: P.lead.id }, item(s, { byId: P.admin.id }))).toContain("approve");
  });
  it("is seen by its department and by finance, pastors and the admin", () => {
    const s = clone(); const x = item(s);
    for (const id of [P.media.id, worker(s), P.lead.id, P.admin.id, P.bursar.id]) expect(seesEquipment(s, a(s, id), x), id).toBe(true);
    expect(seesEquipment(s, a(s, P.member.id), x)).toBe(false);
    expect(addsTo(s, a(s, P.member.id)).some((g) => g.id === "g-media")).toBe(false);
  });
  it("examples follow the department, by tag then name", () => {
    const s = clone();
    expect(placeholders(s.groups.find((g) => g.id === "g-media")).name).toBe("Canon EOS R6 camera");
    expect(placeholders({ ...s.groups[0], tags: [], name: "Worship" }).name).toBe("Yamaha PSR-SX900 keyboard");
    expect(placeholders({ ...s.groups[0], tags: [], name: "Unit A" }, s.groups.find((g) => g.id === "g-media")).name).toBe("Canon EOS R6 camera");
  });
  it("only listed items of that department can be put on a budget, as a copy", () => {
    const s = clone();
    expect(pickable(s, "g-media").map((x) => x.id)).toEqual(["eq1", "eq2"]);
    expect(pickable(s, undefined)).toEqual([]);
    expect(snapshotItem(s.equipment.find((x) => x.id === "eq1")!)).toMatchObject({ id: "eq1", name: "Canon EOS R6 camera", serial: "0331204417" });
  });
});

describe("fund requests: the head of department first", () => {
  const worker = (s: SeedState) => s.funds.find((f) => f.id === "fr9")!.byId;
  const fr = (s: SeedState, more: Partial<FundRequest> = {}): FundRequest => ({ ...s.funds.find((f) => f.id === "fr9")!, ...more });
  it("starts with the head for a member, and skips that for the head; other requests keep the route", () => {
    const s = clone();
    expect(startStage(s, worker(s), "g-media")).toBe("department");
    expect(startStage(s, worker(s), "g-media", "ev-youth")).toBe("department");
    expect(startStage(s, P.media.id, "g-media")).toBe("finance");
    expect(startStage(s, P.media.id, "g-media", "ev-youth")).toBe("committee");
    expect(startStage(s, P.member.id)).toBe("finance");
    s.church.profile!.finance = { route: 1 };
    expect(startStage(s, P.media.id, "g-media")).toBe("pastor");
  });
  it("the head sends it to finance, an event committee, back, or declines; nobody else can, and never the requester", () => {
    const s = clone();
    expect(actionsFor(s, a(s, P.media.id), fr(s))).toEqual(["headFinance", "headCommittee", "headEdit", "return", "decline"]);
    expect(actionsFor(s, a(s, P.media.id), fr(s, { eventId: "ev-youth" }))).toEqual(["headCommittee", "headEdit", "return", "decline"]);
    for (const id of [worker(s), P.bursar.id, P.lead.id, P.admin.id, P.choir.id]) expect(actionsFor(s, a(s, id), fr(s)), id).toEqual([]);
    expect(seesFund(s, a(s, P.media.id), fr(s))).toBe(true);
    expect(stageLabel(s, fr(s))).toBe("With the head of department");
    expect(sentTo(s, fr(s))).toBe("the head of Media");
    expect(notificationsFor(s, a(s, P.media.id), person(s, P.media.id)).some((x) => x.key.startsWith("fund-fr9"))).toBe(true);
  });
  it("with no head it goes to the admin, who resolves or delegates it", () => {
    const s = clone(); s.groups.find((g) => g.id === "g-media")!.leaderIds = [];
    expect(stageLabel(s, fr(s))).toBe("With the admin (no head yet)");
    expect(actionsFor(s, a(s, P.admin.id), fr(s))).toContain("delegate");
    expect(actionsFor(s, a(s, P.choir.id), fr(s, { delegatedToId: P.choir.id }))).toContain("headFinance");
    expect(actionsFor(s, a(s, P.admin.id), fr(s, { byId: P.admin.id }))).toEqual([]);
    expect(actionsFor(s, a(s, P.lead.id), fr(s, { byId: P.admin.id }))).toContain("headFinance");
  });
  it("goes back to the head if the head sent it back or the department changed; else where it was", () => {
    const s = clone();
    expect(resumeStage(s, fr(s, { stage: "returned", returnedFrom: "department" }), "g-media")).toBe("department");
    expect(resumeStage(s, fr(s, { stage: "returned", returnedFrom: "finance" }), "g-media")).toBe("finance");
    expect(resumeStage(s, fr(s, { stage: "returned", returnedFrom: "finance" }), "g-choir")).toBe("department");
    expect(resumeStage(s, fr(s, { stage: "returned", returnedFrom: "committee" }), "g-media", "ev-youth")).toBe("committee");
  });
  it("the requester never moves their own on, at any stage", () => {
    const s = clone();
    expect(actionsFor(s, a(s, P.bursar.id), fr(s, { byId: P.bursar.id, groupId: undefined, stage: "finance" }))).toEqual([]);
    expect(financeFor(s, P.bursar.id)).not.toContain(P.bursar.id);
    expect(actionsFor(s, a(s, P.associate.id), fr(s, { byId: P.associate.id, stage: "pastor" }))).toEqual([]);
    // Alone as Lead Pastor on an event budget: another pastor handles it
    expect(pastorsFor(s, { byId: P.lead.id, eventId: "ev-youth" })).toEqual(expect.arrayContaining([P.associate.id]));
    const e = s.events.find((x) => x.id === "ev-youth")!;
    expect(actionsFor(s, a(s, e.committee!.headId!), fr(s, { byId: e.committee!.headId!, stage: "committee", eventId: "ev-youth" }))).toEqual([]);
  });
  it("an event committee with no reviewer goes to the admin", () => {
    const s = clone(); const e = s.events.find((x) => x.id === "ev-youth")!; e.committee = { members: [], messages: [] };
    expect(committeeFor(s, "ev-youth", worker(s))).toEqual([P.admin.id]);
    expect(actionsFor(s, a(s, P.admin.id), fr(s, { stage: "committee", eventId: "ev-youth" }))).toEqual(["committeeOk", "committeeApprove", "committeeReturn", "committeeDecline", "delegate"]);
  });
});
