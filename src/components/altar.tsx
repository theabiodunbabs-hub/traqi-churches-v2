"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Copy, HandHeart, MessageCircle, Monitor, Phone, Plus, Search, Trash2, UserCheck, Users, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { Avatar, Badge, Button, Field, Sheet, Toggle, ToggleRow, cx, inputCls, toast } from "./ui";
import { ResponseForm, blankAnswers, checkAnswers, type AltarAnswers } from "./altar-form";
import { WhatsAppIcon } from "./care";
import { copyText } from "@/lib/share";
import { SITE } from "@/lib/invite-link";
import { ago, fullName, money, shortDate, telLink } from "@/lib/format";
import {
  FAMILY, STAGE_LABEL, blankTemplate, callFrom, callList, contactedWithin, escalations, guideOf, loadOf, messagesFor, pickGroups, plainSummary, poolOf,
  reassign, routeResponse, runsAltar, stageNow, stepSentences, templatesOf, waitingHours, weekOf, whatsappTo, withOutcome, type CallItem,
} from "@/lib/altar";
import { openMeeting } from "@/lib/domain";
import type { AltarCall, AltarFamily, AltarResponse, AltarStage, AltarTemplate, EventQuestion, FollowerPick, Person } from "@/lib/types";

const respondLink = (slug: string, callId: string) => `${SITE}/respond/${slug}?c=${callId}`;
export const ROUTE_LABEL: Record<NonNullable<AltarResponse["route"]>, string> = { followup: "Follow-up", leader: "Their own leader", pastor: "Pastor / counselling", children: "Children's team" };

