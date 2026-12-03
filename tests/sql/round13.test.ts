import { beforeAll, describe, expect, it } from "vitest";
import { as, freshDb, migration, one, rows, type Db } from "./db";

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: Db;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CH = u(900);
const A = { lead: u(1), pastor: u(2), admin: u(3), bursar: u(4), mediaHead: u(5), mediaMember: u(6), choirHead: u(7), choirMember: u(8), member: u(9), branchPastor: u(10), lekkiPerson: u(11), worker: u(12), childHead: u(13), teacher: u(14), security: u(15), familyHead: u(16), cHead: u(17) };
type Who = keyof typeof A;
const G = { media: u(700), choir: u(701), kids: u(702), kidsJuniors: u(703), family: u(704), security: u(705) };
const login = (id: string) => u(100 + Number(id.slice(-3)));
const q = <R = any>(who: Who | null, sql: string, args: unknown[] = []) => as(db, who ? login(A[who]) : null, (x) => x<R>(sql, args));
const fails = async (p: Promise<unknown>, msg?: RegExp) => { let e: Error | null = null; try { await p; } catch (x) { e = x as Error; } expect(e, "should fail").not.toBeNull(); if (msg) expect(e!.message).toMatch(msg); };
let n = 0;
const childId = u(800); const otherChild = u(801);

beforeAll(async () => {
  db = await freshDb("0020");
  await db.exec(migration("0021_round13.sql"));
  await db.exec(migration("0021_round13.sql"));
  await db.query("insert into churches (id, name, slug, profile) values ($1, 'Heirs', 'heirs', $2::jsonb)", [CH, JSON.stringify({ finance: { route: 2, pastorId: A.pastor, leadLimit: 100000 }, branches: [{ id: "b-lekki", name: "Lekki" }], equipment: { gateGroupId: G.security }, children: { ageGroups: [{ id: "j", name: "Juniors", from: 6, to: 8, unitId: G.kidsJuniors }] } })]);
  for (const [k, id] of Object.entries(A)) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [login(id), `${k}@x.com`]);
    await db.query("insert into people (id, church_id, first_name, last_name, gender, phone, user_id, branch_id, tracked) values ($1, $2, $3, 'Test', 'M', $4, $5, $6, true)", [id, CH, k, `0803${String(Number(id.slice(-3))).padStart(7, "0")}`, login(id), k === "lekkiPerson" ? "b-lekki" : null]);
  }
  const y = new Date().getFullYear();
  await db.query("insert into people (id, church_id, first_name, last_name, gender, phone, is_child, birthday) values ($1, $2, 'Tobi', 'Test', 'M', '', true, $3), ($4, $2, 'Ada', 'Other', 'F', '', true, $3)", [childId, CH, `${y - 7}-03-01`, otherChild]);
  const roles: [string, number, Who[], string, string?][] = [["lead", 800, ["lead"], "{}"], ["pastor", 801, ["pastor"], "{people.view}"], ["admin", 802, ["admin"], "{roles.manage,people.edit,people.view,groups.manage}"],
    ["financelead", 803, ["bursar"], "{finance.review,finance.approve}"], ["worker", 804, ["worker", "mediaMember", "choirMember"], "{followup.log}"], ["pastor", 805, ["branchPastor"], "{people.view}", "b-lekki"]];
  for (const [k, id, who, perms, branch] of roles) {
    await db.query("insert into roles (id, church_id, key, name, permissions) values ($1, $2, $3, $5, $4)", [u(id), CH, k, perms, `${k}${id}`]);
    for (const w of who) await db.query("insert into role_assignments (church_id, person_id, role_id, scope_type, scope_ref) values ($1, $2, $3, $4, $5)", [CH, A[w], u(id), branch ? "branch" : "church", branch ?? null]);
  }
  await db.query(`insert into groups (id, church_id, name, kind, parent_id, tags) values ($1, $7, 'Media', 'department', null, '{media}'), ($2, $7, 'Choir', 'department', null, '{}'), ($3, $7, 'Children', 'department', null, '{children}'),
    ($4, $7, 'Juniors', 'unit', $3, '{}'), ($5, $7, 'Family Life', 'department', null, '{family}'), ($6, $7, 'Security', 'department', null, '{}')`, [G.media, G.choir, G.kids, G.kidsJuniors, G.family, G.security, CH]);
  const gm: [string, Who, boolean][] = [[G.media, "mediaHead", true], [G.media, "mediaMember", false], [G.choir, "choirHead", true], [G.choir, "choirMember", false], [G.kids, "childHead", true], [G.kidsJuniors, "teacher", false], [G.family, "familyHead", true], [G.security, "security", false]];
  for (const [g, w, l] of gm) await db.query("insert into group_members (group_id, person_id, church_id, is_leader) values ($1, $2, $3, $4)", [g, A[w], CH, l]);
  await db.exec("alter table events disable trigger user");
  await db.query("insert into events (id, church_id, slug, status, created_by, data) values ('ev1', $1, 'rise', 'published', $2, $3::jsonb)",
    [CH, A.admin, JSON.stringify({ title: "Rise", start: "2099-01-01T09:00:00Z", end: "2099-01-02T09:00:00Z", coOrganisers: [], committee: { headId: A.cHead, members: [{ personId: A.cHead }], messages: [] } })]);
  await db.exec("alter table events enable trigger user");
  // A listed item in Media
  await db.query("insert into equipment (id, church_id, group_id, status, by_id, data) values ('eq1', $1, $2, 'approved', $3, $4::jsonb)", [CH, G.media, A.mediaHead, JSON.stringify({ id: "eq1", groupId: G.media, status: "approved", byId: A.mediaHead, name: "Mixer", condition: "Good", quantity: 1, cost: 300000, history: [] })]);
});

