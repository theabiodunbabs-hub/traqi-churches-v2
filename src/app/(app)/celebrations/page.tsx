"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Cake, Camera, Download, Monitor, Send, Settings2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { Badge, Button, Empty, Field, PageHeader, Panel, Tabs, Toggle, cx, inputCls, toast } from "@/components/ui";
import { CardChoices, CelebrationTile, MyCelebrationCard, PhotoCrop, cardDataFor, useAskForPhoto, useSavePhoto } from "@/components/celebrations";
import { CardPreview, downloadCard } from "@/components/celebration-card";
import { OCCASION, OCCASIONS, askWho, cardState, isOn, isOut, modeOf, namesOf, needsPhoto, publicOk, recordId, runsCards, sendAtOf, signOffOf, upcoming, type Celebration } from "@/lib/cards";
import { shortDate } from "@/lib/format";
import type { CardOccasion } from "@/lib/types";

export default function CelebrationsPage() { return <Suspense><Celebrations /></Suspense>; }
type Tab = "today" | "week" | "media" | "settings";
const lagosToday = () => new Date(Date.now() + 36e5).toISOString().slice(0, 10);

/** Round 15: celebration cards for birthdays, anniversaries and other special days. */
function Celebrations() {
  const q = useSearchParams();
  const { state, access, me } = useStore();
  const [tab, setTab] = useState<Tab>((q.get("tab") as Tab) || "today");
  const [choices, setChoices] = useState(false);
  if (!access || !me) return null;
  const staff = runsCards(state, access);
  const today = lagosToday();
  const todays = upcoming(state, today, 0);
  const week = upcoming(state, today, 7).filter((c) => c.date > today);
  if (!staff) return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Celebrations" sub="The church celebrates your special days with a card." actions={<Button onClick={() => setChoices(true)}><Settings2 size={15} /> My choices</Button>} />
      <MyCelebrationCard />
      <Empty title="Your cards show here" body="On your birthday or anniversary, your card appears here and on Home. A week before, we'll ask for a photo." icon={<Cake size={26} />} />
      {choices && <CardChoices personId={me.id} onClose={() => setChoices(false)} />}
    </div>
  );
  const photosNeeded = week.filter((c) => needsPhoto(state, c));
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Celebrations" sub={`Cards in your church's colours. Anything you don't hold goes out at ${sendAtOf(state)}.`}
        actions={<><Button onClick={() => setChoices(true)}><Settings2 size={15} /> My choices</Button><Link href="/display/celebrations" target="_blank" className="inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium ring-1 ring-line"><Monitor size={15} /> Sunday slide</Link></>} />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ key: "today", label: "Today", count: todays.length || undefined }, { key: "week", label: "This week", count: photosNeeded.length || undefined }, { key: "media", label: "For Media" }, { key: "settings", label: "Settings" }]} /></div>
      {tab === "today" && (todays.length ? <div className="space-y-3">{todays.map((c) => <CelebrationTile key={recordId(c)} c={c} staff />)}</div>
        : <Empty title="Nobody celebrating today" body={week.length ? `Next: ${namesOf(week[0])} on ${shortDate(week[0].date)}.` : "Birthdays and anniversaries show here on the day."} icon={<Cake size={26} />} />)}
      {tab === "week" && <Week list={week} />}
      {tab === "media" && <ForMedia list={todays} />}
      {tab === "settings" && <CardSettings />}
      {choices && <CardChoices personId={me.id} onClose={() => setChoices(false)} />}
    </div>
  );
}

function Week({ list }: { list: (Celebration & { inDays: number })[] }) {
  const { state } = useStore();
  const ask = useAskForPhoto();
  const savePhoto = useSavePhoto();
  const [photo, setPhoto] = useState<Celebration | null>(null);
  if (!list.length) return <Empty title="Nothing in the next 7 days" body="Upcoming birthdays and anniversaries show here, with who still needs a photo." icon={<Cake size={26} />} />;
  return (
    <>
      <div className="card overflow-hidden"><ul className="divide-y divide-line">{list.map((c) => { const need = needsPhoto(state, c); const req = state.cardRequests.find((r) => r.key === c.key && r.occasion === c.occasion && r.year === c.year); const who = askWho(state, c); return (
        <li key={recordId(c)} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="w-14 shrink-0 text-center"><p className="font-display text-[20px] font-semibold leading-none">{new Date(`${c.date}T12:00:00Z`).getUTCDate()}</p><p className="text-[12px] text-muted">{shortDate(c.date).split(" ")[1]}</p></div>
          <div className="min-w-0 flex-1"><b className="block truncate text-[15px]">{namesOf(c)}</b><span className="text-[13px] text-ink-soft">{OCCASION[c.occasion].one}{c.n ? ` · ${c.n}` : ""}{c.milestone ? " · milestone" : ""}</span></div>
          {need ? <Badge tone="glow">{req?.status === "open" ? "Asked for a photo" : "Needs a photo"}</Badge> : <Badge tone="good">Photo ready</Badge>}
          {need && <Button onClick={() => ask(c)}><Send size={15} /> {req ? "Ask again" : `Ask ${who[0]?.firstName ?? ""}`}</Button>}
          <Button onClick={() => setPhoto(c)}><Camera size={15} /> Upload</Button>
        </li>); })}</ul></div>
      <p className="mt-2 text-[12.5px] text-muted">Traqi reminds each person (a parent for a child, both spouses for an anniversary) 7 days before, and again 3 days before. “Ask” sends them a link that works without logging in.</p>
      {photo && <PhotoCrop onClose={() => setPhoto(null)} onDone={async (b) => { await savePhoto(photo, b, "staff"); setPhoto(null); }} />}
    </>
  );
}

