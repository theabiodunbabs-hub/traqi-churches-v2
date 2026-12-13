"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Cake, Camera, Check, Download, Monitor, Send, Settings2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { Badge, Button, Empty, Field, PageHeader, Panel, Tabs, Toggle, ToggleRow, cx, inputCls, toast } from "@/components/ui";
import { CardChoices, CelebrationTile, DesignGallery, MyCelebrationCard, PhotoCrop, cardDataFor, useAskForPhoto, useSavePhoto } from "@/components/celebrations";
import { CardPreview, downloadCard } from "@/components/celebration-card";
import { ALL_DESIGNS, COLOUR_STYLES, DESIGN_NAME, normDesign, OCCASION, OCCASIONS, askWho, poolFor, cardState, isOn, isOut, modeOf, namesOf, needsPhoto, photoFor, publicOk, recordId, runsCards, sendAtOf, signOffOf, upcoming, type Celebration } from "@/lib/cards";
import { shortDate } from "@/lib/format";
import type { CardDesign, CardOccasion } from "@/lib/types";
import type { Person } from "@/lib/types";

export default function CelebrationsPage() { return <Suspense><Celebrations /></Suspense>; }
type Tab = "today" | "week" | "designs" | "media" | "settings";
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
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ key: "today", label: "Today", count: todays.length || undefined }, { key: "week", label: "This week", count: photosNeeded.length || undefined }, { key: "designs", label: "Designs" }, { key: "media", label: "For Media" }, { key: "settings", label: "Settings" }]} /></div>
      {tab === "today" && (todays.length ? <div className="space-y-3">{todays.map((c) => <CelebrationTile key={recordId(c)} c={c} staff />)}</div>
        : <Empty title="Nobody celebrating today" body={week.length ? `Next: ${namesOf(week[0])} on ${shortDate(week[0].date)}.` : "Birthdays and anniversaries show here on the day."} icon={<Cake size={26} />} />)}
      {tab === "week" && <Week list={week} />}
      {tab === "designs" && <Designs />}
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
        <li key={recordId(c)} className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
          {/* Date, name and occasion always get the full width on a phone; the buttons go underneath */}
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="w-12 shrink-0 text-center"><p className="font-display text-[20px] font-semibold leading-none">{new Date(`${c.date}T12:00:00Z`).getUTCDate()}</p><p className="text-[12px] text-muted">{shortDate(c.date).split(" ")[1]}</p></div>
            <div className="min-w-0 flex-1">
              <b className="block text-[15px] leading-snug [overflow-wrap:anywhere]">{namesOf(c)}</b>
              <span className="text-[13px] text-ink-soft">{OCCASION[c.occasion].one}{c.n ? ` · ${c.n}` : ""}{c.milestone ? " · milestone" : ""}</span>
            </div>
            {need ? <Badge tone="glow">{req?.status === "open" ? "Asked for a photo" : "Needs a photo"}</Badge> : <Badge tone="good">Photo ready</Badge>}
          </div>
          <div className="flex flex-wrap gap-2 min-[420px]:pl-[60px] sm:pl-0">
            {need && <Button onClick={() => ask(c)}><Send size={15} /> {req ? "Ask again" : `Ask ${who[0]?.firstName ?? ""}`}</Button>}
            <Button onClick={() => setPhoto(c)}><Camera size={15} /> Upload</Button>
          </div>
        </li>); })}</ul></div>
      <p className="mt-2 text-[12.5px] text-muted">Traqi reminds each person (a parent for a child, both spouses for an anniversary) 7 days before, and again 3 days before. “Ask” sends them a link that works without logging in.</p>
      {photo && <PhotoCrop onClose={() => setPhoto(null)} onDone={async (b) => { await savePhoto(photo, b, "staff"); setPhoto(null); }} />}
    </>
  );
}

