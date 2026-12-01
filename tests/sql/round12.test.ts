import { beforeAll, describe, expect, it } from "vitest";
import { as, freshDb, migration, one, rows, type Db } from "./db";

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: Db;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CH = u(900);
const A = { lead: u(1), pastor: u(2), admin: u(3), admin2: u(4), bursar: u(5), mediaHead: u(6), mediaMember: u(7), unitMember: u(8), noHeadMember: u(9), stranger: u(10), cHead: u(11), cFin: u(12), assistant: u(13), delegate: u(14) };
type Who = keyof typeof A;
const G = { media: u(700), camera: u(701), youth: u(702), drama: u(703), choir: u(704) };
const login = (id: string) => u(100 + Number(id.slice(-3)));
let n = 0;

const fundRow = async (id: string) => one<{ data: any; stage: string; by_id: string }>(db, "select * from fund_requests where id = $1", [id]);
const raise = async (who: Who, stage: string, more: Record<string, unknown> = {}, column = stage) => {
  const id = `f${++n}`;
  const d = { id, byId: A[who], at: new Date().toISOString(), title: `Request ${id}`, purpose: "", category: "Equipment", lines: [{ id: "l", item: "Mic", qty: 2, unit: 1000 }], stage, history: [{ at: "x", byId: A[who], action: "Sent" }], payments: [], ...more } as any;
  await as(db, login(A[who]), (q) => q("insert into fund_requests (id, church_id, by_id, group_id, stage, data) values ($1, $2, $3, $4, $5, $6::jsonb)", [id, CH, A[who], d.groupId ?? null, column, JSON.stringify(d)]));
  return id;
};
const move = async (who: Who, id: string, patch: Record<string, unknown>, opts: { noHistory?: boolean; column?: string } = {}) => {
  const cur = await fundRow(id);
  const next = { ...cur.data, ...patch, history: opts.noHistory ? cur.data.history : [...cur.data.history, { at: "y", byId: A[who], action: "Moved" }] };
  if ("pending" in patch) delete next.pending;
  const r = await as(db, login(A[who]), (q) => q<{ id: string }>("update fund_requests set data = $1::jsonb, stage = $2, group_id = $3, by_id = $4 where id = $5 returning id",
    [JSON.stringify(next), opts.column ?? next.stage, next.groupId ?? null, next.byId, id]));
  if (!r.length) throw new Error("not allowed (row-level security)");
};

const itemRow = async (id: string) => one<{ data: any; status: string }>(db, "select * from equipment where id = $1", [id]);
const addItem = async (who: Who, group: string, status = "pending", more: Record<string, unknown> = {}) => {
  const id = `i${++n}`;
  const d = { id, groupId: group, byId: A[who], at: "x", name: `Item ${id}`, status, history: [], ...more };
  await as(db, login(A[who]), (q) => q("insert into equipment (id, church_id, group_id, by_id, status, data) values ($1, $2, $3, $4, $5, $6::jsonb)", [id, CH, group, A[who], status, JSON.stringify(d)]));
  return id;
};
const changeItem = async (who: Who, id: string, patch: Record<string, unknown>) => {
  const cur = await itemRow(id);
  const next = { ...cur.data, ...patch };
  const r = await as(db, login(A[who]), (q) => q<{ id: string }>("update equipment set data = $1::jsonb, status = $2 where id = $3 returning id", [JSON.stringify(next), next.status, id]));
  if (!r.length) throw new Error("not allowed (row-level security)");
};
const setProfile = (p: object) => db.query("update churches set profile = $1::jsonb where id = $2", [JSON.stringify(p), CH]);

