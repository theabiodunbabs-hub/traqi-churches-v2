"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle, ArrowRight, Banknote, Building2, CalendarDays, Check, ClipboardList, CornerUpLeft, Copy, EyeOff, Flag, Layers, Package, PartyPopper, Pencil, Plus, Receipt, Send, Settings2, Trash2, Wallet, X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { Badge, Button, Empty, Field, PageHeader, Panel, Sheet, Stat, Tabs, Toggle, cx, inputCls, textAsk, toast } from "@/components/ui";
import { DownloadButton } from "@/components/download";
import { PickPerson } from "@/components/equipment";
import { Lines, LinesTable, blankLine } from "@/components/budget-lines";
import { uploadImage } from "@/lib/upload";
import { ago, fullName, money, shortDate } from "@/lib/format";
import {
  DEFAULT_CATEGORIES, ROUTES, actionsFor, backToHead, balance, firstStage, fundLinesSheet, fundsSheet, insights, isFinance, isFinanceLead, linesTotal, needsLead,
  paidOf, resumeStage, seesBalance, seesFund, sentTo, setupOf, stageLabel, stageTone, startStage, totalOf, type FundAction,
} from "@/lib/funds";
import {
  PERIOD_WORD, PRIORITY, WORKER_STATE, afterPaid, allowanceLine, allowances, breakdown, deadlineWarning, equipmentOnLines, flagsFor, fromWorker, headName, lastLike, linesOfEvent,
  mergeLines, outflow, reviewsBudgets, stuck, summaryOf, waitingForHead, workerState, type Tree,
} from "@/lib/budgets";
import { snapshotItem } from "@/lib/equipment";
import { hasHead, isHeadOf } from "@/lib/heads";
import type { BudgetTask, Equipment, FinanceSetup, FundLine, FundRequest } from "@/lib/types";

type Tab = "act" | "dept" | "mine" | "pay" | "receipts" | "info" | "all" | "overview" | "setup";
const now = () => new Date().toISOString();

export default function BudgetsPage() { return <Suspense><Budgets /></Suspense>; }

function Budgets() {
  const { state, access, me } = useStore();
  const q = useSearchParams();
  const [making, setMaking] = useState<null | FormStart>(null);
  const [open, setOpen] = useState<string | null>(q.get("id"));
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (q.has("new")) setMaking({ refund: q.get("new") === "refund", eventId: q.get("event") ?? undefined, purposeKind: q.get("event") ? "programme" : undefined, equip: q.has("equip") });
    if (q.get("task")) setMaking({ taskId: q.get("task")! });
    if (q.get("item")) setMaking({ itemId: q.get("item")!, issueId: q.get("issue") ?? undefined, kind: (q.get("kind") as FormStart["kind"]) ?? "repair" });
  }, [q]);
  if (!access || !me) return null;
  const reviewer = reviewsBudgets(state, access);
  const opened = open ? state.funds.find((f) => f.id === open) : undefined;
  return (
    <div className="mx-auto max-w-5xl">
      {reviewer ? <ReviewerHome onNew={setMaking} onOpen={setOpen} onAsk={() => setAsking(true)} /> : <WorkerHome onNew={setMaking} onOpen={setOpen} />}
      {making && <BudgetForm start={making} onClose={() => setMaking(null)} />}
      {opened && (reviewer && !(opened.byId === me.id && fromWorker(state, opened))
        ? <FundDetail id={opened.id} onClose={() => setOpen(null)} onOpen={setOpen} />
        : <WorkerDetail id={opened.id} onClose={() => setOpen(null)} />)}
      {asking && <TaskSheet onClose={() => setAsking(false)} />}
    </div>
  );
}

// =====================================================================================================
// Workers: Raise a budget, and four simple states. Nothing after the head.
// =====================================================================================================
function WorkerHome({ onNew, onOpen }: { onNew: (s: FormStart) => void; onOpen: (id: string) => void }) {
  const { state, me } = useStore();
  if (!me) return null;
  const tasks = state.budgetTasks.filter((t) => t.toId === me.id && t.status === "open");
  const mine = state.funds.filter((f) => f.byId === me.id && !f.combinedBy).sort((a, b) => b.at.localeCompare(a.at));
  return (
    <>
      <PageHeader title="Raise a budget" sub="Your budget goes to the head of your department." actions={<Button onClick={() => onNew({ refund: true })}><Receipt size={16} /> I spent, refund me</Button>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        <button type="button" onClick={() => onNew({ purposeKind: "programme" })} className="card card-hover flex items-center gap-4 p-5 text-left">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-2xl">🎉</span>
          <span><b className="block font-display text-[17px]">For a special programme</b><span className="text-[13.5px] text-muted">A convention, retreat or event</span></span>
        </button>
        <button type="button" onClick={() => onNew({ purposeKind: "general" })} className="card card-hover flex items-center gap-4 p-5 text-left">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-2xl">🏛️</span>
          <span><b className="block font-display text-[17px]">For general church operations</b><span className="text-[13.5px] text-muted">What the department needs to run</span></span>
        </button>
      </div>
      {tasks.length > 0 && (
        <Panel title="Asked by your head" className="mb-5">
          <ul className="divide-y divide-line">{tasks.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-[12rem] flex-1"><b className="block font-medium">{t.title}</b><span className="text-[13px] text-muted">{[fullName(state.people.find((p) => p.id === t.byId)), t.due && `by ${shortDate(t.due)}`].filter(Boolean).join(" · ")}</span>{t.brief && <span className="block text-[13.5px] text-ink-soft">{t.brief}</span>}</span>
              <Button variant="primary" onClick={() => onNew({ taskId: t.id })}>Prepare it <ArrowRight size={15} /></Button>
            </li>
          ))}</ul>
        </Panel>
      )}
      <Panel title="My budgets">
        {mine.length === 0 ? <p className="text-sm text-muted">Nothing yet. When your department needs money, raise a budget above.</p> : (
          <ul className="divide-y divide-line">{mine.map((f) => {
            const w = fromWorker(state, f) ? WORKER_STATE[workerState(state, f)] : { label: stageLabel(state, f), tone: stageTone(f) };
            return (
              <li key={f.id}><button type="button" onClick={() => onOpen(f.id)} className="flex w-full flex-wrap items-center gap-3 py-3 text-left">
                <span className="min-w-[10rem] flex-1"><b className="block font-medium">{f.title}</b><span className="text-[13px] text-muted">{[state.groups.find((g) => g.id === f.groupId)?.name, ago(f.at)].filter(Boolean).join(" · ")}</span></span>
                <b className="num">{money(totalOf(state, f))}</b><Badge tone={w.tone as "brand"}>{w.label}</Badge>
              </button></li>
            );
          })}</ul>
        )}
      </Panel>
    </>
  );
}

/** What a worker sees of their budget: only up to the head. */
function WorkerDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, me, put } = useStore();
  const [editing, setEditing] = useState(false);
  const [reporting, setReporting] = useState(false);
  const f = state.funds.find((x) => x.id === id)!;
  if (!me) return null;
  const worker = fromWorker(state, f);
  const st = worker ? workerState(state, f) : null;
  const ask = f.asks?.at(-1);
  const lastNote = [...f.history].reverse().find((h) => h.note && h.byId !== f.byId);
  const edits = f.edits?.at(-1);
  return (
    <Sheet open onClose={onClose} wide title={f.title}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {st ? <Badge tone={WORKER_STATE[st].tone as "brand"}>{WORKER_STATE[st].label}</Badge> : <Badge tone={stageTone(f)}>{stageLabel(state, f)}</Badge>}
        <span className="text-[13px] text-muted">{state.groups.find((g) => g.id === f.groupId)?.name} · {shortDate(f.at.slice(0, 10))}</span>
      </div>
      {st === "changes" && (lastNote || ask?.note) && <div className="mb-4 rounded-2xl bg-glow-soft px-4 py-3 text-[14px] text-glow-ink"><b>{fullName(state.people.find((p) => p.id === (ask?.byId ?? lastNote?.byId)))}:</b> {ask?.note ?? lastNote?.note}</div>}
      {st === "accepted" && edits && <div className="mb-4 rounded-2xl bg-brand-soft px-4 py-3 text-[13.5px] text-brand">Accepted with changes. <span className="text-ink-soft">{edits.note}</span><div className="mt-2 grid gap-3 sm:grid-cols-2"><LinesTable lines={edits.before} title="What you sent" /><LinesTable lines={edits.after} title="What your head accepted" /></div></div>}
      {st === "accepted" && !edits && <p className="mb-4 rounded-2xl bg-good-soft px-4 py-3 text-[14px]">Your head has taken it from here.</p>}
      {f.purpose && <p className="mb-4 whitespace-pre-line text-[14.5px] text-ink-soft">{f.purpose}</p>}
      <LinesTable lines={f.lines} title="Budget" />
      <div className="mt-3 flex justify-between rounded-xl bg-page px-4 py-3 font-semibold"><span>Total</span><span className="num">{money(totalOf(state, f))}</span></div>
      {f.stage === "returned" && f.byId === me.id && <Button variant="primary" className="mt-4" onClick={() => setEditing(true)}><Pencil size={15} /> Make the changes and send back to {headName(state, f.groupId, f.byId) || "your head"}</Button>}
      {(st === "receipts" || (!worker && f.stage === "paid" && !f.report && !f.refund)) && <Button variant="primary" className="mt-4" onClick={() => setReporting(true)}><Receipt size={15} /> Send the receipts</Button>}
      {f.stage === "department" && f.byId === me.id && <p className="mt-4 text-[13px] text-muted">With {headName(state, f.groupId, f.byId) || "your head"} since {ago(f.history.at(-1)?.at ?? f.at)}.</p>}
      {editing && <BudgetForm start={{}} edit={f} onClose={() => setEditing(false)} />}
      {reporting && <ReportForm f={f} onClose={() => setReporting(false)} />}
    </Sheet>
  );
}

