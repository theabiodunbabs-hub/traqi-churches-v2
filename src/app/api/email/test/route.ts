import { NextResponse } from "next/server";
import { admin, appUrl, send, senderFor, sendingOn, signedIn } from "@/lib/email/server";
import { testEmail, type EmailSummary } from "@/lib/email/templates";

export const dynamic = "force-dynamic";

/** "Send me a test": goes only to the signed-in pastor or admin's own email, from the church's own address. */
export async function POST(req: Request) {
  let db;
  try { db = admin(); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  const { churchId } = (await req.clone().json().catch(() => ({}))) as { churchId?: string };
  const who = await signedIn(db, req, churchId ?? "");
  if (!who) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  if (!who.isPastoral && !who.isAdmin && !who.can("roles.manage")) return NextResponse.json({ error: "Only the pastorate or the admin can do this" }, { status: 403 });
  const to = who.me.email || who.authEmail;
  if (!to) return NextResponse.json({ error: "Add your email to your profile first" }, { status: 400 });
  const { data: s } = await db.rpc("email_summary", { c: churchId });
  const sender = await senderFor(db, churchId!, who.me.id);
  const status = await send(db, churchId!, "test", to, testEmail(s as EmailSummary, appUrl(), who.me.first_name), sender);
  return NextResponse.json({ status, to, from: sender.from, sendingOn: sendingOn() });
}

export async function GET() {
  return NextResponse.json({ sendingOn: sendingOn() });
}
