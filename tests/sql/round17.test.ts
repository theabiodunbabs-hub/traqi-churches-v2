import { beforeAll, describe, expect, it } from "vitest";
import { as, freshDb, migration, one, rows, type Db } from "./db";

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: Db;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CH = u(900);
const A = { lead: u(1), fuHead: u(2), fuMember: u(3), member: u(4), pray: u(5) };
const login = (id: string) => u(100 + Number(id.slice(-3)));
const day = (n: number) => new Date(Date.now() + 36e5 + n * 864e5).toISOString().slice(0, 10);
const at = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
const pub = <R = any>(sql: string, args: unknown[] = []) => as(db, null, (q) => q<R>(sql, args));
const fails = async (p: Promise<unknown>, msg?: RegExp) => { let e: Error | null = null; try { await p; } catch (x) { e = x as Error; } expect(e, "should fail").not.toBeNull(); if (msg) expect(e!.message).toMatch(msg); };
let k = 0;
const entry = (more: Record<string, unknown> = {}) => JSON.stringify({ id: `e${++k}`, openTo: ["coming"], firstName: "Tunde", lastName: `Bello${k}`, phone: `0812${String(k).padStart(7, "0")}`, consent: true, ...more });
const capture = async (tok: string, e: string) => (await pub<{ r: any }>("select outreach_capture($1, $2::jsonb) r", [tok, e]))[0].r;
const join = async (code: string, who: object = { firstName: "Grace", lastName: "Adeyemi", phone: "08099990000" }, user: string | null = null) =>
  (await as(db, user, (q) => q<{ r: any }>("select outreach_join('heirs', 'charisma26', null, $1, $2::jsonb) r", [code, JSON.stringify(who)])))[0].r;
let tok = "";

beforeAll(async () => {
  db = await freshDb("0024");
  await db.exec(migration("0025_round17.sql"));
  await db.exec(migration("0025_round17.sql"));
  await db.query("insert into churches (id, name, slug, country) values ($1, 'Heirs', 'heirs', 'Nigeria')", [CH]);
  for (const [key, id] of Object.entries(A)) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [login(id), `${key}@x.com`]);
    await db.query("insert into people (id, church_id, first_name, last_name, gender, phone, user_id, tracked) values ($1, $2, $3, 'Test', 'F', $4, $5, true)", [id, CH, key, `0803${String(Number(id.slice(-3))).padStart(7, "0")}`, login(id)]);
  }
  await db.query("insert into groups (id, church_id, name, kind, tags) values ($1, $3, 'Follow-up', 'department', '{followup}'), ($2, $3, 'Prayer Band', 'department', '{}')", [u(700), u(701), CH]);
  await db.query("insert into group_members (group_id, person_id, church_id, is_leader) values ($1, $2, $5, true), ($1, $3, $5, false), ($4, $6, $5, false)", [u(700), A.fuHead, A.fuMember, u(701), CH, A.pray]);
  await db.exec("alter table events disable trigger user");
  await db.query("insert into events (id, church_id, slug, status, created_by, data) values ('ev1', $1, 'charisma26', 'published', $2, $3::jsonb)",
    [CH, A.lead, JSON.stringify({ title: "Charisma Conference 2026", start: at(10), end: at(11), days: [day(10)], venue: "Main auditorium" })]);
  await db.exec("alter table events enable trigger user");
  await db.query("insert into outreaches (id, church_id, data, by_id) values ('or1', $1, $2::jsonb, $3)", [CH, JSON.stringify({ id: "or1", name: "Charisma outreach, Ikeja", date: day(0), eventId: "ev1", code: "4821", areas: ["Ikeja", "Ogba"], createdById: A.lead, at: at(0) }), A.lead]);
  await db.query("insert into outreaches (id, church_id, data, by_id) values ('or-old', $1, $2::jsonb, $3)", [CH, JSON.stringify({ id: "or-old", name: "Old outreach", date: day(-30), slug: "old", code: "1111", createdById: A.lead, at: at(-30) }), A.lead]);
});