// =====================================================================================================
// Reviewers: heads, committee reviewers, finance, the admin, the pastor in charge and the Lead Pastor
// =====================================================================================================
function ReviewerHome({ onNew, onOpen, onAsk }: { onNew: (s: FormStart) => void; onOpen: (id: string) => void; onAsk: () => void }) {
  const { state, access, me } = useStore();
  const [tab, setTab] = useState<Tab>("act");
  if (!access || !me) return null;
  const fin = isFinance(access);
  const overseer = access.isPastoral || access.isAdmin || fin;
  const setupRights = access.isLead || isFinanceLead(access);
  const heads = state.groups.filter((g) => isHeadOf(state, g.id, me.id));
  const act = state.funds.filter((f) => seesFund(state, access, f) && actionsFor(state, access, f).length > 0).sort((a, b) => Number(b.priority === "urgent") - Number(a.priority === "urgent") || a.at.localeCompare(b.at));
  const dept = state.funds.filter((f) => !f.parentId && heads.some((g) => g.id === f.groupId || g.id === state.groups.find((x) => x.id === f.groupId)?.parentId)).sort((a, b) => b.at.localeCompare(a.at));
  const mine = state.funds.filter((f) => f.byId === me.id && !f.parentId).sort((a, b) => b.at.localeCompare(a.at));
  const pay = state.funds.filter((f) => !f.parentId && (f.stage === "approved" || (f.stage === "paid" && paidOf(f) < totalOf(state, f))));
  const receipts = state.funds.filter((f) => !f.parentId && f.stage === "paid" && (!f.report || !f.report.reviewedAt) && !f.refund);
  const info = state.funds.filter((f) => !f.parentId && (f.sentToWho === "admin" || f.sentToWho === "both"));
  const all = state.funds.filter((f) => seesFund(state, access, f) && !f.parentId).sort((a, b) => b.at.localeCompare(a.at));
  const tabs = [
    { key: "act" as Tab, label: "Waiting on you", count: act.length },
    ...(heads.length ? [{ key: "dept" as Tab, label: "Our department", count: dept.length }] : []),
    { key: "mine" as Tab, label: "Mine", count: mine.length },
    ...(fin ? [{ key: "pay" as Tab, label: "To pay", count: pay.length }, { key: "receipts" as Tab, label: "Receipts due", count: receipts.length }] : []),
    ...(access.isAdmin ? [{ key: "info" as Tab, label: "For your information", count: info.length }] : []),
    ...(overseer ? [{ key: "all" as Tab, label: "All" }, { key: "overview" as Tab, label: "Overview" }] : []),
    ...(setupRights ? [{ key: "setup" as Tab, label: "How it works" }] : []),
  ];
  const b = balance(state);
  const cur = tabs.some((t) => t.key === tab) ? tab : "act";
  const list = cur === "dept" ? dept : cur === "mine" ? mine : cur === "pay" ? pay : cur === "receipts" ? receipts : cur === "info" ? info : cur === "all" ? all : act;
  return (
    <>
      <PageHeader title="Budgets" sub="Raise, review, approve and pay budgets, then account for the money."
        actions={<div className="flex flex-wrap gap-2">
          {heads.length > 0 && <Button onClick={onAsk}><ClipboardList size={16} /> Ask a worker to prepare one</Button>}
          <Button onClick={() => onNew({ refund: true })}><Receipt size={16} /> I spent, refund me</Button>
          <Button variant="primary" onClick={() => onNew({})}><Plus size={16} /> Raise a budget</Button>
        </div>} />
      {overseer && seesBalance(state, access) && (
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat n={money(b.left, "NGN", true)} label="Balance" icon={<Wallet size={17} />} tone="brand" />
          <Stat n={money(outflow(state).unpaid, "NGN", true)} label="Approved, not paid" />
          <Stat n={money(outflow(state).due7, "NGN", true)} label="Due in 7 days" tone={outflow(state).due7 ? "glow" : undefined} />
          <Stat n={act.length} label="Waiting on you" tone={act.length ? "glow" : undefined} />
        </div>
      )}
      {overseer && !seesBalance(state, access) && <p className="mb-4 flex items-center gap-2 text-[13px] text-muted"><EyeOff size={14} /> The pastor has hidden the balance.</p>}
      <div className="mb-4"><Tabs value={cur} onChange={setTab} items={tabs} /></div>
      {cur === "overview" ? <Overview onOpen={onOpen} /> : cur === "setup" ? <Setup /> : (
        <>
          {cur === "act" && <HeadWaiting onOpen={onOpen} />}
          {(() => {
            const shown = cur === "act" ? list.filter((f) => !(f.stage === "department" && isHeadOf(state, f.groupId, me.id) && f.byId !== me.id)) : list;
            if (!shown.length && !(cur === "act" && waitingForHead(state, access).length)) return <Empty title={cur === "act" ? "Nothing waiting on you" : "Nothing here"} body="Budgets will show here." icon={<Banknote size={26} />} />;
            return <ul className="space-y-2.5">{shown.map((f) => <FundRow key={f.id} f={f} onOpen={() => onOpen(f.id)} />)}</ul>;
          })()}
        </>
      )}
      {cur === "all" && <div className="mt-4 flex justify-end"><DownloadButton what="budgets" sheets={() => [fundsSheet(state), fundLinesSheet(state)]} /></div>}
    </>
  );
}

function FundRow({ f, onOpen }: { f: FundRequest; onOpen: () => void }) {
  const { state } = useStore();
  const by = state.people.find((p) => p.id === f.byId);
  const g = state.groups.find((x) => x.id === f.groupId);
  const total = totalOf(state, f); const paid = paidOf(f);
  return (
    <li>
      <button type="button" onClick={onOpen} className="card card-hover flex w-full flex-wrap items-center gap-3 p-4 text-left">
        <span className={cx("flex size-11 shrink-0 items-center justify-center rounded-2xl", f.refund ? "bg-glow-soft text-glow-ink" : f.combinedBy ? "bg-deep text-white" : "bg-brand-soft text-brand")}>{f.refund ? <Receipt size={19} /> : f.combinedBy ? <Layers size={19} /> : <Banknote size={19} />}</span>
        <span className="min-w-[12rem] flex-1">
          <b className="block truncate font-medium">{f.title}</b>
          <span className="block text-[13px] text-muted">{[g?.name, by && fullName(by), ago(f.at)].filter(Boolean).join(" · ")}</span>
        </span>
        {f.priority && f.priority !== "normal" && <Badge tone={PRIORITY[f.priority].tone}>{PRIORITY[f.priority].label}</Badge>}
        <span className="text-right"><b className="num block">{money(total)}</b>{paid > 0 && paid < total && <span className="text-[12px] text-muted">{money(paid)} paid</span>}</span>
        <Badge tone={stageTone(f)}>{stageLabel(state, f)}</Badge>
      </button>
    </li>
  );
}

/** The head's waiting budgets from workers, grouped by where they're going. Tick several to combine. */
function HeadWaiting({ onOpen }: { onOpen: (id: string) => void }) {
  const { state, access } = useStore();
  const [picked, setPicked] = useState<string[]>([]);
  const [combining, setCombining] = useState(false);
  if (!access) return null;
  const groups = waitingForHead(state, access);
  if (!groups.length) return null;
  const sel = state.funds.filter((f) => picked.includes(f.id));
  const same = new Set(sel.map((f) => f.eventId ?? "general")).size <= 1;
  return (
    <div className="mb-5 space-y-4">
      {groups.map((g) => (
        <Panel key={g.key} title={<span className="flex items-center gap-2">{g.eventId ? <PartyPopper size={16} className="text-brand" /> : <Building2 size={16} className="text-brand" />} {g.eventId ? state.events.find((e) => e.id === g.eventId)?.title ?? "A programme" : "General church operations"} <span className="text-muted">({g.list.length})</span></span>}
          action={g.list.length > 1 && <button type="button" className="text-[13px] font-medium text-brand" onClick={() => setPicked(g.list.map((f) => f.id))}>Select all</button>}>
          <ul className="divide-y divide-line">{g.list.map((f) => { const on = picked.includes(f.id); return (
            <li key={f.id} className="flex items-center gap-3 py-2.5">
              <button type="button" role="checkbox" aria-checked={on} aria-label={`Select ${f.title}`} onClick={() => setPicked(on ? picked.filter((x) => x !== f.id) : [...picked, f.id])} className={cx("flex size-6 shrink-0 items-center justify-center rounded-md", on ? "bg-brand text-white" : "ring-1 ring-line")}>{on && <Check size={14} />}</button>
              <button type="button" onClick={() => onOpen(f.id)} className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left">
                <span className="min-w-[10rem] flex-1"><b className="block truncate font-medium">{f.title}</b><span className="text-[13px] text-muted">{fullName(state.people.find((p) => p.id === f.byId))} · {ago(f.at)}</span></span>
                <b className="num">{money(totalOf(state, f))}</b>
              </button>
            </li>
          ); })}</ul>
        </Panel>
      ))}
      {picked.length > 1 && (
        <div className="sticky bottom-20 z-20 flex flex-wrap items-center gap-3 rounded-2xl bg-deep px-4 py-3 text-white shadow-xl md:bottom-4">
          <span className="flex-1 text-[14px]">{same ? <>Combine {picked.length} · <b className="num">{money(sel.reduce((t, f) => t + totalOf(state, f), 0))}</b></> : "Budgets going different ways can't be combined"}</span>
          <Button variant="light" onClick={() => setPicked([])}>Clear</Button>
          {same && <Button variant="primary" onClick={() => setCombining(true)}><Layers size={15} /> Combine into one</Button>}
        </div>
      )}
      {combining && <CombineSheet ids={picked} onClose={() => { setCombining(false); setPicked([]); }} />}
    </div>
  );
}