function ForMedia({ list }: { list: Celebration[] }) {
  const { state } = useStore();
  const [busy, setBusy] = useState(false);
  const ok = list.filter((c) => isOut(cardState(state, c)) && publicOk(state, c));
  const not = list.filter((c) => !publicOk(state, c));
  const all = async () => {
    setBusy(true);
    for (const c of ok) { const el = document.getElementById(`m-${recordId(c).replace(/[^a-z0-9]/gi, "")}`); if (el) await downloadCard(el, namesOf(c).replace(/\W+/g, "-").toLowerCase()); }
    setBusy(false); toast(`${ok.length} card${ok.length === 1 ? "" : "s"} downloaded`);
  };
  return (
    <div className="space-y-4">
      <p className="text-[14px] text-ink-soft">Cards that are out today and that everyone on them agreed may be posted publicly (a parent agrees for a child).</p>
      {ok.length ? <>
        <Button variant="primary" disabled={busy} onClick={() => void all()}><Download size={15} /> {busy ? "Downloading…" : `Download all ${ok.length}`}</Button>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{ok.map((c) => <CardPreview key={recordId(c)} d={cardDataFor(state, c)} width={200} id={`m-${recordId(c).replace(/[^a-z0-9]/gi, "")}`} />)}</div>
      </> : <Empty title="Nothing to post yet" body="Cards show here once they're out and have public consent." icon={<Cake size={26} />} />}
      {not.length > 0 && <p className="text-[13px] text-muted">Not for public posting: {not.map((c) => namesOf(c)).join(", ")}.</p>}
    </div>
  );
}

function CardSettings() {
  const { state, updateChurch } = useStore();
  const cur = state.church.profile?.cards ?? {};
  const [v, setV] = useState({ on: Object.fromEntries(OCCASIONS.map((o) => [o, isOn(state, o)])) as Record<CardOccasion, boolean>, mode: Object.fromEntries(OCCASIONS.map((o) => [o, modeOf(state, o)])) as Record<CardOccasion, "mix" | "auto" | "approve">,
    sendAt: sendAtOf(state), signOff: cur.signOff ?? "", scripture: cur.scripture !== false });
  return (
    <div className="space-y-5">
      <Panel title="Occasions">
        <ul className="divide-y divide-line">{OCCASIONS.map((o) => (
          <li key={o} className="flex flex-wrap items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1"><Toggle on={v.on[o]} onChange={(x) => setV({ ...v, on: { ...v.on, [o]: x } })} label={OCCASION[o].label} /><p className="pl-1 text-[12.5px] text-muted">{OCCASION[o].photo}</p></div>
            {v.on[o] && <select className={cx(inputCls, "w-auto py-1.5")} value={v.mode[o]} onChange={(e) => setV({ ...v, mode: { ...v.mode, [o]: e.target.value as "mix" } })} aria-label={`How ${OCCASION[o].label} go out`}>
              <option value="mix">Review if you like; goes out at {v.sendAt}</option><option value="auto">Automatic</option><option value="approve">Wait for approval</option></select>}
          </li>))}</ul>
      </Panel>
      <Field label="Cards go out at"><input type="time" className={cx(inputCls, "w-40")} value={v.sendAt} onChange={(e) => setV({ ...v, sendAt: e.target.value })} /></Field>
      <Field label="Signed" hint={`Blank: “${signOffOf({ ...state, church: { ...state.church, profile: { ...state.church.profile, cards: { ...cur, signOff: undefined } } } } as typeof state)}”`}><input className={inputCls} value={v.signOff} onChange={(e) => setV({ ...v, signOff: e.target.value })} placeholder="With love from Pastor Ade and the Heirs family" /></Field>
      <Toggle on={v.scripture} onChange={(x) => setV({ ...v, scripture: x })} label="Add a scripture to Scripture cards (KJV)" />
      <p className="text-[13px] text-muted">Cards use your church&apos;s colour and logo from Settings › Church.</p>
      <Button variant="primary" onClick={() => { updateChurch({}, { cards: { on: v.on, mode: v.mode, sendAt: v.sendAt, signOff: v.signOff.trim() || undefined, scripture: v.scripture } }, "changed the celebration card settings"); toast("Saved"); }}>Save</Button>
    </div>
  );
}
