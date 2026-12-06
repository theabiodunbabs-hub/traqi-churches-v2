"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Button, Field, cx, inputCls } from "./ui";
import type { AltarFamily, AltarTemplate, EventQuestion } from "@/lib/types";

export const AGE_GROUPS = ["Under 13", "13–17", "18–25", "26–35", "36–50", "51 and above"];
export type AltarAnswers = {
  firstName: string; lastName: string; phone: string; gender: "" | "M" | "F"; ageGroup: string; area: string; online: boolean;
  choices: string[]; answers: Record<string, string | string[]>; talk: boolean; details: string; consent: boolean;
};
export const blankAnswers = (online = false): AltarAnswers => ({ firstName: "", lastName: "", phone: "", gender: "", ageGroup: "", area: "", online, choices: [], answers: {}, talk: false, details: "", consent: false });
export type FormInfo = { title: string; theme?: string; family: AltarFamily; calls: AltarTemplate["calls"]; questions: EventQuestion[] };

/** Many choices for Ministry (healing and prayer, say); one for the rest. */
export const manyChoices = (f: AltarFamily) => f === "ministry";

/** What's wrong with the answers, or null. */
export function checkAnswers(f: AltarAnswers, info: FormInfo): string | null {
  if (f.phone.replace(/\D/g, "").length < 10) return "Enter your phone number.";
  if (!f.firstName.trim() || !f.lastName.trim()) return "Enter your first and last name.";
  if (!f.gender) return "Choose male or female.";
  if (!f.choices.length) return info.family === "giving" ? "Choose what you're pledging." : "Choose what describes you.";
  if (info.family === "giving" && !String(f.answers.amount ?? "").trim()) return f.choices.includes("money") ? "Enter the amount." : "Say what you're pledging.";
  for (const q of info.questions) if (q.required && !String(f.answers[q.id] ?? "").trim()) return `Answer: ${q.label}`;
  if (!f.consent) return "Please agree that the church may contact you.";
  return null;
}

