"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Banknote, Camera, Check, ChevronDown, ChevronRight, Copy, Package, Pencil, Plus, Rows3, Search, Trash2, Wrench, X } from "lucide-react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { uploadImage } from "@/lib/upload";
import { AVAILABILITY, CONDITIONS, CONDITION_STYLE, EQUIPMENT_STATUS, FIELD_LABEL, ISSUE_STATUS, LOAN_STATUS, act, addsTo, availability, bookings, changes, equipmentSheet, fieldsOf, hasDetails, isCondition, itemActions, needsAttention,
  placeholders, repairHistory, seesEquipment, splitItems, startStatus, suggestItems, underWarranty, waitsOn, type ItemAction } from "@/lib/equipment";
import { hasHead, isHeadOf } from "@/lib/heads";
import { ago, fullName, money, shortDate } from "@/lib/format";
import { canDownloadAll, canDownloadGroup } from "@/lib/exports";
import type { Condition, Equipment, EquipmentFields } from "@/lib/types";
import { DownloadButton } from "./download";
import { Avatar, Badge, Button, Empty, Field, Sheet, Tabs, cx, inputCls, toast } from "./ui";

type Filter = "listed" | "attention" | "waiting" | "retired";

/** Round 13: the condition label, shown everywhere an item appears. Colour and icon, so it reads without colour too. */
export function ConditionBadge({ c, small }: { c?: string; small?: boolean }) {
  if (!isCondition(c)) return null;
  const st = CONDITION_STYLE[c];
  return <span title={st.hint} className={cx("inline-flex shrink-0 items-center gap-1 rounded-full font-medium", small ? "px-2 py-0.5 text-[11.5px]" : "px-2.5 py-1 text-[12.5px]")} style={{ background: st.bg, color: st.fg }}>{st.icon} {c}</span>;
}
/** Condition chips to choose from. */
export function ConditionPick({ value, onChange }: { value?: string; onChange: (c: Condition) => void }) {
  return <div className="flex flex-wrap gap-1.5">{CONDITIONS.map((c) => { const st = CONDITION_STYLE[c]; const on = value === c; return (
    <button type="button" key={c} onClick={() => onChange(c)} title={st.hint} className={cx("min-h-9 rounded-full px-3 text-[13px] font-medium ring-2 transition", on ? "ring-ink" : "ring-transparent opacity-80 hover:opacity-100")} style={{ background: st.bg, color: st.fg }}>{st.icon} {c}</button>
  ); })}</div>;
}

