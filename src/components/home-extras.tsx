"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Banknote, CalendarHeart, ClipboardList, Phone, Sparkle, TrendingDown } from "lucide-react";
import { useStore } from "@/lib/store";
import { Badge, Button, cx } from "./ui";
import { MyFamily, ComingOfAge } from "./family";
import { TestimonyForm } from "./testimony";
import { CallTodayCard } from "./altar";
import { MyCelebrationCard } from "./celebrations";
import { paidOf, pledgeStatus } from "@/lib/altar";
import { briefFor } from "@/lib/brief";
import { DRIFT, driftList, familyDrift } from "@/lib/drift";
import { fullName, money, telLink, waLink } from "@/lib/format";
import { promptAfterProgramme } from "@/lib/testimonies";
import { outflow, openTasksFor } from "@/lib/budgets";
import { actionsFor, needsLead, totalOf } from "@/lib/funds";
import { myPeople, remindTomorrow } from "@/lib/outreach";

/** Round 13 on Home: the weekly brief (pastors), drifting people (heads), money decisions (Lead Pastor), family, testimonies, budget tasks. */
export function HomeExtras() {
  const { state, access, me } = useStore();
  const [sharing, setSharing] = useState(false);
  if (!access || !me) return null;
  const tasks = openTasksFor(state, me.id);
  const after = promptAfterProgramme(state, me.id);
  return (
    <div className="space-y-4">
      <MyCelebrationCard />
      <RemindMyPeople />
      <CallTodayCard />
      {access.isPastoral && <BriefCard />}
      {access.isLead && <MoneyCard />}
      {!access.isPastoral && access.leads.size > 0 && <DriftCard />}
      <ComingOfAge />
      {tasks.length > 0 && <Link href={`/budgets?task=${tasks[0].id}`} className="card card-hover flex items-center gap-3 p-4"><ClipboardList size={20} className="text-brand" /><span className="flex-1"><b className="block">Your head asked you to prepare a budget</b><span className="text-[13px] text-muted">{tasks[0].title}</span></span><ArrowRight size={16} /></Link>}
      {after ? (
        <button type="button" onClick={() => setSharing(true)} className="card card-hover flex w-full items-center gap-3 p-4 text-left"><span className="flex size-11 items-center justify-center rounded-2xl bg-good-soft text-good"><Sparkle size={20} /></span><span className="flex-1"><b className="block">Has God done something since {after.title}?</b><span className="text-[13px] text-muted">Share a testimony: write it or record it.</span></span></button>
      ) : (
        <button type="button" onClick={() => setSharing(true)} className="card card-hover flex w-full items-center gap-3 p-4 text-left"><span className="flex size-11 items-center justify-center rounded-2xl bg-good-soft text-good"><Sparkle size={20} /></span><span className="flex-1"><b className="block">Share a testimony</b><span className="text-[13px] text-muted">What has God done? Write it or record it.</span></span></button>
      )}
      <MyFamily />
      <MyPledges />
      {sharing && <TestimonyForm onClose={() => setSharing(false)} />}
    </div>
  );
}

function CallRow({ id, reasons, level }: { id: string; reasons: string[]; level: keyof typeof DRIFT }) {
  const { state, startContact } = useStore();
  const p = state.people.find((x) => x.id === id);
  if (!p) return null;
  return (
    <li className="flex flex-wrap items-center gap-2 py-2.5">
      <Link href={`/people/${p.id}`} className="min-w-[10rem] flex-1"><b className="block text-[14.5px]">{fullName(p)}</b><span className="block text-[12.5px] text-muted">{reasons.join(" · ")}</span></Link>
      <Badge tone={DRIFT[level].tone}>{DRIFT[level].label}</Badge>
      <a href={telLink(p.phone)} onClick={() => startContact(p.id, "call")} aria-label={`Call ${p.firstName}`} className="rounded-xl bg-page p-2 ring-1 ring-line"><Phone size={15} /></a>
      <a href={waLink(p.whatsapp ?? p.phone, `Hello ${p.firstName}, we've missed you. How are you doing?`)} target="_blank" rel="noreferrer" onClick={() => startContact(p.id, "whatsapp")} className="rounded-xl bg-page px-2.5 py-1.5 text-[13px] ring-1 ring-line">WhatsApp</a>
    </li>
  );
}

