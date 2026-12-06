import { beforeAll, describe, expect, it } from "vitest";
import { as, freshDb, migration, one, type Db } from "./db";

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: Db;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CH = u(900);
const A = { lead: u(1), admin: u(2), fuHead: u(3), fuMember: u(4), usher: u(5), media: u(6), bursar: u(7), member: u(8), worker: u(9), parent: u(10), spouse: u(11) };
type Who = keyof typeof A;
const G = { followup: u(700), ushering: u(701), media: u(702) };
const login = (id: string) => u(100 + Number(id.slice(-3)));
const q = <R = any>(who: Who | null, sql: string, args: unknown[] = []) => as(db, who ? login(A[who]) : null, (x) => x<R>(sql, args));
const fails = async (p: Promise<unknown>, msg?: RegExp) => { let e: Error | null = null; try { await p; } catch (x) { e = x as Error; } expect(e, "should fail").not.toBeNull(); if (msg) expect(e!.message).toMatch(msg); };
const kid = u(800);
const call = (id: string, by: string, extra: Record<string, unknown> = {}) => JSON.stringify({ id, family: "decision", title: "Give your life to Christ", status: "open", byId: by, calls: [{ key: "salvation", label: "Salvation", on: true }], questions: [], ...extra });
const resp = (id: string, person: string, by: string, extra: Record<string, unknown> = {}) => JSON.stringify({ id, callId: "c1", family: "decision", personId: person, byId: by, at: new Date().toISOString(), choices: ["salvation"], answers: {}, via: "usher", stage: "new", outcomes: [], done: [], consent: true, ...extra });

beforeAll(async () => {
  db = await freshDb("0022");
  await db.exec(migration("0023_round15.sql"));
  await db.exec(migration("0023_round15.sql"));
  await db.exec("grant select, insert on storage.objects to anon, authenticated");
  await db.query("insert into churches (id, name, slug, profile) values ($1, 'Heirs', 'heirs', '{}'::jsonb)", [CH]);
  for (const [k, id] of Object.entries(A)) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [login(id), `${k}@x.com`]);
    await db.query("insert into people (id, church_id, first_name, last_name, gender, phone, user_id, tracked) values ($1, $2, $3, 'Test', 'M', $4, $5, true)", [id, CH, k, `0803${String(Number(id.slice(-3))).padStart(7, "0")}`, login(id)]);
  }
  await db.query("insert into people (id, church_id, first_name, last_name, gender, phone, is_child) values ($1, $2, 'Tobi', 'Test', 'M', '', true)", [kid, CH]);
  const roles: [string, number, Who[], string][] = [["lead", 800, ["lead"], "{}"], ["admin", 802, ["admin"], "{people.edit,people.view}"], ["followup", 803, ["fuHead"], "{followup.assign,followup.log}"],
    ["financelead", 804, ["bursar"], "{finance.review}"], ["worker", 805, ["worker", "fuMember", "usher", "media"], "{followup.log}"]];
  for (const [k, id, who, perms] of roles) {
    await db.query("insert into roles (id, church_id, key, name, permissions) values ($1, $2, $3, $5, $4)", [u(id), CH, k, perms, `${k}${id}`]);
    for (const w of who) await db.query("insert into role_assignments (church_id, person_id, role_id, scope_type) values ($1, $2, $3, 'church')", [CH, A[w], u(id)]);
  }
  await db.query("insert into groups (id, church_id, name, kind, tags) values ($1, $4, 'Follow-up', 'department', '{followup}'), ($2, $4, 'Ushering', 'department', '{ushering}'), ($3, $4, 'Media', 'department', '{media}')", [G.followup, G.ushering, G.media, CH]);
  for (const [g, w] of [[G.followup, "fuMember"], [G.ushering, "usher"], [G.media, "media"]] as const) await db.query("insert into group_members (group_id, person_id, church_id) values ($1, $2, $3)", [g, A[w], CH]);
  await db.query("insert into relationships (id, church_id, a_id, b_id, kind, status, by_id, data) values ('rel1', $1, $2, $3, 'parent', 'confirmed', $2, $4::jsonb)", [CH, A.parent, kid, JSON.stringify({ id: "rel1", a: A.parent, b: kid, kind: "parent", status: "confirmed", byId: A.parent })]);
});

