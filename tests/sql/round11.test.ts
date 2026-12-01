import { beforeAll, describe, expect, it } from "vitest";
import { as, freshDb, migration, one, rows, type Db } from "./db";

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: Db;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CH = u(900);
const A = { lead: u(1), creator: u(2), head: u(3), member: u(4), media: u(5), co: u(6), other: u(7) };
const login = (id: string) => id.replace(/(\d{3})$/, (x) => String(Number(x) + 100).padStart(3, "0"));
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const at = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
const challenge = (who: string, id: string, more: Record<string, unknown> = {}, ev = "ev1") => as(db, login(who), (q) => q(
  "insert into event_challenges (id, church_id, event_id, by_id, status, data) values ($1, $2, $3, $4, 'open', $5::jsonb)",
  [id, CH, ev, who, JSON.stringify({ name: `Challenge ${id}`, start: day(-7), end: day(7), ...more })]));
const board = async (who: string, id: string) => (await as(db, login(who), (q) => q<{ b: any }>("select event_leaderboard($1, $2) b", [CH, id])))[0].b;
let n = 0;
const reg = (by: string | null, days: number, more: Record<string, unknown> = {}) => db.query("insert into registrations (id, church_id, event_id, data) values ($1, $2, 'ev1', $3::jsonb)",
  [`r${++n}`, CH, JSON.stringify({ id: `r${n}`, eventId: "ev1", name: `Guest ${n}`, phone: "+2348030000000", email: "secret@x.com", ticket: `RI-${n}`, status: "confirmed", checkins: [], at: at(days), inviteAsked: true, ...(by ? { invitedById: by, invitedByName: "x", invitedVia: "link" } : {}), ...more })]);

beforeAll(async () => {
  db = await freshDb("0018");
  await db.exec(migration("0019_round11.sql"));
  await db.exec(migration("0019_round11.sql"));
  await db.query("insert into churches (id, name, slug) values ($1, 'Heirs', 'heirs'), ($2, 'Other', 'other')", [CH, u(901)]);
  for (const [k, id] of Object.entries(A)) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [login(id), `${k}@x.com`]);
    await db.query("insert into people (id, church_id, first_name, last_name, gender, phone, user_id) values ($1, $2, $3, 'Test', 'M', $4, $5)", [id, k === "other" ? u(901) : CH, k, `0803000000${n++}`, login(id)]);
  }
  n = 0;
  await db.query("insert into roles (id, church_id, key, name, permissions) values ($1, $2, 'lead', 'Lead', '{}')", [u(800), CH]);
  await db.query("insert into role_assignments (church_id, person_id, role_id, scope_type) values ($1, $2, $3, 'church')", [CH, A.lead, u(800)]);
  await db.query("insert into groups (id, church_id, name, kind, tags) values ($1, $2, 'Media', 'department', '{media}'), ($3, $2, 'Choir', 'department', '{}')", [u(700), CH, u(701)]);
  await db.query("insert into group_members (group_id, person_id, church_id, is_leader) values ($1, $2, $5, true), ($3, $4, $5, true)", [u(700), A.media, u(701), A.co, CH]);
  await db.exec("alter table events disable trigger user");
  const ev = (more: object) => JSON.stringify({ title: "Rise", start: at(20), end: at(22), days: [day(20)], coOrganisers: [{ groupId: u(701), status: "approved" }], committee: { headId: A.head, members: [], messages: [] }, ...more });
  await db.query("insert into events (id, church_id, slug, status, created_by, data) values ('ev1', $1, 'rise', 'published', $2, $3::jsonb), ('ev2', $1, 'next', 'draft', $2, $4::jsonb)", [CH, A.creator, ev({}), ev({ committee: undefined, coOrganisers: [] })]);
  await db.exec("alter table events enable trigger user");
});

describe("who may run challenges", () => {
  it("the pastor, creator, committee head, media head and approved co-organisers, many on one event", async () => {
    for (const k of ["lead", "creator", "head", "media", "co"] as const) await challenge(A[k], `by-${k}`);
    expect((await rows(db, "select 1 from event_challenges where event_id = 'ev1'")).length).toBe(5);
  });
  it("not an ordinary member or another church, whoever they say they are", async () => {
    await expect(challenge(A.member, "no1")).rejects.toThrow(/row-level security/);
    await expect(as(db, login(A.member), (q) => q("insert into event_challenges (id, church_id, event_id, by_id, data) values ('no2', $1, 'ev1', $2, $3::jsonb)", [CH, A.lead, JSON.stringify({ name: "Forged", start: day(0), end: day(1) })]))).rejects.toThrow(/row-level security/);
    await expect(challenge(A.other, "no3")).rejects.toThrow(/row-level security/);
    await as(db, login(A.member), (q) => q("update event_challenges set data = data || '{\"includeDirect\":true}' where id = 'by-lead'"));
    await as(db, login(A.member), (q) => q("delete from event_challenges where id = 'by-lead'"));
    expect((await one<{ d: any }>(db, "select data d from event_challenges where id = 'by-lead'")).d.includeDirect).toBeUndefined();
    await expect(challenge(A.head, "no4", {}, "ev2")).rejects.toThrow(/row-level security/);
  });
  it("needs a name and dates that make sense, and stays on its event", async () => {
    await expect(challenge(A.lead, "bad", { name: " " })).rejects.toThrow(/name/);
    await expect(challenge(A.lead, "bad", { start: day(3), end: day(1) })).rejects.toThrow(/before it starts/);
    await as(db, login(A.lead), (q) => q("update event_challenges set event_id = 'ev2', by_id = $1 where id = 'by-head'", [A.lead]));
    const k = await one<{ event_id: string; by_id: string; data: any }>(db, "select * from event_challenges where id = 'by-head'");
    expect(k.event_id).toBe("ev1"); expect(k.by_id).toBe(A.head); expect(k.data.eventId).toBe("ev1");
  });
  it("is read by the whole church once the event is public", async () => {
    await challenge(A.creator, "draft1", {}, "ev2");
    expect((await as(db, login(A.member), (q) => q("select id from event_challenges"))).length).toBe(5);
    expect((await as(db, login(A.other), (q) => q("select id from event_challenges"))).length).toBe(0);
    expect((await as(db, login(A.creator), (q) => q("select id from event_challenges"))).length).toBe(6);
  });
});

