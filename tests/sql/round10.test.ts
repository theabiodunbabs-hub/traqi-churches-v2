import { beforeAll, describe, expect, it } from "vitest";
import { as, freshDb, migration, one, rows, type Db } from "./db";

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: Db;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CH = u(900), CH2 = u(901);
const person = (id: string, first: string, last: string, phone: string, user?: string, church = CH) =>
  db.query("insert into people (id, church_id, first_name, last_name, gender, phone, user_id) values ($1, $2, $3, $4, 'M', $5, $6)", [id, church, first, last, phone, user ?? null]);
const user = (id: string, at: string) => db.query("insert into auth.users (id, email, created_at) values ($1, $2, $3)", [id, `${id.slice(-3)}@x.com`, at]);
const codeOf = async (id: string) => (await one<{ c: string }>(db, "select invite_code c from people where id = $1", [id])).c;
const reg = (b: Record<string, unknown>, who: string | null = null) => as(db, who, async (q) => (await q<{ r: { status: string; ticket: string; tickets: { ticket: string }[] } }>("select register_event('heirs', 'rise', $1::jsonb) r",
  [JSON.stringify({ firstName: "New", lastName: "Guest", email: "g@x.com", days: [], type: "individual", others: [], ...b })]))[0].r);
const byTicket = async (t: string) => (await one<{ data: Record<string, any>; person_id: string | null }>(db, "select data, person_id from registrations where data->>'ticket' = $1", [t]));
let phones = 0;
const phone = () => `0803 900 ${String(1000 + ++phones)}`;

const T = { adebayo: u(1), akinola: u(2), adeyemi: u(3), adewale: u(4), adebayo2: u(5) };

beforeAll(async () => {
  // Built up to round 9, with people who already have logins, then round 10 on top (run twice)
  db = await freshDb("0017");
  await db.query("insert into churches (id, name, slug) values ($1, 'Heirs', 'heirs'), ($2, 'Other', 'other')", [CH, CH2]);
  // Records made in one order, accounts in another: the account order decides
  for (let i = 1; i <= 5; i++) await user(u(100 + i), `2026-01-0${i}`);
  await person(T.adewale, "Tunde", "Adewale", "08030000004", u(104));
  await person(T.adebayo, "Tunde", "Adebayo", "08030000001", u(101));
  await person(T.adeyemi, "Túndé", "Adéyẹmí", "08030000003", u(103));
  await person(T.akinola, "Tunde", "Akinola", "08030000002", u(102));
  await person(u(6), "Ada", "Obi", "08030000006");
  await db.exec(migration("0018_round10.sql"));
  await db.exec(migration("0018_round10.sql"));
  await person(T.adebayo2, "Tunde", "Adebayo", "08030000005", u(105));
  for (const [k, n] of [["lead", "Lead"], ["admin", "Admin"], ["member", "Member"]]) await db.query("insert into roles (church_id, key, name, permissions) values ($1, $2, $3, $4)", [CH, k, n, k === "admin" ? "{people.edit,people.view,roles.manage}" : "{}"]);
  const ev = JSON.stringify({ title: "Rise 2026", start: "2099-01-01T09:00:00Z", end: "2099-01-02T09:00:00Z", days: ["2099-01-01"] });
  await db.exec("alter table events disable trigger user");
  await db.query("insert into events (id, church_id, slug, status, created_by, data) values ('ev1', $1, 'rise', 'published', $2, $3::jsonb), ('ev2', $1, 'draft', 'draft', $2, $3::jsonb)", [CH, T.akinola, ev]);
  await db.exec("alter table events enable trigger user");
});

