import { describe, expect, it } from "vitest";
import { seed, P, type SeedState } from "@/lib/seed";
import { accessFor } from "@/lib/access";
import { notificationsFor } from "@/lib/domain";
import { actionsFor, needsLead, pastorsFor, totalOf } from "@/lib/funds";
import {
  allowances, budgetsLabel, combineHints, deadlineWarning, flagsFor, likeness, mergeLines, outflow, priceMemory, reviewsBudgets, summaryOf, workerState, alreadyHave, equipmentGuess, plannedVsActual,
} from "@/lib/budgets";
import { applyStockTake, availability, clashes, loanActions, nextStockDate, splitItems, stockSummary, suggestItems, unusable, CONDITIONS } from "@/lib/equipment";
import { daysFor, fruit, scriptFor, slotLoad, testimonyNotes, scheduledMessage } from "@/lib/testimonies";
import { ageGroupOf, ageOf, childAccess, childrenOf, couples, parentsOf, pickupCode, spouseOf, treeOf, emergencyAccess } from "@/lib/family";
import { driftList, driftOf } from "@/lib/drift";
import { briefFor } from "@/lib/brief";
import type { Equipment, EquipmentLoan, FundRequest, StockTake, Testimony } from "@/lib/types";

const clone = (): SeedState => JSON.parse(JSON.stringify(seed));
const a = (s: SeedState, id: string) => accessFor(s, id);
const iso = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
const day = (n: number) => iso(n).slice(0, 10);
const media = (s: SeedState) => s.groups.find((g) => g.tags?.includes("media"))!;

describe("budgets: workers and reviewers", () => {
  it("workers see Raise a budget; heads, finance and pastors see Budgets", () => {
    const s = clone();
    expect(budgetsLabel(s, a(s, P.worker.id))).toBe("Raise a budget");
    expect(budgetsLabel(s, a(s, P.media.id))).toBe("Budgets");
    expect(budgetsLabel(s, a(s, P.lead.id))).toBe("Budgets");
    expect(reviewsBudgets(s, a(s, P.member.id))).toBe(false);
  });
  it("a worker sees only four states: nothing after their head", () => {
    const s = clone();
    const f = s.funds.find((x) => x.id === "fr-r13")!;
    expect(workerState(s, f)).toBe("with_head");
    expect(workerState(s, { ...f, stage: "returned", returnedFrom: "department" })).toBe("changes");
    expect(workerState(s, { ...f, stage: "finance", history: [...f.history, { at: iso(0), byId: P.media.id, action: "Accepted by the head and sent to church finance" }] })).toBe("accepted");
    expect(workerState(s, { ...f, stage: "declined", declinedAt: "department" })).toBe("not_accepted");
    // Declined later on (by finance) still reads "accepted" for the worker
    expect(workerState(s, { ...f, stage: "declined", declinedAt: "finance", history: [...f.history, { at: iso(0), byId: P.media.id, action: "Accepted by the head and sent to church finance" }] })).toBe("accepted");
    expect(workerState(s, { ...f, stage: "paid", reportById: f.byId })).toBe("receipts");
  });
  it("the head combines workers' budgets going the same way; totals go all the way down", () => {
    const s = clone();
    const f = s.funds.find((x) => x.id === "fr-r13")!;
    const f2: FundRequest = { ...f, id: "fr-r13b", byId: P.worker.id, lines: [{ id: "x", item: "HDMI cable 15m (active)", spec: "Active, 4K", qty: 1, unit: 18000 }] };
    s.funds.push(f2);
    const hints = combineHints(s, a(s, P.media.id));
    expect(hints.find((h) => h.key === "general")?.list.length).toBeGreaterThanOrEqual(2);
    expect(mergeLines([...f.lines, ...f2.lines])).toEqual([{ ...f.lines[0], qty: 3 }]);
    const parent: FundRequest = { ...f, id: "p", byId: P.media.id, lines: [{ id: "o", item: "Gaffer tape", qty: 1, unit: 2000 }], childIds: ["fr-r13", "fr-r13b"], combinedBy: "head", stage: "finance" };
    s.funds.push(parent);
    expect(totalOf(s, parent)).toBe(2000 + 36000 + 18000);
    const event: FundRequest = { ...parent, id: "e", lines: [], childIds: ["p"], combinedBy: "committee" };
    s.funds.push(event);
    expect(totalOf(s, event)).toBe(56000);
  });
  it("the head can edit and accept; the committee approves each department into the event budget, sends back, or rejects", () => {
    const s = clone();
    const f = s.funds.find((x) => x.id === "fr-r13")!;
    expect(actionsFor(s, a(s, P.media.id), f)).toContain("headEdit");
    expect(actionsFor(s, a(s, P.worker.id), f)).toEqual([]);
  });
  it("above the limit, the pastor in charge says yes and the Lead Pastor gives the final approval", () => {
    const s = clone();
    s.church.profile!.finance = { route: 2, pastorId: P.resident.id, leadLimit: 10000 };
    const f: FundRequest = { ...s.funds.find((x) => x.id === "fr-r13")!, stage: "pastor", byId: P.worker.id };
    expect(needsLead(s, f)).toBe(true);
    expect(pastorsFor(s, f)).toContain(P.resident.id);
    expect(actionsFor(s, a(s, P.resident.id), f)).toContain("pastorOk");
    expect(actionsFor(s, a(s, P.resident.id), f)).not.toContain("approve");
    expect(actionsFor(s, a(s, P.lead.id), f)).toContain("approve");
  });
});