describe("altar calls", () => {
  it("Media starts a call; a worker who isn't Media or an usher can't", async () => {
    await q("media", "insert into altar_calls (id, church_id, by_id, status, data) values ('c1', $1, $2, 'open', $3::jsonb)", [CH, A.media, call("c1", A.media)]);
    await fails(q("worker", "insert into altar_calls (id, church_id, by_id, status, data) values ('c2', $1, $2, 'open', $3::jsonb)", [CH, A.worker, call("c2", A.worker)]));
    expect((await q("member", "select id from altar_calls")).length).toBe(1);
  });
  it("ushers capture; a plain member can't; consent is required", async () => {
    await q("usher", "insert into altar_responses (id, church_id, call_id, person_id, family, by_id, stage, data) values ('r1', $1, 'c1', $2, 'decision', $3, 'new', $4::jsonb)", [CH, A.member, A.usher, resp("r1", A.member, A.usher)]);
    await fails(q("worker", "insert into altar_responses (id, church_id, call_id, person_id, family, by_id, stage, data) values ('r2', $1, 'c1', $2, 'decision', $3, 'new', $4::jsonb)", [CH, A.member, A.worker, resp("r2", A.member, A.worker)]));
    await fails(q("usher", "insert into altar_responses (id, church_id, call_id, person_id, family, by_id, stage, data) values ('r3', $1, 'c1', $2, 'decision', $3, 'new', $4::jsonb)", [CH, A.member, A.usher, resp("r3", A.member, A.usher, { consent: false })]), /agree/);
  });
  it("the follow-up head sees and assigns; the follower logs outcomes but can't reassign", async () => {
    expect((await q("fuHead", "select id from altar_responses")).length).toBe(1);
    expect((await q("fuMember", "select id from altar_responses")).length).toBe(0);
    const d = JSON.parse(resp("r1", A.member, A.usher, { assigneeId: A.fuMember, route: "followup" }));
    await q("fuHead", "update altar_responses set assignee_id = $2, data = $3::jsonb where id = 'r1' and church_id = $1", [CH, A.fuMember, JSON.stringify(d)]);
    expect((await q("fuMember", "select id from altar_responses")).length).toBe(1);
    const done = { ...d, stage: "contacted", outcomes: [{ at: new Date().toISOString(), byId: A.fuMember, outcome: "reached" }] };
    await q("fuMember", "update altar_responses set stage = 'contacted', data = $2::jsonb where id = 'r1' and church_id = $1", [CH, JSON.stringify(done)]);
    await fails(q("fuMember", "update altar_responses set assignee_id = $2, data = $3::jsonb where id = 'r1' and church_id = $1", [CH, A.worker, JSON.stringify({ ...done, assigneeId: A.worker })]), /assigns/);
    await fails(q("fuMember", "update altar_responses set data = $2::jsonb where id = 'r1' and church_id = $1", [CH, JSON.stringify({ ...done, outcomes: [] })]), /shortened/);
    // A follower can pass someone to a pastor
    await q("fuMember", "update altar_responses set data = $2::jsonb where id = 'r1' and church_id = $1", [CH, JSON.stringify({ ...done, route: "pastor", needsPastor: true })]);
  });
  it("ministry responses are for pastors and whoever has them, not the admin", async () => {
    await q("usher", "insert into altar_responses (id, church_id, call_id, person_id, family, by_id, stage, data) values ('rm', $1, 'c1', $2, 'ministry', $3, 'new', $4::jsonb)", [CH, A.worker, A.usher, resp("rm", A.worker, A.usher, { family: "ministry", details: "Private" })]);
    expect((await q("admin", "select id from altar_responses where id = 'rm'")).length).toBe(0);
    expect((await q("lead", "select id from altar_responses where id = 'rm'")).length).toBe(1);
  });
  it("the public form adds first-timers and needs an open call", async () => {
    const r = await q<{ r: any }>(null, "select altar_respond_public('heirs', 'c1', $1::jsonb) r", [JSON.stringify({ firstName: "New", lastName: "Believer", gender: "F", phone: "08099990001", choices: ["salvation"], consent: true, via: "screen" })]);
    expect(r[0].r).toMatchObject({ ok: true, new: true });
    expect((await one<{ n: number }>(db, "select count(*)::int n from altar_responses r join people p on p.id = r.person_id where p.phone = '08099990001' and r.data->>'via' = 'screen'")).n).toBe(1);
    await fails(q(null, "select altar_respond_public('heirs', 'c1', $1::jsonb)", [JSON.stringify({ firstName: "X", lastName: "Y", gender: "F", phone: "08099990002", choices: ["salvation"] })]), /agree/);
    const info = await q<{ r: any }>(null, "select altar_call_public('heirs', 'c1') r");
    expect(info[0].r).toMatchObject({ found: true, open: true, call: { title: "Give your life to Christ" } });
    await db.query("update altar_calls set status = 'closed', data = data || '{\"status\":\"closed\"}' where id = 'c1'");
    await fails(q(null, "select altar_respond_public('heirs', 'c1', $1::jsonb)", [JSON.stringify({ firstName: "X", lastName: "Y", gender: "F", phone: "08099990003", choices: ["salvation"], consent: true })]), /closed/);
    // The standing link is always open
    const al = await q<{ r: any }>(null, "select altar_respond_public('heirs', 'always', $1::jsonb) r", [JSON.stringify({ firstName: "Any", lastName: "Time", gender: "M", phone: "08099990004", choices: ["salvation"], consent: true })]);
    expect(al[0].r.ok).toBe(true);
  });
  it("Finance records pledges; the person sees their own; only a pastor releases", async () => {
    const p = { id: "pl1", personId: A.member, kind: "money", purpose: "Building", amount: 50000, plan: "once", payments: [], status: "open", at: new Date().toISOString(), byId: A.bursar };
    await q("bursar", "insert into pledges (id, church_id, person_id, status, data) values ('pl1', $1, $2, 'open', $3::jsonb)", [CH, A.member, JSON.stringify(p)]);
    await fails(q("admin", "insert into pledges (id, church_id, person_id, status, data) values ('pl2', $1, $2, 'open', $3::jsonb)", [CH, A.member, JSON.stringify({ ...p, id: "pl2" })]));
    expect((await q("member", "select id from pledges")).length).toBe(1);
    expect((await q("worker", "select id from pledges")).length).toBe(0);
    await fails(q("bursar", "update pledges set status = 'released', data = $2::jsonb where id = 'pl1' and church_id = $1", [CH, JSON.stringify({ ...p, status: "released" })]), /pastor/);
    await q("lead", "update pledges set status = 'released', data = $2::jsonb where id = 'pl1' and church_id = $1", [CH, JSON.stringify({ ...p, status: "released" })]);
  });
});

