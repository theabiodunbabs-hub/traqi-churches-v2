import { beforeAll, describe, expect, it } from "vitest";
import { as, freshDb, migration, one, type Db } from "./db";

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: Db;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CH = u(900), CH2 = u(901);
const A = { lead: u(1), admin: u(2), head: u(3), worker: u(4), member: u(5), member2: u(6), cLead: u(7), keyShow: u(8), child: u(9), other: u(10), nurse: u(11) };
type Who = keyof typeof A;
const login = (id: string) => id.replace(/(\d{3})$/, (x) => String(Number(x) + 100).padStart(3, "0"));
const dir = async (who: Who, scope: string, q?: string, circle?: string) => (await as(db, login(A[who]), (x) => x<{ d: any[] }>("select people_directory($1, $2, $3, $4) d", [CH, scope, q ?? null, circle ?? null])))[0].d;
const names = (list: any[]) => list.map((x) => x.firstName);
const phoneOf = (list: any[], who: Who) => list.find((x) => x.id === A[who])?.phone;
const circle = (who: Who, id: string, kind: string, more: object = {}) => as(db, login(A[who]), (x) => x("insert into circles (id, church_id, by_id, kind, data) values ($1, $2, $3, $4, $5::jsonb)", [id, CH, A[who], kind, JSON.stringify({ name: id, ...more })]));
const join = (who: Who, k: string, more: object = {}, by: Who = who, role = "member", status = "active") => as(db, login(A[by]), (x) => x("insert into circle_members (id, church_id, circle_id, person_id, role, status, data) values ('x', $1, $2, $3, $4, $5, $6::jsonb)", [CH, k, A[who], role, status, JSON.stringify(more)]));
const member = async (who: Who, k: string) => one<{ role: string; status: string; data: any }>(db, "select * from circle_members where person_id = $1 and circle_id = $2", [A[who], k]);

beforeAll(async () => {
  db = await freshDb("0021");
  await db.exec(migration("0022_round14.sql"));
  await db.exec(migration("0022_round14.sql"));
  await db.query("insert into churches (id, name, slug, profile) values ($1, 'Heirs', 'heirs', '{\"phone\":\"0800\"}'), ($2, 'Other', 'other', '{}')", [CH, CH2]);
  const ppl: [Who, string, object][] = [["lead", "Lead", {}], ["admin", "Admin", {}], ["head", "Head", {}], ["worker", "Worker", {}], ["member", "Member", { location: "Obantoko" }], ["member2", "Member2", { location: "Kuto" }],
    ["cLead", "Clead", {}], ["keyShow", "Keyshow", { prefs: { showNumber: true } }], ["child", "Child", { is_child: true }], ["other", "Other", {}], ["nurse", "Nurse", { extra: { skills: ["project management"] } }]];
  for (const [k, name, more] of ppl) {
    const m = more as Record<string, unknown>;
    await db.query("insert into auth.users (id, email) values ($1, $2)", [login(A[k]), `${k}@x.com`]);
    await db.query("insert into people (id, church_id, first_name, last_name, gender, phone, user_id, location, is_child, prefs, extra, stage) values ($1, $2, $3, 'T', 'M', $4, $5, $6, $7, $8, $9, 'member')",
      [A[k], k === "other" ? CH2 : CH, name, `0803000${String(Number(A[k].slice(-3))).padStart(4, "0")}`, login(A[k]), m.location ?? null, !!m.is_child, JSON.stringify(m.prefs ?? {}), JSON.stringify(m.extra ?? {})]);
  }
  const roles: [string, number, Who[], string][] = [["lead", 800, ["lead"], "{}"], ["admin", 802, ["admin"], "{roles.manage,groups.manage,people.view,people.edit}"], ["pastor", 803, ["keyShow"], "{}"], ["member", 804, ["member", "member2", "worker"], "{}"]];
  for (const [k, id, who, perms] of roles) {
    await db.query("insert into roles (id, church_id, key, name, permissions) values ($1, $2, $3, $4, $5)", [u(id), CH, k, k === "lead" ? "Lead Pastor" : k === "pastor" ? "Associate Pastor" : k, perms]);
    for (const w of who) await db.query("insert into role_assignments (church_id, person_id, role_id, scope_type) values ($1, $2, $3, 'church')", [CH, A[w], u(id)]);
  }
  await db.query("insert into groups (id, church_id, name, kind, tags, extra) values ($1, $3, 'Media', 'department', '{media2}', '{\"headTitle\":\"Head of Media\"}'), ($2, $3, 'Camera', 'unit', '{}', '{}')", [u(700), u(701), CH]);
  await db.query("update groups set parent_id = $1 where id = $2", [u(700), u(701)]);
  await db.query("insert into group_members (group_id, person_id, church_id, is_leader) values ($1, $2, $4, true), ($3, $5, $4, false)", [u(700), A.head, u(701), CH, A.worker]);
}, 240000);