describe("the board", () => {
  beforeAll(async () => {
    await reg(A.member, -3); await reg(A.member, -2); await reg(A.member, -1, { checkins: [day(0)] });
    await reg(A.co, -4); await reg(A.co, -3);
    await reg(A.media, -2); await reg(A.media, -1);
    await reg(A.co, -30); // before the week's challenge
    await reg(A.head, -1, { status: "pending" }); await reg(A.head, -1, { status: "waitlist" });
    await reg(null, -1); await reg(null, -1, { inviteAsked: false }); await reg(null, -1, { invitedByName: "Sister Bisi" });
    await reg(null, -1, { invitedByName: "x", inviteAsk: { status: "waiting" } }); await reg(null, -1, { inviteAsk: { status: "no" } }); await reg(null, -1, { walkIn: true });
  });
  it("counts confirmed registrations in its dates; ties share a rank, earliest first; no contact details", async () => {
    const b = await board(A.member, "by-lead");
    expect(b.rows.map((r: any) => [r.name, r.registered, r.rank, r.me, r.dept ?? ""])).toEqual([["member Test", 3, 1, true, ""], ["co Test", 2, 2, false, "Choir"], ["media Test", 2, 2, false, "Media"]]);
    expect(JSON.stringify(b)).not.toMatch(/secret@|\+234|phone|email/);
    expect(b.total).toBe(13);
  });
  it("shows direct totals by kind to everyone, and adds them to the board only when the challenge says so", async () => {
    const b = await board(A.member, "by-lead");
    expect(b.direct.kinds).toEqual({ before: 1, blank: 1, unmatched: 1, no: 1, waiting: 1, walkin: 1 });
    expect(b.rows.some((r: any) => r.direct)).toBe(false);
    await as(db, login(A.head), (q) => q("update event_challenges set data = data || '{\"includeDirect\":true}' where id = 'by-lead'"));
    const on = await board(A.member, "by-lead");
    expect(on.rows[0]).toMatchObject({ name: "Direct invite", direct: true, registered: 6, rank: 1 });
    expect(on.rows[1]).toMatchObject({ name: "member Test", rank: 2 });
  });
  it("counts one registration in every challenge whose dates it falls in, and earlier ones when asked", async () => {
    await challenge(A.lead, "grand", { start: day(-5), end: day(10), includeEarlier: true });
    await challenge(A.lead, "short", { start: day(-1), end: day(1) });
    expect((await board(A.lead, "grand")).rows.find((r: any) => r.name === "co Test").registered).toBe(3);
    expect((await board(A.lead, "by-media")).rows.find((r: any) => r.name === "co Test").registered).toBe(2);
    expect((await board(A.lead, "short")).rows.map((r: any) => [r.name, r.registered]).sort()).toEqual([["media Test", 1], ["member Test", 1]]);
  });
  it("waits for the event to start before ranking check-ins", async () => {
    let b = await board(A.member, "by-media");
    expect(b.started).toBe(false); expect(b.rows.every((r: any) => r.checkedIn === 0 && r.inRank === undefined)).toBe(true);
    await db.exec("alter table events disable trigger user");
    await db.query("update events set data = data || $1::jsonb where id = 'ev1'", [JSON.stringify({ start: at(-1) })]);
    await db.exec("alter table events enable trigger user");
    b = await board(A.member, "by-media");
    expect(b.started).toBe(true); expect(b.rows.find((r: any) => r.name === "member Test")).toMatchObject({ checkedIn: 1, inRank: 1 });
  });
  it("is for the church only, and a draft event's challenge for its team only", async () => {
    await expect(board(A.other, "by-lead")).rejects.toThrow(/Sign in to your church/);
    await expect(board(A.member, "draft1")).rejects.toThrow(/isn't open yet/);
    await expect(as(db, login(A.member), (q) => q("select * from challenge_rows($1, 'by-lead')", [CH]))).rejects.toThrow(/permission/);
  });
  it("gives each member a Home card per open challenge", async () => {
    await as(db, login(A.lead), (q) => q("update event_challenges set status = 'closed' where id = 'short'"));
    const cards = (await as(db, login(A.member), (q) => q<{ c: any }>("select my_challenges($1) c", [CH])))[0].c;
    expect(cards.map((x: any) => x.id)).not.toContain("short"); expect(cards.map((x: any) => x.id)).not.toContain("draft1");
    expect(cards.find((x: any) => x.id === "by-media")).toMatchObject({ registered: 3, rank: 1, event: "Rise" });
  });
});
