/**
 * The real database in memory (PGlite), built from the real migrations, so privacy rules, triggers and
 * functions are tested as they run on Supabase. Signed-in people are played with `as(userId, fn)`.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const dir = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));
/** gen_random_uuid is built in now, so pgcrypto (not in PGlite) isn't needed. */
export const migration = (name: string) => readFileSync(dir + name, "utf8").replace(/create extension if not exists "pgcrypto";/g, "");
export const migrations = () => readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

/** What Supabase provides around the app's own tables. */
const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, created_at timestamptz not null default now(), raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(n text) returns text[] language sql immutable as $$ select string_to_array(n, '/') $$;
  create publication supabase_realtime;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

export type Db = PGlite;
/** Every migration up to (and including) the one starting with `upTo`. */
export async function freshDb(upTo = "9999"): Promise<Db> {
  const db = await PGlite.create({ extensions: { pg_trgm } });
  await db.exec(SUPABASE);
  for (const f of migrations()) {
    if (f.slice(0, 4) > upTo) break;
    try { await db.exec(migration(f)); } catch (e) { throw new Error(`${f}: ${(e as Error).message}`); }
  }
  return db;
}

/** Run as a signed-in account (or the public, with null), with the privacy rules on. */
export async function as<T>(db: Db, user: string | null, fn: (q: <R = Record<string, unknown>>(sql: string, args?: unknown[]) => Promise<R[]>) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user ?? ""]);
    await tx.exec(`set local role ${user ? "authenticated" : "anon"}`);
    return fn(async <R,>(sql: string, args: unknown[] = []) => (await tx.query<R>(sql, args)).rows);
  }) as Promise<T>;
}
export const rows = async <R = Record<string, unknown>>(db: Db, sql: string, args: unknown[] = []) => (await db.query<R>(sql, args)).rows;
export const one = async <R = Record<string, unknown>>(db: Db, sql: string, args: unknown[] = []) => (await rows<R>(db, sql, args))[0];