describe("celebration cards", () => {
  const tok = "t".repeat(24);
  it("a parent adds their child's photo and choices; another member can't see them", async () => {
    await q("parent", "insert into card_photos (id, church_id, person_key, by_id, data) values ('ph1', $1, $2, $3, $4::jsonb)", [CH, kid, A.parent, JSON.stringify({ id: "ph1", key: kid, occasion: "child_birthday", year: 2026, url: "x", byId: A.parent, at: "now", via: "self" })]);
    await q("parent", "insert into card_prefs (id, church_id, data) values ($1, $2, $3::jsonb)", [kid, CH, JSON.stringify({ id: kid, publicOk: true, byId: A.parent, at: "now" })]);
    expect((await q("member", "select id from card_photos")).length).toBe(0);
    expect((await q("media", "select id from card_photos")).length).toBe(1);
    // Media can't say yes to public posting for someone
    await fails(q("media", "insert into card_prefs (id, church_id, data) values ($1, $2, $3::jsonb)", [A.worker, CH, JSON.stringify({ id: A.worker, publicOk: true, byId: A.media, at: "now" })]), /parent/);
    await q("media", "insert into card_prefs (id, church_id, data) values ($1, $2, $3::jsonb)", [A.worker, CH, JSON.stringify({ id: A.worker, off: true, byId: A.media, at: "now" })]);
  });
  it("Media reviews cards; members can't", async () => {
    await q("media", "insert into celebration_cards (id, church_id, person_key, status, data) values ('k1', $1, $2, 'held', $3::jsonb)", [CH, A.member, JSON.stringify({ id: "k1", key: A.member, status: "held" })]);
    await fails(q("member", "update celebration_cards set status = 'approved', data = '{\"status\":\"approved\"}' where id = 'k1'").then((r) => { if (!r.length) throw new Error("no rows"); }));
    expect((await q("member", "select id from celebration_cards")).length).toBe(1);
  });
  it("a photo request link works without a login, once", async () => {
    const date = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    await q("admin", "insert into card_requests (id, church_id, person_key, token, status, data) values ('rq1', $1, $2, $3, 'open', $4::jsonb)", [CH, A.member, tok, JSON.stringify({ id: "rq1", token: tok, key: A.member, occasion: "birthday", date, year: 2026, askedIds: [A.member], status: "open" })]);
    await fails(q("admin", "insert into card_requests (id, church_id, person_key, token, status, data) values ('rq2', $1, $2, 'short', 'open', $3::jsonb)", [CH, A.member, JSON.stringify({ id: "rq2", token: "short", key: A.member, status: "open" })]), /guess/);
    const info = await q<{ r: any }>(null, "select card_request_public($1) r", [tok]);
    expect(info[0].r).toMatchObject({ found: true, names: "member", open: true });
    await q(null, "insert into storage.objects (bucket_id, name) values ('media', $1)", [`${CH}/cardreq/${tok}/a.jpg`]);
    await fails(q(null, "insert into storage.objects (bucket_id, name) values ('media', $1)", [`${CH}/cardreq/${"x".repeat(24)}/a.jpg`]));
    await fails(q(null, "select card_photo_public($1, 'https://evil.example/a.jpg')", [tok]), /Upload/);
    await q(null, "select card_photo_public($1, $2)", [tok, `https://x.supabase.co/storage/v1/object/public/media/${CH}/cardreq/${tok}/a.jpg`]);
    expect((await one<{ n: number }>(db, "select count(*)::int n from card_photos where person_key = $1 and data->>'via' = 'link'", [A.member])).n).toBe(1);
    await fails(q(null, "select card_photo_public($1, $2)", [tok, `https://x/${CH}/cardreq/${tok}/b.jpg`]), /expired/);
  });
});
