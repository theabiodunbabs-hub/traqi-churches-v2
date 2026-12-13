import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { freshDb, migration, one, rows } from "./db";
import columns from "../db-columns.json";

const root = fileURLToPath(new URL("../../", import.meta.url));
const file = (f: string) => readFileSync(root + f, "utf8").replace(/\r\n/g, "\n");

describe("the files to run in Supabase", () => {
  it("each round's file is the migration itself", () => {
    for (const [m, r] of [["0018_round10", 10], ["0019_round11", 11], ["0020_round12", 12], ["0021_round13", 13], ["0022_round14", 14], ["0023_round15", 15], ["0024_round16", 16], ["0025_round17", 17], ["0026_round18", 18]] as const) expect(file(`traqi-database-round-${r}.sql`)).toBe(migration(`${m}.sql`).replace(/\r\n/g, "\n"));
  });
  it("build the whole database, can be run again, and match the columns the app saves", async () => {
    const db = await freshDb();
    for (const m of ["0018_round10.sql", "0019_round11.sql", "0020_round12.sql", "0021_round13.sql", "0022_round14.sql", "0023_round15.sql", "0024_round16.sql", "0025_round17.sql", "0026_round18.sql"]) await db.exec(migration(m));
    for (const t of ["people", "equipment", "event_challenges", "registrations", "fund_requests", "budget_tasks", "equipment_issues", "stock_takes", "equipment_loans", "testimonies", "relationships", "child_safety", "child_custody", "child_checkins", "households", "altar_calls", "altar_responses", "pledges", "card_photos", "card_requests", "celebration_cards", "card_prefs", "inbox"]) {
      const has = (await rows<{ c: string }>(db, "select column_name c from information_schema.columns where table_schema = 'public' and table_name = $1", [t])).map((x) => x.c);
      for (const c of (columns as Record<string, string[]>)[t]) expect(has, `${t}.${c}`).toContain(c);
    }
    // The demo church loads into it, with invite names, challenges and equipment
    await db.exec(`create schema if not exists extensions; create function crypt(text, text) returns text language sql as $$ select $1 $$; create function gen_salt(text) returns text language sql as $$ select 'x' $$;
      alter table auth.users add column if not exists instance_id uuid, add column if not exists aud text, add column if not exists role text, add column if not exists encrypted_password text, add column if not exists email_confirmed_at timestamptz,
        add column if not exists raw_app_meta_data jsonb, add column if not exists updated_at timestamptz;
      create table auth.identities (id uuid primary key, user_id uuid, provider_id text, identity_data jsonb, provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);`);
    await db.exec(file("traqi-demo-church.sql").replace("create extension if not exists pgcrypto with schema extensions;", ""));
    const n = async (sql: string) => (await one<{ n: number }>(db, sql)).n;
    expect(await n("select count(*)::int n from people where user_id is not null and invite_code is null")).toBe(0);
    expect(await n("select count(*)::int n from people where invite_code is not null")).toBeGreaterThan(5);
    expect(await n("select count(*)::int n from event_challenges")).toBe(3);
    expect(await n("select count(*)::int n from equipment")).toBeGreaterThan(5);
    expect(await n("select count(*)::int n from registrations where data->>'invitedById' is not null")).toBeGreaterThan(10);
  });
});
