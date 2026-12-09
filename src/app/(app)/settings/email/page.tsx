"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarClock, CheckCircle2, Loader2, Mail, MoonStar, PauseCircle, Send } from "lucide-react";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { Button, Empty, Field, PageHeader, Panel, cx, inputCls, toast } from "@/components/ui";
import { dailyEmail, eventReminderEmail, monthlyEmail, mondayEmail, testEmail } from "@/lib/email/templates";
import { summaryFromState } from "@/lib/email/from-state";

const KINDS = [
  { k: "daily", name: "Daily email", when: "Every day at 7:00 AM", who: "Pastors, admin, and anyone who follows up or updates people" },
  { k: "monday", name: "Monday summary", when: "Mondays at 7:00 AM", who: "The lead pastor" },
  { k: "monthly", name: "Month-end report", when: "Last day of the month at 8:00 PM", who: "The lead pastor and admin" },
  { k: "event", name: "Event reminders", when: "7:00 AM, on the days you choose for each event", who: "People who registered with an email" },
] as const;
type K = (typeof KINDS)[number]["k"];

/**
 * Email: the church's own address (round 16), each sender's own name, what goes out and when, a preview of each, and a test.
 * Sending stays off until it's switched on in Vercel.
 */
export default function EmailSettings() {
  const { state, access, me, mode } = useStore();
  const [on, setOn] = useState<boolean | null>(null);
  const [pick, setPick] = useState<K>("monday");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (mode === "live") fetch("/api/email/test").then((r) => r.json()).then((x) => setOn(!!x.sendingOn)).catch(() => setOn(false)); else setOn(false); }, [mode]);
  const base = typeof window !== "undefined" ? location.origin : "https://traqi.space";
  const mail = useMemo(() => {
    const s = summaryFromState(state);
    const name = me?.firstName ?? "Pastor";
    const ev = state.events.find((e) => e.status === "published");
    return pick === "daily" ? dailyEmail(s, base, name) : pick === "monday" ? mondayEmail(s, base, name) : pick === "monthly" ? monthlyEmail(s, base, name)
      : ev ? eventReminderEmail(s.church, base, { ...ev, theme: ev.theme ?? ev.tagline }, me ? `${me.firstName} ${me.lastName}` : "Ada Obi", "RISE-7KQ2PM") : testEmail(s, base, name);
  }, [state, pick, me, base]);
  if (!access || !me) return null;
  const manages = access.isLead || access.can("roles.manage");
  const sends = manages || access.isPastoral || access.isAdmin || access.can("messages.bulk") || access.leads.size > 0;
  if (!sends) return <Empty title="For the church's leaders" body="Email settings are managed by the pastorate and the admin." />;

  const test = async () => {
    if (mode !== "live" || !supabase) return toast("In this preview, emails can't be sent. The preview below shows what it looks like.");
    setBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch("/api/email/test", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify({ churchId: state.church.id }) });
      const x = await r.json();
      if (!r.ok) toast(x.error ?? "That didn't work");
      else toast(x.status === "sent" ? `Sent to ${x.to}${x.from ? ` from ${x.from}` : ""}` : x.status === "skipped" ? "Sending is off, so nothing went out. It was recorded in the log." : `Not sent: ${x.status}`);
    } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="Email" sub="Your church's email address, your sending name, and the emails Traqi sends. All times are Lagos time." actions={manages || access.isPastoral || access.isAdmin ? <Button onClick={test} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Send me a test</Button> : undefined} />
      <div className={cx("mb-6 flex items-start gap-3 rounded-2xl p-4 ring-1", on ? "bg-good-soft ring-good/30" : "bg-glow-soft ring-glow/30")}>
        {on ? <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-good" /> : <PauseCircle size={20} className="mt-0.5 shrink-0 text-glow-ink" />}
        <div className="text-[14.5px]">
          {on === null ? "Checking…" : on ? <><b>Sending is on.</b> Emails go out through Resend. The free plan allows 100 a day; Traqi stops before that and records anything held back.</>
            : <><b>Sending is off.</b> Everything is built and scheduled, but nothing goes out until it&apos;s switched on in Vercel (EMAIL_SENDING=on with your Resend key). Until then, each email is recorded as &ldquo;skipped&rdquo; so you can see it would have gone.</>}
        </div>
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <SenderPanel churchId={state.church.id} slug={state.church.slug} churchName={state.church.name} live={mode === "live"} canEdit={manages} />
        <MyNamePanel />
      </div>

      {manages && <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-2">
          {KINDS.map((x) => (
            <button type="button" key={x.k} onClick={() => setPick(x.k)} className={cx("flex w-full gap-3 rounded-2xl p-4 text-left ring-1 transition", pick === x.k ? "bg-surface shadow-sm ring-2 ring-brand" : "bg-surface/60 ring-line hover:bg-surface")}>
              <span className={cx("flex size-10 shrink-0 items-center justify-center rounded-xl", pick === x.k ? "bg-brand text-white" : "bg-page text-ink-soft")}><Mail size={18} /></span>
              <span className="min-w-0"><b className="block text-[15px]">{x.name}</b><span className="flex items-center gap-1 text-[13px] text-ink-soft"><CalendarClock size={12} />{x.when}</span><span className="mt-0.5 block text-[12.5px] text-muted">{x.who}</span></span>
            </button>
          ))}
          <p className="flex items-center gap-2 px-1 pt-2 text-[13px] text-muted"><MoonStar size={14} /> Nothing is sent between 10:00 PM and 6:00 AM.</p>
          <p className="px-1 text-[13px] text-muted">Each person can switch these off from Messages, then &ldquo;How Traqi reaches you&rdquo;.</p>
        </div>
        <Panel title={<span className="truncate">Preview: {mail.subject}</span>}>
          <iframe title="Email preview" srcDoc={mail.html} className="h-[640px] w-full rounded-xl bg-[#f4f3f8] ring-1 ring-line" sandbox="" />
        </Panel>
      </div>}
    </div>
  );
}

