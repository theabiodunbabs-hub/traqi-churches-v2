"use client";

import { useState } from "react";
import { Plus, Save, Trash2, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button, Field, PageHeader, Panel, Toggle, cx, inputCls, toast } from "@/components/ui";
import { DEFAULT_LABELS } from "@/lib/testimonies";
import { DEFAULT_AGE_GROUPS } from "@/lib/family";
import { fullName } from "@/lib/format";
import type { AgeGroup, ChildrenSetup, EquipmentSetup } from "@/lib/types";

/** Round 13 settings: stock-taking and gate passes, testimony labels and live slots, Children's Church age groups and pickup codes, the drift warning. */
export default function ResourcesSettings() {
  const { state, access, updateChurch } = useStore();
  const p = state.church.profile;
  const [eq, setEq] = useState<EquipmentSetup>(() => ({ stockEvery: 3, newDays: 60, ...(p?.equipment ?? {}) }));
  const [labels, setLabels] = useState<string[]>(p?.testimonies?.labels ?? DEFAULT_LABELS);
  const [per, setPer] = useState<number | undefined>(p?.testimonies?.perService);
  const [kids, setKids] = useState<ChildrenSetup>(() => ({ pickup: "both", ...(p?.children ?? {}), ageGroups: p?.children?.ageGroups?.length ? p.children.ageGroups : DEFAULT_AGE_GROUPS }));
  const [driftOff, setDriftOff] = useState(!!p?.drift?.off);
  const [label, setLabel] = useState("");
  if (!access) return null;
  const depts = state.groups.filter((g) => g.kind === "department");
  const kidsDept = state.groups.find((g) => g.tags?.includes("children"));
  const units = state.groups.filter((g) => kidsDept && g.parentId === kidsDept.id);
  const save = () => {
    updateChurch({}, { equipment: eq, testimonies: { labels, perService: per }, children: kids, drift: { off: driftOff } }, "updated resources, testimonies and children settings");
    toast("Saved");
  };
  const setAG = (i: number, patch: Partial<AgeGroup>) => setKids({ ...kids, ageGroups: kids.ageGroups!.map((g, j) => (j === i ? { ...g, ...patch } : g)) });
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Resources, testimonies and children" sub="Set once; change any time." actions={<Button variant="primary" onClick={save}><Save size={15} /> Save</Button>} />
      <Panel title="Stock-taking">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Every (months)" hint="Quarterly unless you change it."><input type="number" min={1} max={24} className={inputCls} value={eq.stockEvery ?? 3} onChange={(e) => setEq({ ...eq, stockEvery: Number(e.target.value) || 3 })} /></Field>
          <Field label="Ask “Is it still new?” after (days)"><input type="number" min={7} className={inputCls} value={eq.newDays ?? 60} onChange={(e) => setEq({ ...eq, newDays: Number(e.target.value) || 60 })} /></Field>
        </div>
        <p className="mb-2 mt-4 text-[14px] font-medium">A department with its own period (optional)</p>
        <ul className="space-y-2">{Object.entries(eq.groupEvery ?? {}).map(([gid, m]) => (
          <li key={gid} className="grid grid-cols-[1fr_6rem_2rem] gap-2"><span className="self-center text-[14px]">{state.groups.find((g) => g.id === gid)?.name}</span>
            <input type="number" min={1} className={inputCls} value={m} onChange={(e) => setEq({ ...eq, groupEvery: { ...eq.groupEvery, [gid]: Number(e.target.value) || 1 } })} aria-label="Months" />
            <button type="button" aria-label="Remove" onClick={() => { const g = { ...eq.groupEvery }; delete g[gid]; setEq({ ...eq, groupEvery: g }); }}><Trash2 size={15} className="text-muted" /></button></li>
        ))}</ul>
        <select className={cx(inputCls, "mt-2 max-w-xs")} value="" onChange={(e) => e.target.value && setEq({ ...eq, groupEvery: { ...(eq.groupEvery ?? {}), [e.target.value]: 1 } })}><option value="">+ Add a department</option>{depts.filter((g) => !eq.groupEvery?.[g.id]).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      </Panel>
      <Panel title="Borrowing and gate passes">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Who checks gate passes" hint="Usually Security."><select className={inputCls} value={eq.gateGroupId ?? ""} onChange={(e) => setEq({ ...eq, gateGroupId: e.target.value || undefined })}><option value="">A team I choose below</option>{depts.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
          <Field label="External loans above this also need the Lead Pastor (₦)" hint="Leave empty for no limit."><input type="number" className={inputCls} value={eq.leadAbove ?? ""} onChange={(e) => setEq({ ...eq, leadAbove: e.target.value ? Number(e.target.value) : undefined })} /></Field>
        </div>
        {!eq.gateGroupId && (
          <div className="mt-3"><p className="mb-1.5 text-[14px] font-medium">Gate team</p>
            <div className="flex flex-wrap gap-1.5">{(eq.gateTeam ?? []).map((id) => <span key={id} className="flex items-center gap-1 rounded-full bg-page px-3 py-1.5 text-[13.5px] ring-1 ring-line">{fullName(state.people.find((x) => x.id === id))}<button type="button" aria-label="Remove" onClick={() => setEq({ ...eq, gateTeam: eq.gateTeam!.filter((x) => x !== id) })}><X size={13} /></button></span>)}</div>
            <select className={cx(inputCls, "mt-2 max-w-xs")} value="" onChange={(e) => e.target.value && setEq({ ...eq, gateTeam: [...(eq.gateTeam ?? []), e.target.value] })}><option value="">+ Add someone</option>{state.people.filter((x) => !x.isChild && !x.outsider && !(eq.gateTeam ?? []).includes(x.id) && x.stage !== "first_timer").map((x) => <option key={x.id} value={x.id}>{fullName(x)}</option>)}</select>
          </div>
        )}
      </Panel>
      <Panel title="Testimonies">
        <p className="mb-2 text-[14px] font-medium">Labels</p>
        <div className="flex flex-wrap gap-1.5">{labels.map((l) => <span key={l} className="flex items-center gap-1 rounded-full bg-page px-3 py-1.5 text-[13.5px] ring-1 ring-line">{l}<button type="button" aria-label={`Remove ${l}`} onClick={() => setLabels(labels.filter((x) => x !== l))}><X size={13} /></button></span>)}</div>
        <div className="mt-2 flex max-w-sm gap-2"><input className={inputCls} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Add a label" /><Button onClick={() => { if (label.trim()) { setLabels([...labels, label.trim()]); setLabel(""); } }}><Plus size={14} /> Add</Button></div>
        <div className="mt-4 max-w-xs"><Field label="People sharing live per service (limit)" hint="Leave empty for no limit."><input type="number" min={1} className={inputCls} value={per ?? ""} onChange={(e) => setPer(e.target.value ? Number(e.target.value) : undefined)} /></Field></div>
      </Panel>
      <Panel title="Children's Church">
        <p className="mb-2 text-[14px] font-medium">Age groups</p>
        <ul className="space-y-2">{kids.ageGroups!.map((g, i) => (
          <li key={g.id} className="grid grid-cols-[1fr_4rem_4rem_1fr_2rem] items-center gap-2">
            <input className={inputCls} value={g.name} onChange={(e) => setAG(i, { name: e.target.value })} aria-label="Name" />
            <input type="number" min={0} className={inputCls} value={g.from} onChange={(e) => setAG(i, { from: Number(e.target.value) })} aria-label="From age" />
            <input type="number" min={0} className={inputCls} value={g.to} onChange={(e) => setAG(i, { to: Number(e.target.value) })} aria-label="To age" />
            <select className={inputCls} value={g.unitId ?? ""} onChange={(e) => setAG(i, { unitId: e.target.value || undefined })} aria-label="Teachers' unit"><option value="">Teachers: all of Children&apos;s Church</option>{units.map((u) => <option key={u.id} value={u.id}>Teachers: {u.name}</option>)}</select>
            <button type="button" aria-label="Remove" onClick={() => setKids({ ...kids, ageGroups: kids.ageGroups!.filter((_, j) => j !== i) })}><Trash2 size={15} className="text-muted" /></button>
          </li>
        ))}</ul>
        <button type="button" className="mt-2 text-sm font-medium text-brand" onClick={() => setKids({ ...kids, ageGroups: [...kids.ageGroups!, { id: `ag${Date.now()}`, name: "New group", from: 0, to: 17 }] })}>+ Add an age group</button>
        <p className="mb-1.5 mt-4 text-[14px] font-medium">Pickup codes</p>
        <div className="flex flex-wrap gap-1.5">{([["sticker", "Printed stickers"], ["phone", "On the parent's phone"], ["both", "Both"]] as const).map(([k, l]) => <button type="button" key={k} onClick={() => setKids({ ...kids, pickup: k })} className={cx("min-h-10 rounded-full px-4 text-[13.5px] ring-1", kids.pickup === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{l}</button>)}</div>
      </Panel>
      <Panel title="Drifting-away warning">
        <label className="flex items-center gap-3"><span className="flex-1 text-[14px]">Switch off the drifting-away warning<span className="block text-[12.5px] text-muted">It looks at attendance against each person&apos;s own pattern, missed department meetings, stalled classes and unanswered calls.</span></span><Toggle label="Off" on={driftOff} onChange={setDriftOff} /></label>
      </Panel>
    </div>
  );
}