describe("invite names", () => {
  it("are given to existing logins by the date of the account, then first name plus surname letters", async () => {
    expect(await codeOf(T.adebayo)).toBe("tunde");
    expect(await codeOf(T.akinola)).toBe("tundea");
    expect(await codeOf(T.adeyemi)).toBe("tundead");
    expect(await codeOf(T.adewale)).toBe("tundeade");
    expect(await codeOf(T.adebayo2)).toBe("tundeadeb");
    expect(await codeOf(u(6))).toBeNull();
  });
  it("add a number once the whole surname is used, and skip reserved words", async () => {
    const got: string[] = [];
    for (let i = 0; i < 7; i++) { await user(u(200 + i), "2026-02-01"); await person(u(20 + i), "Bo", "Ed", `0805000${1000 + i}`, u(200 + i)); got.push(await codeOf(u(20 + i))); }
    expect(got).toEqual(["bo", "boe", "boed", "boed2", "boed3", "boed4", "boed5"]);
    await user(u(220), "2026-02-01"); await person(u(40), "Here", "Ojo", "08060001000", u(220));
    expect(await codeOf(u(40))).toBe("hereo");
  });
  it("are the same in another church, independently", async () => {
    await person(u(50), "Tunde", "Bello", "08070001000", u(101), CH2);
    expect(await codeOf(u(50))).toBe("tunde");
  });
  it("never change, even when the name does, and nobody can set their own", async () => {
    await as(db, u(101), (q) => q("update people set invite_code = 'boss', location = 'Ikeja' where id = $1", [T.adebayo]));
    expect((await one<{ l: string }>(db, "select location l from people where id = $1", [T.adebayo])).l).toBe("Ikeja");
    await db.query("update people set first_name = 'Babatunde' where id = $1", [T.adebayo]);
    expect(await codeOf(T.adebayo)).toBe("tunde");
    await db.query("update people set first_name = 'Tunde' where id = $1", [T.adebayo]);
  });
  it("are never used again after the record is gone", async () => {
    await db.query("delete from people where id = $1", [u(26)]);
    await user(u(230), "2026-02-01"); await person(u(41), "Bo", "Ed", "08060001001", u(230));
    expect(await codeOf(u(41))).toBe("boed6");
  });
  it("are given when someone gets a login later, without clashing", async () => {
    await Promise.all(Array.from({ length: 6 }, async (_, i) => { await user(u(300 + i), "2026-03-01"); await person(u(60 + i), "Seyi", "Lawal", `0809000${1000 + i}`, u(300 + i)); }));
    const codes = await Promise.all(Array.from({ length: 6 }, (_, i) => codeOf(u(60 + i))));
    expect(codes.sort()).toEqual(["seyi", "seyil", "seyila", "seyilaw", "seyilawa", "seyilawal"]);
    // One at a time per church: the trigger takes the church's lock before choosing
    const src = (await one<{ s: string }>(db, "select prosrc s from pg_proc where proname = 'people_invite_assign'")).s;
    expect(src.indexOf("pg_advisory_xact_lock")).toBeGreaterThan(0);
    expect(src.indexOf("pg_advisory_xact_lock")).toBeLessThan(src.indexOf("invite_code_for"));
  });
  it("can't be read as a list from the app", async () => {
    await expect(as(db, u(101), (q) => q("select * from invite_codes"))).rejects.toThrow(/permission/);
  });
});

describe("the link", () => {
  const inviter = (ev: string, code: string) => as(db, null, async (q) => (await q<{ n: string | null }>("select event_inviter('heirs', $1, $2) n", [ev, code]))[0].n);
  it("shows the full name only, on published events, for people who are still there", async () => {
    expect(await inviter("rise", "tunde")).toBe("Tunde Adebayo");
    expect(await inviter("rise", " TUNDEA ")).toBe("Tunde Akinola");
    expect(await inviter("draft", "tunde")).toBeNull();
    expect(await inviter("rise", "nobody")).toBeNull();
    await db.query("update people set inactive = '{\"reason\":\"moved\"}' where id = $1", [T.adewale]);
    expect(await inviter("rise", "tundeade")).toBeNull();
    await db.query("update people set inactive = null where id = $1", [T.adewale]);
  });
  it("keeps the owner's picture private until they share that event's invite, then it's on unless they switch it off", async () => {
    const card = async (code = "tunde", ev = "rise") => (await as(db, null, (q) => q<{ c: any }>("select event_invite_card('heirs', $1, $2) c", [ev, code])))[0]?.c ?? null;
    const mine = async () => (await as(db, u(101), (q) => q<{ c: any }>("select my_invite_card('heirs', 'rise') c")))[0].c;
    const share = (w = u(101)) => as(db, w, (q) => q<{ r: boolean }>("select share_my_face('heirs', 'rise') r"));
    // No picture yet: sharing makes nothing public, now or later
    await share();
    await as(db, u(101), (q) => q("update people set photo_url = 'https://x/p.webp', prefs = '{\"inviteFrame\":\"square\"}' where id = $1", [T.adebayo]));
    expect(await card()).toEqual({ name: "Tunde Adebayo" }); // guessing the link shows no picture
    expect(await mine()).toEqual({ code: "tunde", name: "Tunde Adebayo", photo: "https://x/p.webp", frame: "square" }); // what will go out
    await share();
    expect(await card()).toEqual({ name: "Tunde Adebayo", photo: "https://x/p.webp", frame: "square" });
    expect((await as(db, u(101), (q) => q<{ f: any }>("select my_faces($1) f", [CH])))[0].f).toEqual({ ev1: true });
    // Off for this event stays off, even when they share again
    await as(db, u(101), (q) => q("select set_my_face('heirs', 'rise', false)"));
    await share();
    expect(await card()).toEqual({ name: "Tunde Adebayo" });
    expect(await mine()).toEqual({ code: "tunde", name: "Tunde Adebayo" });
    // Another event is its own choice; a draft is never public; only the person themselves
    expect(await card("tunde", "draft")).toBeNull();
    await as(db, u(102), (q) => q("update people set photo_url = 'https://x/a.webp' where id = $1", [T.akinola]));
    await share(u(103));
    expect(await card("tundea")).toEqual({ name: "Tunde Akinola" });
    await expect(as(db, u(101), (q) => q("insert into invite_faces values ($1, 'ev1', $2, true)", [CH, T.akinola]))).rejects.toThrow(/permission/);
  });
  it("gives a signed-in person their own name, and keeps the working parts private", async () => {
    expect((await as(db, u(102), (q) => q<{ c: string }>("select my_invite_code('heirs') c")))[0].c).toBe("tundea");
    await expect(as(db, null, (q) => q("select invite_attrib($1, 'tunde', null, '{}')", [CH]))).rejects.toThrow(/permission/);
    await expect(as(db, u(103), (q) => q("select register_event_do('heirs','rise','{}',null)"))).rejects.toThrow(/permission/);
  });
});