/** A department's equipment (with its units'), or everything this person can see. */
export function EquipmentList({ groupId, openId, attentionFirst, addNow, onAdded }: { groupId?: string; openId?: string | null; attentionFirst?: boolean; addNow?: boolean; onAdded?: () => void }) {
  const { state, access, me } = useStore();
  const [filter, setFilter] = useState<Filter>(attentionFirst ? "attention" : "listed");
  const [several, setSeveral] = useState(false);
  const [copyOf, setCopyOf] = useState<Equipment | null>(null);
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [open, setOpen] = useState<string | null>(openId ?? null);
  const [adding, setAdding] = useState(!!addNow);
  const all = useMemo(() => {
    if (!access) return [];
    const ids = groupId ? new Set([groupId, ...state.groups.filter((g) => g.parentId === groupId).map((g) => g.id)]) : null;
    return state.equipment.filter((x) => (!ids || ids.has(x.groupId)) && seesEquipment(state, access, x)).sort((a, b) => a.name.localeCompare(b.name));
  }, [state, access, groupId]);
  if (!access || !me) return null;
  const can = addsTo(state, access).filter((g) => !groupId || g.id === groupId || g.parentId === groupId);
  const waiting = all.filter((x) => x.status === "pending" || x.status === "returned" || x.status === "rejected" || x.pending);
  const attention = all.filter((x) => x.status === "approved" && needsAttention(x.condition));
  const base = filter === "listed" ? all.filter((x) => x.status === "approved") : filter === "attention" ? attention : filter === "waiting" ? waiting : all.filter((x) => x.status === "retired");
  const list = base.filter((x) => (!dept || x.groupId === dept || state.groups.find((g) => g.id === x.groupId)?.parentId === dept)
    && (!q || `${x.name} ${x.note ?? ""} ${x.model ?? ""} ${x.serial ?? ""} ${x.location ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const depts = [...new Set(all.map((x) => x.groupId))].map((id) => state.groups.find((g) => g.id === id)).filter((g): g is NonNullable<typeof g> => !!g);
  const download = groupId ? canDownloadGroup(state, access, groupId) : canDownloadAll(access);
  const item = state.equipment.find((x) => x.id === open);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={filter} onChange={setFilter} items={[{ key: "listed", label: "Listed", count: all.filter((x) => x.status === "approved").length }, ...(attention.length ? [{ key: "attention" as Filter, label: "Needs attention", count: attention.length }] : []), { key: "waiting", label: "Waiting", count: waiting.length || undefined }, { key: "retired", label: "Retired" }]} />
        <span className="ml-auto flex gap-2">{download && all.length > 0 && <DownloadButton what={groupId ? `${state.groups.find((g) => g.id === groupId)?.name ?? ""} equipment` : "equipment"} sheets={() => [equipmentSheet(state, all)]} />}
          {can.length > 0 && <Button onClick={() => setSeveral(true)}><Rows3 size={15} /> Add several</Button>}
          {can.length > 0 && <Button variant="primary" onClick={() => setAdding(true)}><Plus size={15} /> Add an item</Button>}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[14rem] flex-1"><Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" /><input className={cx(inputCls, "pl-10")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, model, serial number or place" /></div>
        {!groupId && depts.length > 1 && <select aria-label="Department" className={cx(inputCls, "w-auto")} value={dept} onChange={(e) => setDept(e.target.value)}><option value="">Every department</option>{depts.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>}
      </div>
      {list.length === 0 ? (
        <Empty title={filter === "waiting" ? "Nothing waiting" : filter === "retired" ? "Nothing retired" : q ? "Nothing matches" : "No equipment listed yet"} body={filter === "listed" && !q ? "Add what the department owns, so budgets can refer to it." : "Try another search."} icon={<Package size={26} />} />
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2">{list.map((x) => (
          <li key={x.id}><button type="button" onClick={() => setOpen(x.id)} className="card card-hover flex w-full items-center gap-3 p-3.5 text-left">
            {x.photo ? <img src={x.photo} alt="" className="size-14 shrink-0 rounded-2xl object-cover" /> : <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Package size={22} /></span>}
            <span className="min-w-0 flex-1"><b className="block truncate font-medium">{x.name}{(x.quantity ?? 1) > 1 ? ` × ${x.quantity}` : ""}</b>
              <span className="block truncate text-[13px] text-muted">{[state.groups.find((g) => g.id === x.groupId)?.name, x.location, x.rented && `rented until ${shortDate(x.rented.to)}`].filter(Boolean).join(" · ")}</span>
              <span className="mt-1 flex flex-wrap items-center gap-1.5"><ConditionBadge c={x.condition} small />{x.status === "approved" && (() => { const av = availability(state, x); return av === "available" ? null : <span className="inline-flex items-center gap-1 text-[11.5px] text-muted"><span className={cx("size-2 rounded-full", AVAILABILITY[av].dot)} />{AVAILABILITY[av].label}</span>; })()}</span></span>
            {x.pending ? <Badge tone="glow">Change waiting</Badge> : x.status !== "approved" ? <Badge tone={EQUIPMENT_STATUS[x.status].tone}>{EQUIPMENT_STATUS[x.status].label}</Badge> : null}
            {waitsOn(state, access, x) && <span className="size-2.5 shrink-0 rounded-full bg-alert" aria-label="Waiting for you" />}
            <ChevronRight size={16} className="shrink-0 text-muted" />
          </button></li>
        ))}</ul>
      )}
      {adding && <ItemForm groups={can.map((g) => g.id)} onClose={() => { setAdding(false); onAdded?.(); }} />}
      {copyOf && <ItemForm groups={[copyOf.groupId]} copy={copyOf} onClose={() => setCopyOf(null)} />}
      {several && <SeveralForm groups={can.map((g) => g.id)} onClose={() => setSeveral(false)} />}
      {item && <ItemDetail x={item} onClose={() => setOpen(null)} onCopy={() => { setOpen(null); setCopyOf(item); }} />}
    </div>
  );
}

const ACTION_LABEL: Partial<Record<ItemAction, string>> = { approve: "Approve", return: "Send back", reject: "Reject", confirm: "Confirm the change", refuse: "Keep it as it was", retire: "Retire", restore: "List it again", withdraw: "Withdraw my change", delegate: "Pass to someone" };

function ItemDetail({ x, onClose, onCopy }: { x: Equipment; onClose: () => void; onCopy?: () => void }) {
  const { state, access, me, put } = useStore();
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<"edit" | "suggest" | "resend" | null>(null);
  const [passing, setPassing] = useState(false);
  if (!access || !me) return null;
  const acts = itemActions(state, access, x);
  const g = state.groups.find((y) => y.id === x.groupId);
  const name = (id?: string) => { const p = state.people.find((y) => y.id === id); return p ? fullName(p) : "Someone"; };
  const go = (k: ItemAction, o: Parameters<typeof act>[4] = {}) => {
    try { put("equipment", act(state, access, x, k, { text: note.trim() || undefined, ...o }), state.church.id ? undefined : `${ACTION_LABEL[k]?.toLowerCase() ?? k}: ${x.name}`); setNote(""); toast("Done"); if (k === "retire" || k === "approve" || k === "confirm") onClose(); }
    catch (e) { toast(e instanceof Error ? e.message : "That didn't work."); }
  };
  const rows: [string, string | undefined][] = [["Model number", x.model], ["Serial number", x.serial], ["Size", x.size], ["Quantity", x.quantity ? String(x.quantity) : undefined], ["Where it is kept", x.location],
    ["Cost", x.cost ? money(x.cost, state.church.currency) : undefined], ["Warranty until", x.warranty ? shortDate(x.warranty) : undefined], ...(x.rows ?? []).map((r) => [r.label, r.value] as [string, string])];
  const shown = acts.filter((k) => ACTION_LABEL[k] && k !== "delegate");
  return (
    <Sheet open onClose={onClose} wide title={x.name}>
      <div className="mb-4 flex flex-wrap items-center gap-2"><ConditionBadge c={x.condition} /><Badge tone={EQUIPMENT_STATUS[x.status].tone}>{x.status === "pending" && !hasHead(state, x.groupId) ? "Waiting for the admin" : EQUIPMENT_STATUS[x.status].label}</Badge><span className="text-[13px] text-muted">{g?.name} · added by {name(x.byId)} · {shortDate(x.at.slice(0, 10))}</span></div>
      {x.photo && <img src={x.photo} alt={x.name} className="mb-4 max-h-72 w-full rounded-2xl object-cover" />}
      {x.note && <p className="mb-4 whitespace-pre-line text-[14.5px] text-ink-soft">{x.note}</p>}
      {rows.some(([, v]) => v) && <dl className="grid gap-px overflow-hidden rounded-2xl bg-line ring-1 ring-line sm:grid-cols-2">{rows.filter(([, v]) => v).map(([k, v], i) => <div key={i} className="bg-surface p-3"><dt className="text-[12px] text-muted">{k}</dt><dd className="text-[14.5px] font-medium">{v}</dd></div>)}</dl>}
      {x.status === "approved" && <ItemExtras x={x} />}
      {x.pending && (
        <div className="mt-4 rounded-2xl bg-glow-soft p-4">
          <p className="text-[14px] font-semibold text-glow-ink">{name(x.pending.byId)} suggested a change {ago(x.pending.at)}. The old version stays until the head confirms.</p>
          <ul className="mt-2 space-y-1 text-[14px]">{changes(x).map((c) => <li key={c.k}><span className="text-muted">{FIELD_LABEL[c.k]}:</span> {c.k === "photo" ? "a new photo" : <><s className="text-muted">{c.from || "empty"}</s> → <b>{c.to || "empty"}</b></>}</li>)}</ul>
        </div>
      )}
      {(shown.length > 0 || acts.includes("delegate")) && (
        <div className="mt-5 space-y-2 rounded-2xl bg-page p-4 ring-1 ring-line">
          <textarea className={cx(inputCls, "min-h-16")} value={note} onChange={(e) => setNote(e.target.value)} placeholder="A note (needed when sending back)" />
          <div className="flex flex-wrap gap-2">{shown.map((k) => <Button key={k} variant={k === "approve" || k === "confirm" ? "primary" : "secondary"} onClick={() => go(k)}>{k === "approve" || k === "confirm" ? <Check size={15} /> : null} {ACTION_LABEL[k]}</Button>)}
            {acts.includes("delegate") && <Button onClick={() => setPassing(true)}>Pass to someone</Button>}</div>
          {acts.includes("delegate") && <p className="text-[13px] text-ink-soft">{g?.name} has no head, so this came to you. Decide it, or pass it to the right person{x.delegatedToId ? ` (now with ${name(x.delegatedToId)})` : ""}.</p>}
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {acts.includes("edit") && <Button onClick={() => setEditing("edit")}><Pencil size={15} /> Edit</Button>}
        {acts.includes("suggest") && <Button onClick={() => setEditing("suggest")}><Pencil size={15} /> {x.pending ? "Change my suggestion" : "Suggest a change"}</Button>}
        {acts.includes("resend") && <Button variant="primary" onClick={() => setEditing("resend")}><Pencil size={15} /> {x.status === "returned" ? "Fix and send again" : "Edit"}</Button>}
        {x.status === "approved" && <Link href={`/equipment?log=${x.id}`}><Button><Wrench size={15} /> Log an issue</Button></Link>}
        {x.status === "approved" && <Link href={`/budgets?item=${x.id}&kind=repair`}><Button><Banknote size={15} /> Raise a budget for it</Button></Link>}
        {x.status === "approved" && <Link href={`/equipment?borrow=${x.id}`}><Button><ArrowLeftRight size={15} /> Borrow</Button></Link>}
        {onCopy && x.status === "approved" && isHeadOf(state, x.groupId, me.id) && <Button onClick={onCopy}><Copy size={15} /> Add another like this</Button>}
      </div>
      <div className="mt-6"><p className="mb-2 text-sm font-semibold">What happened</p><ol className="space-y-2 border-l-2 border-line pl-4">{x.history.map((h, i) => <li key={i} className="text-[13.5px]"><b>{h.action}</b> <span className="text-muted">· {name(h.byId)} · {ago(h.at)}</span>{h.note && <span className="block text-ink-soft">“{h.note}”</span>}</li>)}</ol></div>
      {editing && <ItemForm x={x} mode={editing} groups={[x.groupId]} onClose={() => setEditing(null)} onSave={(fields) => { go(editing, { fields }); setEditing(null); }} />}
      {passing && <PickPerson title="Who should decide it?" exclude={[x.byId]} onClose={() => setPassing(false)} onPick={(p) => { go("delegate", { toId: p.id }); setPassing(false); }} />}
    </Sheet>
  );
}

/** Name, a brief note, then "Add more details". The examples follow the department. */
function ItemForm({ groups, x, copy, mode, onClose, onSave }: { groups: string[]; x?: Equipment; copy?: Equipment; mode?: "edit" | "suggest" | "resend"; onClose: () => void; onSave?: (f: EquipmentFields) => void }) {
  const { state, access, me, put, putMany, newId } = useStore();
  const lastPlace = (() => { try { return localStorage.getItem("traqi-last-location") ?? undefined; } catch { return undefined; } })();
  const from: EquipmentFields = x ? (mode === "suggest" && x.pending ? x.pending.next : fieldsOf(x)) : copy ? { ...fieldsOf(copy), serial: undefined, condition: undefined, quantity: 1, photo: undefined } : { name: "", quantity: 1, location: lastPlace };
  const [track, setTrack] = useState<"set" | "each">("set");
  const [hint, setHint] = useState(false);
  const [groupId, setGroup] = useState(x?.groupId ?? groups[0] ?? "");
  const [f, setF] = useState<EquipmentFields>(from);
  const [more, setMore] = useState(hasDetails(from));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  if (!access || !me) return null;
  const g = state.groups.find((y) => y.id === groupId);
  const ph = placeholders(g, state.groups.find((y) => y.id === g?.parentId));
  const up = (p: Partial<EquipmentFields>) => { setF({ ...f, ...p }); setErr(""); };
  const atOnce = startStatus(state, access, groupId) === "approved";
  const headed = hasHead(state, groupId);
  const save = () => {
    if (f.name.trim().length < 2) return setErr("Give the item a name.");
    if (!g) return setErr("Choose the department.");
    if (!x && !isCondition(f.condition)) return setErr("Choose its condition.");
    if (!x && !(f.quantity && f.quantity >= 1)) return setErr("Enter how many.");
    const t = (v?: string) => v?.trim() || undefined;
    const fields: EquipmentFields = JSON.parse(JSON.stringify({ name: f.name.trim(), note: t(f.note), model: t(f.model), serial: t(f.serial), size: t(f.size), condition: f.condition || undefined, quantity: f.quantity && f.quantity > 0 ? f.quantity : undefined, location: t(f.location),
      cost: f.cost && f.cost > 0 ? f.cost : undefined, warranty: f.warranty || undefined, photo: f.photo, rows: (f.rows ?? []).filter((r) => r.label.trim() && r.value.trim()).map((r) => ({ label: r.label.trim(), value: r.value.trim() })) }));
    if (!fields.rows?.length) delete fields.rows;
    if (onSave) return onSave(fields);
    const at = new Date().toISOString();
    const item: Equipment = { ...fields, id: newId("eq"), groupId, byId: me.id, at, status: atOnce ? "approved" : "pending", isSet: (fields.quantity ?? 1) > 1 && track === "set" ? true : undefined, ...(atOnce ? { approvedById: me.id, approvedAt: at } : {}), history: [{ at, byId: me.id, action: "Added" }] };
    try { if (fields.location) localStorage.setItem("traqi-last-location", fields.location); } catch {}
    if ((fields.quantity ?? 1) > 1 && track === "each") putMany("equipment", splitItems(item, fields.quantity!, () => newId("eq")), state.church.id ? undefined : `added ${fields.quantity} × ${item.name} (${g.name})`);
    else put("equipment", item, state.church.id ? undefined : `added the item ${item.name} (${g.name})`);
    toast(atOnce ? "Listed" : headed ? `Sent to the head of ${g.name}` : "Sent to the admin, because there is no head yet");
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={mode === "suggest" ? "Suggest a change" : x ? "Edit the item" : "Add an item"}
      footer={<div className="space-y-2">{err && <p className="text-sm text-alert" role="alert">{err}</p>}<Button variant="primary" className="w-full py-3" disabled={busy} onClick={save}>{mode === "suggest" ? "Send to the head" : mode === "resend" ? "Send again" : x ? "Save" : atOnce ? "List it" : headed ? "Send to the head" : "Send to the admin"}</Button></div>}>
      <div className="space-y-4">
        {mode === "suggest" && <p className="rounded-2xl bg-glow-soft px-4 py-3 text-[13.5px] text-glow-ink">The item stays as it is until the head confirms.</p>}
        {!x && groups.length > 1 && <Field label="Department"><select className={inputCls} value={groupId} onChange={(e) => setGroup(e.target.value)}>{groups.map((id) => { const y = state.groups.find((z) => z.id === id); return <option key={id} value={id}>{y?.parentId ? `${state.groups.find((z) => z.id === y.parentId)?.name}: ${y.name}` : y?.name}</option>; })}</select></Field>}
        <Field label="Name">
          <div className="relative">
            <input autoFocus className={inputCls} value={f.name} onChange={(e) => { up({ name: e.target.value }); setHint(true); }} onBlur={() => setTimeout(() => setHint(false), 150)} placeholder={ph.name} />
            {hint && !x && suggestItems(state, f.name, groupId).length > 0 && (
              <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-2xl bg-surface shadow-xl ring-1 ring-line">{suggestItems(state, f.name, groupId).map((o) => (
                <li key={`${o.name}${o.model ?? ""}`}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setF({ ...f, name: o.name, model: f.model ?? o.model, size: f.size ?? o.size }); setHint(false); }} className="flex w-full justify-between px-4 py-2.5 text-left text-[14px] hover:bg-page"><span>{o.name}{o.model ? <span className="text-muted"> · {o.model}</span> : null}</span><span className="text-[12px] text-muted">{o.hint}</span></button></li>
              ))}</ul>
            )}
          </div>
        </Field>
        {!x && <Field label="Condition"><ConditionPick value={f.condition} onChange={(c) => up({ condition: c })} /></Field>}
        {!x && (
          <Field label="How many">
            <input className={cx(inputCls, "max-w-[8rem]")} type="number" min={1} inputMode="numeric" value={f.quantity ?? ""} onChange={(e) => up({ quantity: Number(e.target.value) || undefined })} />
            {(f.quantity ?? 1) > 1 && <div className="mt-2 flex flex-wrap gap-1.5">{([["set", `Keep as one set (${f.quantity} ${f.name || "items"})`], ["each", "Track each one (own serial number and condition)"]] as const).map(([k, l]) => <button type="button" key={k} onClick={() => setTrack(k)} className={cx("min-h-9 rounded-full px-3 text-[13px] ring-1", track === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{l}</button>)}</div>}
          </Field>
        )}
        <Field label="Brief note (optional)"><textarea className={cx(inputCls, "min-h-20")} value={f.note ?? ""} onChange={(e) => up({ note: e.target.value })} placeholder={ph.note} /></Field>
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex min-h-11 w-full items-center justify-between rounded-2xl bg-page px-4 text-[14.5px] font-medium ring-1 ring-line">{more ? "Fewer details" : "Add more details"} <ChevronDown size={17} className={cx("transition-transform", more && "rotate-180")} /></button>
        {more && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Model number"><input className={inputCls} value={f.model ?? ""} onChange={(e) => up({ model: e.target.value })} placeholder={ph.model} /></Field>
              <Field label="Serial number"><input className={inputCls} value={f.serial ?? ""} onChange={(e) => up({ serial: e.target.value })} placeholder={ph.serial} /></Field>
              <Field label="Size"><input className={inputCls} value={f.size ?? ""} onChange={(e) => up({ size: e.target.value })} placeholder={ph.size} /></Field>
              {x && <Field label="Quantity"><input className={inputCls} type="number" min={1} inputMode="numeric" value={f.quantity ?? ""} onChange={(e) => up({ quantity: Number(e.target.value) || undefined })} placeholder="1" /></Field>}
              <Field label="Where it is kept"><input className={inputCls} value={f.location ?? ""} onChange={(e) => up({ location: e.target.value })} placeholder={ph.location} /></Field>
              <Field label="Cost"><input className={inputCls} type="number" min={0} inputMode="numeric" value={f.cost ?? ""} onChange={(e) => up({ cost: Number(e.target.value) || undefined })} placeholder="250000" /></Field>
              <Field label="Warranty until"><input className={inputCls} type="date" value={f.warranty ?? ""} onChange={(e) => up({ warranty: e.target.value })} /></Field>
            </div>
            <div className="flex items-center gap-3">
              {f.photo && <img src={f.photo} alt="" className="size-20 rounded-2xl object-cover" />}
              <input ref={file} type="file" accept="image/*" className="hidden" onChange={async (e) => { const y = e.target.files?.[0]; e.target.value = ""; if (!y) return; setBusy(true); try { const photo = await uploadImage(y, "building", 1000); setF((z) => ({ ...z, photo })); } catch { toast("That picture didn't work"); } setBusy(false); }} />
              <Button disabled={busy} onClick={() => file.current?.click()}><Camera size={15} /> {busy ? "Adding…" : f.photo ? "Change the photo" : "Add a photo"}</Button>
              {f.photo && <Button variant="ghost" onClick={() => up({ photo: undefined })}><X size={15} /> Remove</Button>}
            </div>
            <div>
              <p className="mb-2 text-[14px] font-medium">Your own rows</p>
              <ul className="space-y-2">{(f.rows ?? []).map((r, i) => (
                <li key={i} className="grid grid-cols-[1fr_1fr_2.5rem] gap-2">
                  <input className={inputCls} value={r.label} onChange={(e) => up({ rows: f.rows!.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)) })} placeholder="Colour" aria-label="Detail" />
                  <input className={inputCls} value={r.value} onChange={(e) => up({ rows: f.rows!.map((y, j) => (j === i ? { ...y, value: e.target.value } : y)) })} placeholder="Black" aria-label="Value" />
                  <button type="button" onClick={() => up({ rows: f.rows!.filter((_, j) => j !== i) })} className="text-muted hover:text-alert" aria-label="Remove row"><Trash2 size={15} /></button>
                </li>
              ))}</ul>
              <button type="button" onClick={() => up({ rows: [...(f.rows ?? []), { label: "", value: "" }] })} className="mt-1 min-h-10 text-sm font-medium text-brand">+ Add a row</button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** Choose one person, for passing a decision on. */
export function PickPerson({ title, exclude = [], onPick, onClose }: { title: string; exclude?: string[]; onPick: (p: { id: string; name: string }) => void; onClose: () => void }) {
  const { state } = useStore();
  const [q, setQ] = useState("");
  const list = state.people.filter((p) => !p.isChild && !p.inactive && !exclude.includes(p.id) && (!q || fullName(p).toLowerCase().includes(q.toLowerCase()))).slice(0, 20);
  return (
    <Sheet open onClose={onClose} title={title}>
      <input autoFocus className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name" />
      <ul className="mt-2 divide-y divide-line">{list.map((p) => <li key={p.id}><button type="button" onClick={() => onPick({ id: p.id, name: fullName(p) })} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-page"><Avatar person={p} size={32} /><span className="flex-1">{fullName(p)}</span></button></li>)}</ul>
    </Sheet>
  );
}

/** Round 13: condition at a tap, availability and bookings, issues, loans, repairs and the last stock-take. */
function ItemExtras({ x }: { x: Equipment }) {
  const { state, access, me, put, newId } = useStore();
  if (!access || !me) return null;
  const head = isHeadOf(state, x.groupId, me.id);
  const av = availability(state, x);
  const books = bookings(state, x.id).filter((b) => b.to >= new Date().toISOString().slice(0, 10));
  const issues = state.issues.filter((i) => i.itemId === x.id).sort((a, b) => b.at.localeCompare(a.at));
  const loans = state.loans.filter((l) => l.items.some((i) => i.itemId === x.id)).sort((a, b) => b.at.localeCompare(a.at));
  const fixes = repairHistory(state, x.id);
  const setCond = (c: Condition) => {
    if (c === x.condition) return;
    const at = new Date().toISOString();
    if (head) { put("equipment", { ...x, condition: c, history: [...x.history, { at, byId: me.id, action: `${x.condition ?? "No label"} → ${c}` }] }, `changed ${x.name} to ${c}`); toast("Updated"); return; }
    // A member's change waits for the head: it goes as a quick issue to confirm
    put("issues", { id: newId("is"), itemId: x.id, groupId: x.groupId, byId: me.id, at, condition: c, description: `Condition is now ${c}.`, status: "pending", history: [{ at, byId: me.id, action: `Asked to change the label to ${c}` }] }, `asked to change ${x.name} to ${c}`);
    toast("Sent to the head to confirm");
  };
  return (
    <div className="mt-4 space-y-3">
      <div className="rounded-2xl bg-page p-3 ring-1 ring-line">
        <p className="mb-2 text-[13px] font-semibold">Condition {head ? "(tap to change)" : "(tap to tell the head)"}</p>
        <ConditionPick value={x.condition} onChange={setCond} />
      </div>
      <div className="flex flex-wrap gap-2 text-[13px]">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-page px-3 py-1.5 ring-1 ring-line"><span className={cx("size-2 rounded-full", AVAILABILITY[av].dot)} />{AVAILABILITY[av].label}</span>
        {x.checkedAt && <span className="rounded-full bg-page px-3 py-1.5 ring-1 ring-line">Last checked {shortDate(x.checkedAt.slice(0, 10))}</span>}
        {underWarranty(x) && <span className="rounded-full bg-good-soft px-3 py-1.5">Under warranty</span>}
        {fixes.count > 0 && <span className="rounded-full bg-glow-soft px-3 py-1.5 text-glow-ink">{fixes.count} repair{fixes.count > 1 ? "s" : ""} this year · {money(fixes.cost)}</span>}
        {x.rented && <span className="rounded-full bg-brand-soft px-3 py-1.5 text-brand">Rented until {shortDate(x.rented.to)}</span>}
      </div>
      {books.length > 0 && <p className="text-[13px] text-muted">Booked: {books.map((b) => `${shortDate(b.from)} – ${shortDate(b.to)}`).join(", ")}</p>}
      {issues.length > 0 && <div><p className="mb-1 text-[13px] font-semibold">Issues</p><ul className="space-y-1">{issues.slice(0, 4).map((i) => <li key={i.id}><Link href={`/equipment?issue=${i.id}`} className="flex items-center gap-2 text-[13.5px]"><ConditionBadge c={i.condition} small /><span className="flex-1 truncate">{i.description}</span><Badge tone={ISSUE_STATUS[i.status].tone}>{ISSUE_STATUS[i.status].label}</Badge></Link></li>)}</ul></div>}
      {loans.length > 0 && <div><p className="mb-1 text-[13px] font-semibold">Loans</p><ul className="space-y-1">{loans.slice(0, 4).map((l) => <li key={l.id}><Link href={`/equipment?loan=${l.id}`} className="flex items-center gap-2 text-[13.5px]"><span className="flex-1 truncate">{l.kind === "external" ? l.borrower?.name : state.groups.find((g) => g.id === l.toGroupId)?.name} · {shortDate(l.from)} – {shortDate(l.to)}</span><Badge tone={LOAN_STATUS[l.status].tone}>{LOAN_STATUS[l.status].label}</Badge></Link></li>)}</ul></div>}
    </div>
  );
}

/** Round 13: add several items at once: name, condition and how many on each row. */
function SeveralForm({ groups, onClose }: { groups: string[]; onClose: () => void }) {
  const { state, access, me, putMany, newId } = useStore();
  const [groupId, setGroup] = useState(groups[0] ?? "");
  const [rows, setRows] = useState<{ name: string; condition?: Condition; quantity: number; location?: string }[]>([{ name: "", quantity: 1 }, { name: "", quantity: 1 }, { name: "", quantity: 1 }]);
  if (!access || !me) return null;
  const atOnce = startStatus(state, access, groupId) === "approved";
  const save = () => {
    const ok = rows.filter((r) => r.name.trim().length >= 2);
    if (!ok.length) return toast("Add at least one item");
    if (ok.some((r) => !r.condition)) return toast("Choose a condition for every row");
    const at = new Date().toISOString();
    putMany("equipment", ok.map((r) => ({ id: newId("eq"), groupId, byId: me.id, at, name: r.name.trim(), condition: r.condition, quantity: r.quantity || 1, location: r.location?.trim() || undefined, isSet: r.quantity > 1 ? true : undefined,
      status: atOnce ? "approved" as const : "pending" as const, ...(atOnce ? { approvedById: me.id, approvedAt: at } : {}), history: [{ at, byId: me.id, action: "Added" }] })), `added ${ok.length} items`);
    toast(atOnce ? `${ok.length} items listed` : `${ok.length} items sent to the head`); onClose();
  };
  return (
    <Sheet open onClose={onClose} wide title="Add several items" footer={<Button variant="primary" className="w-full py-3" onClick={save}>{atOnce ? "List them" : "Send to the head"}</Button>}>
      {groups.length > 1 && <Field label="Department"><select className={inputCls} value={groupId} onChange={(e) => setGroup(e.target.value)}>{groups.map((id) => <option key={id} value={id}>{state.groups.find((z) => z.id === id)?.name}</option>)}</select></Field>}
      <ul className="mt-3 space-y-2">{rows.map((r, i) => (
        <li key={i} className="rounded-2xl bg-page p-2.5 ring-1 ring-line">
          <div className="grid grid-cols-[1fr_5rem_2rem] gap-2">
            <input className={cx(inputCls, "bg-surface")} value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} onKeyDown={(e) => { if (e.key === "Enter" && i === rows.length - 1) setRows([...rows, { name: "", quantity: 1 }]); }} placeholder="Item" aria-label="Item" />
            <input className={cx(inputCls, "bg-surface")} type="number" min={1} value={r.quantity || ""} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)))} aria-label="How many" />
            <button type="button" aria-label="Remove row" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="text-muted hover:text-alert"><X size={15} /></button>
          </div>
          <div className="mt-2"><ConditionPick value={r.condition} onChange={(c) => setRows(rows.map((x, j) => (j === i ? { ...x, condition: c } : x)))} /></div>
        </li>
      ))}</ul>
      <button type="button" onClick={() => setRows([...rows, { name: "", quantity: 1 }])} className="mt-2 min-h-10 text-sm font-medium text-brand">+ Add a row</button>
      <p className="mt-2 text-[12.5px] text-muted">Have a spreadsheet? Add the items here in batches, or ask the admin to import it.</p>
    </Sheet>
  );
}
