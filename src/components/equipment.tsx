"use client";

import { useMemo, useRef, useState } from "react";
import { Camera, Check, ChevronDown, ChevronRight, Package, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { uploadImage } from "@/lib/upload";
import { CONDITIONS, EQUIPMENT_STATUS, FIELD_LABEL, act, addsTo, changes, equipmentSheet, fieldsOf, hasDetails, itemActions, placeholders, seesEquipment, startStatus, waitsOn, type ItemAction } from "@/lib/equipment";
import { hasHead } from "@/lib/heads";
import { ago, fullName, money, shortDate } from "@/lib/format";
import { canDownloadAll, canDownloadGroup } from "@/lib/exports";
import type { Equipment, EquipmentFields } from "@/lib/types";
import { DownloadButton } from "./download";
import { Avatar, Badge, Button, Empty, Field, Sheet, Tabs, cx, inputCls, toast } from "./ui";

type Filter = "listed" | "waiting" | "retired";

/** A department's equipment (with its units'), or everything this person can see. */
export function EquipmentList({ groupId, openId }: { groupId?: string; openId?: string | null }) {
  const { state, access, me } = useStore();
  const [filter, setFilter] = useState<Filter>("listed");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [open, setOpen] = useState<string | null>(openId ?? null);
  const [adding, setAdding] = useState(false);
  const all = useMemo(() => {
    if (!access) return [];
    const ids = groupId ? new Set([groupId, ...state.groups.filter((g) => g.parentId === groupId).map((g) => g.id)]) : null;
    return state.equipment.filter((x) => (!ids || ids.has(x.groupId)) && seesEquipment(state, access, x)).sort((a, b) => a.name.localeCompare(b.name));
  }, [state, access, groupId]);
  if (!access || !me) return null;
  const can = addsTo(state, access).filter((g) => !groupId || g.id === groupId || g.parentId === groupId);
  const waiting = all.filter((x) => x.status === "pending" || x.status === "returned" || x.status === "rejected" || x.pending);
  const base = filter === "listed" ? all.filter((x) => x.status === "approved") : filter === "waiting" ? waiting : all.filter((x) => x.status === "retired");
  const list = base.filter((x) => (!dept || x.groupId === dept || state.groups.find((g) => g.id === x.groupId)?.parentId === dept)
    && (!q || `${x.name} ${x.note ?? ""} ${x.model ?? ""} ${x.serial ?? ""} ${x.location ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const depts = [...new Set(all.map((x) => x.groupId))].map((id) => state.groups.find((g) => g.id === id)).filter((g): g is NonNullable<typeof g> => !!g);
  const download = groupId ? canDownloadGroup(state, access, groupId) : canDownloadAll(access);
  const item = state.equipment.find((x) => x.id === open);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={filter} onChange={setFilter} items={[{ key: "listed", label: "Listed", count: all.filter((x) => x.status === "approved").length }, { key: "waiting", label: "Waiting", count: waiting.length || undefined }, { key: "retired", label: "Retired" }]} />
        <span className="ml-auto flex gap-2">{download && all.length > 0 && <DownloadButton what={groupId ? `${state.groups.find((g) => g.id === groupId)?.name ?? ""} equipment` : "equipment"} sheets={() => [equipmentSheet(state, all)]} />}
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
              <span className="block truncate text-[13px] text-muted">{[state.groups.find((g) => g.id === x.groupId)?.name, x.condition, x.location].filter(Boolean).join(" · ")}</span></span>
            {x.pending ? <Badge tone="glow">Change waiting</Badge> : x.status !== "approved" ? <Badge tone={EQUIPMENT_STATUS[x.status].tone}>{EQUIPMENT_STATUS[x.status].label}</Badge> : null}
            {waitsOn(state, access, x) && <span className="size-2.5 shrink-0 rounded-full bg-alert" aria-label="Waiting for you" />}
            <ChevronRight size={16} className="shrink-0 text-muted" />
          </button></li>
        ))}</ul>
      )}
      {adding && <ItemForm groups={can.map((g) => g.id)} onClose={() => setAdding(false)} />}
      {item && <ItemDetail x={item} onClose={() => setOpen(null)} />}
    </div>
  );
}

const ACTION_LABEL: Partial<Record<ItemAction, string>> = { approve: "Approve", return: "Send back", reject: "Reject", confirm: "Confirm the change", refuse: "Keep it as it was", retire: "Retire", restore: "List it again", withdraw: "Withdraw my change", delegate: "Pass to someone" };

function ItemDetail({ x, onClose }: { x: Equipment; onClose: () => void }) {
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
  const rows: [string, string | undefined][] = [["Model number", x.model], ["Serial number", x.serial], ["Size", x.size], ["Condition", x.condition], ["Quantity", x.quantity ? String(x.quantity) : undefined], ["Where it is kept", x.location],
    ["Cost", x.cost ? money(x.cost, state.church.currency) : undefined], ["Warranty until", x.warranty ? shortDate(x.warranty) : undefined], ...(x.rows ?? []).map((r) => [r.label, r.value] as [string, string])];
  const shown = acts.filter((k) => ACTION_LABEL[k] && k !== "delegate");
  return (
    <Sheet open onClose={onClose} wide title={x.name}>
      <div className="mb-4 flex flex-wrap items-center gap-2"><Badge tone={EQUIPMENT_STATUS[x.status].tone}>{x.status === "pending" && !hasHead(state, x.groupId) ? "Waiting for the admin" : EQUIPMENT_STATUS[x.status].label}</Badge><span className="text-[13px] text-muted">{g?.name} · added by {name(x.byId)} · {shortDate(x.at.slice(0, 10))}</span></div>
      {x.photo && <img src={x.photo} alt={x.name} className="mb-4 max-h-72 w-full rounded-2xl object-cover" />}
      {x.note && <p className="mb-4 whitespace-pre-line text-[14.5px] text-ink-soft">{x.note}</p>}
      {rows.some(([, v]) => v) && <dl className="grid gap-px overflow-hidden rounded-2xl bg-line ring-1 ring-line sm:grid-cols-2">{rows.filter(([, v]) => v).map(([k, v], i) => <div key={i} className="bg-surface p-3"><dt className="text-[12px] text-muted">{k}</dt><dd className="text-[14.5px] font-medium">{v}</dd></div>)}</dl>}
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
      </div>
      <div className="mt-6"><p className="mb-2 text-sm font-semibold">What happened</p><ol className="space-y-2 border-l-2 border-line pl-4">{x.history.map((h, i) => <li key={i} className="text-[13.5px]"><b>{h.action}</b> <span className="text-muted">· {name(h.byId)} · {ago(h.at)}</span>{h.note && <span className="block text-ink-soft">“{h.note}”</span>}</li>)}</ol></div>
      {editing && <ItemForm x={x} mode={editing} groups={[x.groupId]} onClose={() => setEditing(null)} onSave={(fields) => { go(editing, { fields }); setEditing(null); }} />}
      {passing && <PickPerson title="Who should decide it?" exclude={[x.byId]} onClose={() => setPassing(false)} onPick={(p) => { go("delegate", { toId: p.id }); setPassing(false); }} />}
    </Sheet>
  );
}

/** Name, a brief note, then "Add more details". The examples follow the department. */
function ItemForm({ groups, x, mode, onClose, onSave }: { groups: string[]; x?: Equipment; mode?: "edit" | "suggest" | "resend"; onClose: () => void; onSave?: (f: EquipmentFields) => void }) {
  const { state, access, me, put, newId } = useStore();
  const from: EquipmentFields = x ? (mode === "suggest" && x.pending ? x.pending.next : fieldsOf(x)) : { name: "" };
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
    const t = (v?: string) => v?.trim() || undefined;
    const fields: EquipmentFields = JSON.parse(JSON.stringify({ name: f.name.trim(), note: t(f.note), model: t(f.model), serial: t(f.serial), size: t(f.size), condition: f.condition || undefined, quantity: f.quantity && f.quantity > 0 ? f.quantity : undefined, location: t(f.location),
      cost: f.cost && f.cost > 0 ? f.cost : undefined, warranty: f.warranty || undefined, photo: f.photo, rows: (f.rows ?? []).filter((r) => r.label.trim() && r.value.trim()).map((r) => ({ label: r.label.trim(), value: r.value.trim() })) }));
    if (!fields.rows?.length) delete fields.rows;
    if (onSave) return onSave(fields);
    const at = new Date().toISOString();
    const item: Equipment = { ...fields, id: newId("eq"), groupId, byId: me.id, at, status: atOnce ? "approved" : "pending", ...(atOnce ? { approvedById: me.id, approvedAt: at } : {}), history: [{ at, byId: me.id, action: "Added" }] };
    put("equipment", item, state.church.id ? undefined : `added the item ${item.name} (${g.name})`);
    toast(atOnce ? "Listed" : headed ? `Sent to the head of ${g.name}` : "Sent to the admin, because there is no head yet");
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={mode === "suggest" ? "Suggest a change" : x ? "Edit the item" : "Add an item"}
      footer={<div className="space-y-2">{err && <p className="text-sm text-alert" role="alert">{err}</p>}<Button variant="primary" className="w-full py-3" disabled={busy} onClick={save}>{mode === "suggest" ? "Send to the head" : mode === "resend" ? "Send again" : x ? "Save" : atOnce ? "List it" : headed ? "Send to the head" : "Send to the admin"}</Button></div>}>
      <div className="space-y-4">
        {mode === "suggest" && <p className="rounded-2xl bg-glow-soft px-4 py-3 text-[13.5px] text-glow-ink">The item stays as it is until the head confirms.</p>}
        {!x && groups.length > 1 && <Field label="Department"><select className={inputCls} value={groupId} onChange={(e) => setGroup(e.target.value)}>{groups.map((id) => { const y = state.groups.find((z) => z.id === id); return <option key={id} value={id}>{y?.parentId ? `${state.groups.find((z) => z.id === y.parentId)?.name}: ${y.name}` : y?.name}</option>; })}</select></Field>}
        <Field label="Name"><input autoFocus className={inputCls} value={f.name} onChange={(e) => up({ name: e.target.value })} placeholder={ph.name} /></Field>
        <Field label="Brief note (optional)"><textarea className={cx(inputCls, "min-h-20")} value={f.note ?? ""} onChange={(e) => up({ note: e.target.value })} placeholder={ph.note} /></Field>
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex min-h-11 w-full items-center justify-between rounded-2xl bg-page px-4 text-[14.5px] font-medium ring-1 ring-line">{more ? "Fewer details" : "Add more details"} <ChevronDown size={17} className={cx("transition-transform", more && "rotate-180")} /></button>
        {more && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Model number"><input className={inputCls} value={f.model ?? ""} onChange={(e) => up({ model: e.target.value })} placeholder={ph.model} /></Field>
              <Field label="Serial number"><input className={inputCls} value={f.serial ?? ""} onChange={(e) => up({ serial: e.target.value })} placeholder={ph.serial} /></Field>
              <Field label="Size"><input className={inputCls} value={f.size ?? ""} onChange={(e) => up({ size: e.target.value })} placeholder={ph.size} /></Field>
              <Field label="Condition"><select className={inputCls} value={f.condition ?? ""} onChange={(e) => up({ condition: e.target.value })}><option value="">Choose</option>{CONDITIONS.map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Quantity"><input className={inputCls} type="number" min={1} inputMode="numeric" value={f.quantity ?? ""} onChange={(e) => up({ quantity: Number(e.target.value) || undefined })} placeholder="1" /></Field>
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