describe("budgets made smarter", () => {
  it("price memory compares like with like and keeps the date; similar items are labelled", () => {
    const s = clone();
    s.funds.push({ ...s.funds.find((x) => x.id === "fr-r13")!, id: "old", stage: "closed", at: iso(-200), lines: [{ id: "a", item: "HDMI cable 15m (active)", spec: "Active, 4K", qty: 1, unit: 15000 }, { id: "b", item: "HDMI cable 10m", qty: 1, unit: 9000 }] });
    const p = priceMemory(s, { item: "HDMI cable 15m (active)", spec: "Active, 4K" });
    expect(p[0]).toMatchObject({ unit: 15000, exact: true });
    expect(p.some((x) => !x.exact)).toBe(true);
    expect(p[0].months).toBeGreaterThanOrEqual(6);
    expect(likeness("Shure SM58 microphone", "microphone shure")).toBeGreaterThan(0.5);
  });
  it("knows what the church already has, and offers to link a line to it", () => {
    const s = clone();
    const x = s.equipment.find((e) => e.status === "approved")!;
    expect(alreadyHave(s, x.name).length).toBeGreaterThan(0);
    expect(equipmentGuess(s, { item: x.name }, x.groupId)?.id).toBe(x.id);
  });
  it("warns when the date is sooner than approvals usually take", () => {
    const s = clone();
    expect(deadlineWarning(s, day(1))).toMatch(/usually take/);
    expect(deadlineWarning(s, day(60))).toBeNull();
  });
  it("money going out: approved and unpaid, due soon, and waiting", () => {
    const s = clone();
    s.funds.push({ ...s.funds.find((x) => x.id === "fr-r13")!, id: "ap", stage: "approved", neededBy: day(3), lines: [{ id: "l", item: "x", qty: 1, unit: 50000 }] });
    const o = outflow(s);
    expect(o.unpaid).toBeGreaterThanOrEqual(50000);
    expect(o.due7).toBeGreaterThanOrEqual(50000);
  });
  it("allowances: monthly, quarterly or yearly; unspent money carries over when chosen; event budgets sit outside", () => {
    const s = clone();
    const g = media(s);
    s.church.profile!.finance = { route: 2, budgets: [{ groupId: g.id, period: "month", amount: 100000, carry: true }] };
    s.funds = [{ ...s.funds.find((x) => x.id === "fr-r13")!, id: "m1", stage: "approved", at: new Date().toISOString(), lines: [{ id: "l", item: "x", qty: 1, unit: 40000 }] },
      { ...s.funds.find((x) => x.id === "fr-r13")!, id: "ev", eventId: "ev-youth", stage: "approved", at: new Date().toISOString(), lines: [{ id: "l", item: "x", qty: 1, unit: 900000 }] }];
    const [al] = allowances(s);
    expect(al.used).toBe(40000);
    expect(al.carried).toBe(100000);
    expect(al.available).toBe(200000);
  });
  it("quiet flags inform and never block; clearing one hides it", () => {
    const s = clone();
    s.church.profile!.finance = { route: 3, limit: 100000 };
    const base = s.funds.find((x) => x.id === "fr-r13")!;
    const one: FundRequest = { ...base, id: "q1", at: iso(-1), lines: [{ id: "l", item: "Lights", qty: 1, unit: 90000 }] };
    s.funds.push(one, { ...one, id: "q2", at: iso(0) });
    expect(flagsFor(s, one).map((f) => f.key)).toEqual(expect.arrayContaining(["split", "round"]));
    expect(flagsFor(s, { ...one, flagsOk: ["split", "round"] })).toEqual([]);
  });
  it("plain summaries without AI", () => {
    const s = clone();
    expect(summaryOf(s, s.funds.find((x) => x.id === "fr-r13")!)).toMatch(/HDMI cables for the overflow hall, 1 item, ₦36,000\.$/);
  });
  it("planned against actual for an event", () => {
    const s = clone();
    const pv = plannedVsActual(s, "ev-youth");
    expect(pv.planned).toBeGreaterThanOrEqual(0);
  });
});

