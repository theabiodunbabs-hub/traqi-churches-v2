"use client";

import { useRef, useState } from "react";
import { Download, History, Package, Paperclip, Trash2, Wrench } from "lucide-react";
import { useStore } from "@/lib/store";
import { cx, inputCls, toast } from "./ui";
import { uploadImage } from "@/lib/upload";
import { money } from "@/lib/format";
import { linesTotal } from "@/lib/funds";
import { EQUIP_KINDS, alreadyHave, equipmentGuess, haveWords, priceMemory, priceWords } from "@/lib/budgets";
import { pickable, repairHistory, underWarranty } from "@/lib/equipment";
import type { FundLine } from "@/lib/types";

export const blankLine = (): FundLine => ({ id: Math.random().toString(36).slice(2, 8), item: "", qty: 1, unit: 0 });

/**
 * Line items: what, how many, how much each. Each line can be switched to equipment (buy, repair, replace, rent, service),
 * which brings in the equipment details: the listed item, rental dates, warranty, repair history and what the church already has.
 * Price memory shows what the church paid before, with dates. Used for budgets and spending reports.
 */
export function Lines({ lines, onChange, receipts, groupId, smart = true, highlight }: {
  lines: FundLine[]; onChange: (l: FundLine[]) => void; receipts?: boolean; groupId?: string; smart?: boolean;
  /** Lines the head commented on or suggested figures for. */
  highlight?: Record<string, { note?: string; qty?: number; unit?: number }>;
}) {
  const { state } = useStore();
  const file = useRef<HTMLInputElement>(null);
  const [forLine, setForLine] = useState<string | null>(null);
  const up = (id: string, patch: Partial<FundLine>) => onChange(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const items = pickable(state, groupId);
  return (
    <div>
      <ul className="space-y-3">{lines.map((l) => {
        const guess = smart ? equipmentGuess(state, l, groupId) : undefined;
        const past = smart && !receipts ? priceMemory(state, l) : [];
        const have = smart && l.equip?.kind === "buy" ? alreadyHave(state, l.item, groupId) : [];
        const item = state.equipment.find((x) => x.id === l.equip?.itemId);
        const fixes = item && l.equip?.kind === "repair" ? repairHistory(state, item.id) : null;
        const h = highlight?.[l.id];
        return (
          <li key={l.id} className={cx("rounded-2xl p-3 ring-1", h ? "bg-glow-soft ring-glow" : "bg-page ring-line")}>
            {h?.note && <p className="mb-2 text-[13px] text-glow-ink"><b>Your head:</b> {h.note}</p>}
            {h && (h.qty !== undefined || h.unit !== undefined) && (
              <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
                <span>Suggested: {h.qty !== undefined && <><s className="text-muted">{l.qty}</s> → <b>{h.qty}</b></>} {h.unit !== undefined && <><s className="text-muted">{money(l.unit)}</s> → <b>{money(h.unit)}</b></>}</span>
                <button type="button" className="rounded-full bg-deep px-3 py-1 text-white" onClick={() => up(l.id, { qty: h.qty ?? l.qty, unit: h.unit ?? l.unit })}>Accept</button>
              </div>
            )}
            <div className="grid grid-cols-[4.5rem_1fr_2.5rem] gap-2 sm:grid-cols-[1fr_4.5rem_7rem_2.5rem]">
              <input className={cx(inputCls, "col-span-3 bg-surface sm:col-span-1")} value={l.item} onChange={(e) => up(l.id, { item: e.target.value })} placeholder="What it's for" aria-label="Item" />
              <input className={cx(inputCls, "bg-surface")} type="number" min={1} inputMode="numeric" value={l.qty || ""} onChange={(e) => up(l.id, { qty: Number(e.target.value) })} aria-label="Quantity" />
              <input className={cx(inputCls, "bg-surface")} type="number" min={0} inputMode="numeric" value={l.unit || ""} onChange={(e) => up(l.id, { unit: Number(e.target.value) })} aria-label="Cost each" placeholder="Each (₦)" />
              <span className="flex items-center gap-1">
                {receipts && <button type="button" onClick={() => { setForLine(l.id); file.current?.click(); }} className={cx("rounded-lg p-1.5", l.receipt ? "text-good" : "text-muted hover:text-brand")} aria-label={l.receipt ? "Receipt added" : "Add a receipt"}><Paperclip size={16} /></button>}
                {lines.length > 1 && <button type="button" onClick={() => onChange(lines.filter((x) => x.id !== l.id))} className="rounded-lg p-1.5 text-muted hover:text-alert" aria-label="Remove line"><Trash2 size={15} /></button>}
              </span>
            </div>
            {smart && !receipts && (
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input className={cx(inputCls, "max-w-[14rem] bg-surface py-1.5 text-[14px]")} value={l.spec ?? ""} onChange={(e) => up(l.id, { spec: e.target.value || undefined })} placeholder="Model, size or brand (optional)" aria-label="Model, size or brand" />
                  <label className="flex items-center gap-2 text-[13.5px]">
                    <input type="checkbox" checked={!!l.equip} onChange={(e) => up(l.id, { equip: e.target.checked ? { kind: "buy" } : undefined })} className="size-4 accent-[var(--brand)]" />
                    <Package size={14} className="text-brand" /> This is equipment
                  </label>
                </div>
                {guess && <button type="button" onClick={() => up(l.id, { equip: { kind: "repair", itemId: guess.id }, spec: l.spec ?? guess.model })} className="block rounded-xl bg-brand-soft px-3 py-1.5 text-left text-[13px] text-brand">Is this about {state.groups.find((g) => g.id === guess.groupId)?.name}&apos;s {guess.name}? Tap to link it.</button>}
                {l.equip && (
                  <div className="space-y-2 rounded-xl bg-surface p-2.5 ring-1 ring-line">
                    <div className="flex flex-wrap gap-1.5">{EQUIP_KINDS.map((k) => <button type="button" key={k.k} title={k.hint} onClick={() => up(l.id, { equip: { ...l.equip!, kind: k.k, itemId: k.k === "buy" || k.k === "rent" ? undefined : l.equip!.itemId } })} className={cx("min-h-9 rounded-full px-3 text-[13px] ring-1", l.equip!.kind === k.k ? "bg-deep text-white ring-deep" : "bg-page ring-line")}>{k.label}</button>)}</div>
                    {["repair", "replace", "service"].includes(l.equip.kind) && (
                      items.length ? <select className={cx(inputCls, "py-2 text-[14px]")} value={l.equip.itemId ?? ""} onChange={(e) => { const x = items.find((i) => i.id === e.target.value); up(l.id, { equip: { ...l.equip!, itemId: e.target.value || undefined }, item: l.item || (x ? `${l.equip!.kind === "repair" ? "Repair" : l.equip!.kind === "service" ? "Service" : "Replace"} ${x.name}` : l.item) }); }}>
                        <option value="">Which listed item?</option>{items.map((x) => <option key={x.id} value={x.id}>{x.name}{x.condition ? ` · ${x.condition}` : ""}</option>)}
                      </select> : <p className="text-[12.5px] text-muted">Choose the department first; only listed items can be picked.</p>
                    )}
                    {l.equip.kind === "rent" && (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[12.5px] text-muted">From<input type="date" className={cx(inputCls, "py-2")} value={l.equip.from ?? ""} onChange={(e) => up(l.id, { equip: { ...l.equip!, from: e.target.value } })} /></label>
                        <label className="text-[12.5px] text-muted">To<input type="date" className={cx(inputCls, "py-2")} value={l.equip.to ?? ""} onChange={(e) => up(l.id, { equip: { ...l.equip!, to: e.target.value } })} /></label>
                      </div>
                    )}
                    {l.equip.kind === "buy" && have.length > 0 && (
                      <div className="rounded-lg bg-glow-soft px-3 py-2 text-[13px] text-glow-ink">
                        <p>We already have this: {haveWords(have)}. Buying more?</p>
                        <input className={cx(inputCls, "mt-1.5 bg-surface py-1.5 text-[13.5px]")} value={l.equip.why ?? ""} onChange={(e) => up(l.id, { equip: { ...l.equip!, why: e.target.value } })} placeholder="Why more (e.g. 4 more for the overflow hall)" />
                      </div>
                    )}
                    {item && underWarranty(item) && <p className="text-[12.5px] text-alert">Under warranty until {item.warranty}. Contact the seller before paying for repair.</p>}
                    {fixes && fixes.count >= 2 && <p className="flex items-center gap-1 text-[12.5px] text-glow-ink"><Wrench size={12} /> Repair {fixes.count + 1} this year ({money(fixes.cost)} so far). Consider replacing.</p>}
                  </div>
                )}
                {past.length > 0 && <p className="flex items-start gap-1.5 text-[12.5px] text-muted"><History size={13} className="mt-0.5 shrink-0" /> Paid before: {past.map(priceWords).join(" · ")}</p>}
              </div>
            )}
          </li>
        );
      })}</ul>
      <div className="mt-2 flex items-center justify-between">
        <button type="button" onClick={() => onChange([...lines, blankLine()])} className="min-h-10 text-sm font-medium text-brand">+ Add a line</button>
        <b className="num">{money(linesTotal(lines))}</b>
      </div>
      {receipts && <input ref={file} type="file" accept="image/*" className="hidden" onChange={async (e) => {
        const x = e.target.files?.[0]; e.target.value = ""; if (!x || !forLine) return;
        try { const url = await uploadImage(x, "flyer", 900); up(forLine, { receipt: url }); toast("Receipt added"); } catch { toast("That picture didn't work"); }
      }} />}
    </div>
  );
}

export function LinesTable({ lines, title, receipts, compare }: { lines: FundLine[]; title: string; receipts?: boolean; compare?: boolean }) {
  const { state } = useStore();
  return (
    <div className="overflow-hidden rounded-2xl ring-1 ring-line">
      <p className="bg-page px-4 py-2 text-[12.5px] font-semibold uppercase tracking-wider text-muted">{title}</p>
      <table className="w-full text-[13.5px]"><tbody>{lines.map((l) => {
        const past = compare ? priceMemory(state, l) : [];
        const item = state.equipment.find((x) => x.id === l.equip?.itemId);
        return (
          <tr key={l.id} className="border-t border-line align-top">
            <td className="px-4 py-2">
              {l.item}{l.spec && <span className="text-muted"> · {l.spec}</span>}
              {l.equip && <span className="ml-1.5 rounded-md bg-brand-soft px-1.5 py-0.5 text-[11.5px] font-medium text-brand">{EQUIP_KINDS.find((k) => k.k === l.equip!.kind)?.label}{item ? `: ${item.name}` : ""}{l.equip.kind === "rent" && l.equip.from ? ` ${l.equip.from} → ${l.equip.to ?? ""}` : ""}</span>}
              {l.equip?.why && <span className="block text-[12px] text-muted">Why more: {l.equip.why}</span>}
              {receipts && l.receipt && <a href={l.receipt} target="_blank" rel="noreferrer" download className="ml-2 inline-flex items-center gap-1 text-[12px] font-medium text-brand"><Download size={12} /> Receipt</a>}
              {past.length > 0 && <span className="block text-[12px] text-muted">Paid before: {priceWords(past[0])}</span>}
            </td>
            <td className="whitespace-nowrap px-2 py-2 text-right text-muted">{l.qty} × {money(l.unit)}</td>
            <td className="num px-4 py-2 text-right font-medium">{money(l.qty * l.unit)}</td>
          </tr>
        );
      })}</tbody></table>
    </div>
  );
}