type SenderForm = { handle: string; name: string; replyTo: string; domain: string; canEdit: boolean };
const RESERVED = ["admin", "support", "help", "hello", "info", "noreply", "no-reply", "postmaster", "abuse", "billing", "security", "traqi", "team", "mail", "dmarc", "send", "root"];
const handleOk = (h: string) => /^[a-z0-9][a-z0-9.-]{0,38}[a-z0-9]$/.test(h) && !RESERVED.includes(h);

/**
 * Round 16: the name and address the church's emails come from, e.g. The Heirs Church <heirs@traqi.church>.
 * Neither has to match the church's registered name. The lead pastor and the admin change it; everyone else sees it.
 */
function SenderPanel({ churchId, slug, churchName, live, canEdit }: { churchId?: string; slug: string; churchName: string; live: boolean; canEdit: boolean }) {
  const [f, setF] = useState<SenderForm>({ handle: slug, name: churchName, replyTo: "", domain: "traqi.church", canEdit });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!live || !supabase || !churchId) return;
    const sb = supabase;
    sb.auth.getSession().then(({ data }) => fetch(`/api/email/sender?churchId=${churchId}`, { headers: { Authorization: `Bearer ${data.session?.access_token}` } }))
      .then((r) => (r.ok ? r.json() : r.json().then((x) => Promise.reject(x.error))))
      .then((x: SenderForm) => setF(x)).catch((e) => setErr(typeof e === "string" ? e : "Couldn't load the church's email address"));
  }, [churchId, live]);
  const save = async () => {
    if (!handleOk(f.handle)) return toast("Use 2 to 40 lowercase letters, numbers, dots or dashes. Words like admin, support and hello are kept back.");
    if (f.name.trim().length < 2) return toast("Add the name people should see");
    if (!live || !supabase) return toast("In this preview nothing is saved. On the live site this changes the church's address.");
    setBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch("/api/email/sender", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify({ churchId, handle: f.handle, name: f.name, replyTo: f.replyTo }) });
      const x = await r.json();
      toast(r.ok ? `Emails now come from ${x.from}` : x.error ?? "That didn't save");
    } catch { toast("That didn't save. Check your connection."); } finally { setBusy(false); }
  };
  const edit = f.canEdit && canEdit;
  return (
    <Panel title="Your church's email address">
      {err && <p className="mb-3 rounded-xl bg-alert-soft px-3 py-2 text-[13.5px] text-alert">{err}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Name people see" hint="It doesn't have to be the registered name."><input className={inputCls} value={f.name} disabled={!edit} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="The Heirs Church" /></Field>
        <Field label="Address">
          <div className="flex items-center gap-1.5">
            <input className={inputCls} value={f.handle} disabled={!edit} onChange={(e) => setF({ ...f, handle: e.target.value.toLowerCase().replace(/[^a-z0-9.-]/g, "") })} placeholder="heirs" aria-label="The part before the @" />
            <span className="shrink-0 text-ink-soft">@{f.domain}</span>
          </div>
        </Field>
        <Field label="Replies go to" hint="When someone replies, it lands here. Leave it blank to use the church email in your profile."><input className={inputCls} type="email" value={f.replyTo} disabled={!edit} onChange={(e) => setF({ ...f, replyTo: e.target.value })} placeholder="office@gmail.com" /></Field>
      </div>
      <p className="mt-4 rounded-xl bg-page px-3 py-2.5 text-[14px] text-ink-soft ring-1 ring-line">People see: <b className="text-ink">{f.name || "Your church"} &lt;{f.handle || "yourchurch"}@{f.domain}&gt;</b></p>
      {edit ? <div className="mt-4"><Button variant="primary" onClick={() => void save()} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : null} Save</Button></div>
        : <p className="mt-3 text-[13px] text-muted">The lead pastor or the admin can change this.</p>}
    </Panel>
  );
}

/** Round 16: each sender's own name in front of the church's address, e.g. Pastor Tunde Bello <heirs@traqi.church>. */
function MyNamePanel() {
  const { me, updatePerson, state } = useStore();
  const [name, setName] = useState(me?.prefs?.emailName ?? "");
  if (!me) return null;
  const clean = name.replace(/[<>"\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  const save = () => {
    if (clean && clean.length < 2) return toast("Use at least 2 letters");
    updatePerson(me.id, { prefs: { ...(me.prefs ?? {}), emailName: clean || undefined } }, "self");
    toast(clean ? `Your emails will show ${clean}` : "Your emails will show the church's name");
  };
  return (
    <Panel title="Your sending name">
      <p className="mb-3 text-[14px] text-ink-soft">When you send an email from Messages, this name shows in front of the church&apos;s address. Leave it blank to use the church&apos;s name.</p>
      <Field label="Your name on emails"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder={`Pastor ${me.firstName} ${me.lastName}`} maxLength={60} /></Field>
      <p className="mt-3 rounded-xl bg-page px-3 py-2.5 text-[14px] text-ink-soft ring-1 ring-line">Your emails show: <b className="text-ink">{clean || state.church.name}</b></p>
      <div className="mt-4"><Button variant="primary" onClick={save} disabled={clean === (me.prefs?.emailName ?? "")}>Save</Button></div>
    </Panel>
  );
}