/** The weekly pastor's brief: two minutes, their own area. */
function BriefCard() {
  const { state, access, me } = useStore();
  const b = useMemo(() => (access && me ? briefFor(state, access, me) : null), [state, access, me]);
  if (!b) return null;
  return (
    <section className="card p-5">
      <div className="mb-3 flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><CalendarHeart size={18} /></span><span className="flex-1"><b className="block font-display text-[17px]">Your week</b><span className="text-[13px] text-muted">The weekly brief</span></span><Link href="/drift" className="text-[13px] font-medium text-brand">All drifting</Link></div>
      {b.call.length > 0 && <><p className="text-[12.5px] font-semibold uppercase tracking-wide text-muted">People to call</p><ul className="divide-y divide-line">{b.call.map((d) => <CallRow key={d.person.id} id={d.person.id} reasons={d.reasons} level={d.level} />)}</ul></>}
      <ul className="mt-3 space-y-1.5 text-[14px]">
        <li><b>Last Sunday:</b> {b.sunday}</li>
        {b.altar && <li><b>Altar calls:</b> {b.altar.count} responded{b.altar.believers ? ` (${b.altar.believers} new believers)` : ""}, {b.altar.reached} reached. <Link href="/altar?tab=responses" className="text-brand">Open</Link></li>}
        {b.testimonies.count > 0 && <li><b>Testimonies:</b> {b.testimonies.count} new{b.testimonies.highlight ? `. “${b.testimonies.highlight}”` : ""} <Link href="/testimonies" className="text-brand">Read</Link></li>}
        {b.department && <li><b>Check on:</b> <Link href={`/departments/${b.department.id}`} className="text-brand">{b.department.name}</Link> ({b.department.why})</li>}
        {b.waiting.count > 0 && <li><b>Waiting on you:</b> {b.waiting.count} ({b.waiting.kinds.join(", ")})</li>}
        {b.coming.length > 0 && <li><b>Coming up:</b> {b.coming.join(" · ")}</li>}
      </ul>
    </section>
  );
}

/** Heads: people in their own departments who are drifting. */
function DriftCard() {
  const { state, access } = useStore();
  const list = useMemo(() => (access ? driftList(state, access) : []), [state, access]);
  if (!list.length) return null;
  return (
    <section className="card p-5">
      <div className="mb-2 flex items-center gap-3"><TrendingDown size={18} className="text-glow-ink" /><b className="flex-1 font-display text-[17px]">Drifting in your department</b><Link href="/drift" className="text-[13px] font-medium text-brand">See all</Link></div>
      <ul className="divide-y divide-line">{list.slice(0, 3).map((d) => <CallRow key={d.person.id} id={d.person.id} reasons={d.reasons} level={d.level} />)}</ul>
    </section>
  );
}

/** The Lead Pastor: only what needs them, and the money going out. */
function MoneyCard() {
  const { state, access } = useStore();
  if (!access) return null;
  const mine = state.funds.filter((f) => !f.parentId && f.stage === "pastor" && actionsFor(state, access, f).some((a) => a === "approve") && (f.eventId || needsLead(state, f) || f.pastorOk));
  const o = outflow(state);
  if (!mine.length && !o.unpaid) return null;
  return (
    <Link href="/budgets" className="card card-hover flex items-center gap-3 p-4">
      <span className="flex size-11 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Banknote size={20} /></span>
      <span className="flex-1"><b className="block">{mine.length ? `Money decisions: ${mine.length} waiting for you` : "Money going out"}</b>
        <span className="text-[13px] text-muted">{mine.length ? `${money(mine.reduce((t, f) => t + totalOf(state, f), 0))} in all · ` : ""}{money(o.unpaid)} approved, not yet paid{o.due7 ? ` · ${money(o.due7)} due this week` : ""}</span></span>
      <ArrowRight size={16} />
    </Link>
  );
}