describe("the outreach link", () => {
  it("asks for the code, refuses a wrong one, opens with the right one", async () => {
    const first = (await pub<{ r: any }>("select outreach_open('heirs', 'charisma26', null, null) r"))[0].r;
    expect(first.needsCode).toBe(true);
    expect(first.outreach).toBeUndefined();
    await fails(pub("select outreach_open('heirs', 'charisma26', null, '0000')"), /code isn't right/);
    const ok = (await pub<{ r: any }>("select outreach_open('heirs', 'charisma26', null, '4821') r"))[0].r;
    expect(ok.outreach.name).toBe("Charisma outreach, Ikeja");
    expect(ok.event.title).toBe("Charisma Conference 2026");
    expect(ok.outreach.code).toBeUndefined();
  });
  it("is closed long after the outreach, and when paused", async () => {
    await fails(pub("select outreach_open('heirs', null, 'old', '1111')"), /closed/);
    await db.query("update outreaches set data = data || '{\"paused\":true}' where id = 'or1'");
    await fails(pub("select outreach_open('heirs', 'charisma26', null, '4821')"), /closed/);
    await db.query("update outreaches set data = data - 'paused' where id = 'or1'");
  });
  it("a volunteer joins with a name and phone; the public can't read the volunteers", async () => {
    const j = await join("4821");
    expect(j.token.length).toBeGreaterThan(40);
    expect(j.member).toBe(false);
    tok = j.token;
    await fails(join("9999"), /code/);
    expect((await pub("select * from outreach_volunteers")).length).toBe(0);
    expect((await as(db, login(A.member), (q) => q("select * from outreach_volunteers"))).length).toBe(0);
    expect((await as(db, login(A.fuHead), (q) => q("select * from outreach_volunteers"))).length).toBe(1);
  });
});

describe("recording someone met", () => {
  it("Coming registers them for the event with a ticket, tagged to the outreach; only the registrar follows up", async () => {
    const r = await capture(tok, entry({ email: "Tunde@Mail.com", whatsapp: "08120000999", help: { transport: "Ikeja" }, children: 2 }));
    expect(r.kind).toBe("saved");
    expect(r.ticket).toMatch(/-/);
    const reg = await one<{ data: any }>(db, "select data from registrations where data->>'ticket' = $1", [r.ticket]);
    expect(reg.data).toMatchObject({ source: "outreach", outreachId: "or1", email: "tunde@mail.com", status: "confirmed", recordedByName: "Grace Adeyemi", phone: "+2348120000999", altPhone: "+2348120000001" });
    const c = await one<{ data: any; assignee_id: string | null }>(db, "select data, assignee_id from outreach_contacts where id = 'e1'");
    expect(c.data).toMatchObject({ followUp: "registrar", children: 2, help: { transport: "Ikeja" }, by: { name: "Grace Adeyemi" }, registrationId: reg.data.id });
    expect(c.assignee_id).toBeNull();
  });
  it("sending the same entry twice (a lost signal) saves once", async () => {
    const again = await capture(tok, JSON.stringify({ id: "e1", openTo: ["coming"], firstName: "Tunde", lastName: "Bello1", phone: "08120000001", consent: true }));
    expect(again.again).toBe(true);
    expect((await rows(db, "select 1 from outreach_contacts where id = 'e1'")).length).toBe(1);
    expect((await rows(db, "select 1 from registrations where data->>'outreachId' = 'or1'")).length).toBe(1);
  });
  it("the same phone met again joins the first record; no second registration", async () => {
    const r = await capture(tok, JSON.stringify({ id: "e1b", openTo: ["church"], firstName: "Tunde", lastName: "Bello", phone: "+234 812 000 0001", consent: true }));
    expect(r.again).toBe(true);
    const c = await one<{ data: any }>(db, "select data from outreach_contacts where id = 'e1'");
    expect(c.data.openTo.sort()).toEqual(["church", "coming"]);
    expect((await rows(db, "select 1 from registrations where data->>'outreachId' = 'or1'")).length).toBe(1);
  });
  it("someone already registered keeps their ticket", async () => {
    await db.query("insert into registrations (id, church_id, event_id, data) values ('direct1', $1, 'ev1', $2::jsonb)", [CH, JSON.stringify({ id: "direct1", eventId: "ev1", name: "Ada Obi", phone: "+2348123456789", ticket: "CH26-00099", status: "confirmed", checkins: [], at: at(-2), inviteAsked: true })]);
    const r = await capture(tok, entry({ phone: "08123456789" }));
    expect(r).toMatchObject({ already: true, ticket: "CH26-00099" });
    expect((await rows(db, "select 1 from registrations where data->>'phone' = '+2348123456789'")).length).toBe(1);
  });
  it("church and salvation go to the follow-up team; prayer only to the prayer department", async () => {
    await capture(tok, entry({ openTo: ["church", "salvation"] }));
    const c1 = await one<{ assignee_id: string }>(db, "select assignee_id from outreach_contacts where id = $1", [`e${k}`]);
    expect([A.fuHead, A.fuMember]).toContain(c1.assignee_id);
    await capture(tok, entry({ openTo: ["prayer"], prayerPoint: "For my mother" }));
    const c2 = await one<{ assignee_id: string }>(db, "select assignee_id from outreach_contacts where id = $1", [`e${k}`]);
    expect(c2.assignee_id).toBe(A.pray);
  });
  it("Not interested only counts; Maybe makes no registration; consent and names are required", async () => {
    expect((await capture(tok, JSON.stringify({ id: "x1", openTo: ["none"] }))).kind).toBe("counted");
    expect((await one<{ n: number }>(db, "select (data->>'reached')::int n from outreaches where id = 'or1'")).n).toBe(1);
    expect((await rows(db, "select 1 from outreach_contacts where id = 'x1'")).length).toBe(0);
    await capture(tok, entry({ openTo: ["maybe"], email: "maybe@x.com" }));
    expect((await one<{ data: any }>(db, "select data from outreach_contacts where id = $1", [`e${k}`])).data.registrationId).toBeUndefined();
    await fails(capture(tok, entry({ consent: false })), /tick the box/);
    await fails(capture(tok, entry({ lastName: "" })), /first and last name/);
    await fails(capture(tok, entry({ openTo: ["coming", "maybe"] })), /not both/);
    await fails(capture("nope", entry()), /link again/);
  });
  it("at most 40 people in 10 minutes from one phone, not counting people added with someone", async () => {
    const t2 = (await join("4821", { firstName: "Fast", lastName: "Worker", phone: "08077770000" })).token;
    for (let i = 0; i < 40; i++) await capture(t2, entry({ openTo: ["church"] }));
    await fails(capture(t2, entry({ openTo: ["church"] })), /40 people/);
    expect((await capture(t2, entry({ openTo: ["church"], withId: "e10" }))).kind).toBe("saved");
  });
  it("a member using the link is matched to their record", async () => {
    const j = await join("4821", {}, login(A.member));
    expect(j.member).toBe(true);
    const r = await capture(j.token, entry());
    const reg = await one<{ data: any }>(db, "select data from registrations where data->>'ticket' = $1", [r.ticket]);
    expect(reg.data.recordedById).toBe(A.member);
  });
  it("My people lists what this phone recorded, and whether they came", async () => {
    const m = (await pub<{ r: any }>("select outreach_mine($1) r", [tok]))[0].r;
    expect(m.name).toBe("Grace Adeyemi");
    expect(m.people.length).toBeGreaterThan(3);
    expect(m.people.every((p: any) => p.phone)).toBe(true);
  });
  it("the app can't forge or wipe which outreach brought a registration", async () => {
    await db.query("update registrations set data = data - 'outreachId' where id = 'direct1'");
    await as(db, login(A.lead), (q) => q("update registrations set data = data || '{\"outreachId\":\"or1\",\"source\":\"outreach\"}' where id = 'direct1'"));
    expect((await one<{ data: any }>(db, "select data from registrations where id = 'direct1'")).data.outreachId).toBeUndefined();
  });
});

describe("the flyer QR and tickets", () => {
  it("registering from the flyer link tags the outreach", async () => {
    const r = (await pub<{ r: any }>("select register_event('heirs', 'charisma26', $1::jsonb) r", [JSON.stringify({ firstName: "Flyer", lastName: "Person", phone: "08155550000", email: "flyer@x.com", outreach: "or1" })]))[0].r;
    const reg = await one<{ data: any }>(db, "select data from registrations where data->>'ticket' = $1", [r.ticket]);
    expect(reg.data).toMatchObject({ source: "flyer", outreachId: "or1" });
    // A made-up outreach is ignored
    const r2 = (await pub<{ r: any }>("select register_event('heirs', 'charisma26', $1::jsonb) r", [JSON.stringify({ firstName: "Other", lastName: "Person", phone: "08155550001", email: "o@x.com", outreach: "or-old" })]))[0].r;
    expect((await one<{ data: any }>(db, "select data from registrations where data->>'ticket' = $1", [r2.ticket])).data.outreachId).toBeUndefined();
  });
  it("the server finds a fresh ticket to email, only by ticket, only recent, only the server", async () => {
    const t = (await one<{ t: string }>(db, "select data->>'ticket' t from registrations where data->>'email' = 'tunde@mail.com'")).t;
    const x = (await one<{ x: any }>(db, "select ticket_to_send('heirs', 'charisma26', $1) x", [t])).x;
    expect(x).toMatchObject({ email: "tunde@mail.com", ticket: t, help: { transport: "Ikeja" } });
    expect((await one<{ x: any }>(db, "select ticket_to_send('heirs', 'charisma26', 'CH26-00099') x")).x).toBeNull();
    await fails(pub("select ticket_to_send('heirs', 'charisma26', $1)", [t]), /permission/);
  });
});

describe("the invite challenge board", () => {
  it("shows the outreach and Direct invite as unranked lines; people ranked among themselves", async () => {
    await db.query("insert into registrations (id, church_id, event_id, data) values ('inv1', $1, 'ev1', $2::jsonb), ('inv2', $1, 'ev1', $3::jsonb)", [CH,
      JSON.stringify({ id: "inv1", eventId: "ev1", name: "Friend 1", phone: "+2348000000001", ticket: "CH26-00201", status: "confirmed", checkins: [], at: at(0), inviteAsked: true, invitedById: A.fuHead, invitedVia: "link" }),
      JSON.stringify({ id: "inv2", eventId: "ev1", name: "Friend 2", phone: "+2348000000002", ticket: "CH26-00202", status: "confirmed", checkins: [], at: at(0), inviteAsked: true, invitedById: A.fuHead, invitedVia: "link" })]);
    await db.query("insert into event_challenges (id, church_id, event_id, by_id, status, data) values ('k1', $1, 'ev1', $2, 'open', $3::jsonb)", [CH, A.lead, JSON.stringify({ name: "Invite", start: day(-7), end: day(7) })]);
    const b = (await as(db, login(A.member), (q) => q<{ b: any }>("select event_leaderboard($1, 'k1') b", [CH])))[0].b;
    const out = b.rows.find((r: any) => r.outreach);
    expect(out).toMatchObject({ name: "Charisma outreach, Ikeja" });
    expect(out.rank).toBeUndefined();
    expect(out.registered).toBeGreaterThanOrEqual(3);
    expect(b.rows.find((r: any) => r.direct).rank).toBeUndefined();
    expect(b.rows.find((r: any) => r.name === "fuHead Test")).toMatchObject({ rank: 1, registered: 2 });
    expect(b.rows.some((r: any) => r.name === "member Test")).toBe(false);
  });
  it("when the challenge says so, the member who recorded them gets the credit", async () => {
    await db.query("update event_challenges set data = data || '{\"outreachCounts\":true}' where id = 'k1'");
    const b = (await as(db, login(A.member), (q) => q<{ b: any }>("select event_leaderboard($1, 'k1') b", [CH])))[0].b;
    expect(b.rows.find((r: any) => r.name === "member Test")).toMatchObject({ registered: 1, me: true });
    expect(b.rows.find((r: any) => r.name === "member Test").rank).toBeGreaterThan(0);
  });
});
