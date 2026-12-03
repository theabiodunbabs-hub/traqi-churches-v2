"use client";

import { useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { useEffect } from "react";
import { ArrowLeftRight, Banknote, Check, ClipboardCheck, CornerUpLeft, IdCard, Package, PenLine, Plus, Send, Wrench, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { uploadImage } from "@/lib/upload";
import { ago, fullName, money, shortDate } from "@/lib/format";
import {
  LOAN_STATUS, ISSUE_STATUS, applyStockTake, availability, borrowerRecord, clashes, decidesIssue, loanActions, loanValue, openIssueFor, repairHistory, stockEvery, stockStatus, stockSummary,
  underWarranty, unusable, type LoanAction,
} from "@/lib/equipment";
import { headFor, inGroup, isHeadOf } from "@/lib/heads";
import type { Condition, EquipmentIssue, EquipmentLoan, StockEntry, StockTake } from "@/lib/types";
import { Badge, Button, Empty, Field, Panel, Sheet, cx, inputCls, toast } from "./ui";
import { ConditionBadge, ConditionPick } from "./equipment";
import { DrawPad } from "./signature";

const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const nm = (s: ReturnType<typeof useStore>["state"], id?: string) => fullName(s.people.find((p) => p.id === id));

/** The worker's three doors into Equipment. */
export function EquipmentActions({ onLog, onAdd }: { onLog: () => void; onAdd: () => void }) {
  return (
    <div className="mb-5 grid gap-3 sm:grid-cols-3">
      <button type="button" onClick={onLog} className="card card-hover flex items-center gap-3 p-4 text-left"><span className="flex size-11 items-center justify-center rounded-2xl bg-glow-soft text-glow-ink"><Wrench size={20} /></span><span><b className="block">Log an issue</b><span className="text-[13px] text-muted">Something&apos;s broken or missing</span></span></button>
      <button type="button" onClick={onAdd} className="card card-hover flex items-center gap-3 p-4 text-left"><span className="flex size-11 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Plus size={20} /></span><span><b className="block">Add a new item</b><span className="text-[13px] text-muted">Something the department owns</span></span></button>
      <Link href="/budgets?new=1&equip=1" className="card card-hover flex items-center gap-3 p-4 text-left"><span className="flex size-11 items-center justify-center rounded-2xl bg-good-soft text-good"><Banknote size={20} /></span><span><b className="block">Raise a budget for equipment</b><span className="text-[13px] text-muted">Buy, repair, replace, rent, service</span></span></Link>
    </div>
  );
}

// =====================================================================================================
// Issues
// =====================================================================================================
export function IssueForm({ itemId, onClose }: { itemId?: string; onClose: () => void }) {
  const { state, access, me, put, newId } = useStore();
  const items = state.equipment.filter((x) => x.status === "approved" && access && me && (inGroup(state, x.groupId, me.id) || isHeadOf(state, x.groupId, me.id) || access.isPastoral || access.isAdmin));
  const [pick, setPick] = useState(itemId ?? "");
  const item = state.equipment.find((x) => x.id === pick);
  const [condition, setCondition] = useState<Condition | undefined>(undefined);
  const [description, setDescription] = useState("");
  const [lastSeen, setLastSeen] = useState("");
  const [solution, setSolution] = useState("");
  const [wantSolution, setWantSolution] = useState(false);
  const [wantBudget, setWantBudget] = useState(false);
  const [photo, setPhoto] = useState<string>();
  const [q, setQ] = useState("");
  if (!access || !me) return null;
  const dupe = item ? openIssueFor(state, item.id) : undefined;
  const fixes = item ? repairHistory(state, item.id) : null;
  const save = () => {
    if (!item) return toast("Pick the item");
    if (!condition) return toast("Pick its condition now");
    if (description.trim().length < 3) return toast("Describe the issue");
    if (condition === "Missing" && !lastSeen.trim()) return toast("Say when and where it was last seen");
    const head = isHeadOf(state, item.groupId, me.id);
    const id = newId("is");
    const i: EquipmentIssue = { id, itemId: item.id, groupId: item.groupId, byId: me.id, at: now(), condition, description: description.trim(), photo, lastSeen: lastSeen.trim() || undefined,
      solution: wantSolution ? solution.trim() || undefined : undefined, status: head ? "accepted" : "pending", history: [{ at: now(), byId: me.id, action: head ? "Logged and accepted (head)" : "Logged" }] };
    put("issues", i, `logged an issue: ${item.name} (${condition})`);
    if (head) put("equipment", { ...item, condition, history: [...item.history, { at: now(), byId: me.id, action: `${item.condition ?? "No label"} → ${condition}`, note: description.trim() }] });
    toast(head ? "Logged, and the label changed" : `Sent to ${nm(state, headFor(state, item.groupId, me.id)[0]) || "the head"}`);
    onClose();
    if (wantBudget) location.href = `/budgets?item=${item.id}&issue=${id}&kind=${condition === "Missing" ? "replace" : "repair"}`;
  };
  return (
    <Sheet open onClose={onClose} wide title="Log an issue" footer={<Button variant="primary" className="w-full py-3" onClick={save}><Send size={16} /> Send to the head</Button>}>
      <div className="space-y-4">
        <Field label="Which item?">
          {item ? <div className="flex items-center gap-2 rounded-2xl bg-page p-3 ring-1 ring-line">{item.photo ? <img src={item.photo} alt="" className="size-11 rounded-xl object-cover" /> : <Package size={20} className="text-brand" />}<span className="flex-1"><b>{item.name}</b><span className="block text-[12.5px] text-muted">{state.groups.find((g) => g.id === item.groupId)?.name}</span></span><ConditionBadge c={item.condition} small />{!itemId && <button type="button" className="text-[13px] text-brand" onClick={() => setPick("")}>Change</button>}</div> : (
            <>
              <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your department's items" />
              <ul className="mt-2 max-h-56 divide-y divide-line overflow-y-auto rounded-2xl ring-1 ring-line">{items.filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase())).slice(0, 30).map((x) => <li key={x.id}><button type="button" onClick={() => { setPick(x.id); setCondition(undefined); }} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[14px] hover:bg-page"><span className="flex-1">{x.name}</span><ConditionBadge c={x.condition} small /></button></li>)}</ul>
            </>
          )}
        </Field>
        {dupe && <p className="rounded-xl bg-glow-soft px-3 py-2 text-[13.5px] text-glow-ink">{nm(state, dupe.byId)} reported this {ago(dupe.at)}: &ldquo;{dupe.description}&rdquo;. You can still add yours, or tell the head in person.</p>}
        {item && fixes && fixes.count >= 2 && <p className="text-[13px] text-glow-ink">{fixes.count} repairs this year ({money(fixes.cost)}). Replacing may be better.</p>}
        {item && underWarranty(item) && <p className="text-[13px] text-alert">Under warranty until {item.warranty}: the seller may fix it for free.</p>}
        <Field label="Its condition now"><ConditionPick value={condition} onChange={setCondition} /></Field>
        {condition === "Missing" && <Field label="When and where was it last seen?"><input className={inputCls} value={lastSeen} onChange={(e) => setLastSeen(e.target.value)} placeholder="Sunday 2nd service, in the sound booth" /></Field>}
        <Field label="Describe the issue"><textarea className={cx(inputCls, "min-h-24")} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Channel 3 crackles when the volume goes up." /></Field>
        <div className="flex items-center gap-3">
          {photo && <img src={photo} alt="" className="size-16 rounded-xl object-cover" />}
          <label className="cursor-pointer text-[13.5px] font-medium text-brand">{photo ? "Change the photo" : "+ Add a photo (optional)"}<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const x = e.target.files?.[0]; e.target.value = ""; if (!x) return; try { setPhoto(await uploadImage(x, "building", 900)); } catch { toast("That picture didn't work"); } }} /></label>
        </div>
        <div className="space-y-2 rounded-2xl bg-page p-3 ring-1 ring-line">
          <p className="text-[14px] font-medium">What should happen? <span className="font-normal text-muted">(one or both)</span></p>
          <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={wantSolution} onChange={(e) => setWantSolution(e.target.checked)} className="size-4" /> Suggest a solution</label>
          {wantSolution && <textarea className={cx(inputCls, "min-h-16 bg-surface")} value={solution} onChange={(e) => setSolution(e.target.value)} placeholder="Replace the channel's input jack." />}
          <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={wantBudget} onChange={(e) => setWantBudget(e.target.checked)} className="size-4" /> Raise a budget (opens next, with the item filled in)</label>
        </div>
      </div>
    </Sheet>
  );
}

