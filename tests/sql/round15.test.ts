import { beforeAll, describe, expect, it } from "vitest";
import { as, freshDb, migration, one, rows, type Db } from "./db";

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: Db;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CH = u(900), CH2 = u(901), CH3 = u(902);
const A = { lead: u(1), admin: u(2), head: u(3), member: u(4), member2: u(5), member3: u(6), child: u(7), other: u(8) };
type Who = keyof typeof A;
const login = (id: string) => id.replace(/(\d{3})$/, (x) => String(Number(x) + 100).padStart(3, "0"));
const DEPT = u(700), DEPT2 = u(701);
let n = 0;
const dm = (from: Who, to: Who, body = "Hello there", more: object = {}) =>
  as(db, login(A[from]), (x) => x("insert into inbox (id, church_id, person_id, from_id, data) values ($1, $2, $3, $4, $5::jsonb)", [`m${++n}`, CH, A[to], A[from], JSON.stringify({ body, ...more })]));
const announce = (who: Who, audience: object) =>
  as(db, login(A[who]), (x) => x("insert into announcements (id, church_id, by_id, data) values ($1, $2, $3, $4::jsonb)", [`an${++n}`, CH, A[who], JSON.stringify({ title: "Hi", body: "Hello", audience, channels: ["app"] })]));

beforeAll(async () => {
  db = await freshDb("0022");
  await db.exec(migration("0023_round15.sql"));
  await db.exec(migration("0023_round15.sql"));
  await db.query("insert into churches (id, name, slug) values ($1, 'The S Church Global', 'thescglobal'), ($2, 'Other', 'other'), ($3, 'Admin Church', 'admin')", [CH, CH2, CH3]);
  const ppl: [Who, string, boolean][] = [["lead", "Lead", false], ["admin", "Admin", false], ["head", "Head", false], ["member", "Ada", false], ["member2", "Bola", false], ["member3", "Chi", false], ["child", "Kid", true], ["other", "Other", false]];
  for (const [k, name, child] of ppl) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [login(A[k]), `${k}@x.com`]);
    await db.query("insert into people (id, church_id, first_name, last_name, gender, phone, user_id, is_child, stage) values ($1, $2, $3, 'T', 'M', $4, $5, $6, 'member')",
      [A[k], k === "other" ? CH2 : CH, name, `0803${String(Number(A[k].slice(-3))).padStart(7, "0")}`, login(A[k]), child]);
  }
  const roles: [string, number, Who[], string][] = [["lead", 800, ["lead"], "{}"], ["admin", 802, ["admin"], "{roles.manage,groups.manage,people.view}"], ["member", 804, ["member", "member2", "member3", "head"], "{}"]];
  for (const [k, id, who, perms] of roles) {
    await db.query("insert into roles (id, church_id, key, name, permissions) values ($1, $2, $3, $4, $5)", [u(id), CH, k, k, perms]);
    for (const w of who) await db.query("insert into role_assignments (church_id, person_id, role_id, scope_type) values ($1, $2, $3, 'church')", [CH, A[w], u(id)]);
  }
  await db.query("insert into groups (id, church_id, name, kind) values ($1, $3, 'Media', 'department'), ($2, $3, 'Choir', 'department')", [DEPT, DEPT2, CH]);
  await db.query("insert into group_members (group_id, person_id, church_id, is_leader) values ($1, $2, $3, true), ($1, $4, $3, false)", [DEPT, A.head, CH, A.member]);
}, 240000);

describe("each church's email address", () => {
  it("starts as the church's slug; a kept-back word gets 4 letters added", async () => {
    const r = await rows<{ slug: string; email_handle: string }>(db, "select slug, email_handle from churches order by slug");
    expect(r.find((x) => x.slug === "thescglobal")!.email_handle).toBe("thescglobal");
    expect(r.find((x) => x.slug === "admin")!.email_handle).toMatch(/^admin-[0-9a-f]{4}$/);
  });
  it("can become anything not taken, like heirs, but never a kept-back word or another church's", async () => {
    await db.query("update churches set email_handle = 'heirs', email_name = 'The Heirs Church' where id = $1", [CH]);
    await expect(db.query("update churches set email_handle = 'heirs' where id = $1", [CH2])).rejects.toThrow(/unique|duplicate/);
    await expect(db.query("update churches set email_handle = 'support' where id = $1", [CH2])).rejects.toThrow(/email_handle_shape/);
    await expect(db.query("update churches set email_handle = 'Bad Name' where id = $1", [CH2])).rejects.toThrow(/email_handle_shape/);
  });
});

