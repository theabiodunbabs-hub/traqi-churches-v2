/**
 * Server-only: sending through Resend, with the safety rails.
 * - Nothing is sent unless EMAIL_SENDING=on (and RESEND_API_KEY is set). Until then every email is logged as "skipped".
 * - No emails in quiet hours (10:00 PM to 6:00 AM WAT), except tests.
 * - Stops before the daily limit (EMAIL_DAILY_CAP, or Resend's free 100 a day).
 * - Round 16: each church sends from its own address, "Name" <handle@traqi.church>, with replies going to the church.
 * Keys live only in Vercel's environment settings, never in the code.
 */
import { createClient } from "@supabase/supabase-js";
import { FREE_DAILY_CAP, lagosNow, quietHours, type Email, type EmailKind } from "./templates";

export const sendingOn = () => process.env.EMAIL_SENDING === "on" && !!process.env.RESEND_API_KEY;
export const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || "https://traqi.church").replace(/\/$/, "");
/** Raise this in Vercel after upgrading Resend (e.g. 1600 on Pro). */
const DAILY_CAP = () => Number(process.env.EMAIL_DAILY_CAP || FREE_DAILY_CAP);
export const emailDomain = () => process.env.EMAIL_DOMAIN || "traqi.church";

export type Sender = { from: string; replyTo?: string };
export const RESERVED_HANDLES = ["admin", "support", "help", "hello", "info", "noreply", "no-reply", "postmaster", "abuse", "billing", "security", "traqi", "team", "mail", "dmarc", "send", "root"];
/** The part before the @: 2 to 40 lowercase letters, numbers, dots or dashes, starting and ending with a letter or number. */
export const handleOk = (h: string) => /^[a-z0-9][a-z0-9.-]{0,38}[a-z0-9]$/.test(h) && !RESERVED_HANDLES.includes(h);
/** A display name that can't break the From line. */
export const cleanName = (s: string) => s.replace(/[<>"\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
export const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
/** Statuses of an email Resend accepted (each counts toward the daily limit). Resend reports the later ones (round 16). */
export const ACCEPTED = ["sent", "delivered", "delayed", "bounced", "complained"];

export function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("SUPABASE_SECRET_KEY is not set in Vercel");
  return createClient(url, key, { auth: { persistSession: false } });
}
export type DB = ReturnType<typeof admin>;

let sentToday: number | null = null;
async function countToday(db: DB) {
  if (sentToday !== null) return sentToday;
  const since = new Date(Date.now() - 24 * 36e5).toISOString();
  const { count } = await db.from("email_log").select("id", { count: "exact", head: true }).in("status", ACCEPTED).gte("at", since);
  sentToday = count ?? 0;
  return sentToday;
}

/**
 * How a church's emails are signed: "The Heirs Church" <heirs@traqi.church>, replies to the church's own inbox.
 * With a sender, their own sending name (Settings, then Email) goes in front instead: "Pastor Tunde Bello" <heirs@traqi.church>.
 */
export async function senderFor(db: DB, churchId: string | null, personId?: string | null): Promise<Sender> {
  const fallback = { from: process.env.EMAIL_FROM || `Traqi <hello@${emailDomain()}>` };
  if (!churchId) return fallback;
  const { data: c } = await db.from("churches").select("name, slug, email_handle, email_name, email_reply_to, profile").eq("id", churchId).maybeSingle();
  if (!c) return fallback;
  let name = cleanName(c.email_name || c.name || "");
  if (personId) {
    const { data: p } = await db.from("people").select("prefs").eq("id", personId).eq("church_id", churchId).maybeSingle();
    const mine = cleanName(((p?.prefs as { emailName?: string } | null)?.emailName) ?? "");
    if (mine.length >= 2) name = mine;
  }
  const handle = c.email_handle && handleOk(c.email_handle) ? c.email_handle : c.slug;
  const replyTo = c.email_reply_to || (c.profile as { email?: string } | null)?.email || undefined;
  return { from: `"${name || "Your church"}" <${handle}@${emailDomain()}>`, replyTo: replyTo && EMAIL_RE.test(replyTo) ? replyTo : undefined };
}

/** The signed-in person in this church, and what their roles allow. Null when not signed in or not in the church. */
export async function signedIn(db: DB, req: Request, churchId: string) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token || !churchId) return null;
  const { data: u } = await db.auth.getUser(token);
  if (!u.user) return null;
  const { data: me } = await db.from("people").select("id, first_name, last_name, email, prefs").eq("church_id", churchId).eq("user_id", u.user.id).maybeSingle();
  if (!me) return null;
  const { data: ra } = await db.from("role_assignments").select("until, pending, roles(key, permissions)").eq("church_id", churchId).eq("person_id", me.id);
  const roles = (ra ?? [])
    .filter((r) => (!r.pending || (r.pending as { action?: string }).action === "remove") && (!r.until || Date.parse(r.until as string) > Date.now()))
    .map((r) => r.roles as unknown as { key: string; permissions: string[] | null } | null).filter((r): r is { key: string; permissions: string[] | null } => !!r);
  const keys = new Set(roles.map((r) => r.key));
  const can = (perm: string) => keys.has("lead") || roles.some((r) => (r.permissions ?? []).includes(perm));
  const isLead = keys.has("lead"), isPastoral = isLead || keys.has("pastor"), isAdmin = keys.has("admin");
  /** May send to anyone: the pastorate, the admin, or messages.bulk (as the database's sends_messages). */
  const sendsToAll = isPastoral || isAdmin || can("messages.bulk");
  return { me, can, isLead, isPastoral, isAdmin, sendsToAll, authEmail: u.user.email };
}