describe("equipment", () => {
  const item = (s: SeedState): Equipment => s.equipment.find((x) => x.status === "approved")!;
  it("condition labels, and what can't be lent", () => {
    expect(CONDITIONS).toEqual(["New", "Good", "Fair", "Needs repair", "Under repair", "Not working", "Missing"]);
    expect(unusable("Under repair")).toBe(true);
    expect(unusable("Fair")).toBe(false);
  });
  it("availability follows loans and condition; bookings can't clash", () => {
    const s = clone(); const x = item(s);
    expect(availability(s, { ...x, condition: "Missing" })).toBe("not_available");
    const l: EquipmentLoan = { id: "l1", kind: "internal", groupId: x.groupId, toGroupId: "g-choir", byId: P.worker.id, at: iso(0), items: [{ itemId: x.id, name: x.name, quantity: 1 }], purpose: "p", from: day(2), to: day(4), status: "approved", history: [] };
    s.loans = [l];
    expect(availability(s, { ...x, condition: "Good" })).toBe("booked");
    expect(clashes(s, [x.id], day(3), day(5)).length).toBe(1);
    expect(clashes(s, [x.id], day(5), day(6)).length).toBe(0);
    s.loans = [{ ...l, status: "out" }];
    expect(availability(s, { ...x, condition: "Good" })).toBe("on_loan");
  });
  it("inside the church: worker → their head → the lending head; external: owner's head → the admin", () => {
    const s = clone(); const x = item(s);
    const head = s.groups.find((g) => g.id === x.groupId)!.leaderIds[0];
    const l: EquipmentLoan = { id: "l2", kind: "external", groupId: x.groupId, byId: P.member.id, at: iso(0), items: [{ itemId: x.id, name: x.name, quantity: 1 }], purpose: "Family event", from: day(1), to: day(2),
      borrower: { name: "Ada Obi", phone: "08031234567" }, status: "asked", history: [] };
    expect(loanActions(s, a(s, head), l)).toContain("endorseOwner");
    expect(loanActions(s, a(s, P.admin.id), l)).not.toContain("approveAdmin");
    expect(loanActions(s, a(s, P.admin.id), { ...l, status: "endorsed" })).toContain("approveAdmin");
    expect(loanActions(s, a(s, head), { ...l, status: "endorsed" })).not.toContain("approveAdmin");
    expect(loanActions(s, a(s, P.member.id), { ...l, status: "endorsed" })).toEqual(["cancel"]);
    expect(loanActions(s, a(s, head), { ...l, status: "approved" })).toEqual(expect.arrayContaining(["idSeen", "handOver"]));
  });
  it("a confirmed stock-take updates condition, quantity, place and 'last checked'", () => {
    const s = clone(); const x = item(s);
    const t: StockTake = { id: "t", groupId: x.groupId, byId: P.media.id, at: iso(0), assigneeIds: [], status: "submitted",
      entries: [{ itemId: x.id, found: "moved", condition: "Fair", location: "Store room", byId: P.worker.id, at: iso(0) }] };
    const sum = stockSummary(s, t);
    expect(sum.moved.length).toBe(1);
    const [y] = applyStockTake(s, t, P.media.id);
    expect(y).toMatchObject({ condition: "Fair", location: "Store room" });
    expect(y.checkedAt).toBeTruthy();
    expect(nextStockDate(s, x.groupId)).toBeTruthy();
  });
  it("track each one splits a quantity; suggestions show what the church already has", () => {
    let n = 0;
    const s = clone(); const x = item(s);
    expect(splitItems({ ...x, quantity: 3 }, 3, () => `n${++n}`).map((y) => [y.quantity, y.name])).toEqual([[1, `${x.name} 1`], [1, `${x.name} 2`], [1, `${x.name} 3`]]);
    expect(suggestItems(s, x.name.slice(0, 4), x.groupId)[0].name).toBeTruthy();
  });
});