describe("security fix-up", () => {
  it("branch pastors see their branch only; church-wide pastors see everyone", async () => {
    const seen = (await q<{ id: string }>("branchPastor", "select id from people where church_id = $1", [CH])).map((r) => r.id);
    expect(seen).toContain(A.lekkiPerson);
    expect(seen).not.toContain(A.member);
    expect((await q("pastor", "select id from people where church_id = $1", [CH])).length).toBeGreaterThan(15);
  });
  it("children are seen by their family and Children's Church, not by every worker", async () => {
    const worker = (await q<{ id: string }>("worker", "select id from people where church_id = $1", [CH])).map((r) => r.id);
    expect(worker).toContain(A.member);
    expect(worker).not.toContain(childId);
    expect((await q<{ id: string }>("teacher", "select id from people where id = $1", [childId])).length).toBe(1);
    expect((await q<{ id: string }>("familyHead", "select id from people where id = $1", [childId])).length).toBe(1);
  });
  it("members can't change households they're not staff for", async () => {
    await db.query("insert into households (id, church_id, name) values ($1, $2, 'Someone family')", [u(600), CH]);
    const r = await q("member", "update households set name = 'x' where id = $1 returning id", [u(600)]);
    expect(r.length).toBe(0);
  });
});

describe("budgets", () => {
  const fund = async (who: Who, more: Record<string, unknown> = {}, stage = "department") => {
    const id = `f${++n}`;
    const d = { id, byId: A[who], at: "x", title: `B${id}`, purpose: "", category: "Equipment", groupId: G.media, lines: [{ id: "l", item: "Cable", qty: 2, unit: 10000 }], stage, history: [{ at: "x", byId: A[who], action: "Sent" }], payments: [], ...more } as any;
    await q(who, "insert into fund_requests (id, church_id, by_id, group_id, stage, data) values ($1, $2, $3, $4, $5, $6::jsonb)", [id, CH, A[who], d.groupId ?? null, d.stage, JSON.stringify(d)]);
    return id;
  };
  const row = async (id: string) => (await one<{ data: any }>(db, "select data from fund_requests where id = $1", [id])).data;
  const move = async (who: Who, id: string, patch: Record<string, unknown>) => {
    const cur = await row(id); const next = { ...cur, ...patch, history: [...cur.history, { at: "y", byId: A[who], action: "Moved" }] };
    const r = await q(who, "update fund_requests set data = $1::jsonb, stage = $2 where id = $3 returning id", [JSON.stringify(next), next.stage, id]);
    if (!r.length) throw new Error("not allowed (row-level security)");
  };
  it("the head edits a worker's budget while it's with them; the worker can't", async () => {
    const id = await fund("mediaMember");
    await fails(move("mediaMember", id, { lines: [{ id: "l", item: "Cable", qty: 9, unit: 10000 }] }));
    await move("mediaHead", id, { lines: [{ id: "l", item: "Cable", qty: 1, unit: 10000 }], priority: "urgent", urgentWhy: "Sunday" });
    expect((await row(id)).lines[0].qty).toBe(1);
  });
  it("only a head (or the committee, finance or a pastor) labels a budget", async () => {
    const id = await fund("mediaMember", { priority: "urgent" });
    expect((await row(id)).priority).toBeUndefined();
    await fails(move("mediaMember", id, { priority: "urgent" }));
  });
  it("the head combines workers' budgets into one department budget", async () => {
    const a1 = await fund("mediaMember"); const a2 = await fund("mediaMember");
    const pid = `p${++n}`;
    const d = { id: pid, byId: A.mediaHead, at: "x", title: "Combined", purpose: "", category: "Equipment", groupId: G.media, lines: [], childIds: [a1, a2], combinedBy: "head", stage: "finance", history: [], payments: [] };
    await q("mediaHead", "insert into fund_requests (id, church_id, by_id, group_id, stage, data) values ($1, $2, $3, $4, 'finance', $5::jsonb)", [pid, CH, A.mediaHead, G.media, JSON.stringify(d)]);
    await move("mediaHead", a1, { parentId: pid });
    expect((await one<{ t: number }>(db, "select fund_total($1, data)::int t from fund_requests where id = $2", [CH, pid])).t).toBe(20000 * 2);
    // A worker can't combine
    await fails(q("mediaMember", "insert into fund_requests (id, church_id, by_id, group_id, stage, data) values ('bad', $1, $2, $3, 'department', $4::jsonb)", [CH, A.mediaMember, G.media, JSON.stringify({ ...d, id: "bad", byId: A.mediaMember, stage: "department" })]));
  });
  it("the committee approves into the event budget, or sends a worker's budget back to the head", async () => {
    const id = await fund("mediaMember", { eventId: "ev1" });
    await move("mediaHead", id, { stage: "committee" });
    await fails(move("mediaHead", id, { committeeOk: true }));
    await move("cHead", id, { committeeOk: true });
    await move("cHead", id, { stage: "department", committeeOk: undefined });
    expect((await one<{ stage: string }>(db, "select stage from fund_requests where id = $1", [id])).stage).toBe("department");
  });
  it("above the limit the pastor in charge says yes, and only the Lead Pastor approves", async () => {
    const id = await fund("mediaHead", { lines: [{ id: "l", item: "Camera", qty: 1, unit: 500000 }] }, "finance");
    await move("bursar", id, { stage: "pastor" });
    await fails(move("pastor", id, { stage: "approved" }), /Lead Pastor approves too/);
    await move("pastor", id, { pastorOk: { byId: A.pastor, at: "z" } });
    await move("lead", id, { stage: "approved" });
  });
});