export function DriftPage() {
  const { state, access } = useStore();
  const [level, setLevel] = useState<"all" | keyof typeof DRIFT>("all");
  const list = useMemo(() => (access ? driftList(state, access) : []), [state, access]);
  const fam = familyDrift(state, list);
  if (!access) return null;
  const shown = level === "all" ? list : list.filter((d) => d.level === level);
  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-5"><h1 className="font-display text-[28px] font-semibold">Drifting away</h1><p className="text-[14.5px] text-ink-soft">Caught before they go quiet: attendance against their own usual pattern, missed department meetings, a stalled class, unanswered calls. Each goes to whoever already cares for them.</p></header>
      <div className="mb-4 flex flex-wrap gap-1.5">{(["all", "call", "drifting", "watch"] as const).map((k) => <button type="button" key={k} onClick={() => setLevel(k)} className={cx("min-h-9 rounded-full px-3.5 text-[13.5px] ring-1", level === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{k === "all" ? `All (${list.length})` : `${DRIFT[k].label} (${list.filter((d) => d.level === k).length})`}</button>)}</div>
      {fam.length > 0 && <div className="mb-4 rounded-2xl bg-glow-soft p-4 text-[14px] text-glow-ink">{fam.map((f) => <p key={f.household?.id}>The {f.household?.name ?? "family"} ({f.people.map((p) => p.firstName).join(", ")}) are drifting together.</p>)}</div>}
      {!shown.length ? <p className="rounded-2xl bg-page p-8 text-center text-[14px] text-muted">Nobody is drifting right now. Lovely.</p> : (
        <ul className="card divide-y divide-line px-4">{shown.map((d) => <li key={d.person.id}><ul><CallRow id={d.person.id} reasons={[...d.reasons, d.carerId ? `Carer: ${fullName(state.people.find((p) => p.id === d.carerId))}` : ""].filter(Boolean)} level={d.level} /></ul></li>)}</ul>
      )}
      <p className="mt-3 text-[12.5px] text-muted">Children, people marked away, and people whose attendance isn&apos;t recorded are never flagged. Someone who says they travelled drops off once they&apos;re marked away. <Button variant="ghost" className="px-0 text-[12.5px]" onClick={() => history.back()}>Back</Button></p>
    </div>
  );
}

/** Round 15: my pledges, and how far along they are. */
/** Round 17: the person who registered people at an outreach reminds them the day before. */
function RemindMyPeople() {
  const { state, me } = useStore();
  if (!me) return null;
  const due = remindTomorrow(state, me.id);
  const all = myPeople(state, me.id);
  if (!due.length) return null;
  const e = state.events.find((x) => x.id === due[0].eventId);
  return (
    <section className="card p-5">
      <h2 className="font-display text-[18px] font-semibold">{e?.title ?? "The event"} is tomorrow</h2>
      <p className="mt-0.5 text-[13.5px] text-ink-soft">Remind the {due.length === 1 ? "person" : `${due.length} people`} you registered at the outreach. A short WhatsApp is enough.</p>
      <ul className="mt-2 divide-y divide-line">{due.slice(0, 8).map((c) => (
        <li key={c.id} className="flex items-center gap-2 py-2.5"><span className="min-w-0 flex-1"><b className="block truncate text-[14.5px] font-medium">{c.name}</b>{c.ticket && <span className="text-[12.5px] text-muted">Ticket {c.ticket}</span>}</span>
          <a href={telLink(c.phone)} aria-label={`Call ${c.name}`} className="rounded-xl bg-page p-2 ring-1 ring-line"><Phone size={15} /></a>
          <a href={waLink(c.whatsapp ?? c.phone, `Hello ${c.name.split(" ")[0]}, it's ${me.firstName} from ${state.church.name}. Just reminding you about ${e?.title ?? "the event"} tomorrow. See you there!`)} target="_blank" rel="noreferrer" className="rounded-xl bg-page px-2.5 py-1.5 text-[13px] ring-1 ring-line">WhatsApp</a></li>
      ))}</ul>
      {all.length > due.length && <Link href="/outreach" className="mt-2 inline-flex min-h-10 items-center gap-1 text-[13.5px] font-medium text-brand">All your people <ArrowRight size={14} /></Link>}
    </section>
  );
}

function MyPledges() {
  const { state, me } = useStore();
  if (!me) return null;
  const list = state.pledges.filter((p) => p.personId === me.id && ["open", "part"].includes(pledgeStatus(p)));
  if (!list.length) return null;
  return (
    <section className="card p-5">
      <h2 className="mb-2 font-display text-[18px] font-semibold">My pledges</h2>
      <ul className="space-y-3">{list.map((p) => (
        <li key={p.id} className="text-[14px]"><div className="flex justify-between gap-3"><span>{p.purpose}</span><b>{p.kind === "money" ? `${money(paidOf(p))} of ${money(p.amount ?? 0)}` : p.description}</b></div>
          {p.kind === "money" && p.amount ? <div className="mt-1.5 h-2 rounded-full bg-page"><div className="h-full rounded-full bg-good" style={{ width: `${Math.min(100, (paidOf(p) / p.amount) * 100)}%` }} /></div> : null}
          {p.due && <p className="mt-1 text-[12.5px] text-muted">By {new Date(`${p.due}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}. Speak to Finance to pay towards it.</p>}</li>))}</ul>
    </section>
  );
}