describe("Connect groups and niches", () => {
  it("are set up by the admin (Connect) and the pastorate or Niche Leads (niches), not members", async () => {
    await circle("admin", "obantoko", "connect", { areas: ["Obantoko", "Asero"] });
    await circle("admin", "kuto", "connect", { areas: ["Kuto"] });
    await expect(circle("member", "mine", "connect")).rejects.toThrow(/row-level security/);
    await expect(circle("member", "health", "niche")).rejects.toThrow(/row-level security/);
    await circle("lead", "health", "niche", { roles: ["Nurse", "Doctor"] });
    await join("cLead", "obantoko", {}, "admin", "lead");
  });
  it("a niche is joined at once with a role; a Connect group waits for its lead, with the reason", async () => {
    await join("nurse", "health", { nicheRole: "Nurse" });
    expect((await member("nurse", "health")).status).toBe("active");
    await join("member", "kuto", { reason: "Family or friends there", recommendedId: "obantoko" }, "member", "lead", "active");
    const m = await member("member", "kuto");
    expect([m.status, m.role, m.data.reason]).toEqual(["pending", "member", "Family or friends there"]);
    await expect(as(db, login(A.member), (x) => x("update circle_members set status = 'active' where person_id = $1", [A.member]))).rejects.toThrow(/lead decides/);
    await expect(join("worker", "kuto", {}, "member")).rejects.toThrow(/own name/);
  });
  it("one Connect group at a time: approving a move takes them out of the old one", async () => {
    await join("member", "obantoko", {}, "cLead", "member", "active");
    await as(db, login(A.admin), (x) => x("update circle_members set status = 'active' where person_id = $1 and circle_id = 'kuto'", [A.member]));
    expect((await one<{ n: number }>(db, "select count(*)::int n from circle_members where person_id = $1 and circle_id = 'obantoko'", [A.member])).n).toBe(0);
    await as(db, login(A.cLead), (x) => x("delete from circle_members where person_id = $1", [A.member]));
    expect((await one<{ n: number }>(db, "select count(*)::int n from circle_members where person_id = $1", [A.member])).n).toBe(1); // a lead can't remove them from another group
    await as(db, login(A.member), (x) => x("delete from circle_members where person_id = $1", [A.member]));
    await join("member", "obantoko", {}, "cLead");
    await join("member2", "obantoko", {}, "cLead");
  });
  it("the WhatsApp link is for its people and those who run it", async () => {
    await as(db, login(A.cLead), (x) => x("insert into circle_links (id, church_id, circle_id, data) values ('x', $1, 'obantoko', '{\"whatsapp\":\"https://chat\"}')", [CH]));
    const sees = async (w: Who) => (await as(db, login(A[w]), (x) => x("select * from circle_links"))).length;
    expect([await sees("member"), await sees("cLead"), await sees("admin"), await sees("worker")]).toEqual([1, 1, 1, 0]);
  });
  it("settings: the name by whoever runs Connect; Niche Leads chosen by the pastor or admin", async () => {
    await as(db, login(A.admin), (x) => x("select set_circle_settings($1, 'connect', '{\"name\":\"Cell\"}')", [CH]));
    await expect(as(db, login(A.member), (x) => x("select set_circle_settings($1, 'connect', '{\"name\":\"X\"}')", [CH]))).rejects.toThrow(/Only the pastorate/);
    await as(db, login(A.lead), (x) => x("select set_circle_settings($1, 'niche', $2::jsonb)", [CH, JSON.stringify({ on: true, leadIds: [A.nurse] })]));
    await expect(as(db, login(A.nurse), (x) => x("select set_circle_settings($1, 'niche', $2::jsonb)", [CH, JSON.stringify({ leadIds: [A.member] })]))).rejects.toThrow(/chooses the Niche Leads/);
    await as(db, login(A.nurse), (x) => x("select set_circle_settings($1, 'niche', '{\"name\":\"Careers\"}')", [CH]));
    expect((await one<{ p: any }>(db, "select profile p from churches where id = $1", [CH])).p).toMatchObject({ connect: { name: "Cell" }, niche: { on: true, name: "Careers", leadIds: [A.nurse] } });
  });
  it("the church's official group links: the pastorate and the admin set them, nobody else", async () => {
    const links = JSON.stringify({ links: [{ id: "a", platform: "telegram", url: "https://t.me/church", label: "News" }] });
    await as(db, login(A.lead), (x) => x("select set_circle_settings($1, 'official', $2::jsonb)", [CH, links]));
    await as(db, login(A.admin), (x) => x("select set_circle_settings($1, 'official', $2::jsonb)", [CH, links]));
    await expect(as(db, login(A.member), (x) => x("select set_circle_settings($1, 'official', $2::jsonb)", [CH, links]))).rejects.toThrow(/pastorate or the admin/);
    await expect(as(db, login(A.nurse), (x) => x("select set_circle_settings($1, 'official', $2::jsonb)", [CH, links]))).rejects.toThrow(/pastorate or the admin/); // a Niche Lead
    expect((await one<{ p: any }>(db, "select profile p from churches where id = $1", [CH])).p.official.links[0]).toMatchObject({ platform: "telegram", url: "https://t.me/church" });
  });
});