describe("equipment", () => {
  it("new items need a condition label and a quantity", async () => {
    const d = (x: object) => JSON.stringify({ id: "e2", groupId: G.media, status: "approved", byId: A.mediaHead, name: "Tripod", history: [], ...x });
    await fails(q("mediaHead", "insert into equipment (id, church_id, group_id, status, by_id, data) values ('e2', $1, $2, 'approved', $3, $4::jsonb)", [CH, G.media, A.mediaHead, d({ quantity: 1 })]), /condition/);
    await q("mediaHead", "insert into equipment (id, church_id, group_id, status, by_id, data) values ('e2', $1, $2, 'approved', $3, $4::jsonb)", [CH, G.media, A.mediaHead, d({ quantity: 2, condition: "New" })]);
  });
  it("a worker logs an issue; only the head accepts it", async () => {
    const d = { id: "is1", itemId: "eq1", groupId: G.media, byId: A.mediaMember, at: "x", condition: "Needs repair", description: "Crackles", status: "pending", history: [] };
    await q("mediaMember", "insert into equipment_issues (id, church_id, item_id, group_id, by_id, status, data) values ('is1', $1, 'eq1', $2, $3, 'pending', $4::jsonb)", [CH, G.media, A.mediaMember, JSON.stringify(d)]);
    await fails(q("mediaMember", "update equipment_issues set status = 'accepted', data = data || '{\"status\":\"accepted\"}' where id = 'is1' returning id"), /head/);
    await q("mediaHead", "update equipment_issues set status = 'accepted', data = data || '{\"status\":\"accepted\"}' where id = 'is1' returning id");
  });
  it("external loans: the owner's head endorses, the admin approves (with a gate pass), the gate team scans", async () => {
    const d = { id: "ln1", kind: "external", groupId: G.media, byId: A.member, at: "x", items: [{ itemId: "eq1", name: "Mixer", quantity: 1 }], purpose: "Wedding", from: "2099-01-01", to: "2099-01-02", borrower: { name: "Ada", phone: "08031234567" }, status: "asked", history: [] };
    await q("member", "insert into equipment_loans (id, church_id, group_id, by_id, status, kind, data) values ('ln1', $1, $2, $3, 'asked', 'external', $4::jsonb)", [CH, G.media, A.member, JSON.stringify(d)]);
    const set = (who: Who, status: string, extra = "{}") => q(who, `update equipment_loans set status = $1, data = data || jsonb_build_object('status', $1::text) || $2::jsonb where id = 'ln1' returning id`, [status, extra]);
    await fails(set("admin", "approved"));
    await set("mediaHead", "endorsed");
    await fails(set("mediaHead", "approved"));
    await set("admin", "approved");
    const tok = (await one<{ t: string }>(db, "select data->>'gateToken' t from equipment_loans where id = 'ln1'")).t;
    expect(tok.length).toBeGreaterThan(12);
    await fails(set("mediaHead", "out"), /ID/);
    await fails(q("member", "select gate_pass($1, $2)", [CH, tok]), /gate team/);
    const g = await q<{ g: any }>("security", "select gate_pass($1, $2, 'out') g", [CH, tok.slice(0, 10)]);
    expect(g[0].g.status).toBe("approved");
    expect((await one<{ n: number }>(db, "select jsonb_array_length(data->'scans')::int n from equipment_loans where id = 'ln1'")).n).toBe(1);
  });
  it("inside the church: worker asks, their head approves, the lending head approves", async () => {
    const d = { id: "ln2", kind: "internal", groupId: G.media, toGroupId: G.choir, byId: A.choirMember, at: "x", items: [{ itemId: "eq1", name: "Mixer", quantity: 1 }], purpose: "Rehearsal", from: "2099-02-01", to: "2099-02-02", status: "asked", history: [] };
    await q("choirMember", "insert into equipment_loans (id, church_id, group_id, to_group_id, by_id, status, kind, data) values ('ln2', $1, $2, $3, $4, 'asked', 'internal', $5::jsonb)", [CH, G.media, G.choir, A.choirMember, JSON.stringify(d)]);
    const set = (who: Who, status: string) => q(who, "update equipment_loans set status = $1, data = data || jsonb_build_object('status', $1::text) where id = 'ln2' returning id", [status]);
    await fails(set("mediaHead", "requested"));
    await set("choirHead", "requested");
    await set("mediaHead", "approved");
  });
});