/** The head combines workers' budgets into one department budget: each worker's lines grouped, editable, then sent on. */
function CombineSheet({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const { state, me, putMany, newId } = useStore();
  const kids = state.funds.filter((f) => ids.includes(f.id));
  const ev = state.events.find((e) => e.id === kids[0]?.eventId);
  const groupId = kids[0]?.groupId;
  const g = state.groups.find((x) => x.id === groupId);
  const [lines, setLines] = useState<Record<string, FundLine[]>>(() => Object.fromEntries(kids.map((k) => [k.id, k.lines.map((l) => ({ ...l, fromId: k.byId }))])));
  const [extra, setExtra] = useState<FundLine[]>([]);
  const [title, setTitle] = useState(`${g?.name ?? "Department"} budget${ev ? ` for ${ev.title}` : ""}`);
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState<NonNullable<FundRequest["priority"]>>("normal");
  const [why, setWhy] = useState("");
  if (!me) return null;
  const total = Object.values(lines).reduce((t, l) => t + linesTotal(l), 0) + linesTotal(extra);
  const merged = mergeLines(Object.values(lines).flat());
  const dupes = Object.values(lines).flat().length - merged.length;
  const to = ev ? `the ${ev.title} committee` : firstStage(state) === "pastor" ? "the pastor" : "church finance";
  const send = () => {
    if (priority === "urgent" && !why.trim()) return toast("Say why it's urgent");
    const pid = newId("fr");
    const at = now();
    const stage = startStage(state, me.id, groupId, ev?.id);
    putMany("funds", [
      { id: pid, byId: me.id, at, title: title.trim() || "Department budget", purpose: `Combined from ${kids.length} budgets.${note.trim() ? ` ${note.trim()}` : ""}`, category: ev ? "Events" : kids[0]?.category ?? "Other",
        groupId, eventId: ev?.id, purposeKind: ev ? "programme" : "general", lines: extra.filter((l) => l.item.trim() && l.unit > 0), childIds: kids.map((k) => k.id), combinedBy: "head",
        priority, urgentWhy: priority === "urgent" ? why.trim() : undefined, stage, history: [{ at, byId: me.id, action: `Combined ${kids.length} budgets and sent to ${to}`, note: note.trim() || undefined }], payments: [] },
      ...kids.map((k) => {
        const after = lines[k.id].filter((l) => l.item.trim());
        const changed = JSON.stringify(after.map(({ fromId: _f, ...l }) => l)) !== JSON.stringify(k.lines);
        return { ...k, lines: after.map(({ fromId: _f, ...l }) => l), parentId: pid,
          edits: changed ? [...(k.edits ?? []), { at, byId: me.id, before: k.lines, after: after.map(({ fromId: _f, ...l }) => l) }] : k.edits,
          history: [...k.history, { at, byId: me.id, action: changed ? "Accepted by the head with changes" : "Accepted by the head" }] };
      }),
    ], `combined ${kids.length} budgets into ${title.trim()}`);
    toast(`Sent to ${to}`);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} wide title="Combine into one department budget"
      footer={<div className="flex items-center gap-3"><b className="num flex-1 text-[17px]">{money(total)}</b><Button variant="primary" className="py-3" onClick={send}><Send size={16} /> Send to {to}</Button></div>}>
      <Field label="Title"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      {dupes > 0 && <p className="mt-3 rounded-xl bg-brand-soft px-3 py-2 text-[13.5px] text-brand">{dupes} identical item{dupes > 1 ? "s" : ""} from different workers. <button type="button" className="font-semibold underline" onClick={() => { setExtra([...extra, ...merged.filter((m) => Object.values(lines).flat().filter((l) => l.item.toLowerCase() === m.item.toLowerCase()).length > 1)]); setLines(Object.fromEntries(Object.entries(lines).map(([k, ls]) => [k, ls.filter((l) => !merged.some((m) => m.item.toLowerCase() === l.item.toLowerCase() && Object.values(lines).flat().filter((x) => x.item.toLowerCase() === l.item.toLowerCase()).length > 1))]))); }}>Merge them into one line</button></p>}
      <div className="mt-4 space-y-4">{kids.map((k) => (
        <div key={k.id}>
          <p className="mb-1.5 flex justify-between text-[13.5px] font-semibold"><span>{fullName(state.people.find((p) => p.id === k.byId))}: {k.title}</span><span className="num">{money(linesTotal(lines[k.id] ?? []))}</span></p>
          <Lines lines={lines[k.id] ?? []} onChange={(l) => setLines({ ...lines, [k.id]: l })} groupId={groupId} smart={false} />
        </div>
      ))}</div>
      <div className="mt-4"><p className="mb-1.5 text-[13.5px] font-semibold">Add lines of your own (optional)</p><Lines lines={extra.length ? extra : []} onChange={setExtra} groupId={groupId} smart={false} />{!extra.length && <button type="button" className="text-sm font-medium text-brand" onClick={() => setExtra([blankLine()])}>+ Add a line</button>}</div>
      <PriorityPick value={priority} onChange={setPriority} why={why} onWhy={setWhy} />
      <textarea className={cx(inputCls, "mt-4 min-h-16")} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Your minute (optional)" />
    </Sheet>
  );
}