export function IssueDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, access, me, put } = useStore();
  const [note, setNote] = useState("");
  const [cond, setCond] = useState<Condition | undefined>();
  const [desc, setDesc] = useState<string | undefined>();
  const i = state.issues.find((x) => x.id === id);
  if (!i || !access || !me) return null;
  const item = state.equipment.find((x) => x.id === i.itemId);
  const decides = decidesIssue(state, access, i) && (i.byId !== me.id || isHeadOf(state, i.groupId, me.id));
  const budget = state.funds.find((f) => f.id === i.fundId || f.issueId === i.id);
  const move = (status: EquipmentIssue["status"], action: string) => {
    if ((status === "returned" || status === "rejected") && !note.trim()) return toast("Add a minute saying why");
    const c = cond ?? i.condition;
    put("issues", { ...i, status, condition: c, description: desc?.trim() || i.description, history: [...i.history, { at: now(), byId: me.id, action, note: note.trim() || undefined }] }, `${action.toLowerCase()}: ${item?.name ?? "an item"}`);
    if (status === "accepted" && item && c !== item.condition) put("equipment", { ...item, condition: c, history: [...item.history, { at: now(), byId: me.id, action: `${item.condition ?? "No label"} → ${c}`, note: i.description }] });
    setNote(""); toast(action);
  };
  return (
    <Sheet open onClose={onClose} wide title={`Issue: ${item?.name ?? "item"}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2"><ConditionBadge c={i.condition} /><Badge tone={ISSUE_STATUS[i.status].tone}>{ISSUE_STATUS[i.status].label}</Badge><span className="text-[13px] text-muted">{nm(state, i.byId)} · {ago(i.at)}</span></div>
      <p className="whitespace-pre-line text-[15px]">{i.description}</p>
      {i.lastSeen && <p className="mt-2 text-[13.5px]"><b>Last seen:</b> {i.lastSeen}</p>}
      {i.solution && <p className="mt-2 text-[13.5px]"><b>Suggested solution:</b> {i.solution}</p>}
      {i.photo && <img src={i.photo} alt="" className="mt-3 max-h-64 rounded-2xl object-cover" />}
      {budget && <Link href={`/budgets?id=${budget.id}`} className="mt-3 flex items-center gap-2 rounded-xl bg-brand-soft px-3 py-2 text-[13.5px] text-brand"><Banknote size={15} /> Budget: {budget.title} ({money(budget.lines.reduce((t, l) => t + l.qty * l.unit, 0))}). The head decides it on its own.</Link>}
      {decides && i.status === "pending" && (
        <div className="mt-5 space-y-3 rounded-2xl bg-page p-4 ring-1 ring-line">
          <p className="text-[13.5px] text-ink-soft">Accepting changes the item&apos;s label. You can adjust it first.</p>
          <ConditionPick value={cond ?? i.condition} onChange={setCond} />
          <textarea className={cx(inputCls, "min-h-16")} value={desc ?? i.description} onChange={(e) => setDesc(e.target.value)} aria-label="Description" />
          <textarea className={cx(inputCls, "min-h-14")} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Your minute (needed to send back or reject)" />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => move("accepted", "Accepted by the head")}><Check size={15} /> Accept</Button>
            <Button onClick={() => move("returned", "Sent back by the head")}><CornerUpLeft size={15} /> Send back</Button>
            <Button onClick={() => move("rejected", "Not accepted by the head")}><X size={15} /> Reject</Button>
            {!budget && <Link href={`/budgets?item=${i.itemId}&issue=${i.id}&kind=repair`}><Button><Banknote size={15} /> Raise a budget</Button></Link>}
          </div>
        </div>
      )}
      {i.byId === me.id && i.status === "returned" && (
        <div className="mt-5 space-y-2 rounded-2xl bg-glow-soft p-4">
          <p className="text-[13.5px]"><b>The head:</b> {i.history.at(-1)?.note}</p>
          <textarea className={cx(inputCls, "min-h-16 bg-surface")} value={desc ?? i.description} onChange={(e) => setDesc(e.target.value)} aria-label="Description" />
          <Button variant="primary" onClick={() => move("pending", "Sent again")}><Send size={15} /> Send again</Button>
        </div>
      )}
      {decides && i.status === "accepted" && <Button className="mt-4" onClick={() => { move("fixed", "Fixed"); if (item) put("equipment", { ...item, condition: "Good", history: [...item.history, { at: now(), byId: me.id, action: `${item.condition} → Good (fixed)` }] }); }}><Check size={15} /> It&apos;s fixed</Button>}
      <ol className="mt-6 space-y-2 border-l-2 border-line pl-4">{i.history.map((h, k) => <li key={k} className="text-[13.5px]"><b>{h.action}</b> <span className="text-muted">· {nm(state, h.byId)} · {ago(h.at)}</span>{h.note && <span className="block text-ink-soft">“{h.note}”</span>}</li>)}</ol>
    </Sheet>
  );
}

export function IssuesList({ onOpen }: { onOpen: (id: string) => void }) {
  const { state, access, me } = useStore();
  if (!access || !me) return null;
  const list = state.issues.filter((i) => i.byId === me.id || decidesIssue(state, access, i) || access.isPastoral || access.isAdmin || inGroup(state, i.groupId, me.id)).sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending") || b.at.localeCompare(a.at));
  if (!list.length) return <Empty title="No issues logged" body="When something breaks or goes missing, log it here." icon={<Wrench size={26} />} />;
  return <ul className="space-y-2">{list.map((i) => { const x = state.equipment.find((e) => e.id === i.itemId); return (
    <li key={i.id}><button type="button" onClick={() => onOpen(i.id)} className="card card-hover flex w-full flex-wrap items-center gap-3 p-3.5 text-left">
      <ConditionBadge c={i.condition} small /><span className="min-w-[10rem] flex-1"><b className="block truncate">{x?.name ?? "Item"}</b><span className="block truncate text-[13px] text-muted">{i.description}</span></span>
      <span className="text-[12.5px] text-muted">{nm(state, i.byId)} · {ago(i.at)}</span><Badge tone={ISSUE_STATUS[i.status].tone}>{ISSUE_STATUS[i.status].label}</Badge>
    </button></li>
  ); })}</ul>;
}

// =====================================================================================================
// Stock-taking
// =====================================================================================================
export function StockTakes({ onOpen }: { onOpen: (id: string) => void }) {
  const { state, access, me, put, newId } = useStore();
  if (!access || !me) return null;
  const groups = state.groups.filter((g) => g.kind === "department" && state.equipment.some((x) => (x.groupId === g.id || state.groups.find((u) => u.id === x.groupId)?.parentId === g.id) && x.status === "approved")
    && (isHeadOf(state, g.id, me.id) || access.isAdmin || access.isPastoral || inGroup(state, g.id, me.id)));
  const start = (groupId: string, handover = false) => {
    const t: StockTake = { id: newId("st"), groupId, byId: me.id, at: now(), assigneeIds: [], status: "open", entries: [], handover: handover || undefined };
    put("stockTakes", t, `started a stock-take for ${state.groups.find((g) => g.id === groupId)?.name}`);
    onOpen(t.id);
  };
  return (
    <div className="space-y-3">
      {(access.isAdmin || access.isPastoral) && (
        <Panel title="Every department">
          <ul className="divide-y divide-line">{groups.map((g) => { const st = stockStatus(state, g.id); return (
            <li key={g.id} className="flex flex-wrap items-center gap-2 py-2.5 text-[14px]">
              <span className="flex-1">{g.name}<span className="block text-[12.5px] text-muted">Every {stockEvery(state, g.id)} months · {st.last ? `last done ${shortDate((st.last.confirmedAt ?? st.last.at).slice(0, 10))}` : "never done"}</span></span>
              {st.overdue ? <Badge tone="alert">Overdue</Badge> : st.open ? <Badge tone="brand">In progress</Badge> : st.next ? <Badge>Next {shortDate(st.next)}</Badge> : null}
              {st.open && <Button className="py-1.5 text-[13px]" onClick={() => onOpen(st.open!.id)}>Open</Button>}
            </li>
          ); })}</ul>
        </Panel>
      )}
      {groups.filter((g) => isHeadOf(state, g.id, me.id) || access.isAdmin).map((g) => { const st = stockStatus(state, g.id); return (
        <div key={g.id} className="card flex flex-wrap items-center gap-3 p-4">
          <ClipboardCheck size={20} className="text-brand" />
          <span className="min-w-[12rem] flex-1"><b>{g.name}</b><span className="block text-[13px] text-muted">{st.open ? "A stock-take is in progress." : st.overdue ? `Overdue since ${shortDate(st.next!)}.` : st.next ? `Next due ${shortDate(st.next)}.` : ""}</span></span>
          {st.open ? <Button variant="primary" onClick={() => onOpen(st.open!.id)}>Continue</Button> : <><Button variant="primary" onClick={() => start(g.id)}>Do one now</Button><Button onClick={() => start(g.id, true)}>Handover stock-take</Button></>}
        </div>
      ); })}
      {state.stockTakes.filter((t) => t.assigneeIds.includes(me.id) && t.status === "open" && !isHeadOf(state, t.groupId, me.id)).map((t) => (
        <button key={t.id} type="button" onClick={() => onOpen(t.id)} className="card card-hover flex w-full items-center gap-3 p-4 text-left"><ClipboardCheck size={20} className="text-brand" /><span className="flex-1"><b>{state.groups.find((g) => g.id === t.groupId)?.name}</b><span className="block text-[13px] text-muted">You&apos;re on this stock-take</span></span><Badge tone="brand">Open</Badge></button>
      ))}
      {!groups.length && <Empty title="Nothing to check yet" body="Stock-takes start once a department lists its equipment." icon={<ClipboardCheck size={26} />} />}
    </div>
  );
}

/** The phone checklist: one item at a time; found, missing or moved; condition; quantity; note. The head reviews and confirms. */
export function StockTakeSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, access, me, put, putMany } = useStore();
  const t = state.stockTakes.find((x) => x.id === id);
  const [i, setI] = useState(0);
  const [extra, setExtra] = useState("");
  const [review, setReview] = useState(false);
  if (!t || !access || !me) return null;
  const head = isHeadOf(state, t.groupId, me.id) || access.isAdmin;
  const items = state.equipment.filter((x) => (x.groupId === t.groupId || state.groups.find((u) => u.id === x.groupId)?.parentId === t.groupId) && x.status === "approved").sort((a, b) => (a.location ?? "").localeCompare(b.location ?? "") || a.name.localeCompare(b.name));
  const x = items[i];
  const e = t.entries.find((y) => y.itemId === x?.id);
  const set = (patch: Partial<StockEntry>) => {
    if (!x) return;
    const cur: StockEntry = e ?? { itemId: x.id, found: "found", byId: me.id, at: now(), condition: x.condition as Condition, quantity: x.quantity };
    put("stockTakes", { ...t, entries: [...t.entries.filter((y) => y.itemId !== x.id), { ...cur, ...patch, byId: me.id, at: now() }] });
  };
  const sum = stockSummary(state, t);
  const members = state.people.filter((p) => state.groups.some((g) => (g.id === t.groupId || g.parentId === t.groupId) && g.memberIds.includes(p.id)));
  if (review || t.status === "submitted") return (
    <Sheet open onClose={onClose} wide title={`Stock-take: ${state.groups.find((g) => g.id === t.groupId)?.name}`}
      footer={head ? <Button variant="primary" className="w-full py-3" onClick={() => {
        putMany("equipment", applyStockTake(state, t, me.id), "confirmed a stock-take");
        put("stockTakes", { ...t, status: "confirmed", confirmedById: me.id, confirmedAt: now() });
        toast("Stock-take confirmed; the list is updated"); onClose();
      }}><Check size={16} /> Confirm the stock-take</Button> : <Button className="w-full py-3" onClick={() => setReview(false)}>Back to the checklist</Button>}>
      <div className="grid grid-cols-2 gap-2 text-center text-[13px] sm:grid-cols-4">
        <span className="rounded-xl bg-good-soft p-3">All fine<b className="block text-[18px]">{sum.fine}</b></span>
        <span className="rounded-xl bg-glow-soft p-3">Condition changed<b className="block text-[18px]">{sum.changed.length}</b></span>
        <span className="rounded-xl bg-alert-soft p-3">Missing<b className="block text-[18px]">{sum.missing.length}</b></span>
        <span className="rounded-xl bg-page p-3">Not checked<b className="block text-[18px]">{sum.total - sum.checked}</b></span>
      </div>
      {[...sum.changed, ...sum.missing, ...sum.moved, ...sum.short].length > 0 && <ul className="mt-4 divide-y divide-line">{[...new Set([...sum.changed, ...sum.missing, ...sum.moved, ...sum.short])].map((y) => { const it = items.find((z) => z.id === y.itemId); return <li key={y.itemId} className="flex flex-wrap items-center gap-2 py-2 text-[14px]"><span className="flex-1">{it?.name}</span>{y.found !== "found" && <Badge tone="alert">{y.found === "missing" ? "Missing" : `Moved: ${y.location}`}</Badge>}{y.condition && y.condition !== it?.condition && <><ConditionBadge c={it?.condition} small />→<ConditionBadge c={y.condition} small /></>}{y.quantity !== undefined && y.quantity < (it?.quantity ?? 1) && <Badge tone="glow">{y.quantity} of {it?.quantity}</Badge>}</li>; })}</ul>}
      {sum.extra.length > 0 && <p className="mt-3 text-[13.5px]">Found, not on the list: {sum.extra.map((y) => y.name).join(", ")} (add them from Equipment).</p>}
      {head && sum.changed.some((y) => y.condition === "Needs repair" || y.condition === "Not working") && <p className="mt-3 text-[13px] text-muted">Items needing repair can get a budget from their page once confirmed.</p>}
    </Sheet>
  );
  return (
    <Sheet open onClose={onClose} wide title={`Stock-take: ${state.groups.find((g) => g.id === t.groupId)?.name}`}
      footer={<div className="flex items-center gap-2"><span className="flex-1 text-[13.5px] text-muted">{sum.checked} of {sum.total} checked</span>
        <Button onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}>Back</Button>
        {i < items.length - 1 ? <Button variant="primary" onClick={() => { if (!e) set({}); setI(i + 1); }}>Next</Button> : <Button variant="primary" onClick={() => { if (!e) set({}); if (head) setReview(true); else { put("stockTakes", { ...t, status: "submitted" }); toast("Sent to the head"); onClose(); } }}>{head ? "Review" : "Finish"}</Button>}</div>}>
      <div className="mb-3 h-2 overflow-hidden rounded-full bg-page"><div className="h-2 bg-brand transition-all" style={{ width: `${(sum.checked / Math.max(1, sum.total)) * 100}%` }} /></div>
      {head && t.status === "open" && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5 text-[13px]"><span className="text-muted">Helpers:</span>{members.map((p) => { const on = t.assigneeIds.includes(p.id); return <button type="button" key={p.id} onClick={() => put("stockTakes", { ...t, assigneeIds: on ? t.assigneeIds.filter((y) => y !== p.id) : [...t.assigneeIds, p.id] })} className={cx("min-h-8 rounded-full px-3 ring-1", on ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{p.firstName}</button>; })}</div>
      )}
      {x ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3">{x.photo ? <img src={x.photo} alt="" className="size-20 rounded-2xl object-cover" /> : <span className="flex size-20 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Package size={28} /></span>}
            <span><b className="block text-[17px]">{x.name}{(x.quantity ?? 1) > 1 ? ` × ${x.quantity}` : ""}</b><span className="text-[13px] text-muted">{x.location ? `Should be: ${x.location}` : "No place recorded"}</span></span></div>
          <div className="flex flex-wrap gap-1.5">{(["found", "missing", "moved"] as const).map((k) => <button type="button" key={k} onClick={() => set({ found: k, condition: k === "missing" ? "Missing" : (e?.condition === "Missing" ? (x.condition as Condition) : e?.condition) })} className={cx("min-h-10 rounded-full px-4 text-[14px] ring-1", (e?.found ?? "") === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{k === "found" ? "✓ Found" : k === "missing" ? "Missing" : "Moved"}</button>)}</div>
          {e?.found === "moved" && <input className={inputCls} value={e.location ?? ""} onChange={(ev) => set({ location: ev.target.value })} placeholder="Where is it now?" />}
          {e?.found !== "missing" && <Field label="Condition"><ConditionPick value={e?.condition ?? x.condition} onChange={(c) => set({ condition: c })} /></Field>}
          {(x.quantity ?? 1) > 1 && e?.found !== "missing" && <Field label={`How many are there? (listed: ${x.quantity})`}><input type="number" min={0} className={cx(inputCls, "max-w-[8rem]")} value={e?.quantity ?? x.quantity} onChange={(ev) => set({ quantity: Number(ev.target.value) })} /></Field>}
          <input className={inputCls} value={e?.note ?? ""} onChange={(ev) => set({ note: ev.target.value || undefined })} placeholder="Note (optional)" />
        </div>
      ) : <p className="text-sm text-muted">No listed items.</p>}
      <div className="mt-5 flex gap-2"><input className={inputCls} value={extra} onChange={(ev) => setExtra(ev.target.value)} placeholder="Found something not on the list?" /><Button onClick={() => { if (!extra.trim()) return; put("stockTakes", { ...t, entries: [...t.entries, { name: extra.trim(), found: "found", byId: me.id, at: now() }] }); setExtra(""); toast("Noted"); }}>Add</Button></div>
    </Sheet>
  );
}

// =====================================================================================================
// Borrowing
// =====================================================================================================
export function LoanForm({ itemId, onClose }: { itemId?: string; onClose: () => void }) {
  const { state, access, me, put, newId } = useStore();
  const first = state.equipment.find((x) => x.id === itemId);
  const [kind, setKind] = useState<"internal" | "external">("internal");
  const [groupId, setGroupId] = useState(first?.groupId ?? "");
  const [picked, setPicked] = useState<Record<string, number>>(first ? { [first.id]: 1 } : {});
  const mine = state.groups.filter((g) => me && (inGroup(state, g.id, me.id) || isHeadOf(state, g.id, me.id)));
  const [toGroupId, setTo] = useState(mine[0]?.id ?? "");
  const [f, setF] = useState({ purpose: "", where: "", from: today(), to: today(), name: "", phone: "", address: "", organisation: "", guarantorId: "", deposit: "" });
  if (!access || !me) return null;
  const items = state.equipment.filter((x) => x.groupId === groupId && x.status === "approved" && !unusable(x.condition));
  const chosen = Object.entries(picked).filter(([, q]) => q > 0);
  const clash = clashes(state, chosen.map(([id]) => id), f.from, f.to);
  const member = state.people.find((p) => p.phone && f.phone && p.phone.replace(/\D/g, "").slice(-10) === f.phone.replace(/\D/g, "").slice(-10));
  const rec = kind === "external" && f.phone.length >= 10 ? borrowerRecord(state, { phone: f.phone }) : kind === "internal" && toGroupId ? borrowerRecord(state, { groupId: toGroupId }) : null;
  const save = () => {
    if (!chosen.length) return toast("Choose what to borrow");
    if (!f.purpose.trim()) return toast("Say what it's for");
    if (f.to < f.from) return toast("The return date is before the start");
    if (clash.length) return toast("Those dates are already booked");
    if (kind === "internal" && !toGroupId) return toast("Choose your department");
    if (kind === "external" && (!f.name.trim() || f.phone.replace(/\D/g, "").length < 10)) return toast("Enter the borrower's name and phone");
    if (kind === "external" && !member && !f.guarantorId) return toast("Not a church member? Choose a member who stands as guarantor");
    const headOwn = kind === "internal" ? isHeadOf(state, toGroupId, me.id) : isHeadOf(state, groupId, me.id);
    const l: EquipmentLoan = {
      id: newId("ln"), kind, groupId, toGroupId: kind === "internal" ? toGroupId : undefined, byId: me.id, at: now(),
      items: chosen.map(([id, q]) => ({ itemId: id, name: state.equipment.find((x) => x.id === id)!.name, quantity: q })),
      purpose: f.purpose.trim(), where: f.where.trim() || undefined, from: f.from, to: f.to, responsibleId: me.id,
      borrower: kind === "external" ? { name: f.name.trim(), phone: f.phone.trim(), address: f.address.trim() || undefined, organisation: f.organisation.trim() || undefined, guarantorId: member ? undefined : f.guarantorId || undefined } : undefined,
      deposit: kind === "external" && Number(f.deposit) > 0 ? Number(f.deposit) : undefined,
      status: kind === "internal" ? (headOwn ? "requested" : "asked") : headOwn ? "endorsed" : "asked",
      history: [{ at: now(), byId: me.id, action: "Asked to borrow" }],
    };
    put("loans", l, `asked to borrow ${l.items.map((x) => x.name).join(", ")}`);
    toast(l.status === "asked" ? (kind === "internal" ? "Sent to your head" : "Sent to the head of the department that owns it") : kind === "internal" ? "Sent to the lending head" : "Sent to the admin");
    onClose();
  };
  return (
    <Sheet open onClose={onClose} wide title="Borrow equipment" footer={<Button variant="primary" className="w-full py-3" onClick={save}><Send size={16} /> Send request</Button>}>
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2">{([["internal", "Inside the church", "Department to department, stays on church premises. The admin is informed."], ["external", "External", "Leaves the church, or goes to a person. The admin must approve."]] as const).map(([k, t, h]) => (
          <button type="button" key={k} onClick={() => setKind(k)} className={cx("rounded-2xl p-3.5 text-left ring-1", kind === k ? "bg-brand-soft ring-brand" : "bg-page ring-line")}><b className="block">{t}</b><span className="text-[12.5px] text-ink-soft">{h}</span></button>
        ))}</div>
        <Field label="From which department?"><select className={inputCls} value={groupId} onChange={(e) => { setGroupId(e.target.value); setPicked({}); }}><option value="">Choose</option>{state.groups.filter((g) => state.equipment.some((x) => x.groupId === g.id && x.status === "approved")).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
        {groupId && <ul className="max-h-60 space-y-1.5 overflow-y-auto">{items.map((x) => { const q = picked[x.id] ?? 0; const av = availability(state, x, f.from); return (
          <li key={x.id} className={cx("flex items-center gap-2 rounded-xl px-3 py-2 ring-1", q ? "bg-brand-soft ring-brand" : "bg-page ring-line")}>
            <span className="flex-1 text-[14px]">{x.name}<span className="ml-2"><ConditionBadge c={x.condition} small /></span>{av !== "available" && <span className="block text-[12px] text-muted">{av === "on_loan" ? "On loan" : "Booked on some dates"}</span>}</span>
            <input type="number" min={0} max={x.quantity ?? 1} className={cx(inputCls, "w-20 bg-surface py-1.5")} value={q || ""} onChange={(e) => setPicked({ ...picked, [x.id]: Math.min(Number(e.target.value), x.quantity ?? 1) })} placeholder="0" aria-label={`How many ${x.name}`} />
          </li>
        ); })}</ul>}
        {kind === "internal" && mine.length > 0 && <Field label="For your department"><select className={inputCls} value={toGroupId} onChange={(e) => setTo(e.target.value)}>{mine.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>}
        <div className="grid grid-cols-2 gap-3"><Field label="From"><input type="date" className={inputCls} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field><Field label="Back by"><input type="date" className={inputCls} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field></div>
        {clash.length > 0 && <p className="text-[13px] text-alert">Already booked {clash.map((c) => `${shortDate(c.from)} – ${shortDate(c.to)}`).join(", ")}. Choose other dates.</p>}
        <Field label="What for"><input className={inputCls} value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} placeholder="Youth service in the annex hall" /></Field>
        <Field label="Where will it be used?"><input className={inputCls} value={f.where} onChange={(e) => setF({ ...f, where: e.target.value })} placeholder={kind === "internal" ? "Annex hall" : "Address or venue"} /></Field>
        {kind === "external" && (
          <div className="space-y-3 rounded-2xl bg-page p-3 ring-1 ring-line">
            <p className="text-[14px] font-medium">The borrower</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <input className={cx(inputCls, "bg-surface")} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Full name" />
              <input className={cx(inputCls, "bg-surface")} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Phone" inputMode="tel" />
              <input className={cx(inputCls, "bg-surface")} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="Address" />
              <input className={cx(inputCls, "bg-surface")} value={f.organisation} onChange={(e) => setF({ ...f, organisation: e.target.value })} placeholder="Organisation (if any)" />
            </div>
            {member ? <p className="text-[13px] text-good">{fullName(member)} is a member of the church.</p> : f.phone.length >= 10 && (
              <Field label="Not a member: a member stands as guarantor"><select className={cx(inputCls, "bg-surface")} value={f.guarantorId} onChange={(e) => setF({ ...f, guarantorId: e.target.value })}><option value="">Choose a member</option>{state.people.filter((p) => !p.isChild && !p.outsider && p.stage !== "first_timer").map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}</select></Field>
            )}
            <Field label="Refundable deposit or fee (optional, ₦)"><input className={cx(inputCls, "bg-surface")} type="number" value={f.deposit} onChange={(e) => setF({ ...f, deposit: e.target.value })} /></Field>
          </div>
        )}
        {rec && rec.loans > 0 && <p className="text-[13px] text-muted">Their record: {rec.loans} loan{rec.loans > 1 ? "s" : ""}, {rec.late} late, {rec.damaged} came back damaged.</p>}
      </div>
    </Sheet>
  );
}

function GateQR({ token }: { token: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => { QRCode.toString(`traqi-gate:${token}`, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then(setSvg).catch(() => setSvg("")); }, [token]);
  return <div className="mx-auto w-44" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function LoanDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, access, me, put, putMany, newId } = useStore();
  const [note, setNote] = useState("");
  const [handing, setHanding] = useState<null | "out" | "back">(null);
  const [cond, setCond] = useState<Condition>("Good");
  const [sig, setSig] = useState<string>();
  const [signing, setSigning] = useState(false);
  const l = state.loans.find((x) => x.id === id);
  if (!l || !access || !me) return null;
  const acts = loanActions(state, access, l);
  const move = (patch: Partial<EquipmentLoan>, action: string) => {
    if (patch.status === "declined" && !note.trim()) return toast("Add a minute saying why");
    put("loans", { ...l, ...patch, history: [...l.history, { at: now(), byId: me.id, action, note: note.trim() || undefined }] }, `${action.toLowerCase()}: ${l.items.map((x) => x.name).join(", ")}`);
    setNote(""); toast(action);
  };
  const LABEL: Record<LoanAction, string> = { endorseOwn: "Approve (send to the lending head)", approveLender: "Approve the loan", endorseOwner: "Endorse (send to the admin)", approveAdmin: "Approve", leadOk: "Lead Pastor: yes", decline: "Decline", handOver: "Hand over", takeBack: "Take it back", cancel: "Cancel my request", idSeen: "I saw an ID" };
  const run = (k: LoanAction) => {
    if (k === "endorseOwn") return move({ status: "requested" }, "Approved by their head");
    if (k === "approveLender") return move({ status: "approved" }, "Approved by the lending head (admin informed)");
    if (k === "endorseOwner") return move({ status: "endorsed" }, "Endorsed by the head of the department");
    if (k === "approveAdmin") return move({ status: "approved", gateToken: l.gateToken ?? `${crypto.randomUUID()}`.replace(/-/g, "") }, "Approved by the admin");
    if (k === "leadOk") return move({ leadOk: { byId: me.id, at: now() } }, "The Lead Pastor said yes");
    if (k === "decline") return move({ status: "declined" }, "Declined");
    if (k === "cancel") return move({ status: "cancelled" }, "Cancelled");
    if (k === "idSeen") return move({ borrower: { ...l.borrower!, idSeen: { byId: me.id, at: now() } } }, "Saw a form of ID");
    if (k === "handOver") { setCond("Good"); setHanding("out"); }
    if (k === "takeBack") { setCond((l.handover?.condition as Condition) ?? "Good"); setHanding("back"); }
  };
  const finish = () => {
    if (handing === "out") {
      if (l.kind === "external" && !sig) return toast("The borrower signs first");
      move({ status: "out", handover: { at: now(), byId: me.id, condition: cond, signature: sig } }, "Handed over");
    } else {
      const worse = ["Needs repair", "Not working", "Missing"].includes(cond) && cond !== l.handover?.condition;
      let issueId: string | undefined;
      if (worse) {
        const first = state.equipment.find((x) => x.id === l.items[0]?.itemId);
        if (first) { issueId = newId("is"); put("issues", { id: issueId, itemId: first.id, groupId: first.groupId, byId: me.id, at: now(), condition: cond, description: `Came back ${cond.toLowerCase()} from a loan to ${l.kind === "external" ? l.borrower?.name : state.groups.find((g) => g.id === l.toGroupId)?.name}. ${note}`.trim(), status: "accepted", history: [{ at: now(), byId: me.id, action: "Logged on return" }] });
          if (isHeadOf(state, first.groupId, me.id)) putMany("equipment", [{ ...first, condition: cond, history: [...first.history, { at: now(), byId: me.id, action: `${first.condition} → ${cond} (back from a loan)` }] }]); }
      }
      move({ status: "returned", back: { at: now(), byId: me.id, condition: cond, note: note.trim() || undefined, issueId } }, worse ? "Taken back, with an issue logged" : "Taken back");
    }
    setHanding(null); setSig(undefined);
  };
  const late = l.status === "out" && l.to < today();
  return (
    <Sheet open onClose={onClose} wide title={l.kind === "external" ? `Loan to ${l.borrower?.name}` : `Loan to ${state.groups.find((g) => g.id === l.toGroupId)?.name}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2"><Badge tone={LOAN_STATUS[l.status].tone}>{LOAN_STATUS[l.status].label}</Badge>{late && <Badge tone="alert">Overdue</Badge>}<Badge>{l.kind === "external" ? "External" : "Inside the church"}</Badge><span className="text-[13px] text-muted">{nm(state, l.byId)} · {ago(l.at)}</span></div>
      <ul className="mb-3 space-y-1 text-[14.5px]">{l.items.map((i) => <li key={i.itemId}><b>{i.name}</b>{i.quantity > 1 ? ` × ${i.quantity}` : ""}</li>)}</ul>
      <p className="text-[14px]"><b>When:</b> {shortDate(l.from)} – {shortDate(l.to)} · <b>From:</b> {state.groups.find((g) => g.id === l.groupId)?.name}</p>
      <p className="text-[14px]"><b>For:</b> {l.purpose}{l.where ? ` · ${l.where}` : ""}</p>
      {l.borrower && <p className="mt-2 rounded-xl bg-page px-3 py-2 text-[13.5px]">{l.borrower.name} · {l.borrower.phone}{l.borrower.organisation ? ` · ${l.borrower.organisation}` : ""}{l.borrower.address ? ` · ${l.borrower.address}` : ""}{l.borrower.guarantorId ? ` · Guarantor: ${nm(state, l.borrower.guarantorId)}` : ""}{l.deposit ? ` · Deposit ${money(l.deposit)}` : ""}{l.borrower.idSeen ? ` · ID seen by ${nm(state, l.borrower.idSeen.byId)}` : ""}</p>}
      {l.kind === "external" && loanValue(state, l) > 0 && <p className="mt-1 text-[12.5px] text-muted">Listed value {money(loanValue(state, l))}{state.church.profile?.equipment?.leadAbove && loanValue(state, l) > state.church.profile.equipment.leadAbove ? " · above the limit: the Lead Pastor approves too" : ""}</p>}
      {l.kind === "external" && l.gateToken && ["approved", "out"].includes(l.status) && <div className="mt-4 rounded-2xl bg-page p-4 text-center ring-1 ring-line"><p className="mb-2 text-[13.5px] font-semibold">Gate pass</p><GateQR token={l.gateToken} /><p className="mt-2 text-[12.5px] text-muted">Security scans this at the gate. Code: <b className="font-mono">{l.gateToken.slice(0, 8)}</b></p></div>}
      {!!l.scans?.length && <p className="mt-2 text-[12.5px] text-muted">Gate: {l.scans.map((s) => `${s.dir === "out" ? "left" : "came back"} ${ago(s.at)} (${nm(state, s.byId)})`).join(" · ")}</p>}
      {l.handover && <p className="mt-2 flex items-center gap-2 text-[13px]">Handed over {ago(l.handover.at)} <ConditionBadge c={l.handover.condition} small />{l.handover.signature && <img src={l.handover.signature} alt="Signature" className="h-8" />}</p>}
      {l.back && <p className="mt-1 flex items-center gap-2 text-[13px]">Back {ago(l.back.at)} <ConditionBadge c={l.back.condition} small /></p>}
      {acts.length > 0 && !handing && (
        <div className="mt-5 space-y-2 rounded-2xl bg-page p-4 ring-1 ring-line">
          <textarea className={cx(inputCls, "min-h-14")} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Your minute (needed to decline)" />
          <div className="flex flex-wrap gap-2">{acts.map((k) => <Button key={k} variant={["approveLender", "approveAdmin", "endorseOwn", "endorseOwner", "handOver", "takeBack"].includes(k) ? "primary" : "secondary"} onClick={() => run(k)}>{k === "idSeen" ? <IdCard size={15} /> : k === "decline" || k === "cancel" ? <X size={15} /> : <Check size={15} />} {LABEL[k]}</Button>)}</div>
        </div>
      )}
      {handing && (
        <div className="mt-5 space-y-3 rounded-2xl bg-brand-soft p-4">
          <p className="text-[14px] font-semibold">{handing === "out" ? "Condition going out" : "Condition coming back"}</p>
          <ConditionPick value={cond} onChange={setCond} />
          {handing === "back" && <textarea className={cx(inputCls, "min-h-14 bg-surface")} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything to note" />}
          {handing === "out" && l.kind === "external" && (sig ? <div className="flex items-center gap-2"><img src={sig} alt="Signature" className="h-14 rounded bg-white" /><Button onClick={() => setSig(undefined)}>Sign again</Button></div> : signing ? <DrawPad onDone={(d) => { setSig(d); setSigning(false); }} onCancel={() => setSigning(false)} /> : <Button onClick={() => setSigning(true)}><PenLine size={15} /> Borrower signs</Button>)}
          <div className="flex gap-2"><Button onClick={() => setHanding(null)}>Cancel</Button><Button variant="primary" onClick={finish}><Check size={15} /> {handing === "out" ? "Handed over" : "Taken back"}</Button></div>
        </div>
      )}
      <ol className="mt-6 space-y-2 border-l-2 border-line pl-4">{l.history.map((h, k) => <li key={k} className="text-[13.5px]"><b>{h.action}</b> <span className="text-muted">· {nm(state, h.byId)} · {ago(h.at)}</span>{h.note && <span className="block text-ink-soft">“{h.note}”</span>}</li>)}</ol>
    </Sheet>
  );
}

export function LoansList({ onOpen, onNew }: { onOpen: (id: string) => void; onNew: () => void }) {
  const { state, access, me } = useStore();
  if (!access || !me) return null;
  const list = state.loans.filter((l) => l.byId === me.id || access.isAdmin || access.isPastoral || isHeadOf(state, l.groupId, me.id) || (l.toGroupId && isHeadOf(state, l.toGroupId, me.id)) || inGroup(state, l.groupId, me.id))
    .sort((a, b) => Number(loanActions(state, access, b).length > 0) - Number(loanActions(state, access, a).length > 0) || b.at.localeCompare(a.at));
  const out = list.filter((l) => l.status === "out");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><p className="flex-1 text-[13.5px] text-muted">{out.length} out now{out.filter((l) => l.to < today()).length ? ` · ${out.filter((l) => l.to < today()).length} overdue` : ""}</p><Button variant="primary" onClick={onNew}><ArrowLeftRight size={15} /> Borrow equipment</Button></div>
      {!list.length ? <Empty title="No loans" body="Borrow from another department, or lend outside the church with the admin's approval." icon={<ArrowLeftRight size={26} />} /> : (
        <ul className="space-y-2">{list.map((l) => (
          <li key={l.id}><button type="button" onClick={() => onOpen(l.id)} className="card card-hover flex w-full flex-wrap items-center gap-3 p-3.5 text-left">
            <span className="min-w-[10rem] flex-1"><b className="block truncate">{l.items.map((i) => i.name).join(", ")}</b><span className="text-[13px] text-muted">{l.kind === "external" ? `External: ${l.borrower?.name}` : `To ${state.groups.find((g) => g.id === l.toGroupId)?.name}`} · {shortDate(l.from)} – {shortDate(l.to)}</span></span>
            {loanActions(state, access, l).some((k) => k !== "cancel") && <span className="size-2.5 rounded-full bg-alert" aria-label="Waiting for you" />}
            {l.status === "out" && l.to < today() && <Badge tone="alert">Overdue</Badge>}
            <Badge tone={LOAN_STATUS[l.status].tone}>{LOAN_STATUS[l.status].label}</Badge>
          </button></li>
        ))}</ul>
      )}
    </div>
  );
}
