"use client";

import { Suspense, use, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Send, Sparkle } from "lucide-react";
import { PublicFrame } from "@/components/public";
import { Button, Field, cx, inputCls } from "@/components/ui";
import { useStore } from "@/lib/store";
import { LIVE } from "@/lib/supabase";
import { eventPage, testimonyPublicLive } from "@/lib/live";
import { DEFAULT_LABELS, SHARE } from "@/lib/testimonies";
import type { Testimony, TestimonyTrigger } from "@/lib/types";

/** Round 13: visitors share a testimony on a public page. They're added as first-timers, then invited to fill the membership form. */
export default function TestifyPage({ params }: { params: Promise<{ church: string }> }) {
  const { church } = use(params);
  return <Suspense><Testify church={church} /></Suspense>;
}

/** A programme's testimony link (?p=its-slug) marks each testimony as fruit of that programme. */
function useProgramme(church: string) {
  const slug = useSearchParams().get("p")?.toLowerCase() ?? "";
  const { state } = useStore();
  const [live, setLive] = useState<{ id: string; title: string } | null>(null);
  useEffect(() => {
    if (!LIVE || !slug) return;
    let off = false;
    eventPage(church, slug).then((x) => { if (!off && x?.event) setLive({ id: x.event.id, title: x.event.title }); }).catch(() => {});
    return () => { off = true; };
  }, [church, slug]);
  if (!slug) return null;
  if (LIVE) return live;
  const e = state.events.find((x) => x.slug === slug && x.status === "published");
  return e ? { id: e.id, title: e.title } : null;
}