describe("who invited them", () => {
  it("credits the link, and the first inviter stays", async () => {
    const p = phone();
    const r = await reg({ phone: p, inviteCode: "tunde" });
    expect((await byTicket(r.ticket)).data).toMatchObject({ invitedById: T.adebayo, invitedVia: "link", invitedByName: "Tunde Adebayo", inviteAsked: true });
    const again = await reg({ phone: p, inviteCode: "tundea" });
    expect(again.status).toBe("already");
    expect((await byTicket(r.ticket)).data.invitedById).toBe(T.adebayo);
  });
  it("credits an exact name at once (case, accents and order ignored), login or not", async () => {
    const r = await reg({ phone: phone(), invitedBy: "  OBI   ádà " });
    expect((await byTicket(r.ticket)).data).toMatchObject({ invitedById: u(6), invitedVia: "exact", invitedByName: "Ada Obi" });
  });
  it("is direct when two people match equally, nobody matches or nothing is typed", async () => {
    const two = (await byTicket((await reg({ phone: phone(), invitedBy: "Tunde Adebayo" })).ticket)).data;
    expect(two.invitedById).toBeUndefined(); expect(two.inviteAsk).toBeUndefined(); expect(two.invitedByName).toBe("Tunde Adebayo");
    const none = (await byTicket((await reg({ phone: phone(), invitedBy: "Zebulon Quartz" })).ticket)).data;
    expect(none.invitedById).toBeUndefined(); expect(none.inviteAsk).toBeUndefined();
    const blank = (await byTicket((await reg({ phone: phone(), invitedBy: "   " })).ticket)).data;
    expect(blank).toMatchObject({ inviteAsked: true }); expect(blank.invitedByName).toBeUndefined();
  });
  it("ignores a link or details the person made up", async () => {
    const d = (await byTicket((await reg({ phone: phone(), inviteCode: "nobody", invitedById: T.adebayo, invitedVia: "link", inviteAsk: { status: "yes" } })).ticket)).data;
    expect(d.invitedById).toBeUndefined(); expect(d.inviteAsk).toBeUndefined();
  });
  it("doesn't count your own link or your own name", async () => {
    const link = (await byTicket((await reg({ phone: "0803 000 0001", inviteCode: "tunde" })).ticket)).data;
    expect(link.invitedById).toBeUndefined();
    const name = (await byTicket((await reg({ phone: "+2348030000006", invitedBy: "Ada Obi" })).ticket)).data;
    expect(name.invitedById).toBeUndefined(); expect(name.inviteAsk).toBeUndefined();
  });
  it("is shared by people registered together, except someone who is the inviter", async () => {
    const r = await reg({ phone: phone(), inviteCode: "tundead", others: [{ name: "Friend One", phone: phone() }, { name: "Tunde Adeyemi", phone: "0803 000 0003" }] });
    const got = await Promise.all(r.tickets.map((t) => byTicket(t.ticket)));
    expect(got.map((x) => x.data.invitedById)).toEqual([T.adeyemi, T.adeyemi, undefined]);
  });
  it("asks the single closest person once, counting as direct until they say Yes", async () => {
    const r = await reg({ phone: phone(), firstName: "Kemi", lastName: "Ayo", invitedBy: "Adah Obi", others: [{ name: "Kemi Friend" }] });
    const id = (await byTicket(r.ticket)).data.id as string;
    expect((await byTicket(r.ticket)).data).toMatchObject({ invitedByName: "Adah Obi", inviteAsk: { personId: u(6), name: "Ada Obi", status: "waiting" } });
    expect((await byTicket(r.ticket)).data.invitedById).toBeUndefined();
    // No login yet: asked at first sign-in
    await user(u(400), "2026-05-01"); await db.query("update people set user_id = $1 where id = $2", [u(400), u(6)]);
    const asks = (await as(db, u(400), (q) => q<{ a: any }>("select my_invite_asks($1) a", [CH])))[0].a;
    expect(asks.asks).toHaveLength(1);
    expect(asks.asks[0]).toMatchObject({ name: "Kemi Ayo", event: "Rise 2026", more: 1 });
    expect(asks.credits.map((c: any) => c.via)).toEqual(["exact"]);
    await expect(as(db, u(101), (q) => q("select answer_invite($1, $2, true)", [CH, id]))).rejects.toThrow(/isn't for you/);
    await as(db, u(400), (q) => q("select answer_invite($1, $2, true)", [CH, id]));
    for (const t of r.tickets) expect((await byTicket(t.ticket)).data).toMatchObject({ invitedById: u(6), invitedVia: "confirmed", invitedByName: "Ada Obi" });
    await expect(as(db, u(400), (q) => q("select answer_invite($1, $2, false)", [CH, id]))).rejects.toThrow(/already answered/);
    expect((await one<{ a: string }>(db, "select action a from activity_log where action like 'said Yes%'")).a).toBe("said Yes to inviting Kemi Ayo for Rise 2026 and 1 more");
  });
  it("No makes it direct", async () => {
    const r = await reg({ phone: phone(), invitedBy: "Ada Obii" });
    const d = (await byTicket(r.ticket)).data;
    await as(db, u(400), (q) => q("select answer_invite($1, $2, false)", [CH, d.id]));
    const after = (await byTicket(r.ticket)).data;
    expect(after.invitedById).toBeUndefined(); expect(after.inviteAsk.status).toBe("no");
  });
  it("members registering with Google can't credit themselves", async () => {
    const res = await as(db, u(102), async (q) => (await q<{ r: any }>("select register_event_member('heirs', 'rise', $1::jsonb) r",
      [JSON.stringify({ firstName: "Tunde", lastName: "Akinola", phone: "0811 222 3333", email: "", days: [], others: [], inviteCode: "tundea" })]))[0].r);
    const x = await byTicket(res.ticket);
    expect(x.person_id).toBe(T.akinola); expect(x.data.invitedById).toBeUndefined();
  });
});

describe("saving from the app can't change who invited someone", () => {
  it("keeps the invite when an out-of-date device saves the registration, and strips a made-up one", async () => {
    await db.query("insert into role_assignments (church_id, person_id, role_id, scope_type) select $1, $2, id, 'church' from roles where church_id = $1 and key = 'lead'", [CH, T.adebayo2]);
    const r = await reg({ phone: phone(), inviteCode: "tunde" });
    const d = (await byTicket(r.ticket)).data;
    const { invitedById: _x, inviteAsk: _y, ...stale } = d;
    await as(db, u(105), (q) => q("update registrations set data = $1::jsonb where id = $2", [JSON.stringify({ ...stale, invitedById: T.akinola, guests: 2 }), d.id]));
    const after = (await byTicket(r.ticket)).data;
    expect(after.guests).toBe(2); expect(after.invitedById).toBe(T.adebayo); expect(after.invitedVia).toBe("link");
    await as(db, u(105), (q) => q("insert into registrations (id, church_id, event_id, data) values ('forge', $1, 'ev1', $2::jsonb)", [CH, JSON.stringify({ id: "forge", ticket: "X-1", invitedById: T.akinola, invitedVia: "link" })]));
    expect((await one<{ d: any }>(db, "select data d from registrations where id = 'forge'")).d.invitedById).toBeUndefined();
    await db.query("delete from registrations where id = 'forge'");
  });
  it("lets editors and the committee correct it, and nobody else", async () => {
    const r = await reg({ phone: phone(), inviteCode: "tunde" });
    const id = (await byTicket(r.ticket)).data.id;
    await expect(as(db, u(103), (q) => q("select set_inviter($1, $2, $3)", [CH, id, T.adeyemi]))).rejects.toThrow(/Only the committee/);
    await as(db, u(102), (q) => q("select set_inviter($1, $2, $3)", [CH, id, T.adeyemi])); // the event's creator
    expect((await byTicket(r.ticket)).data).toMatchObject({ invitedById: T.adeyemi, invitedVia: "manager", invitedByName: "Túndé Adéyẹmí" });
    expect((await as(db, u(102), (q) => q<{ p: any[] }>("select invite_people($1, 'ev1', 'obi') p", [CH])))[0].p.map((x) => x.name)).toEqual(["Ada Obi"]);
    await expect(as(db, u(103), (q) => q("select invite_people($1, 'ev1', 'obi')", [CH]))).rejects.toThrow(/Not allowed/);
  });
  it("members see only their own registrations; the creator sees them all", async () => {
    expect((await as(db, u(103), (q) => q("select id from registrations"))).length).toBeLessThanOrEqual(1);
    expect((await as(db, u(102), (q) => q("select id from registrations"))).length).toBeGreaterThan(5);
  });
});

describe("the door", () => {
  it("keeps who invited a walk-in, and finds numbers typed either way", async () => {
    await db.query("update events set data = data || $1::jsonb where id = 'ev1'", [JSON.stringify({ committee: { headId: T.akinola, members: [], messages: [] } })]);
    const m = await as(db, u(102), async (q) => (await q<{ r: any }>("select checkin_walkin($1, 'ev1', 'Walk In', '08123334444', null, '2099-01-01', null, 'Walk', 'In', null, 'Ada Obi') r", [CH]))[0].r);
    expect(m.reg.invitedBy).toBe("Ada Obi");
    const found = await as(db, u(102), async (q) => (await q<{ r: any[] }>("select checkin_find($1, 'ev1', '+234 812 333 4444') r", [CH]))[0].r);
    expect(found).toHaveLength(1);
    expect((await one<{ p: string }>(db, "select data->>'phone' p from registrations where id = $1", [m.reg.id])).p).toBe("+2348123334444");
  });
});

describe("phone numbers", () => {
  it("get the church's country code", async () => {
    const cases: [string, string, string][] = [["0803 123 4567", "Nigeria", "+2348031234567"], ["8031234567", "Nigeria", "+2348031234567"], ["2348031234567", "Nigeria", "+2348031234567"], ["+234 0803 123 4567", "Nigeria", "+2348031234567"],
      ["+44 7911 123456", "Nigeria", "+447911123456"], ["0044 7911 123456", "Nigeria", "+447911123456"], ["0244 123 456", "Ghana", "+233244123456"], ["(202) 555-0142", "United States", "+12025550142"], ["", "Nigeria", ""], ["12345", "Nigeria", "12345"]];
    for (const [p, c, want] of cases) expect((await one<{ x: string }>(db, "select intl_phone($1, $2) x", [p, c])).x, `${p} ${c}`).toBe(want);
    expect((await one<{ k: boolean }>(db, "select phone_key('0244123456', 'Ghana') = phone_key('+233 24 412 3456', 'Ghana') k")).k).toBe(true);
  });
});

describe("merging a joiner", () => {
  it("moves their invite name and the people they invited", async () => {
    await user(u(500), "2026-06-01"); await person(u(70), "Ngozi", "Eze", "08110001000", u(500)); await person(u(71), "Ngozi", "Eze-Old", "08110001001");
    const r = await reg({ phone: phone(), inviteCode: "ngozi" });
    await db.query("insert into role_assignments (church_id, person_id, role_id, scope_type) select $1, $2, id, 'church' from roles where church_id = $1 and key = 'admin'", [CH, T.adewale]);
    await as(db, u(104), (q) => q("select merge_joiner($1, $2, $3)", [CH, u(70), u(71)]));
    expect(await codeOf(u(71))).toBe("ngozi");
    expect((await byTicket(r.ticket)).data.invitedById).toBe(u(71));
    expect((await rows(db, "select 1 from invite_codes where code = 'ngozi' and person_id = $1", [u(71)])).length).toBe(1);
  });
});
