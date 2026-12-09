import { NextResponse } from "next/server";
import { admin, webhookAllowed } from "@/lib/email/server";

export const dynamic = "force-dynamic";

/**
 * Round 16: Resend tells Traqi what happened to each email after it was sent: delivered, delayed, bounced,
 * marked as spam, or failed. Set this address up in Resend (Webhooks) with RESEND_WEBHOOK_SECRET in Vercel.
 * A later report never undoes a final one (a "delayed" that arrives after "delivered" is ignored).
 */
const MAP: Record<string, string> = {
  "email.delivered": "delivered", "email.delivery_delayed": "delayed", "email.bounced": "bounced", "email.complained": "complained", "email.failed": "failed",
};
const FINAL = ["delivered", "bounced", "complained", "failed"];

export async function POST(req: Request) {
  const body = await req.text();
  if (!(await webhookAllowed(req.headers, body))) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const e = JSON.parse(body || "{}") as { type?: string; created_at?: string; data?: { email_id?: string; bounce?: { message?: string; subType?: string }; failed?: { reason?: string } } };
  const status = MAP[e.type ?? ""];
  const id = e.data?.email_id;
  if (!status || !id) return NextResponse.json({ ok: true, ignored: e.type });
  const db = admin();
  const at = e.created_at ?? new Date().toISOString();
  const { data: row } = await db.from("email_log").select("id, status").eq("resend_id", id).maybeSingle();
  if (!row) return NextResponse.json({ ok: true, unknown: id });
  // Delivered stays delivered (except a spam report); bounced and failed are final
  if (FINAL.includes(row.status as string) && !(row.status === "delivered" && status === "complained")) return NextResponse.json({ ok: true, kept: row.status });
  const detail = status === "bounced" ? (e.data?.bounce?.message ?? "The receiving server refused it") : status === "failed" ? (e.data?.failed?.reason ?? "Resend couldn't send it")
    : status === "complained" ? "The person marked it as spam" : status === "delayed" ? "Delayed: the receiving server asked Resend to try again later" : null;
  await db.from("email_log").update({ status, event_at: at, ...(status === "delivered" ? { delivered_at: at } : {}), ...(detail ? { detail: detail.slice(0, 300) } : {}) }).eq("id", row.id);
  return NextResponse.json({ ok: true, status });
}