describe("testimonies", () => {
  it("members share; only the admin or a pastor schedules; the person replies", async () => {
    const d = { id: "t1", personId: A.member, byId: A.member, at: "x", summary: "A new job", labels: ["Job"], details: "God did it", triggers: [], share: "myself", status: "new", history: [] };
    await q("member", "insert into testimonies (id, church_id, person_id, by_id, status, data) values ('t1', $1, $2, $2, 'new', $3::jsonb)", [CH, A.member, JSON.stringify(d)]);
    await fails(q("member", `update testimonies set status = 'scheduled', data = data || '{"status":"scheduled","slot":{"date":"2099-01-01"}}' where id = 't1' returning id`));
    expect((await q("worker", "select id from testimonies where id = 't1'")).length).toBe(0);
    await q("admin", `update testimonies set status = 'scheduled', data = data || '{"status":"scheduled","slot":{"kind":"service","date":"2099-01-01"}}' where id = 't1' returning id`);
    await q("member", `update testimonies set data = data || '{"reply":{"status":"confirmed"}}' where id = 't1' returning id`);
  });
  it("voice notes are up to 3 minutes", async () => {
    const d = { id: "t2", personId: A.member, byId: A.member, at: "x", summary: "Healing", labels: ["Healing"], voice: "c/testimony/x.webm", voiceSeconds: 400, triggers: [], share: "private", status: "new", history: [] };
    await fails(q("member", "insert into testimonies (id, church_id, person_id, by_id, status, data) values ('t2', $1, $2, $2, 'new', $3::jsonb)", [CH, A.member, JSON.stringify(d)]), /3 minutes/);
  });
  it("visitors share on the public form and become first-timers", async () => {
    const r = await q<{ r: any }>(null, "select testimony_public('heirs', $1::jsonb) r", [JSON.stringify({ firstName: "Visi", lastName: "Tor", gender: "F", phone: "08099990000", summary: "Healed", details: "I was healed at the service", labels: ["Healing"], share: "read_named" })]);
    expect(r[0].r.ok).toBe(true);
    expect((await one<{ n: number }>(db, "select count(*)::int n from testimonies t join people p on p.id = t.person_id where p.phone = '08099990000'")).n).toBe(1);
  });
});

