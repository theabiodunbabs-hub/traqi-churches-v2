import { NextResponse } from "next/server";
import { ACCEPTED, admin, appUrl, cronAllowed, send, senderFor } from "@/lib/email/server";
import { emailMessage, type OutgoingMessage } from "@/lib/email/announce";
import { clearEventMedia } from "@/lib/cron/media";
import { briefEmail, dailyEmail, eventReminderEmail, lagosNow, mondayEmail, type BriefData, type EmailSummary } from "@/lib/email/templates";

export const dynamic = "force-dynamic";

/** 7:00 AM WAT every day: the daily email, the Monday summary on Mondays, and event reminders. */
export async function GET(req: Request) {
  if (!cronAllowed(req)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const db = admin();
  const now = lagosNow();
  const base = appUrl();
  const { data: churches } = await db.from("churches").select("id");
  const tally: Record<string, number> = {};
  const count = (k: string) => { tally[k] = (tally[k] ?? 0) + 1; };
  for (const c of churches ?? []) {
    const [{ data: s }, { data: who }, { data: rem }] = await Promise.all([
      db.rpc("email_summary", { c: c.id }), db.rpc("email_recipients", { c: c.id }), db.rpc("email_event_reminders", { c: c.id }),
    ]);
    if (!s) continue;
    const summary = s as EmailSummary;
    // Round 15: every email comes from the church's own address
    const sender = await senderFor(db, c.id);
    for (const r of (who ?? []) as { email: string; firstName: string; personId: string; kinds: string[] }[]) {
      if (r.kinds.includes("daily")) count(await send(db, c.id, "daily", r.email, dailyEmail(summary, base, r.firstName), sender));
      if (now.weekday === "Mon" && r.kinds.includes("monday")) count(await send(db, c.id, "monday", r.email, mondayEmail(summary, base, r.firstName), sender));
      // Round 13: the weekly pastor's brief, to every pastor
      if (now.weekday === "Mon" && r.kinds.includes("brief")) {
        const { data: b } = await db.rpc("email_brief", { c: c.id, pastor: r.personId });
        if (b) count(await send(db, c.id, "brief", r.email, briefEmail(summary, b as BriefData, base, r.firstName), sender));
      }
    }
    for (const x of (rem ?? []) as { event: Parameters<typeof eventReminderEmail>[2]; to: string; name: string; ticket: string }[]) {
      count(await send(db, c.id, "event_reminder", x.to, eventReminderEmail(summary.church, base, x.event, x.name, x.ticket), sender));
    }
    // Round 15: messages the sender chose to hold until morning go out now, once
    const since = new Date(Date.now() - 2 * 864e5).toISOString();
    const { data: due } = await db.from("announcements").select("id, by_id, data").eq("church_id", c.id).gte("data->>scheduledFor", since).lte("data->>scheduledFor", new Date().toISOString());
    for (const row of due ?? []) {
      const d = row.data as Omit<OutgoingMessage, "id">;
      if (!d.channels?.includes("email")) continue;
      const { count: done } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("ref", row.id).in("status", [...ACCEPTED, "skipped"]);
      if (done) continue;
      try { const r = await emailMessage(db, c.id, { ...d, id: row.id as string }, (row.by_id as string) ?? null); tally.message = (tally.message ?? 0) + r.sent; } catch { count("failed"); }
    }
  }
  // Event videos and pictures, 14 days after the event
  let mediaCleared = 0;
  try { mediaCleared = await clearEventMedia(db); } catch { /* try again tomorrow */ }
  // Entries removed more than 30 days ago are erased (the reason stays in the activity log)
  try { await db.rpc("purge_removed_people"); } catch { /* try again tomorrow */ }
  return NextResponse.json({ ok: true, mediaCleared, at: now, tally });
}