/** See every design with a real member's card, pick the colour style, and choose which designs the church offers. */
function Designs() {
  const { state, me, updateChurch } = useStore();
  const today = lagosToday();
  const ons = OCCASIONS.filter((o) => isOn(state, o));
  const [occ, setOcc] = useState<CardOccasion>(ons[0] ?? "birthday");
  const [photo, setPhoto] = useState(true);
  const [milestone, setMilestone] = useState(false);
  const cur = state.church.profile?.cards;
  const [on, setOn] = useState<CardDesign[]>((cur?.designs?.map(normDesign).filter(Boolean) as CardDesign[] | undefined) ?? ALL_DESIGNS);
  const [colour, setColour] = useState<string | undefined>(cur?.colour);
  const soonest = useMemo(() => {
    const m = new Map<CardOccasion, Celebration>();
    for (const c of upcoming(state, today, 60)) if (!m.has(c.occasion) || (!photoFor(state, m.get(c.occasion)!) && photoFor(state, c))) m.set(c.occasion, c);
    return m;
  }, [state, today]);
  if (!me) return null;
  const real = soonest.get(occ);
  const sample: Celebration = real ?? sampleFor(occ, me, state.people);
  const c = { ...sample, milestone: milestone && occ !== "child_birthday" };
  const pool = poolFor(c);
  // Draw the previews with the colour being tried, before it's saved
  const preview = { ...state, church: { ...state.church, profile: { ...state.church.profile!, cards: { ...cur, colour } } } };
  const forDay = poolFor({ occasion: occ, milestone: false });
  const offered = forDay.some((d) => on.includes(d)) ? forDay.filter((d) => on.includes(d)) : forDay;
  const toggle = (d: CardDesign) => setOn(on.includes(d) ? on.filter((x) => x !== d) : [...on, d]);
  const save = () => { updateChurch({}, { cards: { ...cur, colour, designs: on.length === ALL_DESIGNS.length ? undefined : on } }, "changed the card designs and colours"); toast("Saved"); };
  const brand = state.church.profile?.color ?? "#5b3df5";
  const swatch = (hex: string | undefined, name: string) => {
    const sel = colour === hex;
    return (
      <button key={name} type="button" onClick={() => setColour(hex)} aria-pressed={sel} className="flex flex-col items-center gap-1 text-[12px]">
        <span className={cx("grid h-10 w-10 place-items-center rounded-full ring-2 ring-offset-2", sel ? "ring-brand" : "ring-transparent")} style={{ background: hex ?? brand }}>{sel && <Check size={16} className="text-white" />}</span>
        <span className={cx("max-w-16 text-center leading-tight", sel ? "font-semibold text-ink" : "text-muted")}>{name}</span>
      </button>
    );
  };
  return (
    <div className="space-y-4">
      <p className="text-[14px] text-ink-soft">This is how each card will look. {real ? `Shown with ${namesOf(real)}'s ${OCCASION[occ].one.toLowerCase()} on ${shortDate(real.date)}.` : "Shown with a sample, since nobody has this day in the next 60 days."} Members pick from the designs you offer.</p>
      <div className="flex flex-wrap gap-2">{ons.map((o) => (
        <button key={o} type="button" onClick={() => setOcc(o)} className={cx("rounded-full px-3 py-1.5 text-[13.5px] ring-1", o === occ ? "bg-brand text-white ring-brand" : "ring-line")}>{OCCASION[o].one}</button>))}</div>
      <div className="grid gap-2 sm:max-w-md">
        <ToggleRow on={photo} onChange={setPhoto} label="With a photo" hint="Without one, the card shows the full name in lettering." />
        {occ !== "child_birthday" && <ToggleRow on={milestone} onChange={setMilestone} label={occ === "anniversary" ? "A milestone year (e.g. 25th)" : "A milestone (e.g. 40th)"} />}
      </div>
      <Panel title="Colour style">
        <div className="flex flex-wrap gap-3">
          {swatch(undefined, "Church colour")}
          {COLOUR_STYLES.map((x) => swatch(x.hex, x.name))}
          <label className="flex flex-col items-center gap-1 text-[12px] text-muted">
            <span className={cx("relative grid h-10 w-10 place-items-center overflow-hidden rounded-full ring-2 ring-offset-2", colour && !COLOUR_STYLES.some((x) => x.hex === colour) ? "ring-brand" : "ring-line")} style={{ background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }}>
              <input type="color" aria-label="Choose any colour" className="absolute inset-0 cursor-pointer opacity-0" value={colour ?? brand} onChange={(e) => setColour(e.target.value)} />
            </span>Any colour
          </label>
        </div>
        <p className="mt-2 text-[12.5px] text-muted">Every card takes this colour. Logo and church name stay on every card.</p>
      </Panel>
      {photo && !photoFor(state, c) && <p className="text-[12.5px] text-glow-ink">{real ? `${namesOf(real)} has no photo yet, so these show the name in lettering.` : "The sample has no photo, so these show the name in lettering."}</p>}
      <DesignGallery s={preview} c={c} options={milestone ? pool : forDay} noPhoto={!photo} width={156} />
      <Panel title="Designs you offer">
        <div className="flex flex-wrap gap-2">{ALL_DESIGNS.map((d) => (
          <button key={d} type="button" onClick={() => toggle(d)} aria-pressed={on.includes(d)} className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13.5px] ring-1", on.includes(d) ? "bg-brand-soft text-brand ring-brand/40" : "text-muted ring-line line-through")}>
            {on.includes(d) && <Check size={14} />}{DESIGN_NAME[d]}</button>))}</div>
        <p className="mt-2 text-[12.5px] text-muted">For {OCCASION[occ].one.toLowerCase()}: {offered.map((d) => DESIGN_NAME[d]).join(", ")}. If you untick every design for a day, all of them stay on.</p>
      </Panel>
      <Button variant="primary" onClick={save}>Save colour and designs</Button>
    </div>
  );
}
/** A stand-in card when no real one is coming up. */
function sampleFor(occ: CardOccasion, me: Person, people: Person[]): Celebration {
  const kid = people.find((p) => p.isChild && !p.removed);
  const partner = people.find((p) => p.id !== me.id && p.householdId && p.householdId === me.householdId && !p.isChild);
  const who = occ === "child_birthday" && kid ? [kid] : occ === "anniversary" && partner ? [me, partner] : [me];
  const n = { birthday: 35, child_birthday: 7, teen_birthday: 15, anniversary: 12, salvation: 8, baptism: 5 }[occ];
  return { key: who.map((p) => p.id).join("|"), occasion: occ, people: who, date: lagosToday(), year: Number(lagosToday().slice(0, 4)), n, milestone: false };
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
            <div className="min-w-0 flex-1"><ToggleRow on={v.on[o]} onChange={(x) => setV({ ...v, on: { ...v.on, [o]: x } })} label={OCCASION[o].label} hint={OCCASION[o].photo} /></div>
            {v.on[o] && <select className={cx(inputCls, "w-auto py-1.5")} value={v.mode[o]} onChange={(e) => setV({ ...v, mode: { ...v.mode, [o]: e.target.value as "mix" } })} aria-label={`How ${OCCASION[o].label} go out`}>
              <option value="mix">Review if you like; goes out at {v.sendAt}</option><option value="auto">Automatic</option><option value="approve">Wait for approval</option></select>}
          </li>))}</ul>
      </Panel>
      <Field label="Cards go out at"><input type="time" className={cx(inputCls, "w-40")} value={v.sendAt} onChange={(e) => setV({ ...v, sendAt: e.target.value })} /></Field>
      <Field label="Signed" hint={`Blank: “${signOffOf({ ...state, church: { ...state.church, profile: { ...state.church.profile, cards: { ...cur, signOff: undefined } } } } as typeof state)}”`}><input className={inputCls} value={v.signOff} onChange={(e) => setV({ ...v, signOff: e.target.value })} placeholder="With love from Pastor Ade and the Heirs family" /></Field>
      <ToggleRow on={v.scripture} onChange={(x) => setV({ ...v, scripture: x })} label="Add a scripture to Scripture cards (KJV)" />
      <p className="text-[13px] text-muted">Cards use your church&apos;s colour and logo from Settings › Church.</p>
      <Button variant="primary" onClick={() => { updateChurch({}, { cards: { ...cur, on: v.on, mode: v.mode, sendAt: v.sendAt, signOff: v.signOff.trim() || undefined, scripture: v.scripture } }, "changed the celebration card settings"); toast("Saved"); }}>Save</Button>
    </div>
  );
}