beforeAll(async () => {
  db = await freshDb("0019");
  await db.exec(migration("0020_round12.sql"));
  await db.exec(migration("0020_round12.sql"));
  await db.query("insert into churches (id, name, slug, profile) values ($1, 'Heirs', 'heirs', '{\"finance\":{\"route\":2}}')", [CH]);
  for (const [k, id] of Object.entries(A)) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [login(id), `${k}@x.com`]);
    await db.query("insert into people (id, church_id, first_name, last_name, gender, phone, user_id) values ($1, $2, $3, 'Test', 'M', $4, $5)", [id, CH, k, `0803${String(Number(id.slice(-3))).padStart(7, "0")}`, login(id)]);
  }
  const roles: [string, number, Who[], string][] = [["lead", 800, ["lead"], "{}"], ["pastor", 801, ["pastor"], "{}"], ["admin", 802, ["admin", "admin2"], "{roles.manage,people.edit,people.view,groups.manage,followup.assign}"], ["financelead", 803, ["bursar"], "{finance.review,finance.approve}"]];
  for (const [k, id, who, perms] of roles) {
    await db.query("insert into roles (id, church_id, key, name, permissions) values ($1, $2, $3, $3, $4)", [u(id), CH, k, perms]);
    for (const w of who) await db.query("insert into role_assignments (church_id, person_id, role_id, scope_type) values ($1, $2, $3, 'church')", [CH, A[w], u(id)]);
  }
  await db.query(`insert into groups (id, church_id, name, kind, parent_id) values ($1, $6, 'Media', 'department', null), ($2, $6, 'Camera', 'unit', $1), ($3, $6, 'Youth', 'department', null), ($4, $6, 'Drama', 'unit', $3), ($5, $6, 'Choir', 'department', null)`, [G.media, G.camera, G.youth, G.drama, G.choir, CH]);
  const gm: [string, Who, boolean][] = [[G.media, "mediaHead", true], [G.media, "mediaMember", false], [G.media, "assistant", false], [G.camera, "unitMember", false], [G.youth, "noHeadMember", false]];
  for (const [g, w, l] of gm) await db.query("insert into group_members (group_id, person_id, church_id, is_leader) values ($1, $2, $3, $4)", [g, A[w], CH, l]);
  await db.exec("alter table events disable trigger user");
  const ev = (committee: object) => JSON.stringify({ title: "Rise", start: "2099-01-01T09:00:00Z", end: "2099-01-02T09:00:00Z", coOrganisers: [], committee });
  await db.query("insert into events (id, church_id, slug, status, created_by, data) values ('ev1', $1, 'rise', 'published', $2, $3::jsonb), ('ev2', $1, 'empty', 'published', $2, $4::jsonb)",
    [CH, A.admin, ev({ headId: A.cHead, financeLeadId: A.cFin, members: [{ personId: A.cHead }], messages: [] }), ev({ members: [], messages: [] })]);
  await db.exec("alter table events enable trigger user");
});

describe("who stands in for a missing head", () => {
  const headFor = async (g: string | null, by: string | null) => (await one<{ h: string[] }>(db, "select head_for($1, $2, $3) h", [CH, g, by])).h.sort();
  it("unit head, then the parent department's head, then the admins; never the person who raised it", async () => {
    expect(await headFor(G.media, A.mediaMember)).toEqual([A.mediaHead]);
    expect(await headFor(G.camera, A.unitMember)).toEqual([A.mediaHead]);
    expect(await headFor(G.youth, A.noHeadMember)).toEqual([A.admin, A.admin2]);
    expect(await headFor(G.drama, A.noHeadMember)).toEqual([A.admin, A.admin2]);
    expect(await headFor(G.youth, A.admin)).toEqual([A.admin2]);
  });
  it("the admin's own goes to another admin, or the Lead Pastor when there is none", async () => {
    await db.query("update people set inactive = '{\"reason\":\"moved\"}' where id = $1", [A.admin2]);
    expect(await headFor(G.youth, A.admin)).toEqual([A.lead]);
    await db.query("update people set inactive = null where id = $1", [A.admin2]);
  });
});