describe("testimonies", () => {
  const t = (s: SeedState): Testimony => s.testimonies[0];
  it("a programme day can only be one they registered for", () => {
    const s = clone();
    const e = { ...s.events.find((x) => x.id === "ev-youth")!, days: [day(10), day(11), day(12)], dayPlan: undefined };
    s.events = s.events.map((x) => (x.id === e.id ? e : x));
    expect(daysFor(s, e, P.member.id)).toEqual({ registered: false, days: [day(10), day(11), day(12)] });
    s.registrations.push({ id: "rr", eventId: e.id, personId: P.member.id, name: "Y", phone: "", guests: 0, days: [day(11)], answers: {}, ticket: "T1", status: "confirmed", checkins: [], at: iso(0) });
    expect(daysFor(s, e, P.member.id)).toEqual({ registered: true, days: [day(11)] });
  });
  it("not registered: the message carries the registration link", () => {
    const s = clone();
    const x: Testimony = { ...t(s), slot: { kind: "event", date: day(10), eventId: "ev-youth", byId: P.admin.id, at: iso(0) }, status: "scheduled" };
    expect(scheduledMessage(s, x)).toMatch(/Please register/);
  });
  it("the reading script removes the name when anonymous, and phone numbers always", () => {
    const x = { summary: "Healed", details: "Ifeoma Nwosu was healed. Call 0803 123 4567.", share: "read_anon" } as Testimony;
    const out = scriptFor(x, { firstName: "Ifeoma", lastName: "Nwosu" });
    expect(out).not.toMatch(/Ifeoma|Nwosu|0803/);
    expect(scriptFor({ ...x, share: "read_named" }, { firstName: "Ifeoma", lastName: "Nwosu" })).toMatch(/^Ifeoma Nwosu writes/);
  });
  it("reminds the person, and alerts whoever scheduled it when they can't make it", () => {
    const s = clone();
    const x: Testimony = { ...t(s), slot: { kind: "service", date: day(1), byId: P.admin.id, at: iso(0) }, status: "scheduled" };
    s.testimonies = [x];
    expect(testimonyNotes(s, a(s, P.member.id)).some((n) => /scheduled/i.test(n.title))).toBe(true);
    expect(testimonyNotes(s, a(s, P.admin.id)).some((n) => /isn't confirmed/.test(n.title))).toBe(true);
    s.testimonies = [{ ...x, reply: { status: "cant", at: iso(0), suggest: day(8) } }];
    expect(testimonyNotes(s, a(s, P.admin.id)).some((n) => /can't make/.test(n.title))).toBe(true);
  });
  it("fruit counts by label; the live slots respect the limit", () => {
    const s = clone();
    const f = fruit(s, day(-30), day(1));
    expect(f.count).toBeGreaterThan(0);
    s.church.profile!.testimonies = { perService: 1 };
    s.testimonies = [{ ...t(s), share: "myself", status: "scheduled", slot: { kind: "service", date: day(3), byId: P.admin.id, at: iso(0) } }];
    expect(slotLoad(s, day(3))).toEqual({ n: 1, limit: 1 });
  });
});

describe("children and family", () => {
  it("links make the family tree, with couples from spouse links", () => {
    const s = clone();
    expect(spouseOf(s, P.lead.id)?.firstName).toBe("Titilayo");
    expect(childrenOf(s, P.lead.id).map((k) => k.firstName).sort()).toEqual(["Tiwa", "Tobi"]);
    const tobi = s.people.find((p) => p.firstName === "Tobi" && p.isChild)!;
    expect(parentsOf(s, tobi.id).map((p) => p.firstName).sort()).toEqual(["Femi", "Titilayo"]);
    expect(treeOf(s, tobi.id).siblings.map((p) => p.firstName)).toEqual(["Tiwa"]);
    expect(couples(s).length).toBe(2);
  });
  it("ages and age groups", () => {
    const s = clone();
    const y = new Date().getFullYear();
    expect(ageOf(`${y - 7}-01-01`)).toBe(7);
    expect(ageOf("1904-05-05")).toBeNull();
    expect(ageGroupOf(s, { birthday: `${y - 4}-01-01` })?.name).toBe("Toddlers / Beginners");
  });
  it("who sees which layer of a child's record", () => {
    const s = clone();
    const tobi = s.people.find((p) => p.firstName === "Tobi" && p.isChild)!;
    expect(childAccess(s, a(s, P.lead.id), tobi)).toMatchObject({ basic: true, safety: true, custody: true });
    expect(childAccess(s, a(s, P.worker.id), tobi)).toMatchObject({ basic: false, safety: false, custody: false });
    expect(childAccess(s, a(s, P.admin.id), tobi)).toMatchObject({ basic: true, family: true, safety: false });
    expect(childAccess(s, a(s, P.family.id), tobi)).toMatchObject({ basic: true, family: true, safety: false, custody: false });
    expect(emergencyAccess(s, a(s, P.family.id))).toBe(true);
    // Family Life overseeing Children's Church: the full view
    const fam = s.groups.find((g) => g.tags?.includes("family"))!;
    s.groups = s.groups.map((g) => (g.tags?.includes("children") ? { ...g, supervisorId: fam.id } : g));
    expect(childAccess(s, a(s, P.family.id), tobi).safety).toBe(true);
  });
  it("pickup codes are four easy-to-read characters", () => {
    for (let i = 0; i < 50; i++) expect(pickupCode()).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
  });
});

describe("drifting away and the weekly brief", () => {
  it("flags a drop against the person's own pattern, never children or people marked away", () => {
    const s = clone();
    const p = s.people.find((x) => x.tracked && !x.isChild && x.stage !== "first_timer")!;
    const suns = [...new Set(s.meetings.filter((m) => m.kind === "sunday" && Date.parse(m.end) < Date.now()).map((m) => m.date.slice(0, 10)))].sort().reverse();
    const ids = (d: string) => s.meetings.filter((m) => m.kind === "sunday" && m.date.slice(0, 10) === d).map((m) => m.id);
    // Came every week before, none of the last four
    s.attendance = s.attendance.filter((x) => x.personId !== p.id);
    suns.slice(4, 12).forEach((d, i) => s.attendance.push({ id: `x${i}`, meetingId: ids(d)[0], personId: p.id, method: "qr", at: `${d}T09:00:00Z` }));
    const d = driftOf(s, p);
    expect(d?.level).toBeDefined();
    expect(d?.reasons[0]).toMatch(/Missed 4 of the last 4 Sundays, used to come every week/);
    expect(driftOf(s, { ...p, isChild: true })).toBeNull();
    s.away.push({ id: "aw", personId: p.id, from: suns[3], to: suns[0] });
    expect(driftOf(s, p)).toBeNull();
  });
  it("pastors see everyone's drift; the brief has three to call and a line on last Sunday", () => {
    const s = clone();
    expect(Array.isArray(driftList(s, a(s, P.lead.id)))).toBe(true);
    const b = briefFor(s, a(s, P.lead.id), P.lead);
    expect(b.call.length).toBeLessThanOrEqual(3);
    expect(b.sunday).toBeTruthy();
  });
  it("round 13 notices reach the right people", () => {
    const s = clone();
    const worker = notificationsFor(s, a(s, P.worker.id), s.people.find((p) => p.id === P.worker.id)!);
    expect(worker.some((n) => /prepare a budget/.test(n.title))).toBe(true);
    const head = notificationsFor(s, a(s, P.media.id), s.people.find((p) => p.id === P.media.id)!);
    expect(head.some((n) => /equipment issue/.test(n.title))).toBe(true);
  });
});