describe("the Inbox", () => {
  it("any member can message any other adult in the church; the name and time come from the database", async () => {
    await dm("member", "member2", "Hi Bola", { fromName: "Pastor Fake", at: "2001-01-01T00:00:00Z" });
    const r = await one<{ data: any }>(db, "select data from inbox where person_id = $1", [A.member2]);
    expect([r.data.fromName, r.data.toName, r.data.body]).toEqual(["Ada T", "Bola T", "Hi Bola"]);
    expect(r.data.at.startsWith("2001")).toBe(false);
  });
  it("nobody sends in someone else's name, to a child, to another church, or an empty message", async () => {
    await expect(as(db, login(A.member), (x) => x("insert into inbox (id, church_id, person_id, from_id, data) values ('f1', $1, $2, $3, '{\"body\":\"x\"}')", [CH, A.member2, A.member3]))).rejects.toThrow(/row-level security/);
    await expect(dm("member", "child")).rejects.toThrow(/row-level security/);
    await expect(dm("member", "other")).rejects.toThrow(/row-level security/);
    await expect(dm("member", "member2", "   ")).rejects.toThrow(/Write a message/);
  });
  it("only the two people in a conversation read it; only the one it's for marks it read, and nothing else changes", async () => {
    const seen = async (who: Who) => (await as(db, login(A[who]), (x) => x<{ id: string }>("select id from inbox"))).length;
    expect(await seen("member2")).toBe(1);
    expect(await seen("member")).toBe(1);
    expect(await seen("member3")).toBe(0);
    expect(await seen("lead")).toBe(0);
    await as(db, login(A.member2), (x) => x("update inbox set read_at = now(), data = data || '{\"body\":\"changed\"}' where person_id = $1", [A.member2]));
    const r = await one<{ data: any; read_at: string }>(db, "select data, read_at from inbox where person_id = $1", [A.member2]);
    expect(r.read_at).toBeTruthy();
    expect(r.data.body).toBe("Hi Bola");
    await as(db, login(A.member), (x) => x("update inbox set read_at = null where person_id = $1", [A.member2]));
    expect((await one<{ read_at: string }>(db, "select read_at from inbox where person_id = $1", [A.member2])).read_at).toBeTruthy();
  });
  it("a message sent to many (by the server) reaches each person, and doesn't fill the sender's own Inbox", async () => {
    await db.query("insert into inbox (id, church_id, person_id, from_id, message_id, data) values ('an1|3', $1, $2, $3, 'an1', '{\"title\":\"Sunday\",\"body\":\"See you\"}')", [CH, A.member3, A.admin]);
    expect((await as(db, login(A.member3), (x) => x<{ data: any }>("select data from inbox")))[0].data.fromName).toBe("Admin T");
    expect(await as(db, login(A.admin), (x) => x("select id from inbox"))).toHaveLength(0);
  });
  it("stops anyone sending more than 30 messages an hour", async () => {
    for (let i = 0; i < 30; i++) await dm("member3", "member", `Message ${i}`);
    await expect(dm("member3", "member", "One too many")).rejects.toThrow(/a lot of messages/);
  });
});

describe("messages from Messages (announcements)", () => {
  it("the pastorate and the admin send to anyone; a head only to their own department; a member not at all", async () => {
    await announce("lead", { type: "all" });
    await announce("admin", { type: "people", ids: [A.member] });
    await announce("head", { type: "group", id: DEPT });
    await expect(announce("head", { type: "group", id: DEPT2 })).rejects.toThrow(/row-level security/);
    await expect(announce("head", { type: "all" })).rejects.toThrow(/row-level security/);
    await expect(announce("member", { type: "all" })).rejects.toThrow(/row-level security/);
  });
  it("can name people and email addresses, so members don't read them (theirs come to the Inbox)", async () => {
    expect(await as(db, login(A.member), (x) => x("select id from announcements"))).toHaveLength(0);
    expect((await as(db, login(A.admin), (x) => x("select id from announcements"))).length).toBe(3);
    expect(await as(db, login(A.head), (x) => x("select id from announcements"))).toHaveLength(1);
  });
});

describe("delivery", () => {
  it("shows the sender, the pastorate and the admin each email's latest state and who read it in their Inbox; not members", async () => {
    await db.query("insert into announcements (id, church_id, by_id, data) values ('an1', $1, $2, '{\"title\":\"Sunday\",\"body\":\"See you\",\"audience\":{\"type\":\"all\"},\"channels\":[\"email\",\"app\"]}') on conflict do nothing", [CH, A.admin]);
    await db.query("update people set email = 'chi@x.com' where id = $1", [A.member3]);
    await db.query(`insert into email_log (church_id, kind, to_email, subject, status, ref, resend_id, at) values
      ($1, 'message', 'chi@x.com', 'Sunday', 'capped', 'an1', null, now() - interval '1 hour'),
      ($1, 'message', 'chi@x.com', 'Sunday', 'sent', 'an1', 'r1', now()),
      ($1, 'message', 'guest@gmail.com', 'Sunday', 'bounced', 'an1', 'r2', now())`, [CH]);
    await db.query("update email_log set status = 'delivered', delivered_at = now() where resend_id = 'r1'");
    const d = (await as(db, login(A.admin), (x) => x<{ d: any }>("select message_delivery($1, 'an1') d", [CH])))[0].d;
    expect(d.emails.map((e: any) => [e.to, e.status, e.name ?? null])).toEqual([["chi@x.com", "delivered", "Chi T"], ["guest@gmail.com", "bounced", null]]);
    expect(d.emails[0].deliveredAt).toBeTruthy();
    expect(d.inbox).toHaveLength(1);
    expect(d.inbox[0].name).toBe("Chi T");
    expect((await as(db, login(A.lead), (x) => x<{ d: any }>("select message_delivery($1, 'an1') d", [CH])))[0].d.emails).toHaveLength(2);
    await expect(as(db, login(A.member), (x) => x("select message_delivery($1, 'an1')", [CH]))).rejects.toThrow(/Only the sender/);
  });
});