export async function send(db: DB, churchId: string | null, kind: EmailKind, to: string, mail: Email, sender?: Sender): Promise<"sent" | "skipped" | "failed" | "capped" | "quiet"> {
  const log = (status: string, detail?: string, resendId?: string) => db.from("email_log").insert({ church_id: churchId, kind, to_email: to, subject: mail.subject, status, detail, ...(resendId ? { resend_id: resendId } : {}) });
  if (kind !== "test" && kind !== "ticket" && quietHours(lagosNow().hour)) { await log("quiet"); return "quiet"; }
  if (!sendingOn()) { await log("skipped", "Email sending is off"); return "skipped"; }
  if ((await countToday(db)) >= DAILY_CAP() - 5) { await log("capped", "Daily limit reached"); return "capped"; }
  const from = sender?.from || process.env.EMAIL_FROM || `Traqi <hello@${emailDomain()}>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, reply_to: sender?.replyTo, to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
  });
  if (!r.ok) { await log("failed", (await r.text()).slice(0, 300)); return "failed"; }
  sentToday = (sentToday ?? 0) + 1;
  const { id } = (await r.json().catch(() => ({}))) as { id?: string };
  await log("sent", undefined, id);
  return "sent";
}

/** Many emails from one church at once, through Resend's batch API (up to 100 per call). Quiet hours are the caller's job. */
export async function sendBatch(db: DB, churchId: string, kind: EmailKind, items: { to: string; mail: Email }[], sender: Sender, ref?: string) {
  const log = async (rows: { to: string; mail: Email }[], status: string, detail?: string, ids?: (string | undefined)[]) => {
    for (let i = 0; i < rows.length; i += 500) {
      await db.from("email_log").insert(rows.slice(i, i + 500).map((x, k) => ({ church_id: churchId, kind, to_email: x.to, subject: x.mail.subject, status, detail, ref, ...(ids?.[i + k] ? { resend_id: ids[i + k] } : {}) })));
    }
  };
  const tally = { sent: 0, held: 0, failed: 0, error: undefined as string | undefined };
  if (!items.length) return tally;
  if (!sendingOn()) { await log(items, "skipped", "Email sending is off"); tally.held = items.length; tally.error = "Email sending is switched off (EMAIL_SENDING in Vercel)"; return tally; }
  const room = Math.max(0, DAILY_CAP() - 5 - (await countToday(db)));
  const now = items.slice(0, room), later = items.slice(room);
  if (later.length) { await log(later, "capped", "Daily limit reached"); tally.held += later.length; tally.error = "The daily email limit was reached"; }
  for (let i = 0; i < now.length; i += 100) {
    const chunk = now.slice(i, i + 100);
    const r = await fetch("https://api.resend.com/emails/batch", {
      method: "POST", headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(chunk.map((x) => ({ from: sender.from, reply_to: sender.replyTo, to: [x.to], subject: x.mail.subject, html: x.mail.html, text: x.mail.text }))),
    });
    if (!r.ok) { const d = (await r.text()).slice(0, 300); await log(chunk, "failed", d); tally.failed += chunk.length; tally.error = d; continue; }
    sentToday = (sentToday ?? 0) + chunk.length; tally.sent += chunk.length;
    // Resend answers with one id per email, in order: kept so its delivery reports can be matched
    const { data } = (await r.json().catch(() => ({}))) as { data?: { id?: string }[] };
    await log(chunk, "sent", undefined, (data ?? []).map((x) => x.id));
  }
  return tally;
}

/**
 * Round 16: Resend's delivery reports arrive signed (Svix). True when the signature matches RESEND_WEBHOOK_SECRET
 * and the report is less than 5 minutes old.
 */
export async function webhookAllowed(headers: Headers, body: string) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const id = headers.get("svix-id"), ts = headers.get("svix-timestamp"), sig = headers.get("svix-signature");
  if (!secret || !id || !ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const { createHmac, timingSafeEqual } = await import("node:crypto");
  const want = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${body}`).digest();
  return sig.split(" ").some((s) => {
    const got = Buffer.from(s.split(",")[1] ?? "", "base64");
    return got.length === want.length && timingSafeEqual(got, want);
  });
}

/** Vercel calls the cron routes with this secret. */
export const cronAllowed = (req: Request) => !!process.env.CRON_SECRET && req.headers.get("authorization") === `Bearer ${process.env.CRON_SECRET}`;