// ---------------------------------------------------------------- Take an altar call
/** Three taps: Take altar call, pick a template, Start. "Adjust for today" stays folded away. */
export function TakeAltarCall({ onClose, onStarted, eventId }: { onClose: () => void; onStarted: (id: string) => void; eventId?: string }) {
  const { state, me, put, newId } = useStore();
  const templates = templatesOf(state);
  const [pick, setPick] = useState<AltarTemplate | null>(null);
  const [adjust, setAdjust] = useState(false);
  const [theme, setTheme] = useState("");
  const [extra, setExtra] = useState<EventQuestion[]>([]);
  const [followers, setFollowers] = useState<FollowerPick | null>(null);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const { updateChurch } = useStore();
  if (!me) return null;
  const meeting = openMeeting(state.meetings);
  const ev = state.events.find((e) => e.id === eventId);
  const start = () => {
    if (!pick) return;
    const t = { ...pick, questions: [...pick.questions, ...extra], followers: followers ?? pick.followers };
    const id = newId("ac");
    const call = callFrom(t, id, me.id, { theme: theme.trim() || undefined, meetingId: meeting?.id, eventId: ev?.id, day: ev ? new Date().toISOString().slice(0, 10) : undefined });
    put("altarCalls", call, `took an altar call: ${call.title}`);
    if (saveAsTemplate && (extra.length || followers)) {
      const saved = state.church.profile?.altar?.templates ?? [];
      updateChurch({}, { altar: { ...state.church.profile?.altar, templates: [...saved.filter((x) => x.id !== t.id), { ...t, builtIn: undefined }] } }, `updated the altar call template ${t.name}`);
    }
    onStarted(id);
  };
  return (
    <Sheet open onClose={onClose} title="Take altar call" footer={pick ? <Button variant="primary" className="w-full py-3" onClick={start}>Start</Button> : undefined}>
      <div className="space-y-4">
        <div className="grid gap-2">{templates.map((t) => (
          <button key={t.id} type="button" onClick={() => setPick(t)} className={cx("flex items-center gap-3 rounded-2xl p-4 text-left ring-1 transition", pick?.id === t.id ? "bg-brand-soft ring-2 ring-brand" : "bg-page ring-line")}>
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-surface text-xl ring-1 ring-line">{FAMILY[t.family].icon}</span>
            <span className="min-w-0"><b className="block text-[15.5px]">{t.name}</b><span className="text-[13px] text-ink-soft">{t.calls.filter((c) => c.on).map((c) => c.label).join(" · ")}</span></span>
          </button>))}</div>
        {(meeting || ev) && <p className="text-[13px] text-muted">Linked to {ev ? ev.title : meeting!.name}, so it shows in that report.</p>}
        {pick && (
          <div className="rounded-2xl ring-1 ring-line">
            <button type="button" onClick={() => setAdjust(!adjust)} className="flex w-full items-center justify-between px-4 py-3 text-[14.5px] font-medium">Adjust for today <ChevronDown size={16} className={cx("transition", adjust && "rotate-180")} /></button>
            {adjust && (
              <div className="space-y-4 border-t border-line p-4">
                <Field label="Today's theme (optional)" hint="It goes into the messages, e.g. “Today you responded to the message on forgiveness”."><input className={inputCls} value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="Forgiveness: letting go" /></Field>
                <QuestionsEditor questions={extra} onChange={setExtra} />
                <Field label="Who follows up this time"><FollowerPicker value={followers ?? pick.followers} onChange={setFollowers} /></Field>
                {(extra.length > 0 || followers) && <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="size-4" checked={saveAsTemplate} onChange={(e) => setSaveAsTemplate(e.target.checked)} /> Save as our template (otherwise for this time only)</label>}
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- A call that's running
export function LiveCall({ call, onUsher }: { call: AltarCall; onUsher: () => void }) {
  const { state, put, access, me, newId } = useStore();
  const [copied, setCopied] = useState(false);
  if (!me || !access) return null;
  const list = state.altarResponses.filter((r) => r.callId === call.id);
  const link = respondLink(state.church.slug || "demo", call.id);
  const close = () => {
    const hours = state.church.profile?.altar?.linkHours ?? 24;
    const until = new Date(Date.now() + hours * 36e5).toISOString();
    put("altarCalls", { ...call, status: "closed", closedAt: new Date().toISOString(), until }, `closed the altar call ${call.title}`);
    // The meeting for new believers, when it's switched on and a pastor or the admin closes the call
    if (call.steps.meeting && call.settings.meeting && (access.isPastoral || access.isAdmin)) {
      const m = call.settings.meeting; const d = new Date(); d.setDate(d.getDate() + ((m.weekday - d.getDay() + 7) % 7 || 7));
      const date = d.toISOString().slice(0, 10);
      if (!state.meetings.some((x) => x.kind === "special" && x.refId === call.id)) put("meetings", { id: newId("m"), name: `New believers' meeting`, kind: "special", date, start: `${date}T${m.time}:00`, end: `${date}T${m.time}:00`, mode: m.link ? "virtual" : "physical", venue: m.venue, link: m.link, checkin: false, refId: call.id });
    }
    toast(plainSummary(state, call));
  };
  return (
    <div className="rounded-3xl bg-deep p-5 text-white">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-[13px] text-white/60">{call.status === "open" ? "Altar call open" : `Closed · link open until ${call.until ? new Date(call.until).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "now"}`}</p>
          <h2 className="font-display text-[22px] font-semibold">{call.title}</h2>{call.theme && <p className="text-[14px] text-white/70">{call.theme}</p>}</div>
        <p className="font-display text-[40px] font-semibold leading-none">{list.length}<span className="block text-right text-[12px] font-normal text-white/60">responded</span></p>
      </div>
      <p className="mt-3 text-[14px] text-white/80">{plainSummary(state, call)}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href={`/display/altar?c=${call.id}`} target="_blank" className="inline-flex items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-sm font-medium text-ink"><Monitor size={15} /> Show on screen</Link>
        {call.status === "open" && <Button variant="light" onClick={onUsher}><UserCheck size={15} /> Usher mode</Button>}
        <Button variant="light" onClick={() => void copyText(link).then((ok) => { if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1500); } })}>{copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy link"}</Button>
        <a href={`https://wa.me/?text=${encodeURIComponent(`${call.title}: respond here ${link}`)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-[#25d366] px-3.5 py-2 text-sm font-medium text-white"><WhatsAppIcon /> Share</a>
        {call.status === "open" && <Button variant="light" onClick={close}>Close</Button>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Ushers
const QUEUE = "traqi-altar-queue";
type Queued = { r: AltarResponse; person?: { firstName: string; lastName: string; gender: "M" | "F"; phone: string; location?: string } };
/** Quick add: name, phone, gender and one tap. Under 20 seconds. Saved on the phone when there's no network, and sent when it's back. */
export function UsherCapture({ call, onClose }: { call: AltarCall; onClose: () => void }) {
  const { state, me, put, addFirstTimer, findByPhone, newId } = useStore();
  const [f, setF] = useState(blankAnswers());
  const [full, setFull] = useState(false);
  const [needsPastor, setNeedsPastor] = useState(false);
  const [n, setN] = useState(0);
  const [err, setErr] = useState("");
  const [queued, setQueued] = useState<Queued[]>(() => { try { return JSON.parse(localStorage.getItem(QUEUE) ?? "[]"); } catch { return []; } });
  const save = (q: Queued[]) => { setQueued(q); try { localStorage.setItem(QUEUE, JSON.stringify(q)); } catch { /* full or private */ } };
  const commit = (x: Queued) => {
    const pid = x.r.personId || findByPhone(x.person!.phone)?.id || addFirstTimer({ ...x.person!, heardFrom: "Altar call" });
    const r = { ...x.r, personId: pid };
    put("altarResponses", { ...r, ...routeResponse(state, call, r) });
  };
  useEffect(() => {
    const flush = () => { if (!navigator.onLine || !queued.length) return; queued.forEach(commit); save([]); toast(`${queued.length} saved response${queued.length === 1 ? "" : "s"} sent`); };
    window.addEventListener("online", flush); flush();
    return () => window.removeEventListener("online", flush);
  });
  if (!me) return null;
  const add = async (a: AltarAnswers) => {
    const known = findByPhone(a.phone);
    const r: AltarResponse = { id: newId("ar"), callId: call.id, family: call.family, personId: known?.id ?? "", at: new Date().toISOString(), choices: a.choices, answers: a.answers, via: "usher", byId: me.id,
      online: false, talk: a.talk || undefined, needsPastor: needsPastor || undefined, details: String(a.answers.details ?? "") || undefined, stage: "new", outcomes: [], done: [], consent: true };
    const x: Queued = { r, person: known ? undefined : { firstName: a.firstName.trim(), lastName: a.lastName.trim(), gender: a.gender as "M" | "F", phone: a.phone.trim(), location: a.area || undefined } };
    if (!navigator.onLine) save([...queued, x]); else commit(x);
    setN((v) => v + 1); setF(blankAnswers()); setNeedsPastor(false); setErr("");
    toast(navigator.onLine ? `Saved ${a.firstName}` : `Saved on this phone. It'll send when the network is back.`);
  };
  const quick = () => {
    const e = checkAnswers({ ...f, consent: true }, { ...call, questions: [] });
    if (e) return setErr(e);
    void add({ ...f, consent: true });
  };
  return (
    <Sheet open onClose={onClose} title={`Usher mode · ${call.title}`}>
      <div className="space-y-4">
        <p className="text-[13.5px] text-ink-soft">{n ? `${n} added by you. ` : ""}{queued.length ? `${queued.length} waiting for the network. ` : ""}Read the number back to them before saving.</p>
        {full ? <ResponseForm info={call} onSubmit={add} known={(ph) => findByPhone(ph)} submitLabel="Save" /> : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">{call.calls.filter((c) => c.on).map((c) => { const on = f.choices.includes(c.key); return <button type="button" key={c.key} onClick={() => setF({ ...f, choices: call.family === "ministry" ? (on ? f.choices.filter((x) => x !== c.key) : [...f.choices, c.key]) : [c.key] })} className={cx("min-h-10 rounded-full px-3.5 text-[14px] ring-1", on ? "bg-brand text-white ring-brand" : "bg-page ring-line")}>{c.label}</button>; })}</div>
            <input className={inputCls} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} onBlur={(e) => { const k = findByPhone(e.target.value); if (k) setF((x) => ({ ...x, firstName: k.firstName, lastName: k.lastName, gender: k.gender })); }} placeholder="Phone number" inputMode="tel" aria-label="Phone number" />
            <div className="grid grid-cols-2 gap-2">
              <input className={inputCls} value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} placeholder="First name" aria-label="First name" />
              <input className={inputCls} value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} placeholder="Surname" aria-label="Surname" />
            </div>
            <div className="flex gap-1.5">{([["M", "Male"], ["F", "Female"]] as const).map(([k, l]) => <button type="button" key={k} onClick={() => setF({ ...f, gender: k })} className={cx("min-h-11 flex-1 rounded-xl ring-1", f.gender === k ? "bg-deep text-white ring-deep" : "bg-page ring-line")}>{l}</button>)}</div>
            {call.family === "giving" && <input className={inputCls} value={String(f.answers.amount ?? "")} onChange={(e) => setF({ ...f, answers: { ...f.answers, amount: e.target.value } })} placeholder="Amount or what they're pledging" aria-label="Pledge" />}
            <ToggleRow on={needsPastor} onChange={setNeedsPastor} label="Needs a pastor" />
            <p className="text-[12.5px] text-muted">By saving, you confirm they agreed the church may contact them.</p>
            {err && <p className="text-sm text-alert">{err}</p>}
            <Button variant="primary" className="w-full py-3" onClick={quick}><Plus size={16} /> Save and add the next</Button>
          </div>
        )}
        <button type="button" className="text-[13.5px] font-medium text-brand" onClick={() => setFull(!full)}>{full ? "Back to quick add" : "Use the full form"}</button>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Followers
/** Tap a group and everyone in it is ticked; open it to untick people or add anyone. */
export function FollowerPicker({ value, onChange }: { value: FollowerPick; onChange: (v: FollowerPick) => void }) {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const groups = pickGroups(state);
  const pool = poolOf(state, value);
  const toggleGroup = (id: string) => onChange({ ...value, groupIds: value.groupIds.includes(id) ? value.groupIds.filter((x) => x !== id) : [...value.groupIds, id] });
  const togglePerson = (id: string) => pool.includes(id)
    ? onChange({ ...value, include: value.include.filter((x) => x !== id), exclude: [...value.exclude.filter((x) => x !== id), id] })
    : onChange({ ...value, exclude: value.exclude.filter((x) => x !== id), include: [...value.include.filter((x) => x !== id), id] });
  const found = q.trim().length > 1 ? state.people.filter((p) => !p.isChild && !p.removed && fullName(p).toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-1.5">
        {[["pastors", "Pastors"], ["leaders", "Leaders"]].map(([k, l]) => { const on = !!value[k as "pastors" | "leaders"]; return <button type="button" key={k} onClick={() => onChange({ ...value, [k]: !on })} className={cx("min-h-9 rounded-full px-3 text-[13.5px] ring-1", on ? "bg-brand text-white ring-brand" : "bg-surface ring-line")}>{l}</button>; })}
        {groups.map((g) => { const on = value.groupIds.includes(g.id); return <button type="button" key={g.id} onClick={() => toggleGroup(g.id)} className={cx("min-h-9 rounded-full px-3 text-[13.5px] ring-1", on ? "bg-brand text-white ring-brand" : "bg-surface ring-line")}>{g.name}</button>; })}
      </div>
      <button type="button" onClick={() => setOpen(!open)} className="flex items-center gap-1.5 text-[13.5px] font-medium text-brand"><Users size={15} /> {pool.length} {pool.length === 1 ? "person" : "people"} <ChevronDown size={14} className={cx(open && "rotate-180")} /></button>
      {open && (
        <div className="space-y-2 rounded-2xl bg-page p-3 ring-1 ring-line">
          <ul className="max-h-64 space-y-1 overflow-y-auto">{[...new Set([...pool, ...value.exclude])].map((id) => { const p = state.people.find((x) => x.id === id); if (!p) return null; const on = pool.includes(id); return (
            <li key={id}><label className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-[14px] hover:bg-surface"><input type="checkbox" className="size-4" checked={on} onChange={() => togglePerson(id)} /><span className="flex-1">{fullName(p)}</span><span className="text-[12px] text-muted">{loadOf(state, id)} active</span></label></li>); })}</ul>
          <div className="relative"><Search size={15} className="absolute left-3 top-3 text-muted" /><input className={cx(inputCls, "pl-9")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add someone else" /></div>
          {found.map((p) => <button type="button" key={p.id} onClick={() => { togglePerson(p.id); setQ(""); }} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[14px] hover:bg-surface"><Plus size={14} /> {fullName(p)}</button>)}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Questions
export function QuestionsEditor({ questions, onChange }: { questions: EventQuestion[]; onChange: (q: EventQuestion[]) => void }) {
  const { newId } = useStore();
  const set = (i: number, patch: Partial<EventQuestion>) => onChange(questions.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  return (
    <div className="space-y-2.5">
      {questions.map((q, i) => (
        <div key={q.id} className="space-y-2 rounded-2xl bg-page p-3 ring-1 ring-line">
          <div className="flex gap-2"><input className={inputCls} value={q.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="The question" aria-label="Question" />
            <button type="button" onClick={() => onChange(questions.filter((_, j) => j !== i))} className="rounded-xl px-2 text-muted hover:text-alert" aria-label="Remove question"><Trash2 size={16} /></button></div>
          <div className="flex flex-wrap items-center gap-2">
            <select className={cx(inputCls, "w-auto")} value={q.type} onChange={(e) => set(i, { type: e.target.value as EventQuestion["type"] })} aria-label="Answer type">
              {[["text", "Short answer"], ["long", "Long answer"], ["choice", "One choice"], ["multi", "Several choices"], ["yesno", "Yes or no"], ["number", "Number"], ["date", "Date"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <label className="flex items-center gap-1.5 text-[13.5px]"><input type="checkbox" className="size-4" checked={!!q.required} onChange={(e) => set(i, { required: e.target.checked })} /> Required</label>
          </div>
          {(q.type === "choice" || q.type === "multi") && <input className={inputCls} value={(q.options ?? []).join(", ")} onChange={(e) => set(i, { options: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} placeholder="Options, separated by commas" aria-label="Options" />}
        </div>
      ))}
      <Button onClick={() => onChange([...questions, { id: newId("q"), label: "", type: "text", required: false }])}><Plus size={15} /> Add question</Button>
    </div>
  );
}

// ---------------------------------------------------------------- Templates
/** Set up once, in plain words: the calls, the questions, the next steps (switches), and who follows up. */
export function TemplateEditor({ template, onClose }: { template: AltarTemplate; onClose: () => void }) {
  const { state, updateChurch, newId } = useStore();
  const [t, setT] = useState<AltarTemplate>(JSON.parse(JSON.stringify(template)));
  const set = (patch: Partial<AltarTemplate>) => setT((x) => ({ ...x, ...patch }));
  const sentences = stepSentences(state, t);
  const save = () => {
    if (!t.name.trim()) return toast("Give it a name");
    const saved = state.church.profile?.altar?.templates ?? [];
    updateChurch({}, { altar: { ...state.church.profile?.altar, templates: [...saved.filter((x) => x.id !== t.id), { ...t, builtIn: undefined }] } }, `saved the altar call template ${t.name}`);
    toast("Saved"); onClose();
  };
  const remove = () => {
    const saved = state.church.profile?.altar?.templates ?? [];
    updateChurch({}, { altar: { ...state.church.profile?.altar, templates: saved.filter((x) => x.id !== t.id) } }, `removed the altar call template ${t.name}`);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={template.builtIn ? `${template.name} (Traqi's template)` : template.name} wide footer={<div className="flex gap-2">{!template.builtIn && state.church.profile?.altar?.templates?.some((x) => x.id === t.id) && <Button onClick={remove}><Trash2 size={15} /> {t.id.startsWith("t-") ? "Back to Traqi's" : "Remove"}</Button>}<Button variant="primary" className="flex-1" onClick={save}>Save</Button></div>}>
      <div className="space-y-5">
        <Field label="Name"><input className={inputCls} value={t.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        {t.family === "custom" && <Field label="Who sees the responses"><select className={inputCls} value={t.privacy} onChange={(e) => set({ privacy: e.target.value as AltarTemplate["privacy"] })}><option value="followup">The follow-up team and pastors</option><option value="confidential">Only pastors and whoever follows up</option><option value="finance">Finance and pastors</option></select></Field>}
        <Field label="What people pick from">
          <div className="space-y-2">{t.calls.map((c, i) => (
            <div key={c.key} className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={c.on} onChange={(e) => set({ calls: t.calls.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)) })} aria-label={`Show ${c.label}`} />
              <input className={inputCls} value={c.label} onChange={(e) => set({ calls: t.calls.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              {!["salvation", "rededicate", "money", "materials", "service"].includes(c.key) && <button type="button" onClick={() => set({ calls: t.calls.filter((_, j) => j !== i) })} className="text-muted hover:text-alert" aria-label="Remove"><X size={16} /></button>}</div>))}
            <Button onClick={() => set({ calls: [...t.calls, { key: newId("k"), label: "", on: true }] })}><Plus size={15} /> Add an option</Button>
          </div>
        </Field>
        <Field label="Extra questions" hint="Name, phone, gender, age group, area and permission to contact are always asked."><QuestionsEditor questions={t.questions} onChange={(q) => set({ questions: q })} /></Field>
        <Field label="Next steps" hint="Traqi suggests these. Switch off what you don't want.">
          <ul className="divide-y divide-line rounded-2xl ring-1 ring-line">{sentences.map((s) => (
            <li key={s.key} className="space-y-2 px-4 py-3">
              <ToggleRow on={s.on} onChange={(v) => set({ steps: { ...t.steps, [s.key]: v } })} label={s.text} />
              {s.on && s.key === "followup" && <label className="flex items-center gap-2 text-[13.5px] text-ink-soft">Within <input type="number" min={2} max={168} className={cx(inputCls, "w-20 py-1.5")} value={t.settings.within ?? 48} onChange={(e) => set({ settings: { ...t.settings, within: Number(e.target.value) || 48 } })} /> hours</label>}
              {s.on && s.key === "class" && <select className={inputCls} value={t.settings.classId ?? ""} onChange={(e) => set({ settings: { ...t.settings, classId: e.target.value || undefined } })} aria-label="Class"><option value="">Choose a class</option>{state.programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
              {s.on && s.key === "meeting" && (
                <div className="grid grid-cols-2 gap-2">
                  <select className={inputCls} value={t.settings.meeting?.weekday ?? 0} onChange={(e) => set({ settings: { ...t.settings, meeting: { time: "13:00", ...t.settings.meeting, weekday: Number(e.target.value) } } })} aria-label="Day">{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
                  <input type="time" className={inputCls} value={t.settings.meeting?.time ?? "13:00"} onChange={(e) => set({ settings: { ...t.settings, meeting: { weekday: 0, ...t.settings.meeting, time: e.target.value } } })} aria-label="Time" />
                  <input className={cx(inputCls, "col-span-2")} value={t.settings.meeting?.venue ?? ""} onChange={(e) => set({ settings: { ...t.settings, meeting: { weekday: 0, time: "13:00", ...t.settings.meeting, venue: e.target.value } } })} placeholder="Where" aria-label="Where" />
                </div>)}
              {s.on && s.key === "pledge" && <input className={inputCls} value={t.settings.purpose ?? ""} onChange={(e) => set({ settings: { ...t.settings, purpose: e.target.value } })} placeholder="What it's for, e.g. Building fund" aria-label="Pledge purpose" />}
            </li>))}</ul>
        </Field>
        {t.family !== "giving" && <Field label="Who follows up"><FollowerPicker value={t.followers} onChange={(v) => set({ followers: v })} /></Field>}
        {t.family !== "giving" && <Field label="How people are shared out"><div className="grid gap-1.5">{([["even", "Evenly, by how many each person has"], ["matched", "Matched: men with men, women with women, same area first"], ["manual", "I'll assign each one"]] as const).map(([k, l]) => <button type="button" key={k} onClick={() => set({ share: k })} className={cx("rounded-xl px-3 py-2.5 text-left text-[14px] ring-1", t.share === k ? "bg-brand-soft ring-brand" : "bg-page ring-line")}>{l}</button>)}</div></Field>}
        {t.family !== "giving" && <Field label="Serious cases" hint="People who ask to speak to someone, whom an usher marks “needs a pastor”, or who responded before."><FollowerPicker value={t.serious} onChange={(v) => set({ serious: v })} /></Field>}
      </div>
    </Sheet>
  );
}
export function NewTemplateButton({ onPick }: { onPick: (t: AltarTemplate) => void }) {
  const { state, newId } = useStore();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus size={15} /> New altar call</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Start from">
        <div className="grid gap-2">
          <button type="button" className="rounded-2xl bg-page p-4 text-left ring-1 ring-line" onClick={() => { onPick(blankTemplate(newId("t"))); setOpen(false); }}><b>Blank</b><span className="block text-[13px] text-ink-soft">Your own questions and steps</span></button>
          {templatesOf(state).map((t) => <button type="button" key={t.id} className="rounded-2xl bg-page p-4 text-left ring-1 ring-line" onClick={() => { onPick(blankTemplate(newId("t"), t)); setOpen(false); }}><b>A copy of {t.name}</b></button>)}
        </div>
      </Sheet>
    </>
  );
}

// ---------------------------------------------------------------- Responses
export function ResponseRow({ r, onOpen }: { r: AltarResponse; onOpen: () => void }) {
  const { state } = useStore();
  const p = state.people.find((x) => x.id === r.personId);
  const call = state.altarCalls.find((c) => c.id === r.callId);
  const h = waitingHours(r);
  const st = stageNow(state, r);
  return (
    <li><button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-page">
      <Avatar person={p} size={40} />
      <span className="min-w-0 flex-1"><b className="block truncate text-[15px]">{p ? fullName(p) : "Someone"}</b>
        <span className="block truncate text-[13px] text-ink-soft">{(call?.calls ?? []).filter((c) => r.choices.includes(c.key)).map((c) => c.label).join(", ") || call?.title || "Standing link"} · {ago(r.at)}{r.online ? " · online" : ""}</span>
        <span className="block truncate text-[12.5px] text-muted">{r.family === "giving" && !r.assigneeId ? "Finance tracks the pledge" : r.assigneeId ? `With ${fullName(state.people.find((x) => x.id === r.assigneeId))}` : r.route ? "Nobody free: assign someone" : "Waiting to be assigned"}</span></span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {(r.talk || r.needsPastor) && <Badge tone="glow">Pastor</Badge>}{r.minor && <Badge tone="brand">Under 18</Badge>}{r.repeat && <Badge tone="glow">Again</Badge>}
        {h !== null && h >= 48 ? <Badge tone="alert">{Math.round(h)}h, no contact</Badge> : <Badge tone={st === "new" ? "neutral" : "good"}>{STAGE_LABEL[st]}</Badge>}
      </span>
    </button></li>
  );
}

export function ResponseDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, access, me, put, newId } = useStore();
  const r = state.altarResponses.find((x) => x.id === id);
  const [to, setTo] = useState("");
  if (!r || !access || !me) return null;
  const p = state.people.find((x) => x.id === r.personId);
  const call = state.altarCalls.find((c) => c.id === r.callId);
  const staff = runsAltar(access);
  const msgs = call && p ? messagesFor(state, call, r, p) : [];
  const save = (next: AltarResponse, log?: string) => put("altarResponses", next, log);
  const pool = call ? poolOf(state, r.route === "pastor" ? call.serious : call.followers) : [];
  const out = (o: AltarResponse["outcomes"][number]["outcome"]) => { save(withOutcome(r, o, me.id), `logged a call with ${fullName(p)}: ${o.replace("_", " ")}`); toast("Saved"); };
  const stage = (s: AltarStage) => save({ ...r, stage: s }, `moved ${fullName(p)} to ${STAGE_LABEL[s]}`);
  const toggleDone = (k: string) => save({ ...r, done: r.done.includes(k) ? r.done.filter((x) => x !== k) : [...r.done, k] });
  const enrol = () => { if (!call?.settings.classId || !p) return; put("enrolments", { id: newId("en"), programmeId: call.settings.classId, personId: p.id, status: "active", enrolledAt: new Date().toISOString().slice(0, 10) }, `enrolled ${fullName(p)} after the altar call`); toggleDone("class"); toast("Enrolled"); };
  return (
    <Sheet open onClose={onClose} title={p ? fullName(p) : "Response"} wide>
      {p && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            <a href={telLink(p.phone)} className="inline-flex items-center gap-2 rounded-xl bg-deep px-3.5 py-2 text-sm font-medium text-white"><Phone size={15} /> Call</a>
            <a href={whatsappTo(p, `Hello ${p.firstName}, `)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-[#25d366] px-3.5 py-2 text-sm font-medium text-white"><WhatsAppIcon /> WhatsApp</a>
            <Link href={`/people/${p.id}`} className="inline-flex items-center rounded-xl px-3.5 py-2 text-sm font-medium ring-1 ring-line">Open profile</Link>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-[14px]">
            <div><dt className="text-muted">Responded to</dt><dd>{(call?.calls ?? []).filter((c) => r.choices.includes(c.key)).map((c) => c.label).join(", ") || "Give your life to Christ"}</dd></div>
            <div><dt className="text-muted">When</dt><dd>{call ? `${call.title}${call.theme ? ` · ${call.theme}` : ""}` : "Standing link"} · {shortDate(r.at.slice(0, 10))}</dd></div>
            <div><dt className="text-muted">How</dt><dd>{r.via === "usher" ? `An usher${r.byId ? ` (${fullName(state.people.find((x) => x.id === r.byId))})` : ""}` : r.via === "screen" ? "The screen's QR code" : r.via === "always" ? "The church page link" : "The share link"}{r.online ? ", online" : ""}</dd></div>
            <div><dt className="text-muted">Where it went</dt><dd>{r.route ? ROUTE_LABEL[r.route] : "Not yet assigned"}{r.repeat ? " (responded before)" : ""}</dd></div>
            {Object.entries(r.answers).filter(([k]) => k !== "details").map(([k, v]) => <div key={k}><dt className="text-muted">{call?.questions.find((q) => q.id === k)?.label ?? ({ amount: "Pledge", due: "By when", plan: "How" } as Record<string, string>)[k] ?? k}</dt><dd>{Array.isArray(v) ? v.join(", ") : v}</dd></div>)}
          </dl>
          {r.details && <p className="rounded-2xl bg-glow-soft p-3 text-[14px]"><b>What they need (confidential): </b>{r.details}</p>}
          <section>
            <h3 className="mb-2 text-[14px] font-semibold">After the call</h3>
            <div className="flex flex-wrap gap-2">{([["reached", "Reached"], ["no_answer", "No answer"], ["needs_pastor", "Needs a pastor"], ["wrong_number", "Wrong number"], ...(r.family === "ministry" ? [["prayed", "Prayed with them"]] : []), ...(r.disciplerId === me.id ? [["met", "Met this week"]] : [])] as [AltarResponse["outcomes"][number]["outcome"], string][]).map(([k, l]) => <Button key={k} onClick={() => out(k)}>{l}</Button>)}</div>
            {r.outcomes.length > 0 && <ul className="mt-3 space-y-1.5 text-[13.5px]">{[...r.outcomes].reverse().map((o, i) => <li key={i} className="flex justify-between gap-3"><span>{({ reached: "Reached", no_answer: "No answer", needs_pastor: "Needs a pastor", wrong_number: "Wrong number", met: "Met", prayed: "Prayed with them" })[o.outcome]}{o.note ? `: ${o.note}` : ""}</span><span className="shrink-0 text-muted">{fullName(state.people.find((x) => x.id === o.byId))} · {ago(o.at)}</span></li>)}</ul>}
          </section>
          {msgs.length > 0 && (
            <section>
              <h3 className="mb-2 text-[14px] font-semibold">Messages</h3>
              <ul className="space-y-2">{msgs.map((m) => { const due = Date.parse(r.at) + m.day * 864e5 <= Date.now(); const sent = r.done.includes(m.key); return (
                <li key={m.key} className="rounded-2xl bg-page p-3 ring-1 ring-line"><p className="text-[13.5px]">{m.text}</p>
                  <div className="mt-2 flex items-center gap-2"><span className="flex-1 text-[12.5px] text-muted">{sent ? "Sent" : m.day === 0 ? "Today" : due ? `Due (day ${m.day})` : `Day ${m.day}`}</span>
                    {!sent && <a href={whatsappTo(p, m.text)} target="_blank" rel="noreferrer" onClick={() => toggleDone(m.key)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#25d366] px-2.5 py-1.5 text-[13px] font-medium text-white"><MessageCircle size={14} /> Send</a>}</div></li>); })}</ul>
              <p className="mt-2 text-[12.5px] text-muted">These go automatically once the church&apos;s messaging is connected. Until then, one tap sends each on WhatsApp.</p>
            </section>
          )}
          <section className="space-y-2">
            <h3 className="text-[14px] font-semibold">Next steps</h3>
            {call?.steps.class && call.settings.classId && <div className="flex items-center justify-between gap-2 text-[14px]"><span>{state.programmes.find((x) => x.id === call.settings.classId)?.name}</span>{r.done.includes("class") || state.enrolments.some((e) => e.personId === p.id && e.programmeId === call.settings.classId) ? <Badge tone="good">Enrolled</Badge> : access.can("classes.manage") || access.isPastoral ? <Button onClick={enrol}>Enrol</Button> : <Badge>Waiting for the class team</Badge>}</div>}
            {call?.steps.meeting && <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="size-4" checked={r.done.includes("meeting")} onChange={() => toggleDone("meeting")} /> Came to the new believers&apos; meeting</label>}
            {call?.steps.baptism && String(r.answers.baptise) === "Yes" && <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="size-4" checked={r.done.includes("baptism")} onChange={() => toggleDone("baptism")} /> On the baptism list</label>}
            {r.disciplerId && <p className="text-[14px]">Discipler: <b>{fullName(state.people.find((x) => x.id === r.disciplerId))}</b> · week {weekOf(r)}: {guideOf(state)[Math.min(weekOf(r), guideOf(state).length) - 1]}</p>}
            <div className="flex flex-wrap items-center gap-2"><span className="text-[13.5px] text-muted">Stage</span>
              <select className={cx(inputCls, "w-auto py-1.5")} value={r.stage} onChange={(e) => stage(e.target.value as AltarStage)} aria-label="Stage">{(Object.keys(STAGE_LABEL) as AltarStage[]).map((k) => <option key={k} value={k}>{STAGE_LABEL[k]}</option>)}</select></div>
          </section>
          {staff && (
            <section className="space-y-2">
              <h3 className="text-[14px] font-semibold">Who follows up</h3>
              <p className="text-[14px]">{r.assigneeId ? fullName(state.people.find((x) => x.id === r.assigneeId)) : "Nobody yet"}{r.reassigned?.length ? ` · reassigned ${r.reassigned.length}×` : ""}</p>
              <div className="flex flex-wrap gap-2">
                <select className={cx(inputCls, "w-auto flex-1")} value={to} onChange={(e) => setTo(e.target.value)} aria-label="Give to"><option value="">Give to…</option>{[...new Set([...pool, ...state.people.filter((x) => x.isLeader).map((x) => x.id)])].map((pid) => { const x = state.people.find((y) => y.id === pid); return x ? <option key={pid} value={pid}>{fullName(x)} ({loadOf(state, pid)} active)</option> : null; })}</select>
                <Button onClick={() => { const next = reassign(state, r, me.id, to || undefined); if (next === r) return toast("Nobody free to take them"); save(next, `gave ${fullName(p)} to ${fullName(state.people.find((x) => x.id === next.assigneeId))} for follow-up`); setTo(""); toast("Reassigned"); }}>{to ? "Give" : "Next free person"}</Button>
              </div>
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------- Call list
/** "Call these people today": one tap to call, one tap for the outcome. */
export function CallList({ items, compact }: { items: CallItem[]; compact?: boolean }) {
  const { state, me, put } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  if (!me) return null;
  if (!items.length) return compact ? null : <p className="text-[14px] text-muted">Nobody to call today.</p>;
  const tap = (x: CallItem, o: AltarResponse["outcomes"][number]["outcome"]) => {
    const day = /Day (\d+) check-in/.exec(x.why)?.[1];
    put("altarResponses", withOutcome(x.r, o, me.id, undefined, day ? Number(day) : undefined), `logged a call with ${fullName(x.p)}`);
    toast(o === "reached" || o === "met" ? "Great, saved" : "Saved");
  };
  return (
    <>
      <ul className="divide-y divide-line">{items.slice(0, compact ? 3 : 50).map((x) => {
        const call = state.altarCalls.find((c) => c.id === x.r.callId);
        return (
          <li key={x.r.id + x.why} className="py-3">
            <div className="flex items-center gap-3">
              <Avatar person={x.p} size={38} />
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(x.r.id)}><b className="block truncate text-[15px]">{fullName(x.p)}</b>
                <span className={cx("block truncate text-[13px]", x.urgent ? "text-alert" : "text-ink-soft")}>{x.why} · {call?.title ?? "Altar call"}{call?.theme ? ` · ${call.theme}` : ""}</span></button>
              <a href={telLink(x.p.phone)} className="flex size-10 items-center justify-center rounded-xl bg-deep text-white" aria-label={`Call ${x.p.firstName}`}><Phone size={16} /></a>
              <a href={whatsappTo(x.p, `Hello ${x.p.firstName}, `)} target="_blank" rel="noreferrer" className="flex size-10 items-center justify-center rounded-xl bg-[#25d366] text-white" aria-label={`WhatsApp ${x.p.firstName}`}><WhatsAppIcon /></a>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 pl-[50px]">{(x.role === "discipler" ? [["met", "Met"], ["no_answer", "No answer"], ["needs_pastor", "Needs a pastor"]] : [["reached", "Reached"], ["no_answer", "No answer"], ["needs_pastor", "Needs a pastor"]]).map(([k, l]) => (
              <button type="button" key={k} onClick={() => tap(x, k as AltarResponse["outcomes"][number]["outcome"])} className="min-h-8 rounded-full bg-page px-3 text-[13px] ring-1 ring-line">{l}</button>))}</div>
          </li>);
      })}</ul>
      {open && <ResponseDetail id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
/** For Home: the people waiting on me today. */
export function CallTodayCard() {
  const { state, me } = useStore();
  const items = useMemo(() => (me ? callList(state, me.id) : []), [state, me]);
  if (!me || !items.length) return null;
  return (
    <section className="card p-5">
      <div className="mb-1 flex items-center justify-between"><h2 className="flex items-center gap-2 font-display text-[18px] font-semibold"><HandHeart size={18} className="text-brand" /> Call {items.length === 1 ? "this person" : `these ${items.length} people`} today</h2><Link href="/altar?tab=mine" className="text-[13.5px] font-medium text-brand">All</Link></div>
      <CallList items={items} compact />
    </section>
  );
}

// ---------------------------------------------------------------- Disciplers and settings
export function DisciplersSetup() {
  const { state, updateChurch } = useStore();
  const altar = state.church.profile?.altar ?? {};
  const list = altar.disciplers ?? [];
  const [q, setQ] = useState("");
  const [guide, setGuide] = useState(guideOf(state).join("\n"));
  const save = (patch: Partial<typeof altar>, log: string) => updateChurch({}, { altar: { ...altar, ...patch } }, log);
  const found = q.trim().length > 1 ? state.people.filter((p) => !p.isChild && !p.removed && !list.some((d) => d.personId === p.id) && fullName(p).toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  return (
    <div className="space-y-5">
      <p className="text-[14px] text-ink-soft">Disciplers each walk with a few new believers through the weekly guide. Traqi gives each new believer one, matching men with men and women with women, within each discipler&apos;s limit.</p>
      <ul className="divide-y divide-line rounded-2xl ring-1 ring-line">{list.map((d) => { const p = state.people.find((x) => x.id === d.personId); return (
        <li key={d.personId} className="flex items-center gap-3 px-4 py-2.5"><Avatar person={p} size={34} /><span className="flex-1 text-[14.5px]">{fullName(p)} <span className="text-[12.5px] text-muted">· {loadOf(state, d.personId)} now</span></span>
          <label className="flex items-center gap-1.5 text-[13px]">Up to <input type="number" min={1} max={10} className={cx(inputCls, "w-16 py-1")} value={d.limit} onChange={(e) => save({ disciplers: list.map((x) => (x.personId === d.personId ? { ...x, limit: Number(e.target.value) || 3 } : x)) }, "changed a discipler's limit")} /></label>
          <button type="button" onClick={() => save({ disciplers: list.filter((x) => x.personId !== d.personId) }, `removed ${fullName(p)} as a discipler`)} className="text-muted hover:text-alert" aria-label="Remove"><X size={16} /></button></li>); })}
        {!list.length && <li className="px-4 py-3 text-[14px] text-muted">No disciplers yet.</li>}</ul>
      <div className="relative"><Search size={15} className="absolute left-3 top-3 text-muted" /><input className={cx(inputCls, "pl-9")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add a discipler" /></div>
      {found.map((p) => <button type="button" key={p.id} onClick={() => { save({ disciplers: [...list, { personId: p.id, limit: 3 }] }, `made ${fullName(p)} a discipler`); setQ(""); }} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[14px] hover:bg-page"><Plus size={14} /> {fullName(p)}</button>)}
      <Field label="Weekly guide (one line a week)"><textarea className={cx(inputCls, "min-h-40")} value={guide} onChange={(e) => setGuide(e.target.value)} /></Field>
      <Button onClick={() => { save({ guide: guide.split("\n").map((x) => x.trim()).filter(Boolean) }, "updated the discipleship guide"); toast("Saved"); }}>Save the guide</Button>
    </div>
  );
}
export function AltarSettings() {
  const { state, updateChurch } = useStore();
  const altar = state.church.profile?.altar ?? {};
  const [v, setV] = useState({ limit: altar.limit ?? 5, first: altar.escalate?.first ?? 48, second: altar.escalate?.second ?? 96, linkHours: altar.linkHours ?? 24 });
  return (
    <div className="space-y-3">
      {([["limit", "Most people one follower has at once"], ["first", "Hours before a reminder when nobody has called"], ["second", "Hours before reassigning and telling a pastor"], ["linkHours", "Hours the share link stays open after closing"]] as const).map(([k, l]) => (
        <label key={k} className="flex items-center justify-between gap-3 text-[14px]">{l}<input type="number" min={1} className={cx(inputCls, "w-24")} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) || 1 })} /></label>))}
      <Button onClick={() => { updateChurch({}, { altar: { ...altar, limit: v.limit, escalate: { first: v.first, second: Math.max(v.second, v.first + 1) }, linkHours: v.linkHours } }, "changed the altar call settings"); toast("Saved"); }}>Save</Button>
    </div>
  );
}

// ---------------------------------------------------------------- Report
export function FunnelBars({ steps }: { steps: { key: string; label: string; n: number }[] }) {
  const max = Math.max(1, steps[0]?.n ?? 1);
  return (
    <ul className="space-y-2.5">{steps.map((s, i) => (
      <li key={s.key}><div className="mb-1 flex justify-between text-[13.5px]"><span>{s.label}</span><span className="num text-ink-soft">{s.n}{i > 0 && steps[0].n ? ` · ${Math.round((s.n / steps[0].n) * 100)}%` : ""}</span></div>
        <div className="h-3 rounded-full bg-page"><div className="h-full rounded-full bg-brand" style={{ width: `${(s.n / max) * 100}%` }} /></div></li>))}</ul>
  );
}
export const familyName = (f: AltarFamily) => FAMILY[f].name;
export const moneyOf = (n: number, c?: string) => money(n, c);
export const escalationList = (state: Parameters<typeof escalations>[0]) => escalations(state);
export const contacted48 = contactedWithin;
export type { Person };