/** The response form: on the public page, and for ushers who want the full form. Phone first, so known people aren't asked twice. */
export function ResponseForm({ info, showOnline, onSubmit, known, submitLabel = "Send my response" }: {
  info: FormInfo; showOnline?: boolean; onSubmit: (f: AltarAnswers) => Promise<void>;
  /** Looks up the phone number; returns their first name to greet them, if known. */
  known?: (phone: string) => { firstName: string; lastName: string; gender: "M" | "F" } | undefined; submitLabel?: string;
}) {
  const [f, setF] = useState<AltarAnswers>(blankAnswers());
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [greeted, setGreeted] = useState<string | null>(null);
  const set = (patch: Partial<AltarAnswers>) => setF((x) => ({ ...x, ...patch }));
  const ans = (id: string, v: string | string[]) => setF((x) => ({ ...x, answers: { ...x.answers, [id]: v } }));
  const many = manyChoices(info.family);
  const lookUp = (phone: string) => {
    if (!known || phone.replace(/\D/g, "").length < 10) return;
    const k = known(phone);
    if (k && !f.firstName) { set({ firstName: k.firstName, lastName: k.lastName, gender: k.gender }); setGreeted(k.firstName); }
  };
  const send = async () => {
    const e = checkAnswers(f, info);
    if (e) return setErr(e);
    setBusy(true); setErr("");
    try { await onSubmit(f); } catch (x) { setErr(x instanceof Error ? x.message : "That didn't work. Please try again."); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <Field label={info.family === "giving" ? "I'm pledging" : many ? "What would you like? (tick all that apply)" : "Which describes you?"}>
        <div className="grid gap-2">{info.calls.filter((c) => c.on).map((c) => { const on = f.choices.includes(c.key); return (
          <button type="button" key={c.key} onClick={() => set({ choices: many ? (on ? f.choices.filter((x) => x !== c.key) : [...f.choices, c.key]) : [c.key] })}
            className={cx("min-h-12 rounded-2xl px-4 py-3 text-left text-[15px] ring-1 transition", on ? "bg-brand text-white ring-brand" : "bg-page ring-line")}>{c.label}</button>); })}</div>
      </Field>
      <input className={inputCls} value={f.phone} onChange={(e) => set({ phone: e.target.value })} onBlur={(e) => lookUp(e.target.value)} placeholder="Phone number (WhatsApp)" inputMode="tel" autoComplete="tel" aria-label="Phone number" />
      {greeted && <p className="rounded-2xl bg-good-soft px-4 py-2.5 text-[14px] text-good">Welcome back, {greeted}! Is this you? Change the name below if not.</p>}
      <div className="grid grid-cols-2 gap-3">
        <input className={inputCls} value={f.firstName} onChange={(e) => set({ firstName: e.target.value })} placeholder="First name" autoComplete="given-name" aria-label="First name" />
        <input className={inputCls} value={f.lastName} onChange={(e) => set({ lastName: e.target.value })} placeholder="Surname" autoComplete="family-name" aria-label="Surname" />
      </div>
      <div className="flex gap-1.5">{([["M", "Male"], ["F", "Female"]] as const).map(([k, l]) => <button type="button" key={k} onClick={() => set({ gender: k })} className={cx("min-h-11 flex-1 rounded-xl ring-1", f.gender === k ? "bg-deep text-white ring-deep" : "bg-page ring-line")}>{l}</button>)}</div>
      <div className="grid grid-cols-2 gap-3">
        <select className={inputCls} value={f.ageGroup} onChange={(e) => set({ ageGroup: e.target.value })} aria-label="Age group"><option value="">Age group</option>{AGE_GROUPS.map((a) => <option key={a}>{a}</option>)}</select>
        <input className={inputCls} value={f.area} onChange={(e) => set({ area: e.target.value })} placeholder="Area you live in" aria-label="Area you live in" />
      </div>
      {showOnline && <div className="flex gap-1.5">{([[false, "I'm in the hall"], [true, "I'm watching online"]] as const).map(([k, l]) => <button type="button" key={l} onClick={() => set({ online: k })} className={cx("min-h-11 flex-1 rounded-xl text-[14px] ring-1", f.online === k ? "bg-deep text-white ring-deep" : "bg-page ring-line")}>{l}</button>)}</div>}
      {info.family === "giving" && (
        <div className="space-y-3 rounded-2xl bg-page p-4 ring-1 ring-line">
          <Field label={f.choices.includes("money") ? "Amount (₦)" : "What you're pledging"}><input className={inputCls} value={String(f.answers.amount ?? "")} onChange={(e) => ans("amount", e.target.value)} inputMode={f.choices.includes("money") ? "numeric" : "text"} placeholder={f.choices.includes("money") ? "50,000" : f.choices.includes("service") ? "3 months in Sanitation" : "50 bags of cement"} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="By when"><input type="date" className={inputCls} value={String(f.answers.due ?? "")} onChange={(e) => ans("due", e.target.value)} /></Field>
            <Field label="How"><select className={inputCls} value={String(f.answers.plan ?? "once")} onChange={(e) => ans("plan", e.target.value)}><option value="once">All at once</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></Field>
          </div>
        </div>
      )}
      {info.questions.map((q) => <Question key={q.id} q={q} value={f.answers[q.id]} onChange={(v) => ans(q.id, v)} />)}
      {info.family !== "giving" && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-page px-4 py-3 ring-1 ring-line">
          <span className="text-[14.5px]">Would you like to speak to someone?</span>
          <div className="flex gap-1">{([[true, "Yes"], [false, "No"]] as const).map(([k, l]) => <button type="button" key={l} onClick={() => set({ talk: k })} className={cx("min-h-9 rounded-lg px-3 text-[14px] ring-1", f.talk === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{l}</button>)}</div>
        </div>
      )}
      <label className="flex items-start gap-2 text-[13.5px] text-ink-soft"><input type="checkbox" checked={f.consent} onChange={(e) => set({ consent: e.target.checked })} className="mt-0.5 size-4" /> The church may keep my details and contact me by phone, WhatsApp or SMS. I can ask them to stop at any time.</label>
      {err && <p className="text-sm text-alert" role="alert">{err}</p>}
      <Button variant="primary" className="w-full py-3" disabled={busy} onClick={() => void send()}><Send size={16} /> {busy ? "Sending…" : submitLabel}</Button>
    </div>
  );
}

function Question({ q, value, onChange }: { q: EventQuestion; value?: string | string[]; onChange: (v: string | string[]) => void }) {
  const v = value ?? (q.type === "multi" ? [] : "");
  return (
    <Field label={q.label}>
      {q.type === "long" ? <textarea className={cx(inputCls, "min-h-24")} value={String(v)} onChange={(e) => onChange(e.target.value)} />
        : q.type === "yesno" ? <div className="flex gap-1.5">{["Yes", "No"].map((o) => <button type="button" key={o} onClick={() => onChange(o)} className={cx("min-h-11 flex-1 rounded-xl ring-1", v === o ? "bg-deep text-white ring-deep" : "bg-page ring-line")}>{o}</button>)}</div>
        : q.type === "choice" ? <div className="flex flex-wrap gap-1.5">{(q.options ?? []).map((o) => <button type="button" key={o} onClick={() => onChange(o)} className={cx("min-h-10 rounded-full px-3.5 text-[14px] ring-1", v === o ? "bg-brand text-white ring-brand" : "bg-page ring-line")}>{o}</button>)}</div>
        : q.type === "multi" ? <div className="flex flex-wrap gap-1.5">{(q.options ?? []).map((o) => { const on = (v as string[]).includes(o); return <button type="button" key={o} onClick={() => onChange(on ? (v as string[]).filter((x) => x !== o) : [...(v as string[]), o])} className={cx("min-h-10 rounded-full px-3.5 text-[14px] ring-1", on ? "bg-brand text-white ring-brand" : "bg-page ring-line")}>{o}</button>; })}</div>
        : <input className={inputCls} type={q.type === "date" ? "date" : q.type === "number" ? "number" : q.type === "email" ? "email" : q.type === "phone" ? "tel" : "text"} value={String(v)} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}