describe("equipment", () => {
  it("a member's item waits for the head; the head's is listed at once", async () => {
    const m = await addItem("mediaMember", G.media);
    expect((await itemRow(m)).status).toBe("pending");
    const h = await addItem("mediaHead", G.media, "approved");
    expect((await itemRow(h)).data).toMatchObject({ approvedById: A.mediaHead });
    await expect(addItem("mediaMember", G.media, "approved")).rejects.toThrow(/head of department approves/);
    await expect(addItem("stranger", G.media)).rejects.toThrow(/row-level security/);
    await changeItem("mediaHead", m, { status: "approved" });
    expect((await itemRow(m)).data.approvedById).toBe(A.mediaHead);
  });
  it("can be sent back, sent again or rejected; members can't approve themselves", async () => {
    const m = await addItem("mediaMember", G.media);
    await expect(changeItem("mediaMember", m, { status: "approved" })).rejects.toThrow(/approves/);
    await expect(changeItem("assistant", m, { status: "approved" })).rejects.toThrow(/Only the head/);
    await changeItem("mediaHead", m, { status: "returned" });
    await changeItem("mediaMember", m, { status: "pending", name: "Better name" });
    await changeItem("mediaHead", m, { status: "rejected" });
    await expect(changeItem("mediaMember", m, { status: "pending" })).rejects.toThrow(/Only the head/);
  });
  it("a member's edit keeps the old version until the head confirms; the head's edit is at once", async () => {
    const i = await addItem("mediaHead", G.media, "approved", { name: "Canon EOS R6" });
    await expect(changeItem("mediaMember", i, { name: "Changed" })).rejects.toThrow(/wait for the head/);
    await changeItem("mediaMember", i, { pending: { byId: A.mediaMember, at: "x", next: { name: "Canon EOS R6 II" } } });
    expect((await itemRow(i)).data.name).toBe("Canon EOS R6");
    await expect(changeItem("assistant", i, { pending: { byId: A.assistant, at: "x", next: { name: "Mine" } } })).rejects.toThrow(/already waiting/);
    await expect(changeItem("stranger", i, { name: "X" })).rejects.toThrow(/not allowed/);
    const { pending, ...rest } = (await itemRow(i)).data;
    await as(db, login(A.mediaHead), (q) => q("update equipment set data = $1::jsonb where id = $2", [JSON.stringify({ ...rest, ...pending.next }), i]));
    expect((await itemRow(i)).data).toMatchObject({ name: "Canon EOS R6 II" });
    await changeItem("mediaHead", i, { name: "Canon R6 Mark II" });
    await expect(changeItem("mediaHead", i, { groupId: G.choir })).rejects.toThrow(/doesn't match|stays with/);
  });
  it("is retired, never deleted, and everything is logged", async () => {
    const i = await addItem("mediaHead", G.media, "approved");
    await expect(changeItem("mediaMember", i, { status: "retired" })).rejects.toThrow(/Only the head/);
    await changeItem("mediaHead", i, { status: "retired" });
    await as(db, login(A.mediaHead), (q) => q("delete from equipment where id = $1", [i]));
    expect((await itemRow(i)).status).toBe("retired");
    const log = (await rows<{ action: string }>(db, "select action from activity_log where action like '%item%'")).map((x) => x.action).join("\n");
    for (const w of ["added the item", "approved the item", "sent back the item", "rejected the item", "suggested a change", "settled a change", "retired the item"]) expect(log, w).toContain(w);
  });
  it("with no head, the admin decides or passes it on; never their own", async () => {
    const i = await addItem("noHeadMember", G.youth);
    await expect(changeItem("pastor", i, { status: "approved" })).rejects.toThrow(/Only the head/);
    await expect(changeItem("noHeadMember", i, { delegatedToId: A.noHeadMember })).rejects.toThrow(/standing in/);
    await changeItem("admin", i, { delegatedToId: A.delegate });
    await changeItem("delegate", i, { status: "approved" });
    const own = await addItem("admin", G.youth);
    await expect(changeItem("admin", own, { status: "approved" })).rejects.toThrow(/approves/);
    await changeItem("admin2", own, { status: "approved" });
    // A delegate has no say where there is a head
    const m = await addItem("mediaMember", G.media);
    await expect(changeItem("mediaHead", m, { delegatedToId: A.delegate })).rejects.toThrow(/standing in/);
  });
  it("is seen by its department, its heads and finance, not everyone", async () => {
    const seen = async (w: Who) => (await as(db, login(A[w]), (q) => q<{ group_id: string }>("select group_id from equipment"))).map((r) => r.group_id);
    expect(new Set(await seen("mediaMember"))).toEqual(new Set([G.media]));
    expect(new Set(await seen("bursar"))).toEqual(new Set([G.media, G.youth]));
    expect(await seen("stranger")).toEqual([]);
  });
});

describe("where a request starts", () => {
  it("a member's department request goes to the head; forged stages are refused", async () => {
    const id = await raise("mediaMember", "department", { groupId: G.media });
    expect((await fundRow(id)).stage).toBe("department");
    for (const s of ["finance", "pastor", "approved", "paid", "committee"]) await expect(raise("mediaMember", s, { groupId: G.media }), s).rejects.toThrow(/head of department first/);
    await expect(raise("mediaMember", "department", { groupId: G.media }, "approved")).rejects.toThrow(/doesn't match/);
    await expect(raise("assistant", "finance", { groupId: G.media })).rejects.toThrow(/head of department first/);
    await expect(raise("unitMember", "finance", { groupId: G.camera })).rejects.toThrow(/head of department first/);
    await expect(raise("mediaMember", "department", { groupId: G.media, eventId: "ev1", payments: [{ amount: 5 }] })).rejects.toThrow(/no payments/);
    await expect(raise("mediaMember", "department", { groupId: G.media, byId: A.mediaHead })).rejects.toThrow();
  });
  it("the head skips that step; requests with no department keep the church's route", async () => {
    await raise("mediaHead", "finance", { groupId: G.media });
    await raise("mediaHead", "finance", { groupId: G.camera });
    await raise("mediaHead", "committee", { groupId: G.media, eventId: "ev1" });
    await raise("stranger", "finance");
    await setProfile({ finance: { route: 1 } });
    await raise("stranger", "pastor");
    await expect(raise("stranger", "finance")).rejects.toThrow(/the pastor first/);
    await setProfile({ finance: { route: 2 } });
  });
});

describe("the head of department", () => {
  it("sends it to finance, or to an event committee, back or declines", async () => {
    const a = await raise("mediaMember", "department", { groupId: G.media });
    await move("mediaHead", a, { stage: "finance" });
    const b = await raise("mediaMember", "department", { groupId: G.media });
    await move("mediaHead", b, { stage: "committee", eventId: "ev1" });
    const c = await raise("mediaMember", "department", { groupId: G.media });
    await move("mediaHead", c, { stage: "returned", returnedFrom: "department" });
    await expect(move("mediaMember", c, { stage: "finance" })).rejects.toThrow(/head of department first/);
    await move("mediaMember", c, { stage: "department", title: "Fixed", returnedFrom: undefined });
    await move("mediaHead", c, { stage: "declined" });
    await expect(move("mediaMember", c, { stage: "department" })).rejects.toThrow(/finished/);
  });
  it("is the only one who can: not the requester, others, or a jump ahead", async () => {
    const a = await raise("mediaMember", "department", { groupId: G.media });
    for (const s of ["finance", "approved", "committee", "pastor"]) await expect(move("mediaMember", a, { stage: s }), s).rejects.toThrow();
    await expect(move("bursar", a, { stage: "finance" })).rejects.toThrow(/Only the head/);
    await expect(move("admin", a, { stage: "finance" })).rejects.toThrow(/Only the head/);
    await expect(move("stranger", a, { stage: "finance" })).rejects.toThrow(/not allowed/);
    await expect(move("mediaHead", a, { stage: "approved" })).rejects.toThrow(/finance, the event committee/);
    await expect(move("mediaHead", a, { stage: "committee" })).rejects.toThrow(/finance, the event committee/);
    await expect(move("mediaHead", a, { stage: "finance", lines: [{ id: "l", item: "Mic", qty: 99, unit: 1000 }] })).rejects.toThrow(/sent back/);
    await expect(move("mediaHead", a, { stage: "finance" }, { column: "approved" })).rejects.toThrow(/doesn't match/);
  });
  it("with none, the admin resolves or delegates it, and it's never the requester", async () => {
    const a = await raise("noHeadMember", "department", { groupId: G.youth });
    await expect(move("pastor", a, { stage: "finance" })).rejects.toThrow(/Only the head/);
    await move("admin", a, { delegatedToId: A.delegate });
    await move("delegate", a, { stage: "finance" });
    expect((await fundRow(a)).data.delegatedToId).toBeUndefined();
    const own = await raise("admin", "department", { groupId: G.youth });
    await expect(move("admin", own, { stage: "finance" })).rejects.toThrow(/Only the head/);
    await move("admin2", own, { stage: "finance" });
  });
});

describe("the rest of the route", () => {
  it("event budgets: committee, finance, Lead Pastor, paid, report, closed", async () => {
    const a = await raise("mediaMember", "department", { groupId: G.media });
    await move("mediaHead", a, { stage: "committee", eventId: "ev1" });
    await expect(move("mediaHead", a, { stage: "finance" })).rejects.toThrow();
    await move("cHead", a, { stage: "finance" });
    await expect(move("bursar", a, { stage: "approved" })).rejects.toThrow(/pastor approves/);
    await move("bursar", a, { stage: "pastor" });
    await expect(move("pastor", a, { stage: "approved" })).rejects.toThrow(/Lead Pastor/);
    await move("lead", a, { stage: "approved" });
    await expect(move("mediaMember", a, { stage: "paid", payments: [{ id: "p", amount: 2000 }] })).rejects.toThrow(/Only finance records/);
    await move("bursar", a, { stage: "paid", payments: [{ id: "p", amount: 2000 }] });
    await expect(move("bursar", a, { payments: [] })).rejects.toThrow(/can't be changed/);
    await move("mediaMember", a, { report: { at: "z", lines: [] } });
    await move("bursar", a, { stage: "closed", report: { at: "z", lines: [], reviewedById: A.bursar, reviewedAt: "z" } });
    await expect(move("bursar", a, { stage: "approved" })).rejects.toThrow(/finished/);
  });
  it("the requester can't move their own request on at any stage", async () => {
    const a = await raise("bursar", "finance");
    await expect(move("bursar", a, { stage: "pastor" })).rejects.toThrow(/Only finance/);
    await move("lead", a, { stage: "pastor" });
    await move("pastor", a, { stage: "approved" });
    const b = await raise("pastor", "finance");
    await move("bursar", b, { stage: "pastor" });
    await expect(move("pastor", b, { stage: "approved" })).rejects.toThrow(/Only a pastor/);
    const c = await raise("cHead", "committee", { eventId: "ev1" });
    await expect(move("cHead", c, { stage: "finance" })).rejects.toThrow(/event committee/);
    await move("cFin", c, { stage: "finance" });
  });
  it("finance approves small amounts on route 3 only", async () => {
    await setProfile({ finance: { route: 3, limit: 5000 } });
    const small = await raise("stranger", "finance"), big = await raise("stranger", "finance", { lines: [{ id: "l", item: "Bus", qty: 1, unit: 9000 }] });
    await move("bursar", small, { stage: "approved" });
    await expect(move("bursar", big, { stage: "approved" })).rejects.toThrow(/pastor approves/);
    const refund = await raise("stranger", "finance", { refund: true });
    await move("bursar", refund, { stage: "closed", payments: [{ id: "p", amount: 2000 }], report: { at: "z", lines: [], reviewedById: A.bursar, reviewedAt: "z" } });
    await setProfile({ finance: { route: 2 } });
  });
  it("an event committee with no reviewer goes to the admin, who can pass it on", async () => {
    const a = await raise("mediaHead", "committee", { groupId: G.media, eventId: "ev2" });
    await expect(move("cHead", a, { stage: "finance" })).rejects.toThrow();
    await move("admin", a, { delegatedToId: A.delegate });
    await move("delegate", a, { stage: "finance" });
    expect((await as(db, login(A.delegate), (q) => q("select id from fund_requests where id = $1", [a]))).length).toBe(1);
  });
  it("history, requester and combined budgets are protected", async () => {
    const a = await raise("stranger", "finance");
    await expect(move("bursar", a, { stage: "pastor", history: [] }, { noHistory: false }).then(() => as(db, login(A.lead), (q) => q("update fund_requests set data = data || '{\"history\":[]}' where id = $1", [a])))).rejects.toThrow(/history/);
    await expect(raise("stranger", "finance", { eventId: "ev1", childIds: ["f1"], lines: [] })).rejects.toThrow(/reviewers can combine/);
    const k1 = await raise("mediaHead", "committee", { groupId: G.media, eventId: "ev1" }), k2 = await raise("mediaHead", "committee", { groupId: G.media, eventId: "ev1" });
    await move("cHead", k1, { parentId: "combo" }); await move("cHead", k2, { parentId: "combo" });
    const id = "combo";
    await as(db, login(A.cHead), (q) => q("insert into fund_requests (id, church_id, by_id, stage, data) values ($1, $2, $3, 'finance', $4::jsonb)", [id, CH, A.cHead, JSON.stringify({ id, byId: A.cHead, title: "Event budget", lines: [], childIds: [k1, k2], eventId: "ev1", stage: "finance", history: [], payments: [] })]));
    expect(Number((await one<{ t: string }>(db, "select fund_total($1, data) t from fund_requests where id = 'combo'", [CH])).t)).toBe(4000);
    await expect(move("cHead", k1, { stage: "finance" })).rejects.toThrow(/combined/);
  });
  it("a budget may only refer to approved equipment of that department, as recorded", async () => {
    const ok = await addItem("mediaHead", G.media, "approved", { name: "Sony A7" }), wait = await addItem("mediaMember", G.media);
    await raise("mediaMember", "department", { groupId: G.media, equipmentIds: [ok], equipment: [{ id: ok, name: "Sony A7" }] });
    await expect(raise("mediaMember", "department", { groupId: G.media, equipmentIds: [wait], equipment: [{ id: wait, name: "x" }] })).rejects.toThrow(/approved/);
    await expect(raise("mediaMember", "department", { groupId: G.media, equipmentIds: [ok], equipment: [{ id: ok, name: "Forged" }] })).rejects.toThrow(/out of date/);
    await expect(raise("noHeadMember", "department", { groupId: G.youth, equipmentIds: [ok], equipment: [{ id: ok, name: "Sony A7" }] })).rejects.toThrow(/approved/);
  });
  it("existing requests carry on as before", async () => {
    await db.query("insert into fund_requests (id, church_id, by_id, group_id, stage, data) values ('old1', $1, $2, $3, 'returned', $4::jsonb)", [CH, A.mediaMember, G.media, JSON.stringify({ id: "old1", byId: A.mediaMember, groupId: G.media, title: "Old", lines: [], stage: "returned", returnedFrom: "finance", history: [], payments: [] })]);
    await move("mediaMember", "old1", { stage: "finance", lines: [{ id: "l", item: "Mic", qty: 1, unit: 10 }] });
    await move("bursar", "old1", { stage: "pastor" });
    await move("pastor", "old1", { stage: "approved" });
  });
});

describe("other flows with a missing head", () => {
  it("joining a department with no head: the admin decides too", async () => {
    await db.query("insert into placements (id, church_id, person_id, group_id, status) values ($1, $2, $3, $4, 'open'), ($5, $2, $3, $6, 'open')", [u(50), CH, A.stranger, G.youth, u(51), G.media]);
    const can = async (w: Who, g: string) => (await as(db, login(A[w]), (q) => q<{ x: boolean }>("select decides_placement($1, $2) x", [CH, g])))[0].x;
    expect(await can("admin", G.youth)).toBe(true); expect(await can("admin", G.media)).toBe(false);
    expect(await can("mediaHead", G.media)).toBe(true); expect(await can("stranger", G.youth)).toBe(false);
  });
  it("welfare with no head: the admin minutes it, never their own", async () => {
    const w = (id: string, person: string, stage: string, dept: string | null) => db.query("insert into welfare_requests (id, church_id, person_id, raised_by, stage, route, dept_group_id, data) values ($1, $2, $3, $3, $4, '{dept,welfare,pastorate}', $5, '{}')", [id, CH, person, stage, dept]);
    await db.query("insert into groups (id, church_id, name, kind, tags) values ($1, $2, 'Welfare', 'department', '{welfare}')", [u(705), CH]);
    await db.query("insert into group_members (group_id, person_id, church_id, is_leader) values ($1, $2, $3, true)", [u(705), A.mediaHead, CH]);
    await w("w0", A.noHeadMember, "dept", G.youth);
    expect((await as(db, login(A.admin), (q) => q("update welfare_requests set stage = 'welfare' where id = 'w0' returning id"))).length).toBe(1);
    await db.query("delete from welfare_requests"); await db.query("delete from groups where id = $1", [u(705)]);
    await w("w1", A.noHeadMember, "dept", G.youth); await w("w2", A.mediaMember, "dept", G.media); await w("w3", A.stranger, "welfare", null); await w("w4", A.admin, "welfare", null);
    const seen = async (x: Who) => (await as(db, login(A[x]), (q) => q<{ id: string }>("select id from welfare_requests order by id"))).map((r) => r.id);
    expect(await seen("admin")).toEqual(["w1", "w3", "w4"]); // w4 only because it's theirs
    expect(await seen("admin2")).toEqual(["w1", "w3", "w4"]);
    expect((await as(db, login(A.admin), (q) => q("update welfare_requests set stage = 'pastorate' where id = 'w4' returning id"))).length).toBe(0);
    expect((await as(db, login(A.admin), (q) => q("update welfare_requests set stage = 'welfare' where id = 'w1' returning id"))).length).toBe(1);
  });
});
