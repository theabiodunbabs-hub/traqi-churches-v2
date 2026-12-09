"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { HandHeart, Link2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { Badge, Button, Empty, PageHeader, Panel, Sheet, Stat, Tabs, cx, inputCls, toast } from "@/components/ui";
import { AltarSettings, CallList, DisciplersSetup, FunnelBars, LiveCall, NewTemplateButton, ResponseDetail, ResponseRow, TakeAltarCall, TemplateEditor, UsherCapture } from "@/components/altar";
import { FAMILY, PLEDGE_STATUS, altarTabs, callList, callSummary, escalations, funnel, overdue, paidOf, pledgeStatus, pledgeTotals, pledgesToRecord, routeWaiting, seesResponse, stepSentences, templatesOf } from "@/lib/altar";
import { SITE } from "@/lib/invite-link";
import { copyText } from "@/lib/share";
import { fullName, money, shortDate } from "@/lib/format";
import type { AltarFamily, AltarTemplate, Pledge } from "@/lib/types";

export default function AltarPage() { return <Suspense><Altar /></Suspense>; }

type Tab = "live" | "responses" | "mine" | "pledges" | "report" | "setup";

/** Round 15: altar calls. Take one in three taps, capture everyone, and Traqi carries out the next steps. */
function Altar() {
  const q = useSearchParams();
  const router = useRouter();
  const { state, access, me, putMany, newId } = useStore();
  const [tab, setTab] = useState<Tab>((q.get("tab") as Tab) || "live");
  const [taking, setTaking] = useState(q.has("take"));
  const [usher, setUsher] = useState<string | null>(q.get("usher"));
  const [open, setOpen] = useState<string | null>(q.get("id"));
  const [filter, setFilter] = useState<"waiting" | "all" | AltarFamily>("waiting");
  const t = access ? altarTabs(state, access) : null;
  // Route new responses (from the screen, links and ushers offline) the first time a pastor or follow-up head opens this
  const waiting = useMemo(() => (t?.run ? routeWaiting(state) : []), [state, t?.run]);
  useEffect(() => { if (waiting.length) { putMany("altarResponses", waiting, `assigned ${waiting.length} altar call response${waiting.length === 1 ? "" : "s"}`); toast(`${waiting.length} new response${waiting.length === 1 ? "" : "s"} assigned`); } }, [waiting, putMany]);
  // Finance records pledges from giving responses
  const toRecord = useMemo(() => (t?.pledges && me ? pledgesToRecord(state, me.id, newId) : []), [state, t?.pledges, me, newId]);
  useEffect(() => { if (toRecord.length) putMany("pledges", toRecord, `recorded ${toRecord.length} pledge${toRecord.length === 1 ? "" : "s"}`); }, [toRecord, putMany]);
  if (!access || !me || !t) return null;
  const mine = callList(state, me.id);
  const seen = state.altarResponses.filter((r) => seesResponse(access, r)).sort((a, b) => b.at.localeCompare(a.at));
  const running = state.altarCalls.filter((c) => c.status === "open" || (c.until && Date.parse(c.until) > Date.now())).sort((a, b) => b.at.localeCompare(a.at));
  const recent = state.altarCalls.filter((c) => !running.includes(c)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  const esc = escalations(state).filter((x) => seesResponse(access, x.r));
  const tabs = [
    ...(t.take || t.run ? [{ key: "live" as Tab, label: "Altar calls" }] : []),
    ...(t.run || seen.length ? [{ key: "responses" as Tab, label: "Responses", count: esc.length || undefined }] : []),
    ...(t.mine || t.discipler ? [{ key: "mine" as Tab, label: "My list", count: mine.length || undefined }] : []),
    ...(t.pledges ? [{ key: "pledges" as Tab, label: "Pledges" }] : []),
    ...(t.run ? [{ key: "report" as Tab, label: "Report" }, { key: "setup" as Tab, label: "Setup" }] : []),
  ];
  const cur = tabs.some((x) => x.key === tab) ? tab : tabs[0]?.key ?? "mine";
  const list = filter === "waiting" ? seen.filter((r) => (!r.assigneeId && r.family !== "giving") || (esc.some((x) => x.r.id === r.id))) : filter === "all" ? seen : seen.filter((r) => r.family === filter);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Altar calls" sub="Everyone who comes forward is captured, followed up and walked into the church family."
        actions={t.take ? <Button variant="primary" onClick={() => setTaking(true)}><HandHeart size={16} /> Take altar call</Button> : undefined} />
      {tabs.length > 1 && <div className="mb-4"><Tabs value={cur} onChange={setTab} items={tabs} /></div>}

      {cur === "live" && (
        <div className="space-y-5">
          {running.map((c) => <LiveCall key={c.id} call={c} onUsher={() => setUsher(c.id)} />)}
          {!running.length && <Empty title="No altar call open" body="Tap Take altar call, pick the template, and start. The screen, ushers' phones and the share link switch on together." icon={<HandHeart size={26} />}
            action={t.take ? <Button variant="primary" onClick={() => setTaking(true)}>Take altar call</Button> : undefined} />}
          <StandingLink />
          {recent.length > 0 && <Panel title="Recent altar calls"><ul className="divide-y divide-line">{recent.map((c) => { const x = callSummary(state, c); return (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-[14px]"><span><b>{c.title}</b>{c.theme ? ` · ${c.theme}` : ""}<span className="block text-[12.5px] text-muted">{shortDate(c.at.slice(0, 10))} · {FAMILY[c.family].name}</span></span><Badge tone={x.assigned === x.total ? "good" : "glow"}>{x.total} responded</Badge></li>); })}</ul></Panel>}
        </div>
      )}

      {cur === "responses" && (
        <div className="space-y-4">
          {esc.length > 0 && <p className="rounded-2xl bg-alert-soft px-4 py-3 text-[14px] text-alert">{esc.length} {esc.length === 1 ? "person hasn't" : "people haven't"} been reached after 48 hours. {esc.filter((x) => x.level === 2).length ? `${esc.filter((x) => x.level === 2).length} should be given to someone else.` : ""}</p>}
          <div className="flex flex-wrap gap-1.5">{([["waiting", "Needs attention"], ["all", "All"], ["decision", "Decision"], ["ministry", "Ministry"], ["giving", "Giving"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setFilter(k)} className={cx("min-h-9 rounded-full px-3 text-[13.5px] ring-1", filter === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{l}</button>)}</div>
          {list.length ? <div className="card overflow-hidden"><ul className="divide-y divide-line">{list.map((r) => <ResponseRow key={r.id} r={r} onOpen={() => setOpen(r.id)} />)}</ul></div>
            : <Empty title={filter === "waiting" ? "All caught up" : "No responses"} body={filter === "waiting" ? "Everyone has someone, and nobody has waited too long." : "Responses show here as people come forward."} icon={<HandHeart size={26} />} />}
        </div>
      )}

      {cur === "mine" && <Panel title={`Call ${mine.length === 1 ? "this person" : "these people"} today`}><CallList items={mine} /></Panel>}
      {cur === "pledges" && <Pledges />}
      {cur === "report" && <Report />}
      {cur === "setup" && <Setup />}

      {taking && <TakeAltarCall onClose={() => { setTaking(false); if (q.has("take")) router.replace("/altar"); }} onStarted={() => { setTaking(false); setTab("live"); toast("Altar call open"); router.replace("/altar"); }} eventId={q.get("event") ?? undefined} />}
      {usher && state.altarCalls.find((c) => c.id === usher) && <UsherCapture call={state.altarCalls.find((c) => c.id === usher)!} onClose={() => setUsher(null)} />}
      {open && <ResponseDetail id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function StandingLink() {
  const { state } = useStore();
  const url = `${SITE}/respond/${state.church.slug || "demo"}`;
  return (
    <div className="card flex flex-wrap items-center gap-3 p-4">
      <Link2 size={18} className="text-brand" />
      <span className="min-w-0 flex-1 text-[14px]"><b>Always open:</b> a “Give your life to Christ” link for the church page and bios. <span className="block truncate text-muted">{url.replace(/^https?:\/\//, "")}</span></span>
      <Button onClick={() => void copyText(url).then((ok) => ok && toast("Copied"))}>Copy</Button>
    </div>
  );
}

function Pledges() {
  const { state, access, me, put, newId } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  if (!access || !me) return null;
  const list = [...state.pledges].sort((a, b) => b.at.localeCompare(a.at));
  const tot = pledgeTotals(list);
  const p = list.find((x) => x.id === open);
  const save = (x: Pledge, log: string) => put("pledges", { ...x, status: pledgeStatus(x) === "released" ? "released" : pledgeStatus(x) }, log);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Stat n={money(tot.pledged)} label="Pledged" /><Stat n={money(tot.paid)} label="Paid" tone="good" /><Stat n={tot.fulfilled} label="Fulfilled" /><Stat n={tot.overdue} label="Overdue" tone={tot.overdue ? "alert" : undefined} /></div>
      {tot.pledged > 0 && <div><div className="h-4 overflow-hidden rounded-full bg-surface ring-1 ring-line"><div className="h-full rounded-full bg-good" style={{ width: `${Math.min(100, (tot.paid / tot.pledged) * 100)}%` }} /></div><p className="mt-1 text-[12.5px] text-muted">On a public screen, show only this total, never names.</p></div>}
      {list.length ? <div className="card overflow-hidden"><ul className="divide-y divide-line">{list.map((x) => { const who = state.people.find((y) => y.id === x.personId); const st = pledgeStatus(x); return (
        <li key={x.id}><button type="button" onClick={() => setOpen(x.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-page">
          <span className="min-w-0 flex-1"><b className="block truncate text-[15px]">{fullName(who)}</b><span className="block truncate text-[13px] text-ink-soft">{x.purpose} · {x.kind === "money" ? money(x.amount ?? 0) : x.description}{x.due ? ` · by ${shortDate(x.due)}` : ""}</span></span>
          <Badge tone={st === "fulfilled" ? "good" : overdue(x) ? "alert" : st === "part" ? "glow" : "neutral"}>{overdue(x) ? "Overdue" : PLEDGE_STATUS[st]}</Badge></button></li>); })}</ul></div>
        : <Empty title="No pledges yet" body="Pledges made at a Giving altar call show here for Finance and the pastors." icon={<HandHeart size={26} />} />}
      {p && (
        <Sheet open onClose={() => setOpen(null)} title={fullName(state.people.find((y) => y.id === p.personId))}>
          <div className="space-y-4">
            <p className="text-[14.5px]">{p.purpose}: {p.kind === "money" ? `${money(p.amount ?? 0)} · ${money(paidOf(p))} paid` : p.description} · {p.plan === "once" ? "all at once" : p.plan}{p.due ? ` · by ${shortDate(p.due)}` : ""}</p>
            <ul className="space-y-1.5 text-[14px]">{p.payments.map((x) => <li key={x.id} className="flex justify-between"><span>{x.amount ? money(x.amount) : x.note ?? "Done"}</span><span className="text-muted">{shortDate(x.at.slice(0, 10))}</span></li>)}</ul>
            {p.status !== "released" && pledgeStatus(p) !== "fulfilled" && (
              <div className="flex gap-2">{p.kind === "money" ? <><input className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" placeholder="Amount received" aria-label="Amount received" />
                <Button variant="primary" onClick={() => { const n = Number(amount.replace(/[^\d.]/g, "")); if (!n) return toast("Enter the amount"); save({ ...p, payments: [...p.payments, { id: newId("pp"), at: new Date().toISOString(), amount: n, byId: me.id }] }, `recorded a pledge payment of ${money(n)}`); setAmount(""); toast("Recorded. A thank-you is due."); }}>Record</Button></>
                : <Button variant="primary" onClick={() => save({ ...p, payments: [...p.payments, { id: newId("pp"), at: new Date().toISOString(), note: "Fulfilled", byId: me.id }] }, "marked a pledge fulfilled")}>Mark fulfilled</Button>}</div>)}
            {access.isPastoral && p.status !== "released" && <Button onClick={() => save({ ...p, status: "released", releasedById: me.id }, "released someone from a pledge")}>Release them from this pledge</Button>}
          </div>
        </Sheet>
      )}
    </div>
  );
}

function Report() {
  const { state, access } = useStore();
  const [family, setFamily] = useState<AltarFamily>("decision");
  if (!access) return null;
  const list = state.altarResponses.filter((r) => r.family === family && seesResponse(access, r));
  const steps = funnel(state, list);
  const online = list.filter((r) => r.online).length;
  const month = new Date().toISOString().slice(0, 7);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5">{(["decision", "ministry", "giving"] as AltarFamily[]).map((k) => <button key={k} type="button" onClick={() => setFamily(k)} className={cx("min-h-9 rounded-full px-3 text-[13.5px] ring-1", family === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{FAMILY[k].name}</button>)}</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Stat n={list.length} label="All responses" /><Stat n={list.filter((r) => r.at.startsWith(month)).length} label="This month" /><Stat n={online} label="Online" /><Stat n={list.filter((r) => r.repeat).length} label="Responded before" /></div>
      {family !== "giving" && <Panel title="From the altar into the church family"><FunnelBars steps={family === "decision" ? steps : steps.slice(0, 2)} /></Panel>}
      <Panel title="By altar call"><ul className="divide-y divide-line">{state.altarCalls.filter((c) => c.family === family).sort((a, b) => b.at.localeCompare(a.at)).map((c) => { const x = callSummary(state, c); return (
        <li key={c.id} className="py-2.5 text-[14px]"><div className="flex justify-between gap-3"><b>{c.title}{c.theme ? ` · ${c.theme}` : ""}</b><span className="shrink-0">{x.total}</span></div>
          <p className="text-[12.5px] text-muted">{shortDate(c.at.slice(0, 10))}{c.preacherId ? ` · ${fullName(state.people.find((p) => p.id === c.preacherId))}` : ""} · {x.choices.filter((y) => y.n).map((y) => `${y.n} ${y.label.toLowerCase()}`).join(" · ") || "no responses"}</p></li>); })}</ul></Panel>
      {family !== "giving" && <Panel title="Followers"><ul className="divide-y divide-line">{[...new Set(list.map((r) => r.assigneeId).filter(Boolean))].map((id) => { const mineList = list.filter((r) => r.assigneeId === id); const reached = mineList.filter((r) => r.outcomes.some((o) => o.outcome === "reached" || o.outcome === "met" || o.outcome === "prayed")).length; return (
        <li key={id} className="flex justify-between py-2 text-[14px]"><span>{fullName(state.people.find((p) => p.id === id))}</span><span className={cx(reached < mineList.length && "text-glow-ink")}>{reached} of {mineList.length} reached</span></li>); })}</ul></Panel>}
    </div>
  );
}

function Setup() {
  const { state } = useStore();
  const [edit, setEdit] = useState<AltarTemplate | null>(null);
  const [part, setPart] = useState<"templates" | "disciplers" | "settings">("templates");
  return (
    <div className="space-y-4">
      <Tabs value={part} onChange={setPart} items={[{ key: "templates", label: "Templates" }, { key: "disciplers", label: "Disciplers" }, { key: "settings", label: "Timing" }]} />
      {part === "templates" && (
        <div className="space-y-3">
          {templatesOf(state).map((t) => (
            <button key={t.id} type="button" onClick={() => setEdit(t)} className="card block w-full p-4 text-left hover:ring-brand">
              <div className="flex items-center justify-between gap-3"><b className="text-[15.5px]">{FAMILY[t.family].icon} {t.name}</b>{t.builtIn && <Badge>Traqi&apos;s</Badge>}</div>
              <ul className="mt-2 space-y-0.5 text-[13px] text-ink-soft">{stepSentences(state, t).filter((s) => s.on).map((s) => <li key={s.key}>✓ {s.text}</li>)}</ul>
            </button>))}
          <NewTemplateButton onPick={setEdit} />
        </div>
      )}
      {part === "disciplers" && <DisciplersSetup />}
      {part === "settings" && <AltarSettings />}
      {edit && <TemplateEditor template={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
