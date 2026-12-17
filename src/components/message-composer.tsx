"use client";

/**
 * Messages › Announcements (round 16): one message, to one person, several, a group or the whole church, and to email
 * addresses typed in by hand. Sent by Email (from the church's own address, in a design), In Traqi (each person's Inbox)
 * and WhatsApp (a send list for the sender's phone). Each ticked way has its own preview.
 * The pastorate, the admin and messages.bulk send to anyone; a head only to their own department.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { BookmarkPlus, Check, Monitor, CheckCheck, Copy, Mail, Megaphone, MoonStar, RefreshCw, Search, Send, Smartphone, Users, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { WhatsAppIcon } from "./care";
import { Badge, Button, Empty, Field, Panel, Sheet, Toggle, confirmAsk, cx, inputCls, toast } from "./ui";
import { ago, fill, fullName, hhmm12, shortDate, waLink } from "@/lib/format";
import { DEFAULT_TEMPLATES } from "@/lib/templates";
import { EMAIL_DESIGNS, designStarter, isStarter, personalise, whatsappText } from "@/lib/email/templates";
import { messageEmail, type MessageEvent } from "@/lib/email/designs";
import type { Announcement, EmailDesign, MessageChannel, Person } from "@/lib/types";

const lagosHour = () => Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" }).format(new Date()));
const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const parseEmails = (t: string) => { const parts = t.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean); return { ok: [...new Set(parts.filter((x) => EMAIL_RE.test(x)))], bad: parts.filter((x) => !EMAIL_RE.test(x)) }; };

type Draft = { title: string; body: string; audience: Announcement["audience"]; channels: MessageChannel[]; template: EmailDesign; eventId?: string };
type Result = { reach: number; app?: number; email?: { sent: number; held: number; failed: number; reach: number; noEmail: number; from: string; error?: string }; scheduled?: boolean; whatsapp?: { name: string; phone: string }[]; errors: string[]; demo?: boolean };
const CHANNELS: [MessageChannel, string][] = [["email", "Email"], ["app", "In Traqi"], ["whatsapp", "WhatsApp"]];

export function MessageComposer() {
  const { state, access, me, put, putMany, newId, mode } = useStore();
  const canAll = !!access && (access.isPastoral || access.isLead || access.isAdmin || access.can("messages.bulk"));
  const myGroups = state.groups.filter((g) => access?.leads.has(g.id));
  const params = typeof window !== "undefined" ? new URLSearchParams(location.search) : null;
  const ev = state.events.find((e) => e.id === params?.get("event"));
  const toId = params?.get("tab") !== "inbox" ? params?.get("to") : null;
  // From search: "message choir" picks that group; "message everyone" the whole church (for those who may)
  const toGroup = state.groups.find((g) => g.id === params?.get("group") && (canAll || access?.leads.has(g.id)));
  const toAll = canAll && params?.get("all") === "1";
  // Each design starts the message with a greeting and a sign-off; all of it can be changed
  const starterFor = (design: EmailDesign, eventId?: string) => {
    const e = state.events.find((x) => x.id === eventId);
    return { sender: me?.prefs?.emailName?.trim() || (me ? fullName(me) : ""), church: state.church.name, event: design === "event" && e ? { title: e.title } : null };
  };
  const first: EmailDesign = ev ? "event" : toId ? "note" : "bulletin";
  const [a, setA] = useState<Draft>(() => ({
    title: ev ? ev.title : "", body: designStarter(first, starterFor(first, ev?.id)),
    // Chosen people or email addresses first, so nothing goes to the whole church by default
    audience: toGroup ? { type: "group", id: toGroup.id } : toAll ? { type: "all" } : canAll ? { type: "people", ids: toId ? [toId] : [] } : { type: "group", id: myGroups[0]?.id },
    channels: toId ? ["email", "app"] : ["app", "email"], template: ev ? "event" : toId ? "note" : "bulletin", eventId: ev?.id,
  }));
  const [emailsText, setEmailsText] = useState("");
  const [q, setQ] = useState("");
  const [view, setView] = useState<MessageChannel>("email");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [from, setFrom] = useState<string | null>(null);
  const [hold, setHold] = useState(false);
  const [tracking, setTracking] = useState<Announcement | null>(null);
  useEffect(() => {
    if (mode !== "live" || !supabase || !state.church.id) return;
    supabase.auth.getSession().then(({ data }) => fetch(`/api/email/sender?churchId=${state.church.id}`, { headers: { Authorization: `Bearer ${data.session?.access_token}` } }))
      .then((r) => (r.ok ? r.json() : null)).then((x) => x?.myFrom && setFrom(x.myFrom)).catch(() => {});
  }, [mode, state.church.id]);

  const people = useMemo(() => state.people.filter((p) => !p.isChild && !p.inactive && !p.removed), [state.people]);
  if (!access || !me) return null;
  if (!canAll && !myGroups.length) return <Empty title="Announcements" body="The pastorate, the admin and heads of department send messages here. Your own Inbox is in the Inbox tab." icon={<Megaphone size={26} />} />;

  const picked = a.audience.type === "people" ? (a.audience.ids ?? []).map((id) => people.find((p) => p.id === id)).filter((p): p is Person => !!p) : [];
  const emails = parseEmails(emailsText);
  // Who it reaches, worked out the same way as the server
  const list: Person[] = (() => {
    const willing = people.filter((p) => !p.prefs?.noAnnouncements);
    const t = a.audience;
    if (t.type === "all") return willing;
    if (t.type === "people") return picked;
    if (t.type === "group") { const g = state.groups.find((x) => x.id === t.id); return willing.filter((p) => g?.memberIds.includes(p.id) || g?.leaderIds.includes(p.id)); }
    if (t.type === "stage") return willing.filter((p) => p.stage === t.id);
    if (t.type === "programme") { const ids = new Set(state.enrolments.filter((e) => e.programmeId === t.id).map((e) => e.personId)); return willing.filter((p) => ids.has(p.id)); }
    return [];
  })();
  const eventRegs = a.audience.type === "event" ? state.registrations.filter((r) => r.eventId === a.audience.id && r.status === "confirmed") : [];
  const reach = (a.audience.type === "event" ? eventRegs.length : list.length) + (canAll ? emails.ok.length : 0);
  const withEmail = a.audience.type === "event" ? eventRegs.filter((r) => r.email).length : list.filter((p) => p.email).length;
  // Every email address it goes to, once each, so the sender sees exactly who gets it
  // A typed-in address that belongs to someone in the church gets their name, here and in the email
  const byEmail = new Map(people.filter((p) => p.email).map((p) => [p.email!.trim().toLowerCase(), p] as const));
  const mailList = (() => {
    const seen = new Set<string>(); const out: { name: string; email: string; firstName: string }[] = [];
    const add = (name: string, firstName: string, email?: string) => { const k = email?.trim().toLowerCase(); if (!k || seen.has(k)) return; seen.add(k); out.push({ name, firstName, email: email!.trim() }); };
    if (a.audience.type === "event") eventRegs.forEach((r) => add(r.name, r.firstName || r.name.split(" ")[0], r.email)); else list.forEach((p) => add(fullName(p), p.firstName, p.email));
    if (canAll) emails.ok.forEach((e) => { const p = byEmail.get(e.toLowerCase()); add(p ? fullName(p) : "", p?.firstName ?? "", e); });
    return out;
  })();
  const noEmail = (a.audience.type === "event" ? eventRegs.length : list.length) - withEmail;

  const quiet = lagosHour() >= 22 || lagosHour() < 6;
  const has = (k: MessageChannel) => a.channels.includes(k);
  const toggle = (k: MessageChannel) => {
    const channels = has(k) ? a.channels.filter((x) => x !== k) : [...a.channels, k];
    setA({ ...a, channels });
    if (!has(k)) setView(k); else if (view === k && channels[0]) setView(channels[0]);
  };
  const shown: MessageChannel = has(view) ? view : a.channels[0] ?? "email";

  // Saved texts: announcement texts for any of the ticked ways (the church's ready-made set if it has none yet)
  const ownTexts = state.templates.filter((t) => (t.category === "announcement" || t.category === "general") && (!t.ownerId || t.ownerId === me.id));
  const texts = (ownTexts.some((t) => t.category === "announcement") ? ownTexts : [...ownTexts, ...DEFAULT_TEMPLATES.filter((t) => t.category === "announcement")])
    .filter((t) => !t.channel || a.channels.includes(t.channel));
  const sunday = state.church.profile?.services?.find((s) => s.kind === "sunday");
  const applyText = (id: string) => {
    const t = texts.find((x) => x.id === id); if (!t) return;
    setA({ ...a, title: a.title || (t.name === "Blank" ? "" : t.name), body: fill(t.body, { church_name: state.church.name, my_name: me.firstName, service_time: sunday ? hhmm12(sunday.start) : "" }) });
  };
  const saveText = () => {
    if (!a.body.trim()) return toast("Write the message first");
    const shared = access.can("messages.bulk");
    put("templates", { id: newId("tp"), category: "announcement", name: a.title.trim() || "My message", body: a.body.replace(new RegExp(state.church.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), "{church_name}"),
      ...(a.channels.length === 1 ? { channel: a.channels[0] } : {}), ...(shared ? {} : { ownerId: me.id }) }, shared ? "saved a message template" : undefined);
    toast(shared ? "Saved for the church. Find it under Saved texts." : "Saved as yours. Find it under Saved texts.");
  };

  // The preview: the first person it goes to, or you. The email preview is the first email exactly as it will be sent.
  const sample = picked[0] ?? list[0] ?? me;
  const mailTo = mailList[0] ?? { name: fullName(me), firstName: me.firstName, email: me.email ?? "" };
  const pr = state.church.profile;
  const church = { name: state.church.name, slug: state.church.slug, color: pr?.color, logo: pr?.logo, accent: pr?.accent, email: pr?.email, phone: pr?.phone, address: pr?.address, city: pr?.city, state: pr?.state, socials: pr?.socials };
  const evId = a.eventId ?? (a.audience.type === "event" ? a.audience.id : undefined);
  const evObj = state.events.find((e) => e.id === evId);
  const signedBy = me.prefs?.emailName?.trim() || fullName(me);
  const fromLine = from ?? `"${me.prefs?.emailName?.trim() || state.church.name}" <${state.church.slug}@traqi.church>`;
  const mail = has("email") ? messageEmail(church, typeof window !== "undefined" ? location.origin : "", {
    title: a.title || "Your subject", body: a.body || "Your message appears here.", design: a.template,
    event: a.template === "event" && evObj ? ({ title: evObj.title, start: evObj.start, end: evObj.end, venue: evObj.venue, mode: evObj.mode, slug: evObj.slug } as MessageEvent) : null, signedBy,
  }, mailTo.firstName) : null;

  const valid = !!a.body.trim() && a.channels.length > 0 && reach > 0 && (!has("email") || !!a.title.trim()) && (a.template !== "event" || !has("email") || !!evId);
  const send = async () => {
    const id = newId("an");
    const next6 = new Date(); next6.setUTCHours(5, 0, 0, 0); if (next6.getTime() < Date.now()) next6.setUTCDate(next6.getUTCDate() + 1);
    // Email goes at once, at any hour; in quiet hours the sender may choose to hold it until 7:00 AM
    const scheduled = quiet && hold && has("email");
    const rec: Announcement = { id, title: a.title.trim(), body: a.body.trim(), audience: a.audience, channels: a.channels, byId: me.id, at: new Date().toISOString(),
      template: a.template, ...(evId && a.template === "event" ? { eventId: evId } : {}), ...(canAll && emails.ok.length ? { emails: emails.ok } : {}), ...(scheduled ? { scheduledFor: next6.toISOString() } : {}) };
    setSending(true);
    try {
      let r: Result;
      if (mode === "live" && supabase) {
        const { data } = await supabase.auth.getSession();
        const res = await fetch("/api/messages/send", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}` },
          body: JSON.stringify({ churchId: state.church.id, message: { id, title: rec.title, body: rec.body, audience: rec.audience, channels: rec.channels, emails: rec.emails, template: rec.template, eventId: rec.eventId, hold: scheduled } }) });
        const x = await res.json().catch(() => ({ error: "The server didn't answer" }));
        if (!res.ok) { toast(x.error ?? "That didn't send"); return; }
        r = { errors: [], ...x };
      } else {
        // The demo: In Traqi lands in people's Inboxes on this device; email isn't sent
        const targets = a.audience.type === "event" ? eventRegs.map((g) => people.find((p) => p.id === g.personId)).filter((p): p is Person => !!p) : list;
        if (has("app")) putMany("inbox", targets.filter((p) => p.id !== me.id).map((p) => ({ id: `${id}|${p.id}`, personId: p.id, fromId: me.id, fromName: fullName(me), toName: fullName(p), messageId: id, title: rec.title ? personalise(rec.title, p.firstName, state.church.name) : undefined, body: personalise(rec.body, p.firstName, state.church.name), at: rec.at })));
        r = { demo: true, reach, app: has("app") ? targets.filter((p) => p.id !== me.id).length : undefined, scheduled: scheduled || undefined, errors: [],
          whatsapp: has("whatsapp") ? targets.filter((p) => p.phone && p.id !== me.id).map((p) => ({ name: fullName(p), phone: p.whatsapp || p.phone })) : undefined };
      }
      put("announcements", { ...rec, results: { app: r.app, email: r.email?.sent, held: r.email?.held, failed: r.email?.failed, whatsapp: r.whatsapp?.length, scheduled: r.scheduled } },
        `sent the message “${rec.title || rec.body.slice(0, 40)}”`);
      setResult(r); setDone(new Set());
      setA({ ...a, title: "", body: designStarter(a.template, starterFor(a.template, a.eventId)), audience: canAll ? (a.audience.type === "people" ? { type: "people", ids: [] } : a.audience) : a.audience });
      setEmailsText("");
      toast(r.errors.length ? r.errors[0] : "Sent");
    } catch { toast("That didn't send. Check your connection and try again."); }
    finally { setSending(false); }
  };

  const history = state.announcements.slice().sort((x, y) => y.at.localeCompare(x.at));
  const audienceLabel = (h: Announcement) => h.audience.type === "all" ? "Whole church" : h.audience.type === "group" ? state.groups.find((g) => g.id === h.audience.id)?.name ?? "A department"
    : h.audience.type === "people" ? `${(h.audience.ids?.length ?? 0) + (h.emails?.length ?? 0)} chosen` : h.audience.type === "stage" ? `All ${h.audience.id?.replace("_", "-")}s` : h.audience.type === "event" ? "Event guests" : "Class";
  const matches = q.trim().length >= 1 ? people.filter((p) => !(a.audience.ids ?? []).includes(p.id) && `${p.firstName} ${p.lastName} ${p.email ?? ""} ${p.phone}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  const setIds = (ids: string[]) => setA({ ...a, audience: { type: "people", ids } });
  const lastSent = history[0] ?? { title: "", body: "" };
  const waBody = (name: string) => whatsappText(lastSent.title, lastSent.body, name.split(" ")[0], state.church.name);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-5">
        {result && (
          <Panel title="Sent">
            <ul className="space-y-1.5 text-[14.5px]">
              <li className="flex items-center gap-2"><Users size={15} className="text-muted" /> Reached {result.reach} {result.reach === 1 ? "person" : "people"}</li>
              {result.app !== undefined && <li className="flex items-center gap-2"><Smartphone size={15} className="text-muted" /> In Traqi: delivered to {result.app} {result.app === 1 ? "Inbox" : "Inboxes"}</li>}
              {result.scheduled && <li className="flex items-center gap-2"><MoonStar size={15} className="text-muted" /> Email: held until 7:00 AM, as you chose</li>}
              {result.email && <li className="flex items-center gap-2"><Mail size={15} className="text-muted" /> Email: {result.email.sent} sent{result.email.held ? `, ${result.email.held} held back` : ""}{result.email.failed ? `, ${result.email.failed} failed` : ""}{result.email.noEmail ? `, ${result.email.noEmail} with no email address` : ""}</li>}
              {result.email?.from && <li className="pl-6 text-[13px] text-muted">From {result.email.from}</li>}
              {result.demo && has("email") && <li className="flex items-center gap-2 text-muted"><Mail size={15} /> Email isn&apos;t sent in this preview. On the live site it goes from {fromLine}.</li>}
              {result.errors.map((e) => <li key={e} className="rounded-xl bg-alert-soft px-3 py-2 text-[13.5px] text-alert">{e}</li>)}
            </ul>
            {result.whatsapp && (
              <div className="mt-4 border-t border-line pt-4">
                <p className="mb-2 flex items-center gap-2 font-semibold"><WhatsAppIcon size={16} /> WhatsApp send list ({done.size} of {result.whatsapp.length} done)</p>
                <p className="mb-3 text-[13px] text-muted">Tap each person to open WhatsApp with the message written for them. For many people, copy it to a broadcast list or your church group instead.</p>
                <div className="mb-3 flex flex-wrap gap-2">
                  <Button onClick={() => { void navigator.clipboard?.writeText(whatsappText(lastSent.title, lastSent.body.replace(/\{first_name\}/g, "everyone"), "", state.church.name)); toast("Copied. Paste it into WhatsApp."); }}><Copy size={14} /> Copy for broadcast or group</Button>
                  <a className="inline-flex items-center gap-1.5 rounded-xl bg-[#e7f8ee] px-3 py-2 text-[13.5px] font-medium text-[#0f7a3d]" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(whatsappText(lastSent.title, lastSent.body.replace(/\{first_name\}/g, "everyone"), "", state.church.name))}`}><WhatsAppIcon size={14} /> Choose a chat or group</a>
                </div>
                <ul className="max-h-72 space-y-1 overflow-y-auto">
                  {result.whatsapp.map((w) => (
                    <li key={w.phone + w.name} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-page">
                      <span className="min-w-0 flex-1 truncate text-[14px]">{w.name}</span>
                      {done.has(w.phone) && <Badge tone="good"><Check size={11} /> Opened</Badge>}
                      <a href={waLink(w.phone, waBody(w.name))} target="_blank" rel="noreferrer" onClick={() => setDone(new Set([...done, w.phone]))} className="inline-flex items-center gap-1 rounded-lg bg-[#25d366] px-2.5 py-1.5 text-[12.5px] font-semibold text-white"><WhatsAppIcon size={13} /> Send</a>
                    </li>
                  ))}
                  {result.whatsapp.length === 0 && <li className="text-[13.5px] text-muted">Nobody here has a phone number saved.</li>}
                </ul>
              </div>
            )}
            <div className="mt-3"><Button variant="ghost" onClick={() => setResult(null)}>Done</Button></div>
          </Panel>
        )}

        <Panel title="New message">
          <div className="space-y-4">
            <Field label="To">
              <select className={inputCls} value={`${a.audience.type}:${a.audience.type === "people" ? "" : a.audience.id ?? ""}`} onChange={(e) => { const [type, id] = e.target.value.split(":"); setA({ ...a, audience: type === "people" ? { type: "people", ids: a.audience.ids ?? [] } : { type: type as Announcement["audience"]["type"], id: id || undefined } }); }}>
                {canAll && <option value="people:">Chosen people or email addresses</option>}
                {canAll && <option value="all:">The whole church</option>}
                {(canAll ? state.groups.filter((g) => g.kind === "department") : myGroups).map((g) => <option key={g.id} value={`group:${g.id}`}>{g.name}</option>)}
                {canAll && <><option value="stage:worker">All workers</option><option value="stage:member">All members</option><option value="stage:first_timer">First-timers</option></>}
                {canAll && state.programmes.map((p) => <option key={p.id} value={`programme:${p.id}`}>Students in {p.name}</option>)}
                {canAll && state.events.filter((e) => e.status === "published").map((e) => <option key={e.id} value={`event:${e.id}`}>Registered for {e.title}</option>)}
              </select>
            </Field>

            {a.audience.type === "people" && (
              <div className="space-y-3 rounded-2xl bg-page p-3 ring-1 ring-line">
                <div>
                  <span className="mb-1.5 block text-sm font-medium">People in the church</span>
                  {picked.length > 0 && <div className="mb-2 flex flex-wrap gap-1.5">{picked.map((p) => (
                    <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-surface py-1 pl-3 pr-1 text-[13px] ring-1 ring-line">
                      {fullName(p)}{!p.email && has("email") && <span className="text-[11px] text-glow-ink" title="No email address saved"> (no email)</span>}
                      <button type="button" onClick={() => setIds((a.audience.ids ?? []).filter((x) => x !== p.id))} className="rounded-full p-1 text-muted hover:bg-page" aria-label={`Remove ${fullName(p)}`}><X size={12} /></button>
                    </span>))}</div>}
                  <label className="relative block">
                    <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                    <input className={cx(inputCls, "pl-9")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, email or phone" aria-label="Find a person" />
                  </label>
                  {matches.length > 0 && <ul className="mt-1 rounded-xl bg-surface p-1 ring-1 ring-line">{matches.map((p) => (
                    <li key={p.id}><button type="button" onClick={() => { setIds([...(a.audience.ids ?? []), p.id]); setQ(""); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[14px] hover:bg-page">
                      <span className="flex-1">{fullName(p)}</span><span className="text-[12px] text-muted">{p.email ?? "no email"}</span></button></li>))}</ul>}
                </div>
                <Field label="Email addresses" hint="Anyone, even if they aren't on Traqi. Separate them with commas or spaces. These get the email only.">
                  <textarea className={cx(inputCls, "min-h-16")} value={emailsText} onChange={(e) => setEmailsText(e.target.value)} placeholder="ada@gmail.com, office@company.com" />
                </Field>
                {emails.bad.length > 0 && <p className="text-[13px] text-alert">These don&apos;t look like email addresses: {emails.bad.slice(0, 4).join(", ")}</p>}
                {emails.ok.length > 0 && !has("email") && <p className="text-[13px] text-glow-ink">Tick Email to reach the addresses you typed.</p>}
              </div>
            )}

            <div><span className="mb-1.5 block text-sm font-medium">Send by <span className="font-normal text-muted">(choose one or more)</span></span>
              <div className="grid grid-cols-3 gap-1.5">
                {CHANNELS.map(([k, l]) => (
                  <button type="button" key={k} onClick={() => toggle(k)} aria-pressed={has(k)} className={cx("flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm ring-1", has(k) ? "bg-brand-soft font-medium text-brand ring-brand" : "bg-page ring-line")}>
                    {k === "whatsapp" ? <WhatsAppIcon size={15} /> : k === "email" ? <Mail size={15} /> : <Smartphone size={15} />}{l}{has(k) && <Check size={13} />}
                  </button>
                ))}
              </div>
              {has("email") && (
                <div className="mt-3 overflow-hidden rounded-2xl bg-page ring-1 ring-line">
                  <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
                    <span className="flex items-center gap-1.5 text-sm font-medium"><Mail size={14} /> Emails it goes to ({mailList.length.toLocaleString()})</span>
                    {noEmail > 0 && <span className="text-[12px] text-muted">{noEmail} {noEmail === 1 ? "person has" : "people have"} no email address</span>}
                  </div>
                  {mailList.length === 0 ? <p className="px-3 py-3 text-[13.5px] text-muted">{a.audience.type === "people" ? "Pick people or type email addresses above." : "Nobody here has an email address saved."}</p> : (
                    <ul className="max-h-56 divide-y divide-line overflow-y-auto">
                      {mailList.map((m) => (
                        <li key={m.email} className="flex items-center gap-3 px-3 py-1.5 text-[13.5px]">
                          <span className="min-w-0 flex-1 truncate">{m.name || <span className="text-muted">Typed in</span>}</span>
                          <span className="min-w-0 truncate text-muted">{m.email}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {has("app") && <p className="mt-1.5 text-[12.5px] text-muted">In Traqi: arrives in each person&apos;s Inbox, and they can reply to you.</p>}
              {has("whatsapp") && <p className="mt-1 text-[12.5px] text-muted">WhatsApp: after sending you get a list to send from your phone, one tap each.</p>}
            </div>

            {has("email") && (
              <div><span className="mb-1.5 block text-sm font-medium">Email design</span>
                <div className="grid gap-1.5 sm:grid-cols-3">
                  {EMAIL_DESIGNS.map((t) => (
                    <button type="button" key={t.key} onClick={() => { setA({ ...a, template: t.key, body: isStarter(a.body, starterFor(a.template, a.eventId)) ? designStarter(t.key, starterFor(t.key, a.eventId)) : a.body }); setView("email"); }} className={cx("rounded-xl p-2.5 text-left ring-1", a.template === t.key ? "bg-brand-soft ring-brand" : "bg-page ring-line")}>
                      <b className="block text-sm">{t.name}</b><span className="text-[12px] text-muted">{t.about}</span>
                    </button>
                  ))}
                </div>
                {a.template === "event" && (
                  <select className={cx(inputCls, "mt-2")} value={a.eventId ?? ""} onChange={(e) => { const eventId = e.target.value || undefined; setA({ ...a, eventId, body: isStarter(a.body, starterFor(a.template, a.eventId)) ? designStarter(a.template, starterFor(a.template, eventId)) : a.body }); }}>
                    <option value="">Choose the event</option>
                    {state.events.filter((e) => e.status === "published").map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
                  </select>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-[12rem] flex-1"><span className="mb-1.5 block text-sm font-medium">Saved texts</span>
                <select className={inputCls} value="" onChange={(e) => applyText(e.target.value)}>
                  <option value="">Start from a saved text…</option>
                  {texts.map((t) => <option key={t.id} value={t.id}>{t.name}{t.channel ? ` (${t.channel === "app" ? "In Traqi" : t.channel === "email" ? "Email" : "WhatsApp"})` : ""}{t.ownerId ? " · yours" : ""}</option>)}
                </select>
              </label>
              <Button onClick={saveText}><BookmarkPlus size={15} /> Save this text</Button>
            </div>

            <Field label={has("email") ? "Subject" : "Title (optional)"}><input className={inputCls} value={a.title} onChange={(e) => setA({ ...a, title: e.target.value })} placeholder="Choir rehearsal moved to Friday" /></Field>
            <Field label="Message" hint="Write {first_name} and each person sees their own name. The greeting and the sign-off are yours to change; only the email's header and footer are fixed.">
              <textarea className={cx(inputCls, "min-h-40")} value={a.body} onChange={(e) => setA({ ...a, body: e.target.value })} />
            </Field>

            {quiet && has("email") && (
              <label className="flex items-center justify-between gap-3 rounded-xl bg-brand-soft px-3 py-2.5 text-[13px] text-brand">
                <span className="flex items-center gap-2"><MoonStar size={15} /> It&apos;s late (10:00 PM to 6:00 AM). The email goes now unless you hold it until 7:00 AM.</span>
                <Toggle label="Hold the email until 7:00 AM" on={hold} onChange={setHold} />
              </label>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <span className="flex items-center gap-1.5 text-sm text-ink-soft"><Users size={15} /> Reaches {reach.toLocaleString()} {reach === 1 ? "person" : "people"}{has("email") && a.audience.type !== "people" ? ` · ${withEmail} with email` : ""}</span>
              <Button variant="primary" disabled={!valid || sending} onClick={async () => {
                // More than 10 email addresses: ask once more, so nobody emails a crowd by mistake
                if (has("email") && mailList.length > 10 && !(await confirmAsk(`Send this email to ${mailList.length.toLocaleString()} people?`, { body: `It goes to ${mailList.length.toLocaleString()} email addresses${has("app") || has("whatsapp") ? ", as well as the other ways you ticked" : ""}. You can see them all under "Emails it goes to".`, ok: `Yes, send to ${mailList.length.toLocaleString()}` }))) return;
                void send();
              }}><Send size={15} /> {sending ? "Sending…" : "Send"}</Button>
            </div>
          </div>
        </Panel>
      </div>

      <div className="space-y-4">
        <Panel title="Preview">
          {a.channels.length > 1 && (
            <div className="mb-3 grid gap-1 rounded-xl bg-page p-1 ring-1 ring-line" style={{ gridTemplateColumns: `repeat(${a.channels.length}, minmax(0, 1fr))` }} role="tablist" aria-label="Preview as">
              {CHANNELS.filter(([k]) => has(k)).map(([k, l]) => <button type="button" role="tab" aria-selected={shown === k} key={k} onClick={() => setView(k)} className={cx("rounded-lg py-1.5 text-[13px] font-medium", shown === k ? "bg-surface text-brand shadow-sm ring-1 ring-line" : "text-ink-soft")}>{l}</button>)}
            </div>
          )}
          {a.channels.length === 0 ? <p className="text-sm text-muted">Choose how to send it to see a preview.</p>
          : shown === "email" && mail ? (
            <div>
              <div className="mb-2 space-y-0.5 rounded-xl bg-page px-3 py-2 text-[12.5px] ring-1 ring-line">
                <p className="truncate"><span className="text-muted">From </span>{fromLine}</p>
                <p className="truncate"><span className="text-muted">To </span>{mailTo.name && mailTo.email ? `${mailTo.name} <${mailTo.email}>` : mailTo.email || mailTo.name}{mailList.length > 1 ? ` and ${(mailList.length - 1).toLocaleString()} more` : ""}</p>
                <p className="truncate"><span className="text-muted">Subject </span><b>{mail.subject}</b></p>
              </div>
              <EmailFrame html={mail.html} />
            </div>
          ) : shown === "whatsapp" ? (
            <div className="rounded-2xl bg-[#efeae2] p-4">
              <div className="ml-auto max-w-[92%] rounded-2xl rounded-tr-md bg-[#d9fdd3] px-3.5 py-2.5 text-[14.5px] leading-relaxed shadow-sm">
                <p className="whitespace-pre-line">{renderWa(whatsappText(a.title, a.body || "Your message appears here.", sample.firstName, state.church.name))}</p>
                <p className="mt-1 text-right text-[11px] text-[#667781]">now ✓✓</p>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-page p-4 ring-1 ring-line">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-brand"><Megaphone size={12} /> {fullName(me)} · now</p>
              {a.title && <p className="mt-1.5 font-semibold">{personalise(a.title, sample.firstName, state.church.name)}</p>}
              <p className="mt-1 whitespace-pre-line text-[14px] text-ink-soft">{personalise(a.body || "Your message appears here.", sample.firstName, state.church.name)}</p>
              <p className="mt-2 text-[12px] text-muted">In {sample.firstName}&apos;s Inbox on Traqi</p>
            </div>
          )}
        </Panel>
        <Panel title="Sent before">
          {history.length === 0 ? <p className="text-sm text-muted">Nothing yet.</p> : (
            <ul className="space-y-3">{history.slice(0, 8).map((h) => (
              <li key={h.id} className="rounded-2xl p-3 ring-1 ring-line">
                <p className="font-medium">{h.title || h.body.slice(0, 60)}</p>
                <p className="text-[12.5px] text-muted">{audienceLabel(h)} · {h.channels.map((c) => (c === "app" ? "In Traqi" : c === "email" ? "Email" : "WhatsApp")).join(", ")} · {fullName(state.people.find((p) => p.id === h.byId))} · {h.scheduledFor && Date.parse(h.scheduledFor) > Date.now() ? `email at 7:00 AM, ${shortDate(h.scheduledFor)}` : ago(h.at)}</p>
                {h.results && <p className="text-[12px] text-muted">{[h.results.app !== undefined && `${h.results.app} Inboxes`, h.results.email !== undefined && `${h.results.email} emails`, h.results.held && `${h.results.held} held`, h.results.whatsapp !== undefined && `${h.results.whatsapp} on the WhatsApp list`].filter(Boolean).join(" · ")}</p>}
                {(h.channels.includes("email") || h.channels.includes("app")) && <button type="button" onClick={() => setTracking(h)} className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline"><CheckCheck size={14} /> Delivery</button>}
              </li>
            ))}</ul>
          )}
        </Panel>
      </div>
      {tracking && <DeliverySheet m={tracking} onClose={() => setTracking(null)} />}
    </div>
  );
}

type Delivery = { emails: { to: string; name?: string; status: string; detail?: string; at: string; deliveredAt?: string; eventAt?: string }[]; inbox: { name: string; at?: string; readAt?: string }[] };
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s?(am|pm)/i, (m) => ` ${m.trim().toUpperCase()}`) : "");
/** What each email's state means, in plain words, with a tick like a chat app's. */
const STATE: Record<string, { label: string; tone: "good" | "brand" | "glow" | "alert" | "neutral"; ticks: 0 | 1 | 2 }> = {
  delivered: { label: "Delivered", tone: "good", ticks: 2 },
  sent: { label: "Sent, waiting for delivery", tone: "neutral", ticks: 1 },
  delayed: { label: "Delayed, still trying", tone: "glow", ticks: 1 },
  complained: { label: "Delivered, marked as spam", tone: "glow", ticks: 2 },
  bounced: { label: "Not delivered", tone: "alert", ticks: 0 },
  failed: { label: "Not sent", tone: "alert", ticks: 0 },
  capped: { label: "Not sent: daily limit reached", tone: "alert", ticks: 0 },
  skipped: { label: "Not sent: email sending is off", tone: "alert", ticks: 0 },
  quiet: { label: "Waiting for 7:00 AM", tone: "neutral", ticks: 0 },
};