function Testify({ church }: { church: string }) {
  const { state, addFirstTimer, findByPhone, put, newId } = useStore();
  const prog = useProgramme(church);
  const [fromProg, setFromProg] = useState(true);
  const triggers: TestimonyTrigger[] = prog && fromProg ? [{ kind: "programme", eventId: prog.id }] : [];
  const [f, setF] = useState({ firstName: "", lastName: "", gender: "" as "" | "M" | "F", phone: "", summary: "", details: "", labels: [] as string[], share: "" as Testimony["share"] | "", publicOk: false, consent: false });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const send = async () => {
    if (!f.firstName.trim() || !f.lastName.trim()) return setErr("Enter your first and last name.");
    if (f.phone.replace(/\D/g, "").length < 10) return setErr("Enter your phone number.");
    if (!f.gender) return setErr("Choose male or female.");
    if (!f.summary.trim()) return setErr("Add a one-sentence summary.");
    if (f.details.trim().length < 10) return setErr("Tell the story in a few words.");
    if (!f.labels.length) return setErr("Choose a label.");
    if (!f.share) return setErr("Choose how it's shared.");
    if (!f.consent) return setErr("Please agree to the church keeping your details.");
    setBusy(true); setErr("");
    try {
      if (LIVE) await testimonyPublicLive(church, { ...f, triggers });
      else {
        // Demo: add them as a first-timer, then the testimony
        const pid = findByPhone(f.phone)?.id ?? addFirstTimer({ firstName: f.firstName.trim(), lastName: f.lastName.trim(), gender: f.gender as "M" | "F", phone: f.phone.trim(), heardFrom: "Testimony" });
        const at = new Date().toISOString();
        put("testimonies", { id: newId("tv"), personId: pid, byId: pid, at, summary: f.summary.trim(), labels: f.labels, details: f.details.trim(), triggers, share: f.share as Testimony["share"], publicOk: f.publicOk, status: "new", visitor: true, history: [{ at, byId: pid, action: "Shared on the public form" }] });
      }
      setDone(true);
    } catch (e) { setErr(e instanceof Error ? e.message : "That didn't work. Please try again."); }
    setBusy(false);
  };
  const name = LIVE ? "" : state.church.name;
  return (
    <PublicFrame church={church}>
      <div className="rounded-[28px] bg-surface p-6 shadow-xl shadow-ink/5 ring-1 ring-line md:p-8">
        {done ? (
          <div className="text-center">
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-good-soft text-good"><Sparkle size={26} /></span>
            <h1 className="mt-4 font-display text-[24px] font-semibold">Thank you for sharing</h1>
            <p className="mt-2 text-[15px] text-ink-soft">The pastors will read it{name ? ` at ${name}` : ""}. We&apos;re rejoicing with you!</p>
            <p className="mt-6 text-[15px] font-medium">Would you like to be a member of the church?</p>
            <div className="mt-3 flex flex-col gap-2">
              <Link href={`/welcome?church=${church}`}><Button variant="primary" className="w-full py-3">Yes, fill the membership form</Button></Link>
              <Link href={`/c/${church}`}><Button className="w-full py-3">Not now</Button></Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <h1 className="font-display text-[24px] font-semibold">Share a testimony</h1>
            {prog && (
              <label className="flex items-start gap-2 rounded-2xl bg-brand-soft p-3 text-[14px]">
                <input type="checkbox" checked={fromProg} onChange={(e) => setFromProg(e.target.checked)} className="mt-0.5 size-4" />
                <span>This happened through <b>{prog.title}</b></span>
              </label>
            )}
            <div className="grid grid-cols-2 gap-3">
              <input className={inputCls} value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} placeholder="First name" autoComplete="given-name" />
              <input className={inputCls} value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} placeholder="Last name" autoComplete="family-name" />
            </div>
            <input className={inputCls} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Phone (WhatsApp)" inputMode="tel" autoComplete="tel" />
            <div className="flex gap-1.5">{([["M", "Male"], ["F", "Female"]] as const).map(([k, l]) => <button type="button" key={k} onClick={() => setF({ ...f, gender: k })} className={cx("min-h-11 flex-1 rounded-xl ring-1", f.gender === k ? "bg-deep text-white ring-deep" : "bg-page ring-line")}>{l}</button>)}</div>
            <Field label="One-sentence summary"><input className={inputCls} maxLength={120} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} placeholder="God healed my mother after the crusade." /></Field>
            <Field label="Label (up to two)"><div className="flex flex-wrap gap-1.5">{DEFAULT_LABELS.map((l) => { const on = f.labels.includes(l); return <button type="button" key={l} onClick={() => setF({ ...f, labels: on ? f.labels.filter((x) => x !== l) : f.labels.length >= 2 ? [f.labels[1], l] : [...f.labels, l] })} className={cx("min-h-9 rounded-full px-3 text-[13.5px] ring-1", on ? "bg-brand text-white ring-brand" : "bg-surface ring-line")}>{l}</button>; })}</div></Field>
            <Field label="Your testimony"><textarea className={cx(inputCls, "min-h-32")} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} placeholder="Tell us what happened…" /></Field>
            <Field label="How would you like it shared?"><div className="grid gap-2">{(Object.keys(SHARE) as Testimony["share"][]).map((k) => <button type="button" key={k} onClick={() => setF({ ...f, share: k })} className={cx("flex items-center gap-2 rounded-2xl p-3 text-left text-[14px] ring-1", f.share === k ? "bg-brand-soft ring-brand" : "bg-page ring-line")}><span>{SHARE[k].icon}</span>{SHARE[k].label}</button>)}</div></Field>
            {f.share && f.share !== "private" && <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={f.publicOk} onChange={(e) => setF({ ...f, publicOk: e.target.checked })} className="size-4" /> OK to share on the church page or social media</label>}
            <label className="flex items-start gap-2 text-[13.5px] text-ink-soft"><input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} className="mt-0.5 size-4" /> The church may keep my name and number to follow up with me.</label>
            {err && <p className="text-sm text-alert" role="alert">{err}</p>}
            <Button variant="primary" className="w-full py-3" disabled={busy} onClick={() => void send()}><Send size={16} /> {busy ? "Sending…" : "Share"}</Button>
          </div>
        )}
      </div>
    </PublicFrame>
  );
}