function PriorityPick({ value, onChange, why, onWhy }: { value: NonNullable<FundRequest["priority"]>; onChange: (v: NonNullable<FundRequest["priority"]>) => void; why: string; onWhy: (v: string) => void }) {
  return (
    <div className="mt-4">
      <p className="mb-1.5 text-[14px] font-medium">Label</p>
      <div className="flex flex-wrap gap-1.5">{(["urgent", "normal", "later"] as const).map((k) => <button type="button" key={k} onClick={() => onChange(k)} className={cx("min-h-9 rounded-full px-3.5 text-[13.5px] ring-1", value === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{k === "urgent" ? "🔴" : k === "normal" ? "⚪" : "🔵"} {PRIORITY[k].label}</button>)}</div>
      {value === "urgent" && <input className={cx(inputCls, "mt-2")} value={why} onChange={(e) => onWhy(e.target.value)} placeholder="Why it's urgent (needed)" />}
    </div>
  );
}

/** The head asks a worker to prepare a budget: a brief and a deadline; the worker gets it on Home with the form started. */
function TaskSheet({ onClose }: { onClose: () => void }) {
  const { state, me, put, newId } = useStore();
  const heads = state.groups.filter((g) => me && isHeadOf(state, g.id, me.id));
  const [groupId, setGroupId] = useState(heads[0]?.id ?? "");
  const [toId, setToId] = useState("");
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [due, setDue] = useState("");
  const [eventId, setEventId] = useState("");
  if (!me) return null;
  const workers = state.people.filter((p) => state.groups.some((g) => (g.id === groupId || g.parentId === groupId) && g.memberIds.includes(p.id)) && p.id !== me.id);
  const save = () => {
    if (!toId || !title.trim()) return toast("Choose the worker and say what it's for");
    const t: BudgetTask = { id: newId("bt"), groupId, byId: me.id, toId, at: now(), title: title.trim(), brief: brief.trim() || undefined, due: due || undefined, eventId: eventId || undefined, purposeKind: eventId ? "programme" : "general", status: "open" };
    put("budgetTasks", t, `asked ${fullName(state.people.find((p) => p.id === toId))} to prepare a budget: ${t.title}`);
    toast("Sent to them"); onClose();
  };
  return (
    <Sheet open onClose={onClose} title="Ask a worker to prepare a budget" footer={<Button variant="primary" className="w-full py-3" onClick={save}><Send size={16} /> Send</Button>}>
      <div className="space-y-4">
        {heads.length > 1 && <Field label="Department"><select className={inputCls} value={groupId} onChange={(e) => setGroupId(e.target.value)}>{heads.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>}
        <Field label="Who"><select className={inputCls} value={toId} onChange={(e) => setToId(e.target.value)}><option value="">Choose a worker</option>{workers.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}</select></Field>
        <Field label="What for"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="The new projector" /></Field>
        <Field label="Brief (optional)"><textarea className={cx(inputCls, "min-h-20")} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Get two quotes; it must work with our laptop." /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="By (optional)"><input type="date" className={inputCls} value={due} onChange={(e) => setDue(e.target.value)} /></Field>
          <Field label="For a programme? (optional)"><select className={inputCls} value={eventId} onChange={(e) => setEventId(e.target.value)}><option value="">General operations</option>{state.events.filter((e) => Date.parse(e.end) > Date.now()).map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select></Field>
        </div>
      </div>
    </Sheet>
  );
}

// =====================================================================================================
// The form: programme or general, lines (with the equipment switch), quotes, deadline realism
// =====================================================================================================
type FormStart = { equip?: boolean; refund?: boolean; eventId?: string; purposeKind?: "programme" | "general"; taskId?: string; itemId?: string; issueId?: string; kind?: NonNullable<FundLine["equip"]>["kind"] };

function BudgetForm({ start, onClose, edit }: { start: FormStart; onClose: () => void; edit?: FundRequest }) {
  const { state, access, me, put, newId } = useStore();
  const set = setupOf(state);
  const cats = set.categories?.length ? set.categories : DEFAULT_CATEGORIES;
  const task = state.budgetTasks.find((t) => t.id === start.taskId);
  const item = state.equipment.find((x) => x.id === start.itemId);
  const myGroups = state.groups.filter((g) => !g.tags?.includes("family") || access?.leads.has(g.id)).filter((g) => access?.leads.has(g.id) || (g.parentId && access?.leads.has(g.parentId)) || g.memberIds.includes(me?.id ?? "") || g.assistants?.some((a) => a.personId === me?.id));
  const programmes = state.events.filter((e) => Date.parse(e.end) > Date.now());
  const [kind, setKind] = useState<"" | "programme" | "general">(edit?.purposeKind ?? (edit ? (edit.eventId ? "programme" : "general") : start.purposeKind ?? task?.purposeKind ?? (start.eventId ? "programme" : item ? "general" : "")));
  const [eventId, setEventId] = useState(edit?.eventId ?? start.eventId ?? task?.eventId ?? "");
  const ev = kind === "programme" && eventId ? state.events.find((e) => e.id === eventId) : undefined;
  const [f, setF] = useState(() => ({
    title: edit?.title ?? task?.title ?? (item ? `${start.kind === "replace" ? "Replace" : start.kind === "service" ? "Service" : "Repair"} ${item.name}` : ""), purpose: edit?.purpose ?? task?.brief ?? "",
    category: edit?.category ?? (start.eventId ? "Events" : item || start.equip ? "Equipment" : cats[0]), groupId: edit?.groupId ?? task?.groupId ?? item?.groupId ?? myGroups[0]?.id ?? "",
    lines: edit?.lines ?? (item ? [{ ...blankLine(), item: `${start.kind === "replace" ? "Replace" : start.kind === "service" ? "Service" : "Repair"} ${item.name}`, spec: item.model, equip: { kind: start.kind ?? "repair", itemId: item.id } }] : start.equip ? [{ ...blankLine(), equip: { kind: "buy" } }] : [blankLine()]),
    when: edit?.timeline ? "words" : "date", neededBy: edit?.neededBy ?? task?.due ?? "", timeline: edit?.timeline ?? "", refund: edit?.refund ?? !!start.refund,
    quotes: edit?.quotes ?? [] as string[], vendor: edit?.vendor ?? "",
  }));
  const [priority, setPriority] = useState<NonNullable<FundRequest["priority"]>>(edit?.priority ?? "normal");
  const [why, setWhy] = useState(edit?.urgentWhy ?? "");
  const [err, setErr] = useState("");
  const quoteRef = useRef<HTMLInputElement>(null);
  const highlight = useMemo(() => Object.fromEntries((edit?.asks?.at(-1)?.lines ?? []).map((l) => [l.lineId, l])), [edit]);
  if (!me || !access) return null;
  const isHead = !!f.groupId && isHeadOf(state, f.groupId, me.id);
  const last = ev ? lastLike(state, ev) : undefined;
  const warn = !f.refund && f.when === "date" ? deadlineWarning(state, f.neededBy) : null;
  const allow = !ev ? allowanceLine(state, f.groupId) : null;
  const send = () => {
    if (!f.refund && !kind) return setErr("Choose: a special programme, or general church operations.");
    if (kind === "programme" && !ev) return setErr("Choose the programme.");
    if (!f.title.trim()) return setErr("Give it a short title.");
    const lines = f.lines.filter((l) => l.item.trim() && l.qty > 0 && l.unit > 0);
    if (!lines.length) return setErr("Add at least one line with an amount.");
    if (lines.some((l) => l.equip && ["repair", "replace", "service"].includes(l.equip.kind) && !l.equip.itemId)) return setErr("Choose which listed item each repair, replacement or service is for.");
    if (lines.some((l) => l.equip?.kind === "rent" && (!l.equip.from || !l.equip.to))) return setErr("Add the rental dates.");
    if (isHead && priority === "urgent" && !why.trim()) return setErr("Say why it's urgent.");
    const groupId = f.groupId || undefined;
    const stage = edit ? resumeStage(state, edit, groupId, ev?.id) : startStage(state, me.id, groupId, ev?.id);
    const to = sentTo(state, { stage, groupId, eventId: ev?.id, byId: me.id });
    const items: Equipment[] = equipmentOnLines(state, lines);
    const base: FundRequest = edit ?? { id: newId("fr"), byId: me.id, at: now(), title: "", purpose: "", category: "", lines: [], stage, history: [], payments: [] };
    put("funds", {
      ...base, title: f.title.trim(), purpose: f.purpose.trim(), category: f.category, groupId, eventId: ev?.id, lines, purposeKind: f.refund ? undefined : kind || undefined,
      equipmentIds: items.length ? items.map((x) => x.id) : undefined, equipment: items.length ? items.map(snapshotItem) : undefined, equipmentPurpose: undefined,
      neededBy: f.when === "date" ? f.neededBy || undefined : undefined, timeline: f.when === "words" ? f.timeline.trim() || undefined : undefined, refund: f.refund,
      quotes: f.quotes.length ? f.quotes : undefined, vendor: f.vendor.trim() || undefined, taskId: base.taskId ?? task?.id, issueId: base.issueId ?? start.issueId,
      priority: isHead ? priority : base.priority, urgentWhy: isHead && priority === "urgent" ? why.trim() : base.urgentWhy,
      stage, returnedFrom: undefined, returnedTo: undefined,
      history: [...base.history, { at: now(), byId: me.id, action: edit ? `Sent again to ${to}` : f.refund ? `Asked for a refund, sent to ${to}` : `Sent to ${to}` }],
    }, `${edit ? "re-sent" : "raised"} a budget: ${f.title.trim()}`);
    if (task) put("budgetTasks", { ...task, status: "done", fundId: base.id });
    if (start.issueId) { const i = state.issues.find((x) => x.id === start.issueId); if (i) put("issues", { ...i, fundId: base.id }); }
    toast(`Sent to ${to}`);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} wide title={edit ? "Make the changes and send back" : f.refund ? "Ask for a refund" : ev ? `Budget for ${ev.title}` : "Raise a budget"}
      footer={<div className="space-y-2">{err && <p className="text-sm text-alert" role="alert">{err}</p>}<Button variant="primary" className="w-full py-3" onClick={send}><Send size={16} /> {f.refund ? "Ask for refund" : edit ? "Send back" : "Send"}</Button></div>}>
      <div className="space-y-5">
        {f.refund && <p className="rounded-2xl bg-glow-soft px-4 py-3 text-[13.5px] text-glow-ink">For urgent spending you&apos;ve already made from your own pocket. List what you spent; you can add receipts after.</p>}
        {!f.refund && (
          <div className="grid gap-2 sm:grid-cols-2">
            {([["programme", "🎉", "For a special programme"], ["general", "🏛️", "For general church operations"]] as const).map(([k, icon, l]) => (
              <button type="button" key={k} onClick={() => { setKind(k); setErr(""); if (k === "programme" && !eventId && programmes.length === 1) setEventId(programmes[0].id); }} className={cx("flex items-center gap-3 rounded-2xl p-3.5 text-left ring-1", kind === k ? "bg-brand-soft ring-brand" : "bg-page ring-line")}>
                <span className="text-xl">{icon}</span><b className="text-[14.5px] font-medium">{l}</b>
              </button>
            ))}
          </div>
        )}
        {kind === "programme" && !f.refund && (
          <Field label="Which programme?"><select className={inputCls} value={eventId} onChange={(e) => { setEventId(e.target.value); setF((x) => ({ ...x, category: "Events" })); }}><option value="">Choose the programme</option>{programmes.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select></Field>
        )}
        {last && !edit && reviewsBudgets(state, access) && linesOfEvent(state, last.id).length > 0 && (
          <button type="button" onClick={() => setF({ ...f, lines: linesOfEvent(state, last.id).filter((l) => !f.groupId || !l.groupId || l.groupId === f.groupId) })} className="flex w-full items-center gap-2 rounded-2xl bg-brand-soft px-4 py-3 text-left text-[13.5px] text-brand"><Copy size={15} /> Start from {last.title}&apos;s budget and adjust</button>
        )}
        <Field label="Title"><input autoFocus className={inputCls} value={f.title} onChange={(e) => { setF({ ...f, title: e.target.value }); setErr(""); }} placeholder={f.refund ? "Fuel for the guest minister" : "Two wireless microphones"} /></Field>
        <Field label="What it's for"><textarea className={cx(inputCls, "min-h-20")} value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} placeholder="The pulpit mics keep cutting out during the sermon." /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          {myGroups.length > 0 && <Field label="Department or unit"><select className={inputCls} value={f.groupId} onChange={(e) => setF({ ...f, groupId: e.target.value })}>{myGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}<option value="">Not for a department</option></select></Field>}
          <Field label="Category"><select className={inputCls} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{cats.map((c) => <option key={c}>{c}</option>)}</select></Field>
        </div>
        {f.groupId && startStage(state, me.id, f.groupId, ev?.id) === "department" && <p className="rounded-2xl bg-brand-soft px-4 py-3 text-[13.5px] text-brand">{hasHead(state, f.groupId, me.id) ? `This goes to ${headName(state, f.groupId, me.id) || "the head of department"}.` : "This department has no head yet, so it goes to the admin first."}</p>}
        {allow && <p className="text-[13px] text-muted">{allow}</p>}
        <Field label={f.refund ? "What you spent" : "Budget"}><Lines lines={f.lines} onChange={(lines) => setF({ ...f, lines })} groupId={f.groupId} highlight={edit ? highlight : undefined} /></Field>
        {!f.refund && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Who will sell or repair it? (optional)"><input className={inputCls} value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} placeholder="Ikeja Sound Ltd" /></Field>
              <Field label="Quotes (optional)">
                <div className="flex flex-wrap items-center gap-2">{f.quotes.map((q, i) => <span key={q} className="flex items-center gap-1 rounded-full bg-page px-2.5 py-1 text-[12.5px] ring-1 ring-line">Quote {i + 1}<button type="button" aria-label="Remove quote" onClick={() => setF({ ...f, quotes: f.quotes.filter((x) => x !== q) })}><X size={12} /></button></span>)}
                  <Button onClick={() => quoteRef.current?.click()}><Plus size={14} /> Add a quote photo</Button></div>
                <input ref={quoteRef} type="file" accept="image/*" className="hidden" onChange={async (e) => { const x = e.target.files?.[0]; e.target.value = ""; if (!x) return; try { const url = await uploadImage(x, "flyer", 1000); setF((y) => ({ ...y, quotes: [...y.quotes, url] })); } catch { toast("That picture didn't work"); } }} />
              </Field>
            </div>
            <Field label="When is it needed?">
              <div className="mb-2 flex gap-1.5">{[["date", "Pick a date"], ["words", "Type it"]].map(([k, l]) => <button type="button" key={k} onClick={() => setF({ ...f, when: k })} className={cx("min-h-9 rounded-full px-3 text-[13px] ring-1", f.when === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{l}</button>)}</div>
              {f.when === "date" ? <input type="date" className={inputCls} value={f.neededBy} onChange={(e) => setF({ ...f, neededBy: e.target.value })} /> : <input className={inputCls} value={f.timeline} onChange={(e) => setF({ ...f, timeline: e.target.value })} placeholder="Before the December retreat" />}
              {warn && <p className="mt-2 flex items-start gap-1.5 text-[13px] text-glow-ink"><AlertTriangle size={14} className="mt-0.5 shrink-0" /> {warn}</p>}
            </Field>
            {isHead && <PriorityPick value={priority} onChange={setPriority} why={why} onWhy={setWhy} />}
          </>
        )}
      </div>
    </Sheet>
  );
}

// =====================================================================================================
// The budget detail page (everyone but workers)
// =====================================================================================================
function Journey({ f }: { f: FundRequest }) {
  const { state } = useStore();
  const steps = [
    { k: "worker", label: fromWorker(state, f) ? "Worker" : "Raised", done: true },
    ...(fromWorker(state, f) || f.combinedBy === "head" ? [{ k: "department", label: "Head", done: f.stage !== "department" }] : []),
    ...(f.eventId ? [{ k: "committee", label: "Committee", done: !["department", "committee"].includes(f.stage) }] : []),
    ...(firstStage(state) === "finance" ? [{ k: "finance", label: "Finance", done: ["pastor", "approved", "paid", "closed"].includes(f.stage) }] : []),
    { k: "pastor", label: needsLead(state, f) ? "Pastor + Lead Pastor" : f.eventId ? "Lead Pastor" : "Pastor", done: ["approved", "paid", "closed"].includes(f.stage) },
    { k: "paid", label: "Paid", done: ["paid", "closed"].includes(f.stage) },
  ];
  return (
    <ol className="mb-4 flex flex-wrap items-center gap-1 text-[12.5px]">{steps.map((s, i) => (
      <li key={s.k} className="flex items-center gap-1">
        <span className={cx("rounded-full px-2.5 py-1 ring-1", s.done ? "bg-good-soft text-good ring-good/30" : f.stage === s.k ? "bg-brand text-white ring-brand" : "bg-page text-muted ring-line")}>{s.label}</span>
        {i < steps.length - 1 && <ArrowRight size={12} className="text-muted" />}
      </li>
    ))}</ol>
  );
}

function TreeView({ t, depth = 0 }: { t: Tree; depth?: number }) {
  const { state } = useStore();
  const [open, setOpen] = useState(depth < 1);
  const who = t.f.combinedBy === "committee" ? "Event budget" : t.f.combinedBy === "head" ? state.groups.find((g) => g.id === t.f.groupId)?.name ?? t.f.title : fullName(state.people.find((p) => p.id === t.f.byId));
  return (
    <div className={cx(depth > 0 && "ml-4 border-l border-line pl-3")}>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full justify-between py-1.5 text-left text-[13.5px]"><span>{t.kids.length ? (open ? "▾ " : "▸ ") : "• "}{who}: {t.f.title}</span><b className="num">{money(t.total)}</b></button>
      {open && t.f.lines.length > 0 && t.kids.length > 0 && <div className="ml-4 text-[12.5px] text-muted">Own lines: {t.f.lines.map((l) => l.item).join(", ")}</div>}
      {open && t.kids.map((k) => <TreeView key={k.f.id} t={k} depth={depth + 1} />)}
      {open && !t.kids.length && depth > 0 && <ul className="ml-4 text-[12.5px] text-ink-soft">{t.f.lines.map((l) => <li key={l.id}>{l.item} · {l.qty} × {money(l.unit)}</li>)}</ul>}
    </div>
  );
}

function FundDetail({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const { state, access, me, put, newId } = useStore();
  const [note, setNote] = useState("");
  const [pay, setPay] = useState("");
  const [payGroup, setPayGroup] = useState("");
  const [editing, setEditing] = useState(false);
  const [headEdit, setHeadEdit] = useState(false);
  const [returning, setReturning] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [toEvent, setToEvent] = useState("");
  const [passing, setPassing] = useState(false);
  const [sendTo, setSendTo] = useState<NonNullable<FundRequest["sentToWho"]>>("finance");
  const f = state.funds.find((x) => x.id === id)!;
  if (!access || !me) return null;
  const by = state.people.find((p) => p.id === f.byId);
  const total = totalOf(state, f); const paid = paidOf(f);
  const acts = actionsFor(state, access, f);
  const parent = f.parentId ? state.funds.find((x) => x.id === f.parentId) : undefined;
  const flags = (isFinance(access) || access.isPastoral) ? flagsFor(state, f) : [];
  const tree = breakdown(state, f);
  const set = setupOf(state);
  const deptKids = f.eventId && f.combinedBy === "committee" && set.eventPayout === "departments" ? state.funds.filter((x) => f.childIds?.includes(x.id)) : [];
  const step = (patch: Partial<FundRequest>, action: string, log: string) => {
    put("funds", { ...f, ...patch, history: [...f.history, { at: now(), byId: me.id, action, note: note.trim() || undefined }] }, log);
    setNote(""); toast(action);
  };
  const doAct = (a: FundAction) => {
    if ((a === "returnReport" || a === "decline" || a === "committeeDecline") && !note.trim()) return toast("Add a note saying why");
    if (a === "headEdit") { setHeadEdit(true); return; }
    if (a === "headFinance") { const to = firstStage(state); return step({ stage: to, returnedFrom: undefined, delegatedToId: undefined }, to === "pastor" ? "Accepted by the head and sent to the pastor" : "Accepted by the head and sent to church finance", `accepted ${f.title} as head of department`); }
    if (a === "headCommittee") {
      const ev = state.events.find((e) => e.id === (f.eventId ?? toEvent));
      if (!ev) { setChoosing(true); return; }
      setChoosing(false);
      return step({ stage: "committee", eventId: ev.id, purposeKind: "programme", returnedFrom: undefined, delegatedToId: undefined }, `Accepted by the head and sent to the ${ev.title} committee`, `sent ${f.title} to the ${ev.title} committee`);
    }
    if (a === "delegate") { setPassing(true); return; }
    if (a === "return") { setReturning(true); return; }
    if (a === "decline" && f.stage === "department") return step({ stage: "declined", declinedAt: "department", delegatedToId: undefined }, "Not accepted by the head of department", `declined ${f.title}`);
    if (a === "forward") return step({ stage: "pastor" }, "Sent to the pastor", `sent ${f.title} to the pastor`);
    if (a === "approve") return step({ stage: "approved" }, "Approved", `approved ${f.title}`);
    if (a === "pastorOk") return step({ pastorOk: { byId: me.id, at: now() } }, "Approved by the pastor in charge; with the Lead Pastor", `approved ${f.title} (Lead Pastor to approve too)`);
    if (a === "committeeOk") return step({ committeeOk: true }, "Approved by the committee into the event budget", `approved ${f.title} into the event budget`);
    if (a === "committeeReturn") { if (!note.trim()) return toast("Add a note saying what needs fixing"); return backToHead(state, f) ? step({ stage: "department", returnedFrom: "committee", delegatedToId: undefined, committeeOk: undefined }, "Sent back to the head by the committee", `sent ${f.title} back to the head`) : step({ stage: "returned", returnedFrom: "committee", returnedTo: "initiator", delegatedToId: undefined }, "Sent back by the committee", `sent ${f.title} back`); }
    if (a === "committeeDecline") return step({ stage: "declined", declinedAt: "committee" }, "Rejected by the committee", `rejected ${f.title}`);
    if (a === "committeeApprove") { const to = firstStage(state); return step({ stage: to, sentToWho: sendTo, returnedFrom: undefined, returnedTo: undefined, delegatedToId: undefined }, `Approved by the committee and sent to ${sendTo === "both" ? "finance (admin informed)" : sendTo === "admin" ? "the admin" : "church finance"}`, `approved ${f.title} at committee level`); }
    if (a === "decline") return step({ stage: "declined", declinedAt: f.stage }, "Declined", `declined ${f.title}`);
    if (a === "acceptReport") return step({ stage: "closed", report: { ...f.report!, reviewedById: me.id, reviewedAt: now() } }, "Report accepted", `accepted the report for ${f.title}`);
    if (a === "returnReport") return step({ report: undefined }, "Report sent back", `sent back the report for ${f.title}`);
    if (a === "pay") {
      const amt = Math.round(Number(pay) || total - paid);
      if (amt <= 0) return toast("Enter the amount paid");
      const left = total - paid - amt;
      const closes = f.refund && left <= 0;
      put("funds", { ...f, stage: closes ? "closed" : "paid", payments: [...f.payments, { id: newId("py"), at: now(), byId: me.id, amount: amt, note: [payGroup && state.groups.find((g) => g.id === payGroup)?.name, note.trim()].filter(Boolean).join(" · ") || undefined }],
        report: closes ? { at: now(), lines: f.lines, reviewedById: me.id, reviewedAt: now() } : f.report,
        history: [...f.history, { at: now(), byId: me.id, action: `Paid ${money(amt)}${payGroup ? ` to ${state.groups.find((g) => g.id === payGroup)?.name}` : ""}${left > 0 ? " (part payment)" : ""}`, note: note.trim() || undefined }] }, `paid ${money(amt)} on ${f.title}`);
      setPay(""); setNote(""); setPayGroup(""); toast(left > 0 ? `${money(left)} still to pay` : "Paid in full");
    }
  };
  // Finance or a pastor sending back: a worker's general budget goes to its head; an event's to the committee
  const financeReturn = (stage: "department" | "committee" | "returned", text: string) => step({ stage, returnedFrom: f.stage, returnedTo: stage === "committee" ? "committee" : undefined }, text, `sent ${f.title} back`);
  const actLabel: Record<FundAction, [string, React.ReactNode]> = {
    forward: ["Send to the pastor", <ArrowRight key="a" size={15} />], approve: [f.pastorOk ? "Give the final approval" : "Approve", <Check key="b" size={15} />], return: ["Send back", <CornerUpLeft key="c" size={15} />],
    decline: ["Decline", <X key="d" size={15} />], headEdit: ["Edit and accept", <Pencil key="m" size={15} />],
    committeeApprove: [f.returnedTo === "committee" ? "Send on again" : "Approve and send on", <ArrowRight key="h" size={15} />], committeeOk: ["Approve into the event budget", <Check key="n" size={15} />], committeeDecline: ["Reject", <X key="o" size={15} />],
    pastorOk: ["Approve (the Lead Pastor approves too)", <Check key="p" size={15} />],
    headFinance: [firstStage(state) === "pastor" ? "Accept and send to the pastor" : "Accept and send to church finance", <ArrowRight key="j" size={15} />],
    headCommittee: [f.eventId ? "Accept and send to the event committee" : "Send to an event committee", <ArrowRight key="k" size={15} />],
    delegate: ["Pass to someone to decide", <ArrowRight key="l" size={15} />],
    committeeReturn: [backToHead(state, f) ? "Send back to the head" : "Send back", <CornerUpLeft key="i" size={15} />], pay: ["Record payment", <Banknote key="e" size={15} />], acceptReport: ["Accept report", <Check key="f" size={15} />], returnReport: ["Send report back", <CornerUpLeft key="g" size={15} />],
  };
  const canLabel = (f.stage === "department" && acts.includes("headFinance" as FundAction)) || acts.includes("headCommittee") || (f.stage === "committee" && acts.includes("committeeApprove"));
  const after = ["paid", "closed"].includes(f.stage) ? afterPaid(state, f) : [];
  return (
    <Sheet open onClose={onClose} wide title={f.title}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Badge tone={stageTone(f)}>{stageLabel(state, f)}</Badge>{f.refund && <Badge tone="glow">Refund</Badge>}<Badge>{f.category}</Badge>
        {f.priority && f.priority !== "normal" && <Badge tone={PRIORITY[f.priority].tone}>{PRIORITY[f.priority].label}{f.urgentWhy ? `: ${f.urgentWhy}` : ""}</Badge>}
        {f.combinedBy && <Badge tone="dark">{f.combinedBy === "head" ? "Combined by the head" : "Event budget"}</Badge>}
        <span className="text-[13px] text-muted">{by && fullName(by)} · {state.groups.find((g) => g.id === f.groupId)?.name ?? "No department"} · {shortDate(f.at.slice(0, 10))}</span>
      </div>
      <p className="mb-3 rounded-xl bg-page px-3 py-2 text-[13.5px] text-ink-soft">{summaryOf(state, f)}</p>
      <Journey f={f} />
      {parent && <p className="mb-3 rounded-xl bg-brand-soft px-3 py-2 text-[13.5px]">Part of <button type="button" className="font-semibold underline" onClick={() => onOpen(parent.id)}>{parent.title}</button>.</p>}
      {f.sentToWho && f.sentToWho !== "finance" && <p className="mb-3 text-[13px] text-muted">The committee sent it to {f.sentToWho === "both" ? "finance, with the admin informed" : "the admin"}. Finance approves; the admin is kept informed unless they handle finance.</p>}
      {flags.length > 0 && (
        <div className="mb-4 space-y-1.5 rounded-2xl bg-page p-3 ring-1 ring-line">
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-wide text-muted"><Flag size={13} /> For your information</p>
          {flags.map((x) => <div key={x.key} className="flex flex-wrap items-center gap-2 text-[13.5px]"><span className="flex-1">{x.text}</span><button type="button" className="text-[12.5px] font-medium text-brand" onClick={() => step({ flagsOk: [...(f.flagsOk ?? []), x.key] }, "Checked a flag: it's fine", `cleared a flag on ${f.title}`)}>Checked, it&apos;s fine</button></div>)}
        </div>
      )}
      {f.purpose && <p className="mb-4 whitespace-pre-line text-[14.5px] text-ink-soft">{f.purpose}</p>}
      {(f.neededBy || f.timeline) && <p className="mb-4 text-[13.5px]"><b>Needed:</b> {f.neededBy ? shortDate(f.neededBy) : f.timeline}{f.vendor ? ` · Supplier: ${f.vendor}` : ""}</p>}
      {f.lines.length > 0 && <LinesTable lines={f.lines} title={f.combinedBy ? "Added lines" : "Budget"} compare={isFinance(access) || access.isPastoral} />}
      {tree.kids.length > 0 && <div className="mt-4 rounded-2xl bg-page p-3 ring-1 ring-line"><p className="mb-1 text-[13px] font-semibold">Breakdown</p>{tree.kids.map((k) => <TreeView key={k.f.id} t={k} depth={1} />)}</div>}
      {!!f.quotes?.length && <div className="mt-3 flex flex-wrap gap-2">{f.quotes.map((q, i) => <a key={q} href={q} target="_blank" rel="noreferrer" className="rounded-full bg-page px-3 py-1 text-[13px] text-brand ring-1 ring-line">Quote {i + 1}</a>)}</div>}
      <div className="mt-3 flex justify-between rounded-xl bg-page px-4 py-3 font-semibold"><span>Total</span><span className="num">{money(total)}</span></div>
      {f.payments.length > 0 && <div className="mt-3 space-y-1 text-[13.5px]">{f.payments.map((p) => <p key={p.id} className="flex justify-between"><span>Paid {shortDate(p.at.slice(0, 10))}{p.note ? ` · ${p.note}` : ""}</span><b className="num">{money(p.amount)}</b></p>)}{paid < total && <p className="flex justify-between text-muted"><span>Still to pay</span><b className="num">{money(total - paid)}</b></p>}</div>}
      {f.report && <div className="mt-4"><LinesTable lines={f.report.lines} title="Spending report" receipts />{(f.report.returned ?? 0) > 0 && <p className="mt-2 text-[13.5px]">Balance returned: <b>{money(f.report.returned!)}</b></p>}{f.report.note && <p className="mt-1 text-[13.5px] text-ink-soft">{f.report.note}</p>}</div>}

      {acts.length > 0 && (
        <div className="mt-5 space-y-2 rounded-2xl bg-page p-4 ring-1 ring-line">
          {acts.includes("pay") && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Amount paid now" hint="Leave empty to pay it all. Part payments are fine."><input className={inputCls} type="number" inputMode="numeric" value={pay} onChange={(e) => setPay(e.target.value)} placeholder={String(total - paid)} /></Field>
              {deptKids.length > 0 && <Field label="Paid to (this church pays each department its part)"><select className={inputCls} value={payGroup} onChange={(e) => { setPayGroup(e.target.value); const k = deptKids.find((x) => x.groupId === e.target.value); if (k) setPay(String(totalOf(state, k))); }}><option value="">The committee</option>{deptKids.map((k) => <option key={k.id} value={k.groupId}>{state.groups.find((g) => g.id === k.groupId)?.name} ({money(totalOf(state, k))})</option>)}</select></Field>}
            </div>
          )}
          {f.stage === "committee" && acts.includes("committeeApprove") && !f.childIds?.length && (
            <div className="flex flex-wrap items-center gap-2 text-[13.5px]"><span>Send to:</span>{(["finance", "admin", "both"] as const).map((k) => <button type="button" key={k} onClick={() => setSendTo(k)} className={cx("min-h-9 rounded-full px-3 ring-1", sendTo === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{k === "finance" ? "Finance" : k === "admin" ? "Admin" : "Both"}</button>)}</div>
          )}
          {canLabel && <LabelRow f={f} />}
          <textarea className={cx(inputCls, "min-h-16")} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Your minute (needed when declining)" />
          <div className="flex flex-wrap gap-2">{acts.filter((a) => !(f.stage !== "department" && a === "return" && (f.stage === "finance" || f.stage === "pastor"))).map((a) => <Button key={a} variant={["approve", "headFinance", "pay", "forward", "acceptReport", "committeeOk", "pastorOk"].includes(a) ? "primary" : "secondary"} onClick={() => doAct(a)}>{actLabel[a][1]} {actLabel[a][0]}</Button>)}
            {acts.includes("return") && (f.stage === "finance" || f.stage === "pastor") && (
              f.eventId && !f.refund ? <Button onClick={() => financeReturn("committee", f.stage === "pastor" ? "Sent back to the committee by the Lead Pastor" : "Sent back to the committee by finance")}><CornerUpLeft size={15} /> Send back to the committee</Button>
              : backToHead(state, f) ? <Button onClick={() => financeReturn("department", "Sent back to the head")}><CornerUpLeft size={15} /> Send back to the head</Button>
              : <Button onClick={() => financeReturn("returned", "Sent back")}><CornerUpLeft size={15} /> Send back</Button>
            )}
          </div>
          {choosing && (
            <div className="flex flex-wrap gap-2 rounded-2xl bg-surface p-3 ring-1 ring-line">
              <select aria-label="Event" className={cx(inputCls, "min-w-[12rem] flex-1")} value={toEvent} onChange={(e) => setToEvent(e.target.value)}><option value="">Choose the event</option>{state.events.filter((e) => Date.parse(e.end) > Date.now()).map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select>
              <Button variant="primary" disabled={!toEvent} onClick={() => doAct("headCommittee")}>Send</Button>
            </div>
          )}
          {acts.includes("delegate") && <p className="text-[13px] text-ink-soft">{f.stage === "department" ? "This department has no head" : "This event's committee has no one to review it"}, so it came to you. Decide it, or pass it to the right person.</p>}
        </div>
      )}
      {f.byId === me.id && f.stage === "returned" && <Button variant="primary" className="mt-4" onClick={() => setEditing(true)}>Fix and send again</Button>}
      {f.stage === "paid" && !f.report && !f.refund && (f.byId === me.id || isHeadOf(state, f.groupId, me.id) || f.reportById === me.id) && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setReporting(true)}><Receipt size={15} /> Send spending report</Button>
          {isHeadOf(state, f.groupId, me.id) && fromWorker(state, f) && f.reportById !== f.byId && <Button onClick={() => step({ reportById: f.byId }, `Passed the receipts to ${fullName(by)}`, `asked ${fullName(by)} for the receipts`)}>Ask {by?.firstName} for the receipts</Button>}
        </div>
      )}
      {after.length > 0 && <AfterPaid f={f} />}

      <div className="mt-6"><p className="mb-2 text-sm font-semibold">Minutes</p><ol className="space-y-2 border-l-2 border-line pl-4">{f.history.map((h, i) => { const p = state.people.find((x) => x.id === h.byId); return <li key={i} className="text-[13.5px]"><b>{h.action}</b> <span className="text-muted">· {p ? fullName(p) : ""} · {ago(h.at)}</span>{h.note && <span className="block text-ink-soft">“{h.note}”</span>}</li>; })}</ol></div>
      {passing && <PickPerson title="Who should decide it?" exclude={[f.byId]} onClose={() => setPassing(false)} onPick={(p) => { setPassing(false); step({ delegatedToId: p.id }, `Passed to ${p.name} to decide`, `passed ${f.title} to ${p.name}`); }} />}
      {editing && <BudgetForm start={{}} edit={f} onClose={() => setEditing(false)} />}
      {headEdit && <HeadEditSheet f={f} onClose={() => setHeadEdit(false)} />}
      {returning && <ReturnSheet f={f} onClose={() => setReturning(false)} />}
      {reporting && <ReportForm f={f} onClose={() => setReporting(false)} />}
    </Sheet>
  );
}

function LabelRow({ f }: { f: FundRequest }) {
  const { me, put } = useStore();
  if (!me) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[13px]"><span className="text-muted">Label:</span>
      {(["urgent", "normal", "later"] as const).map((k) => <button type="button" key={k} onClick={async () => {
        let why = f.urgentWhy;
        if (k === "urgent") { why = (await textAsk("Why is it urgent?", { label: "Reason", value: f.urgentWhy ?? "" }, "Label urgent")) ?? ""; if (!why.trim()) return; }
        put("funds", { ...f, priority: k, urgentWhy: k === "urgent" ? why : undefined }, `labelled ${f.title} ${PRIORITY[k].label.toLowerCase()}`);
      }} className={cx("min-h-8 rounded-full px-3 ring-1", (f.priority ?? "normal") === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{PRIORITY[k].label}</button>)}
    </div>
  );
}

/** The head edits a worker's budget before accepting it; the worker sees what changed. */
function HeadEditSheet({ f, onClose }: { f: FundRequest; onClose: () => void }) {
  const { state, me, put } = useStore();
  const [lines, setLines] = useState<FundLine[]>(f.lines.map((l) => ({ ...l })));
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState<NonNullable<FundRequest["priority"]>>(f.priority ?? "normal");
  const [why, setWhy] = useState(f.urgentWhy ?? "");
  if (!me) return null;
  const go = (to: "finance" | "committee") => {
    if (priority === "urgent" && !why.trim()) return toast("Say why it's urgent");
    const after = lines.filter((l) => l.item.trim() && l.unit > 0);
    const stage = to === "committee" ? "committee" : firstStage(state);
    const items = equipmentOnLines(state, after);
    put("funds", { ...f, lines: after, stage, priority, urgentWhy: priority === "urgent" ? why.trim() : undefined,
      equipmentIds: items.length ? items.map((x) => x.id) : undefined, equipment: items.length ? items.map(snapshotItem) : undefined,
      edits: [...(f.edits ?? []), { at: now(), byId: me.id, before: f.lines, after, note: note.trim() || undefined }],
      history: [...f.history, { at: now(), byId: me.id, action: `Accepted by the head with changes and sent to ${to === "committee" ? "the event committee" : stage === "pastor" ? "the pastor" : "church finance"}`, note: note.trim() || undefined }] }, `edited and accepted ${f.title}`);
    toast("Accepted with your changes"); onClose();
  };
  return (
    <Sheet open onClose={onClose} wide title="Edit and accept"
      footer={<div className="flex flex-wrap justify-end gap-2">{f.eventId ? <Button variant="primary" onClick={() => go("committee")}><ArrowRight size={15} /> Accept and send to the committee</Button> : <Button variant="primary" onClick={() => go("finance")}><ArrowRight size={15} /> Accept and send on</Button>}</div>}>
      <p className="mb-3 text-[13.5px] text-muted">{fullName(state.people.find((p) => p.id === f.byId))} will see what you changed.</p>
      <Lines lines={lines} onChange={setLines} groupId={f.groupId} />
      <PriorityPick value={priority} onChange={setPriority} why={why} onWhy={setWhy} />
      <textarea className={cx(inputCls, "mt-4 min-h-16")} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you changed and why (optional)" />
    </Sheet>
  );
}

/** Send back for changes: a minute, notes on lines, and suggested figures the worker can accept. */
function ReturnSheet({ f, onClose }: { f: FundRequest; onClose: () => void }) {
  const { me, put } = useStore();
  const [note, setNote] = useState("");
  const [ln, setLn] = useState<Record<string, { note?: string; qty?: number; unit?: number }>>({});
  if (!me) return null;
  const send = () => {
    if (!note.trim()) return toast("Add a minute saying what needs changing");
    const lines = Object.entries(ln).filter(([, v]) => v.note || v.qty !== undefined || v.unit !== undefined).map(([lineId, v]) => ({ lineId, ...v }));
    put("funds", { ...f, stage: "returned", returnedFrom: f.stage, delegatedToId: undefined, asks: [...(f.asks ?? []), { at: now(), byId: me.id, note: note.trim(), lines }],
      history: [...f.history, { at: now(), byId: me.id, action: "Sent back for changes", note: note.trim() }] }, `sent back ${f.title} for changes`);
    toast("Sent back"); onClose();
  };
  return (
    <Sheet open onClose={onClose} wide title="Send back for changes" footer={<Button variant="primary" className="w-full py-3" onClick={send}><CornerUpLeft size={16} /> Send back</Button>}>
      <Field label="Your minute"><textarea autoFocus className={cx(inputCls, "min-h-20")} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Please get a second quote for the mixer." /></Field>
      <p className="mb-2 mt-4 text-[14px] font-medium">On particular lines (optional)</p>
      <ul className="space-y-2">{f.lines.map((l) => (
        <li key={l.id} className="rounded-2xl bg-page p-3 ring-1 ring-line">
          <p className="text-[13.5px]"><b>{l.item}</b> · {l.qty} × {money(l.unit)}</p>
          <div className="mt-2 grid grid-cols-[1fr_5rem_7rem] gap-2">
            <input className={cx(inputCls, "bg-surface py-1.5 text-[14px]")} value={ln[l.id]?.note ?? ""} onChange={(e) => setLn({ ...ln, [l.id]: { ...ln[l.id], note: e.target.value || undefined } })} placeholder="Comment" />
            <input className={cx(inputCls, "bg-surface py-1.5 text-[14px]")} type="number" value={ln[l.id]?.qty ?? ""} onChange={(e) => setLn({ ...ln, [l.id]: { ...ln[l.id], qty: e.target.value ? Number(e.target.value) : undefined } })} placeholder="Qty" aria-label="Suggested quantity" />
            <input className={cx(inputCls, "bg-surface py-1.5 text-[14px]")} type="number" value={ln[l.id]?.unit ?? ""} onChange={(e) => setLn({ ...ln, [l.id]: { ...ln[l.id], unit: e.target.value ? Number(e.target.value) : undefined } })} placeholder="Each (₦)" aria-label="Suggested price" />
          </div>
        </li>
      ))}</ul>
    </Sheet>
  );
}

/** The spending report starts filled in from the approved budget; differences are worked out. */
function ReportForm({ f, onClose }: { f: FundRequest; onClose: () => void }) {
  const { state, me, put } = useStore();
  const src = f.childIds?.length ? [...f.lines, ...state.funds.filter((x) => f.childIds!.includes(x.id)).flatMap((x) => x.lines)] : f.lines;
  const [lines, setLines] = useState<FundLine[]>(src.map((l) => ({ ...l, id: `r${l.id}` })));
  const [note, setNote] = useState("");
  if (!me) return null;
  const paid = paidOf(f); const spent = linesTotal(lines);
  const back = Math.max(0, paid - spent);
  const diffs = lines.map((l) => { const o = src.find((x) => `r${x.id}` === l.id); return o ? { item: l.item, d: l.qty * l.unit - o.qty * o.unit } : null; }).filter((x): x is { item: string; d: number } => !!x && x.d !== 0);
  return (
    <Sheet open onClose={onClose} wide title="Spending report" footer={<Button variant="primary" className="w-full py-3" onClick={() => {
      put("funds", { ...f, report: { at: now(), lines: lines.filter((l) => l.item.trim()), returned: back, note: note.trim() || undefined }, history: [...f.history, { at: now(), byId: me.id, action: "Sent the spending report" }] }, `sent the spending report for ${f.title}`);
      toast("Report sent to finance"); onClose();
    }}><Send size={16} /> Send report</Button>}>
      <p className="mb-4 text-[14px] text-ink-soft">It starts with the approved budget. Change only what you actually spent, and tap the clip to add each receipt photo.</p>
      <Lines lines={lines} onChange={setLines} receipts smart={false} />
      <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[13px]">
        <span className="rounded-xl bg-page p-3">Received<b className="num block text-[15px]">{money(paid)}</b></span>
        <span className="rounded-xl bg-page p-3">Spent<b className="num block text-[15px]">{money(spent)}</b></span>
        <span className={cx("rounded-xl p-3", spent > paid ? "bg-alert-soft" : "bg-good-soft")}>{spent > paid ? "Over by" : "To return"}<b className="num block text-[15px]">{money(Math.abs(paid - spent))}</b></span>
      </div>
      {diffs.length > 0 && <ul className="mt-3 space-y-1 text-[13px]">{diffs.map((x) => <li key={x.item} className={x.d > 0 ? "text-alert" : "text-good"}>{x.item}: {x.d > 0 ? "over" : "under"} by {money(Math.abs(x.d))}</li>)}</ul>}
      <textarea className={cx(inputCls, "mt-4 min-h-16")} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything finance should know" />
    </Sheet>
  );
}

/** After payment: what the equipment lines mean for the list (add what was bought, retire what was replaced, track rentals and repairs). */
function AfterPaid({ f }: { f: FundRequest }) {
  const { state, me, put, putMany, newId } = useStore();
  if (!me) return null;
  const list = afterPaid(state, f);
  const done = (lineId: string) => state.equipment.some((x) => x.fundId === f.id && x.history.some((h) => h.note === lineId));
  const head = isHeadOf(state, f.groupId, me.id) || f.byId === me.id;
  if (!head) return null;
  return (
    <div className="mt-4 space-y-2 rounded-2xl bg-brand-soft p-4">
      <p className="flex items-center gap-2 text-[14px] font-semibold text-brand"><Package size={16} /> Equipment on this budget</p>
      {list.map(({ line, kind, item }) => {
        const at = now();
        if (done(line.id)) return <p key={line.id} className="text-[13.5px]">✓ {line.item}: updated</p>;
        if (kind === "buy" || kind === "replace") return (
          <div key={line.id} className="flex flex-wrap items-center gap-2 text-[13.5px]"><span className="flex-1">You bought {line.qty} × {line.item}. Add {line.qty > 1 ? "them" : "it"} to {state.groups.find((g) => g.id === f.groupId)?.name ?? "the department"}&apos;s equipment?</span>
            <Button variant="primary" onClick={() => {
              const add: typeof state.equipment[number] = { id: newId("eq"), groupId: f.groupId!, status: "approved", byId: me.id, at, name: line.item.replace(/^(buy|replace)\s+/i, ""), model: line.spec, condition: "New", quantity: line.qty, cost: line.unit, fundId: f.id, isSet: line.qty > 1,
                approvedById: me.id, approvedAt: at, history: [{ at, byId: me.id, action: `Added from the budget "${f.title}"`, note: line.id }] };
              putMany("equipment", [add, ...(kind === "replace" && item ? [{ ...item, status: "retired" as const, history: [...item.history, { at, byId: me.id, action: "Retired: replaced", note: `Replaced on ${f.title}` }] }] : [])], `added ${line.item} to equipment from a budget`);
              toast(kind === "replace" ? "Added, and the old one retired" : "Added to equipment");
            }}><Plus size={14} /> Add</Button></div>
        );
        if (kind === "rent") return (
          <div key={line.id} className="flex flex-wrap items-center gap-2 text-[13.5px]"><span className="flex-1">Rented {line.item} until {line.equip?.to ? shortDate(line.equip.to) : "the return date"}. Track it so it goes back on time?</span>
            <Button onClick={() => put("equipment", { id: newId("eq"), groupId: f.groupId!, status: "approved", byId: me.id, at, name: `${line.item.replace(/^rent\s+/i, "")} (rented)`, condition: "Good", quantity: line.qty, rented: { from: line.equip?.from, to: line.equip?.to ?? at.slice(0, 10), vendor: f.vendor, fundId: f.id }, fundId: f.id, approvedById: me.id, approvedAt: at, history: [{ at, byId: me.id, action: "Rented in", note: line.id }] }, `tracked a rented ${line.item}`)}><CalendarDays size={14} /> Track it</Button></div>
        );
        if ((kind === "repair" || kind === "service") && item) return (
          <div key={line.id} className="flex flex-wrap items-center gap-2 text-[13.5px]"><span className="flex-1">{item.name}: {item.condition === "Under repair" ? "Is it fixed?" : "Out for repair now?"}</span>
            {item.condition === "Under repair"
              ? <Button variant="primary" onClick={() => { put("equipment", { ...item, condition: "Good", history: [...item.history, { at, byId: me.id, action: "Fixed: Under repair → Good", note: line.id }] }, `marked ${item.name} fixed`); const iss = state.issues.find((i) => i.id === f.issueId); if (iss) put("issues", { ...iss, status: "fixed", history: [...iss.history, { at, byId: me.id, action: "Fixed" }] }); }}><Check size={14} /> Yes, it&apos;s fixed</Button>
              : <Button onClick={() => put("equipment", { ...item, condition: "Under repair", history: [...item.history, { at, byId: me.id, action: `${item.condition ?? "No label"} → Under repair` }] }, `marked ${item.name} under repair`)}>Mark under repair</Button>}
          </div>
        );
        return null;
      })}
    </div>
  );
}

// =====================================================================================================
// Overview: money going out, allowances, stuck budgets, and the usual insights
// =====================================================================================================
function Overview({ onOpen }: { onOpen: (id: string) => void }) {
  const { state, access } = useStore();
  if (!access) return null;
  const i = insights(state);
  const o = outflow(state);
  const al = allowances(state);
  const st = stuck(state);
  const max = Math.max(1, ...i.byDept.map((x) => x[1]));
  return (
    <div className="space-y-5">
      <Panel title="Money going out">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat n={money(o.unpaid, "NGN", true)} label={`Approved, not paid (${o.count})`} />
          <Stat n={money(o.due7, "NGN", true)} label="Due in the next 7 days" tone={o.due7 ? "glow" : undefined} />
          <Stat n={money(o.due30, "NGN", true)} label="Due in the next 30 days" />
          <Stat n={money(o.waiting, "NGN", true)} label="Waiting approval (could add)" />
        </div>
        <p className="mt-2 text-[12.5px] text-muted">From approved budgets and their &ldquo;needed by&rdquo; dates.</p>
      </Panel>
      {al.length > 0 && <Panel title="Department allowances"><ul className="space-y-3">{al.map((b) => <li key={b.groupId}><div className="mb-1 flex justify-between text-[13.5px]"><span>{b.name} <span className="text-muted">({PERIOD_WORD[b.period]}{b.carried ? `, ${money(b.carried)} carried over` : ""})</span></span><span className="num">{money(b.used)} of {money(b.available)}</span></div><div className="h-2 rounded-full bg-page"><div className={cx("h-2 rounded-full", b.pct > 90 ? "bg-alert" : "bg-good")} style={{ width: `${Math.min(100, b.pct)}%` }} /></div></li>)}</ul><p className="mt-2 text-[12.5px] text-muted">A guide, never a block. Event budgets sit outside allowances.</p></Panel>}
      {st.length > 0 && (access.isAdmin || access.isPastoral) && <Panel title="Stuck"><ul className="divide-y divide-line">{st.slice(0, 10).map(({ f, days }) => <li key={f.id}><button type="button" onClick={() => onOpen(f.id)} className="flex w-full justify-between py-2 text-left text-[14px]"><span>{f.title}<span className="block text-[12.5px] text-muted">{stageLabel(state, f)}</span></span><Badge tone={days > 7 ? "alert" : "glow"}>{days} days</Badge></button></li>)}</ul></Panel>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat n={money(i.asked, "NGN", true)} label="Asked this year" />
        <Stat n={money(i.paid, "NGN", true)} label="Paid this year" tone="good" />
        <Stat n={i.waiting.length} label="Being reviewed" tone={i.waiting.length ? "glow" : undefined} />
        <Stat n={i.reportsDue.length} label="Reports due" tone={i.reportsDue.length ? "alert" : undefined} />
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <Panel title="Paid by department">{i.byDept.length ? <ul className="space-y-2.5">{i.byDept.map(([n, v]) => <li key={n}><div className="mb-1 flex justify-between text-[13.5px]"><span>{n}</span><b className="num">{money(v)}</b></div><div className="h-2 rounded-full bg-page"><div className="h-2 rounded-full bg-brand" style={{ width: `${(v / max) * 100}%` }} /></div></li>)}</ul> : <p className="text-sm text-muted">Nothing paid yet this year.</p>}</Panel>
        <Panel title="Paid by category">{i.byCat.length ? <ul className="divide-y divide-line">{i.byCat.map(([n, v]) => <li key={n} className="flex justify-between py-2 text-[14px]"><span>{n}</span><b className="num">{money(v)}</b></li>)}</ul> : <p className="text-sm text-muted">Nothing paid yet this year.</p>}</Panel>
      </div>
      <div className="flex justify-end"><DownloadButton what="budgets" label="Download (Excel or CSV)" sheets={() => [fundsSheet(state), fundLinesSheet(state)]} /></div>
    </div>
  );
}

function Setup() {
  const { state, access, updateChurch } = useStore();
  const [f, setF] = useState<FinanceSetup>(() => ({ ...setupOf(state), categories: setupOf(state).categories ?? DEFAULT_CATEGORIES }));
  const financePeople = state.people.filter((p) => state.assignments.some((a) => a.personId === p.id && ["finance", "financelead"].includes(state.roles.find((r) => r.id === a.roleId)?.key ?? "")));
  const pastors = state.people.filter((p) => state.assignments.some((a) => a.personId === p.id && ["pastor", "lead"].includes(state.roles.find((r) => r.id === a.roleId)?.key ?? "")));
  const [cat, setCat] = useState("");
  if (!access) return null;
  const save = () => { updateChurch({}, { finance: f }, "updated how budgets work"); toast("Saved"); };
  return (
    <div className="space-y-5">
      <Panel title="Which way do budgets go?">
        <div className="grid gap-2 md:grid-cols-3">{ROUTES.map((r) => (
          <button type="button" key={r.n} onClick={() => setF({ ...f, route: r.n })} className={cx("rounded-2xl p-4 text-left ring-1", f.route === r.n ? "bg-brand-soft ring-brand" : "bg-page ring-line")}>
            <b className="block">{r.title}</b><span className="text-[13px] text-ink-soft">{r.body}</span>
          </button>
        ))}</div>
        {f.route === 3 && <div className="mt-3 max-w-xs"><Field label="Finance can approve up to (₦)"><input className={inputCls} type="number" inputMode="numeric" value={f.limit ?? ""} onChange={(e) => setF({ ...f, limit: Number(e.target.value) })} placeholder="50000" /></Field></div>}
      </Panel>
      <Panel title="The pastor's stage">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Pastor in charge of finance" hint="Approves at the pastor's stage. Event budgets still go to the Lead Pastor."><select className={inputCls} value={f.pastorId ?? ""} onChange={(e) => setF({ ...f, pastorId: e.target.value || undefined })}><option value="">Any pastor</option>{pastors.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}</select></Field>
          <Field label="Above this, the Lead Pastor approves too (₦)" hint="Leave empty for no limit."><input className={inputCls} type="number" inputMode="numeric" value={f.leadLimit ?? ""} onChange={(e) => setF({ ...f, leadLimit: e.target.value ? Number(e.target.value) : undefined })} placeholder="500000" /></Field>
        </div>
      </Panel>
      <Panel title="Event budgets are paid">
        <div className="flex flex-wrap gap-1.5">{([["committee", "To the committee, in one sum"], ["departments", "To each department, its part"]] as const).map(([k, l]) => <button type="button" key={k} onClick={() => setF({ ...f, eventPayout: k })} className={cx("min-h-10 rounded-full px-4 text-[13.5px] ring-1", (f.eventPayout ?? "committee") === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{l}</button>)}</div>
      </Panel>
      <Panel title="Who reviews budgets in finance">
        {financePeople.length === 0 ? <p className="text-sm text-muted">Give people the Finance team or Finance lead role under Settings › Roles first.</p> : (
          <div className="flex flex-wrap gap-1.5">{financePeople.map((p) => { const on = !f.reviewerIds?.length || f.reviewerIds.includes(p.id); return <button type="button" key={p.id} onClick={() => { const cur = f.reviewerIds?.length ? f.reviewerIds : financePeople.map((x) => x.id); setF({ ...f, reviewerIds: on ? cur.filter((x) => x !== p.id) : [...cur, p.id] }); }} className={cx("min-h-10 rounded-full px-3.5 text-[13.5px] ring-1", on ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{fullName(p)}</button>; })}</div>
        )}
      </Panel>
      {access.isLead && <Panel title="Balance"><label className="flex items-center gap-3"><span className="flex-1 text-[14px]">Hide the balance from the finance team<span className="block text-[12.5px] text-muted">The finance lead and pastors still see it.</span></span><Toggle label="Hide balance" on={!!f.hideBalance} onChange={(v) => setF({ ...f, hideBalance: v })} /></label></Panel>}
      <Panel title="Categories">
        <div className="flex flex-wrap gap-1.5">{(f.categories ?? []).map((c) => <span key={c} className="flex items-center gap-1 rounded-full bg-page px-3 py-1.5 text-[13.5px] ring-1 ring-line">{c}<button type="button" onClick={() => setF({ ...f, categories: f.categories!.filter((x) => x !== c) })} aria-label={`Remove ${c}`} className="text-muted hover:text-alert"><X size={13} /></button></span>)}</div>
        <div className="mt-2 flex gap-2"><input className={inputCls} value={cat} onChange={(e) => setCat(e.target.value)} placeholder="Add a category" /><Button onClick={() => { if (cat.trim()) { setF({ ...f, categories: [...(f.categories ?? []), cat.trim()] }); setCat(""); } }}>Add</Button></div>
      </Panel>
      <Panel title="Department allowances (optional)">
        <p className="mb-3 text-[13px] text-muted">A guide, never a block. Monthly, quarterly or yearly; unspent money can carry over.</p>
        <ul className="space-y-2">{(f.budgets ?? []).map((b, i) => (
          <li key={i} className="grid grid-cols-[1fr_7rem_7rem_auto_2rem] items-center gap-2">
            <select className={inputCls} value={b.groupId} onChange={(e) => setF({ ...f, budgets: f.budgets!.map((x, j) => (j === i ? { ...x, groupId: e.target.value } : x)) })}>{state.groups.filter((g) => g.kind === "department").map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
            <select className={inputCls} value={b.period} onChange={(e) => setF({ ...f, budgets: f.budgets!.map((x, j) => (j === i ? { ...x, period: e.target.value as "month" | "quarter" | "year" } : x)) })}><option value="month">Monthly</option><option value="quarter">Quarterly</option><option value="year">Yearly</option></select>
            <input className={inputCls} type="number" inputMode="numeric" value={b.amount || ""} onChange={(e) => setF({ ...f, budgets: f.budgets!.map((x, j) => (j === i ? { ...x, amount: Number(e.target.value) } : x)) })} placeholder="Amount" />
            <label className="flex items-center gap-1.5 text-[12.5px]"><input type="checkbox" checked={!!b.carry} onChange={(e) => setF({ ...f, budgets: f.budgets!.map((x, j) => (j === i ? { ...x, carry: e.target.checked } : x)) })} /> Carry over</label>
            <button type="button" onClick={() => setF({ ...f, budgets: f.budgets!.filter((_, j) => j !== i) })} className="text-muted hover:text-alert" aria-label="Remove allowance"><Trash2 size={15} /></button>
          </li>
        ))}</ul>
        <button type="button" onClick={() => setF({ ...f, budgets: [...(f.budgets ?? []), { groupId: state.groups.find((g) => g.kind === "department")?.id ?? "", period: "quarter", amount: 0 }] })} className="mt-2 min-h-10 text-sm font-medium text-brand">+ Add an allowance</button>
      </Panel>
      <div className="flex justify-end"><Button variant="primary" onClick={save}><Settings2 size={15} /> Save</Button></div>
    </div>
  );
}

