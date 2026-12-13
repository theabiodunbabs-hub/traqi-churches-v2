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
  await db.exec(migration("0026_round18.sql"));
  await db.exec(migration("0026_round18.sql"));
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
  tok = (await join("4821")).token;
});


describe("round 18: the outreach form follows the conversation", () => {
  it("someone Coming, asking for prayer and who gave their life to Christ: registered, one follow-up caller, prayer on the Prayer page", async () => {
    const r = await capture(tok, entry({ openTo: ["coming", "prayer", "salvation"], prayerPoint: "For a new job" }));
    expect(r.ticket).toMatch(/-/);
    const c = await one<{ data: any; assignee_id: string | null }>(db, "select data, assignee_id from outreach_contacts where id = $1", [`e${k}`]);
    expect([A.fuHead, A.fuMember]).toContain(c.assignee_id);
    expect(c.data.followUp).toBeUndefined();
    const p = await one<{ data: any; person_id: string | null }>(db, "select data, person_id from prayer_requests where data->>'contactId' = $1", [`e${k}`]);
    expect(p.data).toMatchObject({ body: "For a new job", prayed: [], from: { outreach: "Charisma outreach, Ikeja", name: `Tunde Bello${k}`, by: "Grace Adeyemi" } });
    // The people who see prayer requests see it; an ordinary member doesn't
    expect((await as(db, login(A.lead), (q) => q("select 1 from prayer_requests where data->>'contactId' = $1", [`e${k}`]))).length).toBe(0);
    expect((await rows(db, "select 1 from prayer_requests")).length).toBe(1);
    expect((await as(db, login(A.member), (q) => q("select 1 from prayer_requests"))).length).toBe(0);
  });
  it("prayer with no prayer point still reaches the Prayer page", async () => {
    await capture(tok, entry({ openTo: ["prayer"] }));
    const p = await one<{ data: any }>(db, "select data from prayer_requests where data->>'contactId' = $1", [`e${k}`]);
    expect(p.data.body).toBe("Asked for prayer at the outreach.");
  });
  it("met again saying Coming: now registered with a ticket (before, it was only noted)", async () => {
    const first = await capture(tok, entry({ openTo: ["church"] }));
    expect(first.ticket).toBeUndefined();
    const phone = `0812${String(k).padStart(7, "0")}`, id = `e${k}`;
    const again = await capture(tok, JSON.stringify({ id: "again1", openTo: ["coming"], firstName: "Tunde", lastName: "Bello", phone, consent: true, email: "t@x.com" }));
    expect(again.again).toBe(true);
    expect(again.ticket).toMatch(/-/);
    const c = await one<{ data: any }>(db, "select data from outreach_contacts where id = $1", [id]);
    expect(c.data.openTo.sort()).toEqual(["church", "coming"]);
    expect(c.data.ticket).toBe(again.ticket);
    expect(c.data.email).toBe("t@x.com");
    expect((await rows(db, "select 1 from outreach_contacts where id = 'again1'")).length).toBe(0);
    // Met a third time saying Coming: the same ticket, no second registration
    const third = await capture(tok, JSON.stringify({ id: "again2", openTo: ["coming"], firstName: "Tunde", lastName: "Bello", phone, consent: true }));
    expect(third.ticket).toBe(again.ticket);
    expect((await rows(db, "select 1 from registrations where data->>'contactId' = $1", [id])).length).toBe(1);
  });
  it("met again with a prayer point: added to the record and the Prayer page", async () => {
    await capture(tok, entry({ openTo: ["coming"] }));
    const phone = `0812${String(k).padStart(7, "0")}`, id = `e${k}`;
    const before = await one<{ data: any }>(db, "select data from outreach_contacts where id = $1", [id]);
    expect(before.data.followUp).toBe("registrar");
    await capture(tok, JSON.stringify({ id: "again3", openTo: ["prayer"], firstName: "Tunde", lastName: "Bello", phone, consent: true, prayerPoint: "Healing for my mum" }));
    const c = await one<{ data: any; assignee_id: string | null }>(db, "select data, assignee_id from outreach_contacts where id = $1", [id]);
    expect(c.data.prayerPoint).toBe("Healing for my mum");
    expect(c.assignee_id).toBe(A.pray);
    expect(c.data.followUp).toBeUndefined();
    const p = await one<{ data: any }>(db, "select data from prayer_requests where data->>'contactId' = $1", [id]);
    expect(p.data.body).toBe("Healing for my mum");
  });
  it("says who already met someone as their phone is typed, and only to the team", async () => {
    await capture(tok, entry({ openTo: ["salvation"], firstName: "Ngozi" }));
    const phone = `0812${String(k).padStart(7, "0")}`;
    const seen = (await pub<{ r: any }>("select outreach_seen($1, $2) r", [tok, phone]))[0].r;
    expect(seen).toMatchObject({ firstName: "Ngozi", by: "Grace Adeyemi", mine: true, openTo: ["salvation"], registered: false });
    expect((await pub<{ r: any }>("select outreach_seen($1, '08000000000') r", [tok]))[0].r).toBeNull();
    expect((await pub<{ r: any }>("select outreach_seen('not-a-token', $1) r", [phone]))[0].r).toBeNull();
    // Registered on the event page, never met: says so
    await db.query("insert into registrations (id, church_id, event_id, data) values ('direct9', $1, 'ev1', $2::jsonb)", [CH, JSON.stringify({ id: "direct9", eventId: "ev1", name: "Ada Obi", phone: "+2348127777777", ticket: "CH26-00199", status: "confirmed", checkins: [], at: at(-2), inviteAsked: true })]);
    expect((await pub<{ r: any }>("select outreach_seen($1, '08127777777') r", [tok]))[0].r).toMatchObject({ registered: true });
  });
  it("still needs at least one answer", async () => {
    await fails(capture(tok, entry({ openTo: [] })), /at least one/);
  });
});
