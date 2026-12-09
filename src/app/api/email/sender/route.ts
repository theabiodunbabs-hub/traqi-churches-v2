import { NextResponse } from "next/server";
import { admin, cleanName, EMAIL_RE, emailDomain, handleOk, senderFor, signedIn } from "@/lib/email/server";

export const dynamic = "force-dynamic";

/** The church's email address (round 16): anyone in the church can see it; the lead pastor and the admin change it. */
export async function GET(req: Request) {
  const churchId = new URL(req.url).searchParams.get("churchId") ?? "";
  let db;
  try { db = admin(); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  const who = await signedIn(db, req, churchId);
  if (!who) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  const { data: c } = await db.from("churches").select("name, slug, email_handle, email_name, email_reply_to").eq("id", churchId).single();
  const mine = await senderFor(db, churchId, who.me.id);
  return NextResponse.json({ handle: c?.email_handle ?? c?.slug ?? "", name: c?.email_name ?? c?.name ?? "", replyTo: c?.email_reply_to ?? "", domain: emailDomain(),
    canEdit: who.isLead || who.can("roles.manage"), myFrom: mine.from });
}

export async function POST(req: Request) {
  const { churchId, handle, name, replyTo } = (await req.json().catch(() => ({}))) as Record<string, string | undefined>;
  let db;
  try { db = admin(); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  const who = await signedIn(db, req, churchId ?? "");
  if (!who) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  if (!who.isLead && !who.can("roles.manage")) return NextResponse.json({ error: "Only the lead pastor or the admin can change this" }, { status: 403 });
  const h = String(handle ?? "").trim().toLowerCase();
  if (!handleOk(h)) return NextResponse.json({ error: "Use 2 to 40 lowercase letters, numbers, dots or dashes, starting and ending with a letter or number. Words like admin, support and hello are kept back." }, { status: 400 });
  const n = cleanName(String(name ?? ""));
  if (n.length < 2) return NextResponse.json({ error: "Add the name people should see" }, { status: 400 });
  const r = String(replyTo ?? "").trim();
  if (r && !EMAIL_RE.test(r)) return NextResponse.json({ error: "That reply email doesn't look right" }, { status: 400 });
  const { error } = await db.from("churches").update({ email_handle: h, email_name: n, email_reply_to: r || null }).eq("id", churchId!);
  if (error?.code === "23505") return NextResponse.json({ error: `${h}@${emailDomain()} is taken by another church. Try another.` }, { status: 409 });
  if (error?.code === "42703") return NextResponse.json({ error: "Run traqi-database-round-16.sql in Supabase first" }, { status: 500 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await db.from("activity_log").insert({ church_id: churchId, actor_id: who.me.id, action: `changed the church's email address to ${h}@${emailDomain()}` });
  return NextResponse.json({ ok: true, from: (await senderFor(db, churchId!)).from });
}