/** One message's delivery: every email (not sent, sent, delivered, bounced) with times, and who has it in their Inbox and read it. */
function DeliverySheet({ m, onClose }: { m: Announcement; onClose: () => void }) {
  const { state, mode } = useStore();
  const [d, setD] = useState<Delivery | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => {
    if (mode !== "live" || !supabase) return;
    setErr(null);
    supabase.rpc("message_delivery", { c: state.church.id, m: m.id }).then(({ data, error }) => (error ? setErr(error.message.includes("message_delivery") ? "Run traqi-database-round-16.sql in Supabase to see delivery." : error.message) : setD(data as Delivery)));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [m.id, mode]);
  const counts = d ? Object.entries(d.emails.reduce<Record<string, number>>((o, e) => ({ ...o, [e.status]: (o[e.status] ?? 0) + 1 }), {})) : [];
  const held = m.scheduledFor && Date.parse(m.scheduledFor) > Date.now();
  return (
    <Sheet open onClose={onClose} title={`Delivery: ${m.title || m.body.slice(0, 40)}`} wide>
      {mode !== "live" ? <p className="text-[14px] text-ink-soft">Delivery is tracked on the live site: each email shows Not sent, Sent or Delivered with the time, and In Traqi shows who has read it.</p>
      : err ? <p className="rounded-xl bg-alert-soft px-3 py-2 text-[14px] text-alert">{err}</p>
      : !d ? <p className="text-[14px] text-muted">Loading…</p> : (
        <div className="space-y-5">
          {m.channels.includes("email") && (
            <section>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <b className="flex items-center gap-1.5"><Mail size={15} /> Email</b>
                {counts.map(([s, n]) => <Badge key={s} tone={STATE[s]?.tone ?? "neutral"}>{n} {(STATE[s]?.label ?? s).toLowerCase()}</Badge>)}
                <Button variant="ghost" className="ml-auto" onClick={load}><RefreshCw size={14} /> Refresh</Button>
              </div>
              {d.emails.length === 0 ? <p className="text-[14px] text-muted">{held ? `Held until 7:00 AM, ${shortDate(m.scheduledFor!)}. It shows here once it goes.` : "No emails were sent for this message (nobody had an email address)."}</p> : (
                <ul className="divide-y divide-line rounded-2xl ring-1 ring-line">
                  {d.emails.map((e) => {
                    const s = STATE[e.status] ?? { label: e.status, tone: "neutral" as const, ticks: 0 as const };
                    return (
                      <li key={e.to} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                        <span className="min-w-0 flex-1"><b className="block truncate text-[14.5px] font-medium">{e.name || e.to}</b>{e.name && <span className="block truncate text-[12.5px] text-muted">{e.to}</span>}
                          {e.detail && s.tone === "alert" && <span className="block text-[12.5px] text-alert">{e.detail}</span>}</span>
                        <span className="text-right">
                          <span className={cx("inline-flex items-center gap-1 text-[13px] font-medium", s.tone === "good" ? "text-good" : s.tone === "alert" ? "text-alert" : s.tone === "glow" ? "text-glow-ink" : "text-ink-soft")}>
                            {s.ticks === 2 ? <CheckCheck size={15} /> : s.ticks === 1 ? <Check size={15} /> : <X size={15} />}{s.label}
                          </span>
                          <span className="block text-[12px] text-muted">{e.deliveredAt ? `Delivered ${when(e.deliveredAt)}` : e.eventAt ? when(e.eventAt) : `${e.status === "sent" ? "Sent" : "Tried"} ${when(e.at)}`}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-2 text-[12.5px] text-muted">Sent: Resend accepted it. Delivered: the person&apos;s email provider (Gmail, Yahoo and others) received it. Whether they opened it isn&apos;t tracked.</p>
            </section>
          )}
          {m.channels.includes("app") && (
            <section>
              <b className="mb-2 flex items-center gap-1.5"><Smartphone size={15} /> In Traqi <span className="font-normal text-muted">· {d.inbox.length} delivered, {d.inbox.filter((i) => i.readAt).length} read</span></b>
              <ul className="divide-y divide-line rounded-2xl ring-1 ring-line">
                {d.inbox.map((i) => (
                  <li key={i.name + i.at} className="flex items-center gap-2 px-3 py-2.5 text-[14.5px]">
                    <span className="min-w-0 flex-1 truncate">{i.name}</span>
                    <span className={cx("inline-flex items-center gap-1 text-[13px]", i.readAt ? "text-good" : "text-ink-soft")}><CheckCheck size={15} />{i.readAt ? `Read ${when(i.readAt)}` : `Delivered ${when(i.at)}`}</span>
                  </li>
                ))}
                {d.inbox.length === 0 && <li className="px-3 py-2.5 text-[14px] text-muted">Nobody on Traqi received this in their Inbox.</li>}
              </ul>
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}

/** WhatsApp's *bold*, as it will look. */
function renderWa(text: string) {
  return text.split(/(\*[^*\n]+\*)/g).map((part, i) => (part.startsWith("*") && part.endsWith("*") && part.length > 2 ? <b key={i}>{part.slice(1, -1)}</b> : part));
}

/**
 * The email exactly as it will arrive, on a computer or on a phone. The email is drawn at its real width (a desktop
 * window, or a 390px phone) and scaled down to fit the panel, so what you see is the layout people get.
 */
function EmailFrame({ html }: { html: string }) {
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [room, setRoom] = useState(360);
  const [height, setHeight] = useState(900);
  const width = device === "desktop" ? 700 : 390;
  const scale = Math.min(1, room / width);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setRoom(Math.max(200, e.contentRect.width - (device === "mobile" ? 24 : 0))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [device]);
  // The frame grows to the email's full height, so the whole email shows
  const measure = () => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    const h = Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0);
    if (h) setHeight(h);
    // Pictures arrive a moment later; measure again when each has loaded
    doc.querySelectorAll("img").forEach((im) => { if (!im.complete) im.addEventListener("load", measure, { once: true }); });
  };
  return (
    <div>
      <div className="mb-2 grid grid-cols-2 gap-1 rounded-xl bg-page p-1 ring-1 ring-line" role="tablist" aria-label="Preview on">
        {([["desktop", "Desktop", Monitor], ["mobile", "Mobile", Smartphone]] as const).map(([k, l, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={device === k} onClick={() => setDevice(k)} className={cx("flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[13px] font-medium", device === k ? "bg-surface text-brand shadow-sm ring-1 ring-line" : "text-ink-soft")}>
            <Icon size={13} /> {l}
          </button>
        ))}
      </div>
      <div ref={box} className={cx("overflow-hidden", device === "mobile" ? "mx-auto rounded-[28px] bg-ink p-3" : "rounded-xl ring-1 ring-line")}>
        <div className={cx("mx-auto overflow-hidden", device === "mobile" && "rounded-[18px] bg-white")} style={{ width: width * scale, height: height * scale }}>
          <iframe ref={frame} title={`Email preview on ${device}`} srcDoc={html} onLoad={measure} sandbox="allow-same-origin allow-popups"
            style={{ width, height, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0, display: "block" }} />
        </div>
      </div>
    </div>
  );
}
