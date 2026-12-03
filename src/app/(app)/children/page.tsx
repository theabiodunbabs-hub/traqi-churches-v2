"use client";

import { useState } from "react";
import { Baby, Check, KeyRound, LogOut, Phone, Printer, Search } from "lucide-react";
import { useStore } from "@/lib/store";
import { Avatar, Badge, Button, Empty, PageHeader, Panel, Tabs, cx, inputCls, toast } from "@/components/ui";
import { fullName, telLink, waLink } from "@/lib/format";
import { ageGroupOf, ageGroups, ageOf, childAccess, inToday, parentsOf, pickupCode, today } from "@/lib/family";
import type { ChildCheckin } from "@/lib/types";

/** Round 13: Children's Church check-in. Each child gets a pickup code that matches the parent's (sticker, phone or both); nobody leaves without the match. */
export default function ChildrenPage() {
  const { state, access, me, put, newId } = useStore();
  const [tab, setTab] = useState<"in" | "here" | "out">("in");
  const [q, setQ] = useState("");
  const [code, setCode] = useState("");
  const [match, setMatch] = useState<ChildCheckin | null>(null);
  if (!access || !me) return null;
  const mode = state.church.profile?.children?.pickup ?? "both";
  const kids = state.people.filter((p) => p.isChild && !p.removed && !p.inactive);
  const here = inToday(state);
  const found = q.trim().length >= 2 ? kids.filter((k) => `${fullName(k)} ${parentsOf(state, k.id).map(fullName).join(" ")} ${parentsOf(state, k.id).map((p) => p.phone).join(" ")}`.toLowerCase().includes(q.toLowerCase())).slice(0, 12) : [];
  const checkIn = (ids: string[]) => {
    // Brothers and sisters checked in together share one code, so one parent collects them all
    const c = pickupCode();
    ids.filter((id) => !here.some((h) => h.childId === id)).forEach((id) => {
      const k = state.people.find((p) => p.id === id)!;
      put("childCheckins", { id: newId("cc"), childId: id, date: today(), ageGroup: ageGroupOf(state, k)?.name, code: c, byId: me.id, at: new Date().toISOString() }, `checked ${k.firstName} in to Children's Church`);
    });
    toast(`Checked in. Pickup code ${c}`);
    if (mode !== "phone") printSticker(ids.map((id) => state.people.find((p) => p.id === id)!.firstName), c, state.church.name);
  };
  const tryCode = () => { const m = here.find((h) => !h.pickedAt && h.code.toUpperCase() === code.trim().toUpperCase()); if (!m) { toast("No child with that code. Don't release the child; ask a leader."); setMatch(null); } else setMatch(m); };
  const release = (c: ChildCheckin) => { here.filter((h) => h.code === c.code && !h.pickedAt).forEach((h) => put("childCheckins", { ...h, pickedAt: new Date().toISOString(), pickedById: me.id }, `released ${state.people.find((p) => p.id === h.childId)?.firstName} to their parent`)); setMatch(null); setCode(""); toast("Released"); };
  const groups = ageGroups(state);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Children's check-in" sub={`Pickup codes ${mode === "sticker" ? "on printed stickers" : mode === "phone" ? "on the parent's phone" : "on stickers and on the parent's phone"}.`} />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ key: "in", label: "Check in" }, { key: "here", label: "Here now", count: here.filter((h) => !h.pickedAt).length }, { key: "out", label: "Pick up" }]} /></div>
      {tab === "in" && (
        <Panel>
          <div className="relative"><Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" /><input autoFocus className={cx(inputCls, "py-3.5 pl-11")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Child's name, parent's name or phone" /></div>
          <ul className="mt-3 space-y-2">{found.map((k) => {
            const sib = parentsOf(state, k.id).flatMap((p) => kids.filter((x) => parentsOf(state, x.id).some((y) => y.id === p.id))).filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
            const isHere = here.some((h) => h.childId === k.id && !h.pickedAt);
            const acc = childAccess(state, access, k);
            const allergy = state.childSafety.find((x) => x.id === k.id)?.allergies;
            return (
              <li key={k.id} className="rounded-2xl p-2 ring-1 ring-line">
                <div className="flex flex-wrap items-center gap-3"><Avatar person={k} size={40} /><span className="min-w-[10rem] flex-1"><b className="block">{fullName(k)}</b><span className="text-[13px] text-muted">{[ageOf(k.birthday) !== null && `${ageOf(k.birthday)} yrs`, ageGroupOf(state, k)?.name, parentsOf(state, k.id).map((p) => p.firstName).join(" & ")].filter(Boolean).join(" · ")}</span></span>
                  {allergy && (acc.safety ? <Badge tone="alert">⚠️ {allergy}</Badge> : <Badge tone="alert">⚠️</Badge>)}
                  {isHere ? <Badge tone="good"><Check size={13} /> Here</Badge> : <Button variant="primary" onClick={() => checkIn([k.id])}>Check in</Button>}</div>
                {sib.length > 1 && !sib.every((x) => here.some((h) => h.childId === x.id)) && <button type="button" onClick={() => checkIn(sib.map((x) => x.id))} className="ml-[52px] mt-2 rounded-xl bg-brand-soft px-3 py-1.5 text-[13px] font-medium text-brand">Check in all {sib.length} ({sib.map((x) => x.firstName).join(", ")}) with one code</button>}
              </li>
            );
          })}</ul>
          {q.trim().length >= 2 && !found.length && <p className="py-6 text-center text-sm text-muted">No child found. A parent can add their children from their Home (My family).</p>}
        </Panel>
      )}
      {tab === "here" && (here.length === 0 ? <Empty title="No children checked in today" body="Check children in as they arrive." icon={<Baby size={26} />} /> : (
        <div className="space-y-4">{[...groups.map((g) => g.name), undefined].map((g) => { const list = here.filter((h) => (h.ageGroup ?? undefined) === g && !h.pickedAt); if (!list.length) return null; return (
          <Panel key={g ?? "none"} title={`${g ?? "No age group"} (${list.length})`}>
            <ul className="divide-y divide-line">{list.map((h) => { const k = state.people.find((p) => p.id === h.childId)!; const par = parentsOf(state, k.id)[0]; const acc = childAccess(state, access, k); const al = state.childSafety.find((x) => x.id === k.id)?.allergies; return (
              <li key={h.id} className="flex flex-wrap items-center gap-3 py-2.5"><Avatar person={k} size={34} /><span className="flex-1"><b>{fullName(k)}</b>{al && <span className="ml-2 text-[12.5px] text-alert">⚠️ {acc.safety ? al : "allergy"}</span>}</span>
                {par && <a href={waLink(par.whatsapp ?? par.phone, `Hello ${par.firstName}, please come to the Children's Church door for ${k.firstName}.`)} target="_blank" rel="noreferrer"><Button className="py-1.5 text-[13px]"><Phone size={13} /> Call parent to the door</Button></a>}
                {par && <a href={telLink(par.phone)} className="text-[13px] text-brand">Ring</a>}</li>
            ); })}</ul>
          </Panel>
        ); })}</div>
      ))}
      {tab === "out" && (
        <Panel>
          <div className="flex gap-2"><input className={cx(inputCls, "py-3.5 text-center font-mono text-[22px] uppercase tracking-[0.3em]")} maxLength={4} value={code} onChange={(e) => setCode(e.target.value)} placeholder="CODE" aria-label="Pickup code" /><Button variant="primary" onClick={tryCode}><KeyRound size={16} /> Check</Button></div>
          {match && (
            <div className="mt-4 rounded-2xl bg-good-soft p-4">
              <p className="mb-2 text-[14px] font-semibold">Code matches. Release:</p>
              <ul className="space-y-1">{here.filter((h) => h.code === match.code && !h.pickedAt).map((h) => <li key={h.id} className="flex items-center gap-2"><Avatar person={state.people.find((p) => p.id === h.childId)} size={30} /><b>{fullName(state.people.find((p) => p.id === h.childId))}</b></li>)}</ul>
              {(() => { const k = state.people.find((p) => p.id === match.childId)!; const pk = state.childSafety.find((x) => x.id === k.id)?.pickup ?? []; return pk.length ? <p className="mt-2 text-[13px]">Also allowed to collect: {pk.map((x) => x.name).join(", ")}</p> : null; })()}
              <Button variant="primary" className="mt-3 w-full" onClick={() => release(match)}><LogOut size={15} /> Released to the parent</Button>
            </div>
          )}
          <p className="mt-3 text-[12.5px] text-muted">No match, no release. If a parent has lost the code, ask the Children&apos;s Church head.</p>
        </Panel>
      )}
      {tab === "in" && mode !== "phone" && <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-muted"><Printer size={13} /> A sticker with the code prints for the child and the parent.</p>}
    </div>
  );
}

/** Two matching stickers: one for the child, one for the parent. */
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
function printSticker(rawNames: string[], rawCode: string, rawChurch: string) {
  const names = rawNames.map(esc), code = esc(rawCode), church = esc(rawChurch);
  const w = window.open("", "_blank", "width=420,height=560");
  if (!w) return;
  const card = (who: string) => `<div style="border:2px dashed #333;border-radius:12px;padding:14px;margin:10px;font-family:system-ui;text-align:center"><div style="font-size:12px">${church} · ${who}</div><div style="font-size:20px;font-weight:700;margin:6px 0">${names.join(", ")}</div><div style="font-size:40px;letter-spacing:8px;font-family:monospace;font-weight:800">${code}</div><div style="font-size:11px">${new Date().toLocaleDateString("en-GB")}</div></div>`;
  w.document.write(`<html><body>${card("Child")}${card("Parent: keep this to collect")}<script>setTimeout(()=>print(),300)</script></body></html>`);
  w.document.close();
}
