"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FileDown, Link2, Plus, Sparkle } from "lucide-react";
import { useStore } from "@/lib/store";
import { Badge, Button, Empty, PageHeader, Panel, Stat, Tabs, cx, toast } from "@/components/ui";
import { TestimonyDetail, TestimonyForm, testimoniesPdf } from "@/components/testimony";
import { TestimonyLinkSheet } from "@/components/testimony-link";
import { ago, fullName, shortDate } from "@/lib/format";
import { SHARE, STATUS, collate, fruit, handlesTestimonies, makesTestimonyLinks, thisMonth, wordFruit } from "@/lib/testimonies";
import type { Testimony } from "@/lib/types";

export default function TestimoniesPage() { return <Suspense><Testimonies /></Suspense>; }

type Tab = "new" | "scheduled" | "shared" | "all" | "fruit" | "mine";
/** Round 13: testimonies. Everyone shares; the admin and the pastorate see them all and schedule them. */
function Testimonies() {
  const q = useSearchParams();
  const { state, access, me } = useStore();
  const [sharing, setSharing] = useState(q.has("new"));
  const [open, setOpen] = useState<string | null>(q.get("id"));
  const [tab, setTab] = useState<Tab>("new");
  const [picked, setPicked] = useState<string[]>([]);
  const [linking, setLinking] = useState(q.has("link"));
  if (!access || !me) return null;
  const staff = handlesTestimonies(access);
  const mine = state.testimonies.filter((t) => t.personId === me.id || t.byId === me.id).sort((a, b) => b.at.localeCompare(a.at));
  const list = !staff ? mine : (tab === "new" ? state.testimonies.filter((t) => !t.slot && t.status === "new") : tab === "scheduled" ? state.testimonies.filter((t) => t.status === "scheduled") : tab === "shared" ? state.testimonies.filter((t) => t.status === "shared" || t.status === "celebrated") : tab === "mine" ? mine : state.testimonies)
    .sort((a, b) => (tab === "scheduled" ? (a.slot?.date ?? "").localeCompare(b.slot?.date ?? "") : b.at.localeCompare(a.at)));
  const m = thisMonth(); const fr = fruit(state, m.from, m.to); const wf = wordFruit(state);
  const pdf = async (ids: string[]) => {
    const rows = collate(state, state.testimonies.filter((t) => ids.includes(t.id)));
    if (!rows.length) return toast("Choose testimonies first");
    await testimoniesPdf(state.church.name, rows, (id) => state.events.find((e) => e.id === id)?.title);
  };
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Testimonies" sub={staff ? "Read, schedule and celebrate what God is doing." : "What has God done? Share it with the pastors."}
        actions={<>{makesTestimonyLinks(state, access) && <Button onClick={() => setLinking(true)}><Link2 size={16} /> Get a link</Button>}<Button variant="primary" onClick={() => setSharing(true)}><Plus size={16} /> Share a testimony</Button></>} />
      {staff && <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[
        { key: "new", label: "New", count: state.testimonies.filter((t) => !t.slot && t.status === "new").length }, { key: "scheduled", label: "Scheduled", count: state.testimonies.filter((t) => t.status === "scheduled").length },
        { key: "shared", label: "Shared" }, { key: "all", label: "All" }, { key: "fruit", label: "Fruit" }, { key: "mine", label: "Mine" }]} /></div>}
      {staff && tab === "fruit" ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Stat n={fr.count} label="This month" tone="good" /><Stat n={state.testimonies.length} label="All time" />{fr.byLabel.slice(0, 2).map(([l, n]) => <Stat key={l} n={n} label={l} />)}</div>
          {fr.summaries.length > 0 && <Panel title="This month"><ul className="space-y-1.5 text-[14.5px]">{fr.summaries.map((s, i) => <li key={i}>“{s}”</li>)}</ul></Panel>}
          {wf.sundays.length > 0 && <Panel title="Prophetic words that bore fruit"><ul className="divide-y divide-line">{wf.sundays.slice(0, 8).map(([d, n]) => <li key={d} className="flex justify-between py-2 text-[14px]"><span>{shortDate(d)}</span><b>{n} testimon{n === 1 ? "y" : "ies"}</b></li>)}</ul></Panel>}
          {wf.pastors.length > 0 && <Panel title="From pastors' words"><ul className="divide-y divide-line">{wf.pastors.map(([id, n]) => <li key={id} className="flex justify-between py-2 text-[14px]"><span>{fullName(state.people.find((p) => p.id === id))}</span><b>{n}</b></li>)}</ul></Panel>}
          <Panel title="By programme"><ul className="divide-y divide-line">{state.events.map((e) => ({ e, n: state.testimonies.filter((t) => t.triggers.some((x) => x.eventId === e.id)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).map(({ e, n }) => <li key={e.id} className="flex justify-between py-2 text-[14px]"><span>{e.title}</span><b>{n}</b></li>)}</ul></Panel>
        </div>
      ) : list.length === 0 ? (
        <Empty title={staff ? "Nothing here" : "No testimonies yet"} body={staff ? "Testimonies people share show here." : "When God does something, share it: write it or record a voice note."} icon={<Sparkle size={26} />} />
      ) : (
        <>
          {staff && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="flex-1 text-[13px] text-muted">{picked.length ? `${picked.length} chosen` : "Tick to choose, then download an A4 PDF"}</span>
              {picked.length > 0 && <Button onClick={() => setPicked([])}>Clear</Button>}
              <Button onClick={() => void pdf(picked.length ? picked : list.map((t) => t.id))}><FileDown size={15} /> A4 PDF{picked.length ? "" : ` (all ${list.length})`}</Button>
            </div>
          )}
          <ul className="space-y-2.5">{list.map((t) => <Row key={t.id} t={t} staff={staff} on={picked.includes(t.id)} onPick={() => setPicked(picked.includes(t.id) ? picked.filter((x) => x !== t.id) : [...picked, t.id])} onOpen={() => setOpen(t.id)} />)}</ul>
        </>
      )}
      {linking && <TestimonyLinkSheet onClose={() => setLinking(false)} />}
      {sharing && <TestimonyForm onClose={() => setSharing(false)} />}
      {open && <TestimonyDetail id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Row({ t, staff, on, onPick, onOpen }: { t: Testimony; staff: boolean; on: boolean; onPick: () => void; onOpen: () => void }) {
  const { state } = useStore();
  const p = state.people.find((x) => x.id === t.personId);
  return (
    <li className="card flex items-center gap-3 p-3.5">
      {staff && <button type="button" role="checkbox" aria-checked={on} aria-label="Choose" onClick={onPick} className={cx("flex size-6 shrink-0 items-center justify-center rounded-md", on ? "bg-brand text-white" : "ring-1 ring-line")}>{on && "✓"}</button>}
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left">
        <span className="min-w-[12rem] flex-1"><b className="block truncate">{t.summary}</b><span className="text-[13px] text-muted">{[staff && p && fullName(p), t.labels.join(", "), ago(t.at)].filter(Boolean).join(" · ")}</span></span>
        {t.slot && <Badge tone="brand">{shortDate(t.slot.date)}</Badge>}
        {t.reply?.status === "cant" && <Badge tone="alert">Can&apos;t make it</Badge>}
        {t.reply?.status === "confirmed" && <Badge tone="good">Confirmed</Badge>}
        <span className="text-[16px]" title={SHARE[t.share].label}>{SHARE[t.share].icon}</span>
        <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>
      </button>
    </li>
  );
}