describe("children and family", () => {
  it("a member adds a child; the parent sees the child's safety details, a worker doesn't, a teacher does", async () => {
    const r = await q<{ r: any }>("member", "select add_family_member($1, $2::jsonb) r", [CH, JSON.stringify({ kind: "child", firstName: "Kid", lastName: "Test", gender: "F", birthday: `${new Date().getFullYear() - 7}-01-01` })]);
    const kid = r[0].r.personId;
    await q("member", "insert into child_safety (id, church_id, data) values ($1, $2, $3::jsonb)", [kid, CH, JSON.stringify({ id: kid, allergies: "Peanuts", pickup: [] })]);
    expect((await q("member", "select id from child_safety where id = $1", [kid])).length).toBe(1);
    expect((await q("worker", "select id from child_safety where id = $1", [kid])).length).toBe(0);
    expect((await q("teacher", "select id from child_safety where id = $1", [kid])).length).toBe(1);
    expect((await q("childHead", "select id from child_safety where id = $1", [kid])).length).toBe(1);
    // Nobody can fake an emergency view
    await fails(q("member", `update child_safety set data = data || '{"views":[{"reason":"x"}]}' where id = $1 returning id`, [kid]), /Emergency/);
    // A pastor opens it in an emergency: logged on the record
    await q("pastor", "select child_emergency($1, $2, 'Fainted in class')", [CH, kid]);
    expect((await one<{ n: number }>(db, "select jsonb_array_length(data->'views')::int n from child_safety where id = $1", [kid])).n).toBe(1);
    await fails(q("worker", "select child_emergency($1, $2, 'x x x')", [CH, kid]));
  });
  it("adding a spouse who has an account waits for them to confirm", async () => {
    const r = await q<{ r: any }>("worker", "select add_family_member($1, $2::jsonb) r", [CH, JSON.stringify({ kind: "spouse", firstName: "Mem", lastName: "Ber", gender: "F", phone: `0803${String(9).padStart(7, "0")}` })]);
    expect(r[0].r.status).toBe("pending");
    const rel = await one<{ id: string }>(db, "select id from relationships where kind = 'spouse' and b_id = $1", [A.member]);
    await fails(q("worker", `update relationships set status = 'confirmed', data = data || '{"status":"confirmed"}' where id = $1 returning id`, [rel.id]), /other person/);
    await q("member", `update relationships set status = 'confirmed', data = data || '{"status":"confirmed"}' where id = $1 returning id`, [rel.id]);
  });
  it("custody notes: the lead pastor and the Children's Church head; sharing is the lead pastor's", async () => {
    await q("childHead", "insert into child_custody (id, church_id, by_id, data) values ($1, $2, $3, $4::jsonb)", [childId, CH, A.childHead, JSON.stringify({ id: childId, note: "Mother only", byId: A.childHead, sharedWith: [] })]);
    expect((await q("teacher", "select id from child_custody")).length).toBe(0);
    expect((await q("lead", "select id from child_custody")).length).toBe(1);
    await fails(q("childHead", `update child_custody set data = data || jsonb_build_object('sharedWith', jsonb_build_array($1::text)) where id = $2 returning id`, [A.familyHead, childId]), /lead pastor/);
    await q("lead", `update child_custody set data = data || jsonb_build_object('sharedWith', jsonb_build_array($1::text)) where id = $2 returning id`, [A.familyHead, childId]);
    expect((await q("familyHead", "select id from child_custody")).length).toBe(1);
  });
  it("a parent gives a 13-year-old their own login, not a 7-year-old", async () => {
    await fails(q("member", "select invite_my_child($1, $2)", [CH, (await one<{ id: string }>(db, "select id from people where first_name = 'Kid'")).id]), /13/);
  });
  it("the pastor's brief by email", async () => {
    const b = await one<{ b: any }>(db, "select email_brief($1, $2) b", [CH, A.lead]);
    expect(b.b).toHaveProperty("call");
    await db.query("update people set email = 'lead@heirs.org' where id = $1", [A.lead]);
    const who = await one<{ r: any }>(db, "select email_recipients($1) r", [CH]);
    expect(JSON.stringify(who.r)).toMatch(/brief/);
  });
});

describe("rows", () => {
  it("every new table exists", async () => {
    for (const t of ["budget_tasks", "equipment_issues", "stock_takes", "equipment_loans", "testimonies", "relationships", "child_safety", "child_custody", "child_checkins"])
      expect((await rows(db, "select 1 from information_schema.tables where table_name = $1", [t])).length).toBe(1);
  });
});
