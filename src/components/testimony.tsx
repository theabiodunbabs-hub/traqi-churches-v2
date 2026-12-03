"use client";

import { useState } from "react";
import { CalendarDays, Check, Heart, PartyPopper, Send, Sparkle, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { Badge, Button, Field, Sheet, cx, inputCls, toast } from "./ui";
import { VoicePlayer, VoiceRecorder } from "./voice-note";
import { ago, fullName, shortDate } from "@/lib/format";
import { daysOf } from "@/lib/events";
import { officialLink } from "@/lib/invite-link";
import {
  SHARE, STATUS, TRIGGERS, daysFor, handlesTestimonies, labelsOf, needsRegistration, nextSundays, pastProgrammes, pastSundays, scheduledMessage, scriptFor, slotLoad, upcomingProgrammes,
} from "@/lib/testimonies";
import { childrenOf } from "@/lib/family";
import type { Testimony, TestimonyTrigger } from "@/lib/types";

const now = () => new Date().toISOString();

export function TestimonyForm({ onClose, edit }: { onClose: () => void; edit?: Testimony }) {
  const { state, access, me, put, newId } = useStore();
  const [forId, setForId] = useState(edit?.personId ?? me?.id ?? "");
  const [summary, setSummary] = useState(edit?.summary ?? "");
  const [labels, setLabels] = useState<string[]>(edit?.labels ?? []);
  const [details, setDetails] = useState(edit?.details ?? "");
  const [voice, setVoice] = useState<string | undefined>(edit?.voice);
  const [secs, setSecs] = useState<number | undefined>(edit?.voiceSeconds);
  const [triggers, setTriggers] = useState<TestimonyTrigger[]>(edit?.triggers ?? []);
  const [happened, setHappened] = useState(edit?.happenedOn ?? "");
  const [share, setShare] = useState<Testimony["share"] | "">(edit?.share ?? "");
  const [publicOk, setPublicOk] = useState(!!edit?.publicOk);
  const [q, setQ] = useState("");
  if (!me || !access) return null;
  const pastors = state.people.filter((p) => state.assignments.some((a) => a.personId === p.id && ["lead", "pastor"].includes(state.roles.find((r) => r.id === a.roleId)?.key ?? "")));
  const myPrayers = state.prayers.filter((p) => p.personId === (forId || me.id));
  const family = [me, ...childrenOf(state, me.id)];
  const others = q.trim().length >= 2 ? state.people.filter((p) => !p.removed && fullName(p).toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  const has = (k: TestimonyTrigger["kind"]) => triggers.find((x) => x.kind === k);
  const setT = (k: TestimonyTrigger["kind"], patch?: Partial<TestimonyTrigger> | null) => setTriggers(patch === null ? triggers.filter((x) => x.kind !== k) : has(k) ? triggers.map((x) => (x.kind === k ? { ...x, ...patch } : x)) : [...triggers, { kind: k, ...patch }]);
  const save = () => {
    if (!summary.trim()) return toast("Add a one-sentence summary");
    if (!labels.length) return toast("Choose a label");
    if (details.trim().length < 3 && !voice) return toast("Tell the story in words, or record a voice note");
    if (!share) return toast("Choose how it's shared");
    const t: Testimony = {
      ...(edit ?? { id: newId("tm"), byId: me.id, at: now(), status: "new" as const, history: [{ at: now(), byId: me.id, action: forId === me.id ? "Shared" : `Shared for ${fullName(state.people.find((p) => p.id === forId))}` }] }),
      personId: forId || me.id, summary: summary.trim(), labels, details: details.trim() || undefined, voice, voiceSeconds: voice ? secs : undefined, triggers: triggers.filter((x) => x.kind !== "other" || x.text?.trim()),
      happenedOn: happened || undefined, share, publicOk,
    };
    put("testimonies", t, `shared a testimony: ${t.summary}`);
    toast("Thank you. The pastors will see it."); onClose();
  };
  return (
    <Sheet open onClose={onClose} wide title={edit ? "Edit your testimony" : "Share a testimony"} footer={<Button variant="primary" className="w-full py-3" onClick={save}><Send size={16} /> {edit ? "Save" : "Share"}</Button>}>
      <div className="space-y-5">
        {!edit && (
          <Field label="Whose testimony?">
            <div className="flex flex-wrap gap-1.5">{family.map((p) => <button type="button" key={p.id} onClick={() => setForId(p.id)} className={cx("min-h-9 rounded-full px-3.5 text-[13.5px] ring-1", forId === p.id ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{p.id === me.id ? "Mine" : p.firstName}</button>)}
              {!family.some((p) => p.id === forId) && forId && <span className="rounded-full bg-deep px-3.5 py-1.5 text-[13.5px] text-white">{fullName(state.people.find((p) => p.id === forId))}</span>}</div>
            <input className={cx(inputCls, "mt-2")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Someone else? Search a name" />
            {others.length > 0 && <ul className="mt-1 divide-y divide-line rounded-xl ring-1 ring-line">{others.map((p) => <li key={p.id}><button type="button" className="w-full px-3 py-2 text-left text-[14px] hover:bg-page" onClick={() => { setForId(p.id); setQ(""); }}>{fullName(p)}</button></li>)}</ul>}
          </Field>
        )}
        <Field label="One-sentence summary" hint={`${summary.length}/120`}><input className={inputCls} maxLength={120} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="God gave me a job after 8 months of waiting." /></Field>
        <Field label="Label (up to two)">
          <div className="flex flex-wrap gap-1.5">{labelsOf(state).map((l) => { const on = labels.includes(l); return <button type="button" key={l} onClick={() => setLabels(on ? labels.filter((x) => x !== l) : labels.length >= 2 ? [labels[1], l] : [...labels, l])} className={cx("min-h-9 rounded-full px-3.5 text-[13.5px] ring-1", on ? "bg-brand text-white ring-brand" : "bg-surface ring-line")}>{l}</button>; })}</div>
        </Field>
        <Field label="The testimony" hint="Write it, record it, or both.">
          <textarea className={cx(inputCls, "min-h-32")} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Tell us what happened…" />
          <div className="mt-2"><VoiceRecorder value={voice} seconds={secs} onChange={(p, s) => { setVoice(p); setSecs(s); }} /></div>
        </Field>
        <Field label="What triggered it? (tick any)">
          <div className="space-y-2">
            {TRIGGERS.map((k) => { const on = !!has(k.k); return (
              <div key={k.k} className={cx("rounded-2xl p-3 ring-1", on ? "bg-brand-soft ring-brand" : "bg-page ring-line")}>
                <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={on} onChange={(e) => setT(k.k, e.target.checked ? {} : null)} className="size-4" /> {k.label}</label>
                {on && k.k === "programme" && <select className={cx(inputCls, "mt-2 bg-surface")} value={has(k.k)?.eventId ?? ""} onChange={(e) => setT(k.k, { eventId: e.target.value })}><option value="">Which programme?</option>{pastProgrammes(state).map((e) => <option key={e.id} value={e.id}>{e.title} ({shortDate(e.start.slice(0, 10))})</option>)}</select>}
                {on && k.k === "prophetic" && <select className={cx(inputCls, "mt-2 bg-surface")} value={has(k.k)?.date ?? ""} onChange={(e) => setT(k.k, { date: e.target.value })}><option value="">Which Sunday?</option>{pastSundays().map((d) => <option key={d} value={d}>{shortDate(d)}</option>)}</select>}
                {on && k.k === "pastor" && <div className="mt-2 grid gap-2 sm:grid-cols-2"><select className={cx(inputCls, "bg-surface")} value={has(k.k)?.pastorId ?? ""} onChange={(e) => setT(k.k, { pastorId: e.target.value })}><option value="">Which pastor?</option>{pastors.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}</select>
                  <select className={cx(inputCls, "bg-surface")} value={has(k.k)?.where ?? ""} onChange={(e) => setT(k.k, { where: e.target.value })}><option value="">Where?</option>{["A sermon", "Counselling", "A message", "A class"].map((w) => <option key={w}>{w}</option>)}</select></div>}
                {on && k.k === "prayer" && (myPrayers.length ? <select className={cx(inputCls, "mt-2 bg-surface")} value={has(k.k)?.prayerId ?? ""} onChange={(e) => setT(k.k, { prayerId: e.target.value })}><option value="">Which prayer request?</option>{myPrayers.map((p) => <option key={p.id} value={p.id}>{p.body.slice(0, 60)}</option>)}</select> : <p className="mt-1 text-[12.5px] text-muted">No prayer requests sent through Traqi; that&apos;s fine.</p>)}
                {on && k.k === "other" && <input className={cx(inputCls, "mt-2 bg-surface")} value={has(k.k)?.text ?? ""} onChange={(e) => setT(k.k, { text: e.target.value })} placeholder="Tell us" />}
              </div>
            ); })}
          </div>
        </Field>
        <Field label="When did it happen? (optional)"><input type="date" className={cx(inputCls, "max-w-[12rem]")} value={happened} onChange={(e) => setHappened(e.target.value)} /></Field>
        <Field label="How would you like it shared? (choose one)">
          <div className="grid gap-2 sm:grid-cols-2">{(Object.keys(SHARE) as Testimony["share"][]).map((k) => (
            <button type="button" key={k} onClick={() => setShare(k)} className={cx("flex items-start gap-2 rounded-2xl p-3 text-left ring-1", share === k ? "bg-brand-soft ring-brand" : "bg-page ring-line")}><span className="text-lg">{SHARE[k].icon}</span><span><b className="block text-[14px] font-medium">{SHARE[k].label}</b><span className="text-[12.5px] text-muted">{SHARE[k].hint}</span></span></button>
          ))}</div>
          <p className="mt-2 text-[12.5px] text-muted">The pastors and the admin always see who shared it. &ldquo;Without my name&rdquo; means anonymous to the congregation.</p>
        </Field>
        {share && share !== "private" && <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={publicOk} onChange={(e) => setPublicOk(e.target.checked)} className="size-4" /> It&apos;s OK to share it on the church page or social media</label>}
      </div>
    </Sheet>
  );
}

/** One testimony: the story, and for the pastorate and admin, scheduling and the reading script. For the person, confirming their slot. */
export function TestimonyDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, access, me, put } = useStore();
  const t = state.testimonies.find((x) => x.id === id);
  const [scheduling, setScheduling] = useState(false);
  const [script, setScript] = useState<string | undefined>();
  const [reply, setReply] = useState<{ note: string; suggest: string } | null>(null);
  const [update, setUpdate] = useState("");
  if (!t || !access || !me) return null;
  const p = state.people.find((x) => x.id === t.personId);
  const staff = handlesTestimonies(access);
  const mine = t.personId === me.id || t.byId === me.id;
  const step = (patch: Partial<Testimony>, action: string, note?: string) => put("testimonies", { ...t, ...patch, history: [...t.history, { at: now(), byId: me.id, action, note }] }, `${action.toLowerCase()}: ${t.summary}`);
  return (
    <Sheet open onClose={onClose} wide title={t.summary}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>{t.labels.map((l) => <Badge key={l} tone="brand">{l}</Badge>)}
        <span className="text-[13px] text-muted">{staff || mine ? fullName(p) : ""}{t.byId !== t.personId ? ` (logged by ${fullName(state.people.find((x) => x.id === t.byId))})` : ""} · {ago(t.at)}</span>
        <Badge>{SHARE[t.share].icon} {SHARE[t.share].label}</Badge>{t.visitor && <Badge tone="glow">Visitor</Badge>}
      </div>
      {t.details && <p className="whitespace-pre-line text-[15px] leading-relaxed">{t.details}</p>}
      {t.voice && <div className="mt-3"><VoicePlayer path={t.voice} /></div>}
      {t.triggers.length > 0 && <ul className="mt-3 space-y-1 text-[13.5px] text-ink-soft">{t.triggers.map((x, i) => <li key={i}>• {x.kind === "programme" ? `At ${state.events.find((e) => e.id === x.eventId)?.title ?? "a programme"}` : x.kind === "prophetic" ? `A prophetic word${x.date ? ` on ${shortDate(x.date)}` : ""}` : x.kind === "pastor" ? `Words from ${fullName(state.people.find((y) => y.id === x.pastorId))}${x.where ? ` (${x.where.toLowerCase()})` : ""}` : x.kind === "prayer" ? "An answered prayer request" : x.text}</li>)}</ul>}
      {t.happenedOn && <p className="mt-2 text-[13px] text-muted">Happened {shortDate(t.happenedOn)}</p>}
      {t.updates?.map((u, i) => <p key={i} className="mt-3 rounded-xl bg-good-soft px-3 py-2 text-[14px]"><b>Update {shortDate(u.at.slice(0, 10))}:</b> {u.text}</p>)}
      {t.slot && <div className="mt-4 rounded-2xl bg-brand-soft p-4 text-[14px]"><p className="flex items-center gap-2 font-semibold text-brand"><CalendarDays size={16} /> {scheduledMessage(state, t)}</p>
        {t.reply && <p className="mt-1">{t.reply.status === "confirmed" ? "✓ Confirmed" : `Can't make it${t.reply.suggest ? `; suggests ${shortDate(t.reply.suggest)}` : ""}${t.reply.note ? `: “${t.reply.note}”` : ""}`}</p>}</div>}

      {mine && t.slot && t.status === "scheduled" && t.share !== "private" && (!t.reply || t.reply.status === "cant") && (
        reply ? (
          <div className="mt-4 space-y-2 rounded-2xl bg-page p-4 ring-1 ring-line">
            <input type="date" className={inputCls} value={reply.suggest} onChange={(e) => setReply({ ...reply, suggest: e.target.value })} aria-label="Suggest another date" />
            <textarea className={cx(inputCls, "min-h-14")} value={reply.note} onChange={(e) => setReply({ ...reply, note: e.target.value })} placeholder="A note for whoever scheduled it" />
            <Button variant="primary" onClick={() => { step({ reply: { status: "cant", at: now(), note: reply.note.trim() || undefined, suggest: reply.suggest || undefined } }, "Can't make it", reply.note.trim() || undefined); setReply(null); toast("Sent"); }}>Send</Button>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {needsRegistration(state, t) && (() => { const e = state.events.find((x) => x.id === t.slot!.eventId)!; return <a href={officialLink(state.church.slug, e.slug)} target="_blank" rel="noreferrer"><Button variant="primary">Register for {e.title}</Button></a>; })()}
            <Button variant="primary" onClick={() => step({ reply: { status: "confirmed", at: now() } }, "Confirmed they'll be there")}><Check size={15} /> I&apos;ll be there</Button>
            <Button onClick={() => setReply({ note: "", suggest: "" })}><X size={15} /> I can&apos;t make it</Button>
          </div>
        )
      )}
      {mine && t.status !== "new" && (
        <div className="mt-4 flex gap-2"><input className={inputCls} value={update} onChange={(e) => setUpdate(e.target.value)} placeholder="Add an update: it got even better…" /><Button onClick={() => { if (!update.trim()) return; put("testimonies", { ...t, updates: [...(t.updates ?? []), { at: now(), text: update.trim() }] }); setUpdate(""); toast("Added"); }}>Add</Button></div>
      )}

      {staff && (
        <div className="mt-5 space-y-3 rounded-2xl bg-page p-4 ring-1 ring-line">
          <div className="flex flex-wrap gap-2">
            {t.share !== "private" && <Button variant="primary" onClick={() => setScheduling(true)}><CalendarDays size={15} /> {t.slot ? "Change the slot" : "Schedule it"}</Button>}
            {t.slot && t.status === "scheduled" && <Button onClick={() => step({ status: "shared", sharedAt: now() }, "Shared")}><PartyPopper size={15} /> Mark shared</Button>}
            {!t.celebrated && <Button onClick={() => step({ celebrated: { byId: me.id, at: now() }, status: t.status === "new" && t.share === "private" ? "celebrated" : t.status }, "Celebrated and followed up")}><Heart size={15} /> Celebrated / followed up</Button>}
          </div>
          {(t.share === "read_named" || t.share === "read_anon") && (
            <div>
              <p className="mb-1 text-[13.5px] font-semibold">Reading script</p>
              <textarea className={cx(inputCls, "min-h-36 bg-surface")} value={script ?? t.script ?? scriptFor(t, p)} onChange={(e) => setScript(e.target.value)} />
              {script !== undefined && <Button className="mt-2" onClick={() => { put("testimonies", { ...t, script }); setScript(undefined); toast("Script saved"); }}>Save the script</Button>}
            </div>
          )}
        </div>
      )}
      {scheduling && <ScheduleSheet t={t} onClose={() => setScheduling(false)} />}
    </Sheet>
  );
}

/** Assign a Sunday service, or a programme's day and session. For programmes, only the days the person registered to attend. */
function ScheduleSheet({ t, onClose }: { t: Testimony; onClose: () => void }) {
  const { state, me, put } = useStore();
  const [kind, setKind] = useState<"service" | "event">(t.slot?.kind ?? (t.reply?.suggest ? "service" : "service"));
  const [date, setDate] = useState(t.reply?.suggest ?? t.slot?.date ?? nextSundays()[0]);
  const [meeting, setMeeting] = useState(t.slot?.meetingName ?? state.church.profile?.services?.find((s) => s.kind === "sunday")?.name ?? "Sunday service");
  const [eventId, setEventId] = useState(t.slot?.eventId ?? "");
  const [sessionId, setSessionId] = useState(t.slot?.sessionId ?? "");
  if (!me) return null;
  const e = state.events.find((x) => x.id === eventId);
  const avail = e ? daysFor(state, e, t.personId) : null;
  const day = e ? daysOf(e).find((d) => d.date === date) : undefined;
  const load = slotLoad(state, date, kind === "event" ? eventId : undefined, kind === "event" ? sessionId : undefined);
  const full = t.share === "myself" && load.limit && load.n >= load.limit;
  const services = state.church.profile?.services?.filter((s) => s.kind === "sunday" || s.kind === "midweek") ?? [];
  const save = () => {
    if (kind === "event" && (!e || !avail?.days.includes(date))) return toast("Choose a day they'll be at the programme");
    if (full) return toast(`That slot already has ${load.n} sharing live (the limit is ${load.limit})`);
    const slot = { kind, date, meetingName: kind === "service" ? meeting : undefined, eventId: kind === "event" ? eventId : undefined, sessionId: kind === "event" ? sessionId || undefined : undefined, byId: me.id, at: now() };
    const next = { ...t, slot, reply: undefined, status: "scheduled" as const, history: [...t.history, { at: now(), byId: me.id, action: `Scheduled for ${shortDate(date)}` }] };
    put("testimonies", next, `scheduled a testimony for ${shortDate(date)}`);
    toast(needsRegistration(state, next) ? "Scheduled. They'll be asked to register." : "Scheduled. They'll be asked to confirm."); onClose();
  };
  return (
    <Sheet open onClose={onClose} title="Schedule the testimony" footer={<Button variant="primary" className="w-full py-3" onClick={save}><CalendarDays size={16} /> Schedule</Button>}>
      <div className="space-y-4">
        {t.reply?.status === "cant" && <p className="rounded-xl bg-glow-soft px-3 py-2 text-[13.5px] text-glow-ink">They can&apos;t make {shortDate(t.slot?.date ?? "")}{t.reply.suggest ? `; they suggest ${shortDate(t.reply.suggest)}` : ""}.{t.reply.note ? ` “${t.reply.note}”` : ""}</p>}
        <div className="flex gap-1.5">{([["service", "A Sunday or midweek service"], ["event", "A special programme"]] as const).map(([k, l]) => <button type="button" key={k} onClick={() => setKind(k)} className={cx("min-h-10 flex-1 rounded-xl px-3 text-[14px] ring-1", kind === k ? "bg-brand-soft font-medium text-brand ring-brand" : "bg-page ring-line")}>{l}</button>)}</div>
        {kind === "service" ? (
          <>
            <Field label="Date"><input type="date" className={inputCls} value={date} onChange={(ev) => setDate(ev.target.value)} /></Field>
            {services.length > 0 && <Field label="Service"><select className={inputCls} value={meeting} onChange={(ev) => setMeeting(ev.target.value)}>{services.map((s) => <option key={s.id}>{s.name}</option>)}</select></Field>}
          </>
        ) : (
          <>
            <Field label="Programme"><select className={inputCls} value={eventId} onChange={(ev) => { setEventId(ev.target.value); setSessionId(""); const x = state.events.find((y) => y.id === ev.target.value); if (x) setDate(daysFor(state, x, t.personId).days[0] ?? ""); }}><option value="">Choose</option>{upcomingProgrammes(state).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Field>
            {e && avail && (
              <>
                {!avail.registered && <p className="text-[13px] text-glow-ink">They haven&apos;t registered. They&apos;ll get the registration link with their slot.</p>}
                <Field label={avail.registered && avail.days.length < daysOf(e).length ? "Day (only the days they said they'll attend)" : "Day"}>
                  <div className="flex flex-wrap gap-1.5">{daysOf(e).map((d, i) => { const ok = avail.days.includes(d.date); return <button type="button" key={d.date} disabled={!ok} onClick={() => { setDate(d.date); setSessionId(""); }} className={cx("min-h-10 rounded-full px-3.5 text-[13.5px] ring-1", date === d.date ? "bg-deep text-white ring-deep" : ok ? "bg-surface ring-line" : "cursor-not-allowed bg-page text-muted line-through ring-line")}>{d.title || `Day ${i + 1}`} · {shortDate(d.date)}</button>; })}</div>
                </Field>
                {!!day?.sessions?.length && <Field label="Session"><select className={inputCls} value={sessionId} onChange={(ev) => setSessionId(ev.target.value)}><option value="">Any session</option>{day.sessions.map((x) => <option key={x.id} value={x.id}>{x.title} ({x.start})</option>)}</select></Field>}
              </>
            )}
          </>
        )}
        {t.share === "myself" && load.limit ? <p className={cx("text-[13px]", full ? "text-alert" : "text-muted")}>{load.n} of {load.limit} live slots taken here.</p> : null}
      </div>
    </Sheet>
  );
}

/** A4 PDF of the chosen testimonies: sorted by the date to share, then label; with the reading script where it's read on someone's behalf. */
export async function testimoniesPdf(church: string, rows: { t: Testimony; p?: { firstName: string; lastName: string } }[], eventTitle: (id?: string) => string | undefined) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, M = 18; let y = M;
  const line = (text: string, size = 11, bold = false, gap = 5.2) => {
    doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size);
    for (const l of doc.splitTextToSize(text, W - 2 * M) as string[]) { if (y > 280) { doc.addPage(); y = M; } doc.text(l, M, y); y += gap; }
  };
  line(church, 18, true, 8); line(`Testimonies · ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`, 11, false, 8);
  let lastDate = "";
  rows.forEach(({ t, p }, i) => {
    const d = t.slot?.date ?? "";
    if (d !== lastDate) { y += 3; line(d ? `${new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}${t.slot?.eventId ? ` · ${eventTitle(t.slot.eventId)}` : t.slot?.meetingName ? ` · ${t.slot.meetingName}` : ""}` : "Not yet scheduled", 13, true, 7); lastDate = d; }
    if (y > 250) { doc.addPage(); y = M; }
    doc.setDrawColor(220); doc.line(M, y - 3, W - M, y - 3);
    line(`${i + 1}. ${t.summary}`, 12, true, 6);
    const who = t.share === "read_anon" ? "Anonymous (read on their behalf)" : `${p ? `${p.firstName} ${p.lastName}` : ""}${t.share === "myself" ? " · sharing in person" : t.share === "read_named" ? " · read on their behalf" : " · pastors only"}`;
    line(`${t.labels.join(", ")} · ${who}`, 10, false, 5.5);
    const body = t.share === "read_anon" || t.share === "read_named" ? t.script ?? scriptFor(t, p) : t.details ?? "(Voice note)";
    line(body, 11, false, 5.2);
    y += 3;
  });
  doc.save(`Testimonies ${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function TestimonyPrompt({ onShare }: { onShare: () => void }) {
  return <button type="button" onClick={onShare} className="card card-hover flex w-full items-center gap-3 p-4 text-left"><span className="flex size-11 items-center justify-center rounded-2xl bg-good-soft text-good"><Sparkle size={20} /></span><span className="flex-1"><b className="block">Share a testimony</b><span className="text-[13px] text-muted">What has God done? Write it or record it.</span></span></button>;
}