describe("the directory", () => {
  it("members see the key people, by rank, with a number only when that person shows it", async () => {
    const k = await dir("member", "key");
    expect(names(k)).toEqual(["Lead", "Keyshow", "Admin"]);
    expect(k.map((x: any) => x.phone ?? null)).toEqual([null, "08030000008", null]);
    expect(k[0].titles).toContain("Lead Pastor");
  });
  it("Connect members see each other's numbers; their own group only", async () => {
    const c = await dir("member", "connect");
    expect(names(c).sort()).toEqual(["Clead", "Member", "Member2"]);
    expect(phoneOf(c, "member2")).toBeTruthy();
    expect(c.find((x: any) => x.id === A.cLead).titles).toEqual(["Cell Lead, obantoko"]);
    expect(names(await dir("worker", "connect"))).toEqual(["Worker"]);
  });
  it("workers see their department (a unit counts as its department), with numbers", async () => {
    const d = await dir("worker", "dept");
    expect(names(d)).toEqual(["Head", "Worker"]);
    expect(phoneOf(d, "head")).toBeTruthy();
    expect(d[0].titles).toContain("Head of Media");
  });
  it("only heads, leads and those who see everyone may widen to Leaders and the Entire Church, with numbers", async () => {
    await expect(dir("worker", "church")).rejects.toThrow(/Only heads and leaders/);
    await expect(dir("member", "leaders")).rejects.toThrow(/Only heads and leaders/);
    const all = await dir("head", "church");
    expect(all.every((x: any) => x.phone)).toBe(true);
    expect(names(all)).not.toContain("Child"); expect(names(all)).not.toContain("Other");
    expect(names(await dir("cLead", "leaders"))).toEqual(["Lead", "Keyshow", "Admin", "Head", "Clead"]); // the pastorate, the admin, heads of department, then Connect leads
  });
  it("everyone can search by title, department, Connect, niche role and skill; no numbers they may not have", async () => {
    expect(names(await dir("member", "search", "associate pastor"))).toEqual(["Keyshow"]);
    expect(names(await dir("member", "search", "media"))).toEqual(["Head", "Worker"]);
    expect(names(await dir("worker", "search", "obantoko"))).toEqual(["Clead", "Member", "Member2"]);
    const n = await dir("worker", "search", "nurse");
    expect(names(n)).toEqual(["Nurse"]); expect(n[0].phone).toBeUndefined(); expect(n[0].niches).toEqual([{ name: "health", role: "Nurse" }]);
    expect(names(await dir("member", "search", "project management"))).toEqual(["Nurse"]);
    expect(await dir("member", "search", "c")).toEqual([]);
    await as(db, login(A.nurse), (x) => x("update people set prefs = '{\"inSkillSearch\":false}' where id = $1", [A.nurse]));
    expect(await dir("member", "search", "project management")).toEqual([]);
    expect((await dir("nurse", "search", "nurse"))[0].skills).toEqual(["project management"]); // their own still shows to them
  });
  it("niche members see names, roles and skills, not numbers", async () => {
    await join("worker", "health", { nicheRole: "Doctor" });
    const n = await dir("worker", "niche", undefined, "health");
    expect(names(n)).toEqual(["Worker", "Nurse"]); expect(phoneOf(n, "nurse")).toBeUndefined();
  });
  it("is for church members only, and never shows a child", async () => {
    await expect(as(db, login(A.other), (x) => x("select people_directory($1, 'key')", [CH]))).rejects.toThrow(/Sign in to your church/);
    expect(names(await dir("admin", "church"))).not.toContain("Child");
    await expect(as(db, login(A.member), (x) => x("select dir_entry($1, null::people, null, true, true)", [CH]))).rejects.toThrow(/permission/);
  });
});

describe("Connect suggestions", () => {
  it("tell the admin everyone with an area and no group, and a lead only those their areas suit", async () => {
    await as(db, login(A.member2), (x) => x("delete from circle_members where person_id = $1", [A.member2]));
    await db.query("update people set location = 'Asero' where id = $1", [A.worker]);
    const s = async (w: Who) => (await as(db, login(A[w]), (x) => x<{ s: any[] }>("select connect_suggestions($1) s", [CH])))[0].s.map((x: any) => x.name);
    expect(await s("admin")).toEqual(["Member2 T", "Worker T"]);
    await db.query("update people set location = 'Obantoko' where id = $1", [A.member2]);
    expect(await s("cLead")).toEqual(["Member2 T", "Worker T"]);
    await db.query("update people set location = 'Kuto' where id = $1", [A.member2]);
    expect(await s("cLead")).toEqual(["Worker T"]);
    expect(await s("member")).toEqual([]);
  });
});
