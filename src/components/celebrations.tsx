"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Check, Download, Eye, ImagePlus, Move, Palette, Pause, Play, RotateCcw, Send, Upload } from "lucide-react";
import { useStore } from "@/lib/store";
import { Badge, Button, Sheet, Toggle, ToggleRow, cx, inputCls, toast } from "./ui";
import { CUTOUT_DESIGNS, CardPreview, downloadCard, shareCard, type CardData } from "./celebration-card";
import { WhatsAppIcon } from "./care";
import { LIVE } from "@/lib/supabase";
import { uploadFileLive } from "@/lib/live";
import { SITE } from "@/lib/invite-link";
import { fullName, shortDate, waLink } from "@/lib/format";
import {
  DESIGN_NAME, OCCASION, SCRIPTURE, anniversaryName, askWho, cardState, defaultMessage, cardColourOf, designFor, designOf, designsOffered, isOut, namesOf, needsPhoto, occasionsOf, paletteFrom, pickedDesign,
  photoFor, prefsOf, publicOk, recordId, recordOf, runsCards, showsAge, signOffOf, upcoming as upcomingFor, type CardState, type Celebration,
} from "@/lib/cards";
import type { SeedState } from "@/lib/seed";
import type { CardDesign, CardOccasion, CardPhoto, CelebrationCard, PhotoFit } from "@/lib/types";

/** Everything a card shows, from the church, the person, this year's choices and the photo. */
export function cardDataFor(s: SeedState, c: Celebration, over: { design?: CardDesign; message?: string; noPhoto?: boolean } = {}): CardData {
  const rec = recordOf(s, c);
  const ph = photoFor(s, c);
  const design = designOf(s, c, over.design);
  const real = ph && !("fallback" in ph) ? ph : undefined;
  const heading = c.occasion === "anniversary" && c.n && anniversaryName(c.n) && c.milestone ? ["Happy", `${anniversaryName(c.n)} Anniversary`] as [string, string] : OCCASION[c.occasion].heading;
  return {
    design, occasion: c.occasion, fit: real?.fits?.[design], plain: real?.plain, palette: paletteFrom(cardColourOf(s)), date: c.date,
    heading, names: c.people.length === 2 && c.people[0].lastName !== c.people[1].lastName ? c.people.map(fullName).join(" & ") : c.occasion === "anniversary" ? namesOf(c) : fullName(c.people[0]),
    message: over.message ?? rec?.message ?? defaultMessage(c, s.church.name), signOff: signOffOf(s),
    church: { name: s.church.name, logo: s.church.profile?.logo }, photo: over.noPhoto ? undefined : ph?.url,
    n: c.n, showN: showsAge(s, c), scripture: s.church.profile?.cards?.scripture === false ? null : SCRIPTURE[c.occasion],
    badge: c.occasion === "anniversary" && c.n ? anniversaryName(c.n) : undefined,
  };
}
export const STATE_LABEL: Record<CardState, { label: string; tone: "neutral" | "good" | "glow" | "alert" | "brand" }> = {
  held: { label: "Held back", tone: "alert" }, waiting: { label: "Waiting for approval", tone: "glow" }, scheduled: { label: "Goes out automatically", tone: "brand" },
  approved: { label: "Approved", tone: "good" }, sent: { label: "Sent", tone: "good" }, shared: { label: "Shared", tone: "good" },
};
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 56]).join("");
const fileName = (c: Celebration) => `${namesOf(c).replace(/[^a-z0-9]+/gi, "-")}-${OCCASION[c.occasion].heading[1].replace(/\s+/g, "-")}`.toLowerCase();

// ---------------------------------------------------------------- Photos
/** Choose, frame (zoom and move) and save a 4:5 photo. */
export function PhotoCrop({ onDone, onClose, title = "Add a photo" }: { onDone: (blob: Blob) => Promise<void>; onClose: () => void; title?: string }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [z, setZ] = useState(1); const [x, setX] = useState(0); const [y, setY] = useState(0);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const W = 960, H = 1200;
  useEffect(() => {
    const cv = canvas.current; if (!cv || !img) return;
    const ctx = cv.getContext("2d")!; const k = Math.max(W / img.width, H / img.height) * z;
    const w = img.width * k, h = img.height * k;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, (W - w) / 2 + x * (w - W) / 2, (H - h) / 2 + y * (h - H) / 2, w, h);
  }, [img, z, x, y]);
  const pick = (f?: File) => {
    if (!f) return; if (!f.type.startsWith("image/")) return toast("Choose a photo");
    const im = new Image(); im.onload = () => { setImg(im); setZ(1); setX(0); setY(0); }; im.src = URL.createObjectURL(f);
  };
  const save = async () => {
    const cv = canvas.current; if (!cv) return;
    setBusy(true);
    try { const b = await new Promise<Blob>((res, rej) => cv.toBlob((bb) => (bb ? res(bb) : rej(new Error("Couldn't save the photo"))), "image/jpeg", 0.85)); await onDone(b); }
    catch (e) { toast(e instanceof Error ? e.message : "That didn't work"); }
    setBusy(false);
  };
  return (
    <Sheet open onClose={onClose} title={title} footer={img ? <Button variant="primary" className="w-full py-3" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Use this photo"}</Button> : undefined}>
      <div className="space-y-4">
        {!img ? (
          <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl bg-page text-center ring-1 ring-dashed ring-line">
            <ImagePlus size={30} className="text-brand" /><b>Choose a photo</b><span className="px-6 text-[13px] text-muted">A clear, bright photo where faces are easy to see works best.</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
        ) : (
          <>
            <canvas ref={canvas} width={W} height={H} className="mx-auto w-full max-w-[260px] rounded-2xl ring-1 ring-line" />
            {[["Zoom", z, setZ, 1, 3], ["Left and right", x, setX, -1, 1], ["Up and down", y, setY, -1, 1]].map(([l, v, set, min, max]) => (
              <label key={l as string} className="block text-[13.5px]">{l as string}<input type="range" min={min as number} max={max as number} step={0.01} value={v as number} onChange={(e) => (set as (n: number) => void)(Number(e.target.value))} className="w-full" /></label>))}
            <label className="text-[13.5px] font-medium text-brand">Choose another<input type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} /></label>
          </>
        )}
      </div>
    </Sheet>
  );
}
const blobUrl = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(b); });
/** Save an occasion photo (kept apart from the profile picture). */
export function useSavePhoto() {
  const { me, put, newId } = useStore();
  return async (c: Pick<Celebration, "key" | "occasion" | "year">, blob: Blob, via: CardPhoto["via"]) => {
    if (!me) return;
    const url = LIVE ? await uploadFileLive(blob, "cards", "jpg") : await blobUrl(blob);
    put("cardPhotos", { id: newId("cp"), key: c.key, occasion: c.occasion, year: c.year, url, byId: me.id, at: new Date().toISOString(), via }, "added a photo for a celebration card");
    toast("Photo saved");
  };
}
/** A link that uploads the photo without logging in, sent to whoever should send it. */
export function useAskForPhoto() {
  const { state, me, put, newId } = useStore();
  return (c: Celebration) => {
    if (!me) return;
    const existing = state.cardRequests.find((r) => r.key === c.key && r.occasion === c.occasion && r.year === c.year && r.status === "open");
    const t = existing?.token ?? token();
    const who = askWho(state, c);
    if (!existing) put("cardRequests", { id: newId("rq"), token: t, key: c.key, occasion: c.occasion, date: c.date, year: c.year, askedIds: who.map((p) => p.id), status: "open", at: new Date().toISOString(), byId: me.id }, `asked for a photo for ${namesOf(c)}'s card`);
    const link = `${SITE}/card-photo/${t}`;
    const subject = c.occasion === "child_birthday" ? `${c.people[0].firstName}'s birthday` : c.occasion === "anniversary" ? "your anniversary" : c.occasion.includes("birthday") ? "your birthday" : "your special day";
    const text = `Hello! ${state.church.name} would love to celebrate ${subject} on ${shortDate(c.date)} with a card. Please send us a ${c.occasion === "anniversary" ? "photo of you both (or the family)" : "nice photo"} here: ${link}`;
    const to = who[0];
    window.open(to ? waLink(to.whatsapp || to.phone, text) : `https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  };
}

// ---------------------------------------------------------------- Seeing and picking designs
/** Every design on offer, drawn with the real names, photo and colours, so people choose by seeing. */
export function DesignGallery({ s, c, value, onPick, options, auto, autoDesign, width = 148, noPhoto }: {
  /** Draw with these choices instead of what's saved. */ s?: SeedState; c: Celebration; value?: CardDesign; onPick?: (d: CardDesign | undefined) => void; options: CardDesign[];
  /** Show a "let the church choose" tile, which picks undefined and shows autoDesign. */ auto?: string; autoDesign?: CardDesign; width?: number; noPhoto?: boolean;
}) {
  const store = useStore();
  const state = s ?? store.state;
  const tile = (key: string, selected: boolean, label: string, pick: () => void, d: CardData) => (
    <button key={key} type="button" onClick={pick} disabled={!onPick} aria-pressed={onPick ? selected : undefined} className="group text-left disabled:cursor-default">
      <div className={cx("relative rounded-[16px] p-[3px] transition", selected ? "bg-brand" : "bg-transparent group-hover:bg-line")}>
        <CardPreview d={d} width={width} />
        {selected && <span className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full bg-brand text-white shadow"><Check size={16} /></span>}
      </div>
      <p className={cx("mt-1.5 px-1 text-[13.5px]", selected ? "font-semibold text-brand" : "text-ink-soft")}>{label}</p>
    </button>
  );
  return (
    <div className="grid justify-center gap-x-3 gap-y-4" style={{ gridTemplateColumns: `repeat(auto-fill, ${width + 6}px)` }}>
      {auto !== undefined && tile("auto", value === undefined, auto, () => onPick?.(undefined), cardDataFor(state, c, { design: autoDesign ?? designFor(c, undefined, options), noPhoto }))}
      {options.map((o) => tile(o, value === o, DESIGN_NAME[o], () => onPick?.(o), cardDataFor(state, c, { design: o, noPhoto })))}
    </div>
  );
}
/** The design sheet on a card: the media team set this year's design; the person sets their own pick. */
function DesignSheet({ c, staff, onClose }: { c: Celebration; staff: boolean; onClose: () => void }) {
  const { state, me, put } = useStore();
  const rec = recordOf(state, c);
  const picked = pickedDesign(state, c);
  const mine = me && (c.people.some((p) => p.id === me.id) || askWho(state, c).some((p) => p.id === me.id));
  const [v, setV] = useState<CardDesign | undefined>(staff ? rec?.design : picked);
  if (!me) return null;
  const save = () => {
    if (staff) put("cards", { id: recordId(c), key: c.key, occasion: c.occasion, year: c.year, date: c.date, status: "approved", at: new Date().toISOString(), byId: me.id, ...rec, design: v, ...(rec ? {} : { status: "approved" }) }, `changed the design of ${namesOf(c)}'s card`);
    else if (mine) savePick(state, put, me.id, c.people[0].id, c.occasion, v);
    onClose(); toast("Design saved");
  };
  return (
    <Sheet open onClose={onClose} title={`${namesOf(c)}'s card`} footer={<Button variant="primary" className="w-full py-3" onClick={save}>Use this design</Button>}>
      <p className="mb-3 text-[13.5px] text-ink-soft">{staff ? (picked ? `They picked ${DESIGN_NAME[picked]}. Choosing another here changes this year's card only.` : "Tap a design to see it on the card.") : "Tap the design you like. You can change it any time before the day."}</p>
      <DesignGallery c={c} value={v} onPick={setV} options={designsOffered(state, c)} auto={staff ? (picked ? `Their pick (${DESIGN_NAME[picked]})` : "Church's choice") : "Let the church choose"} autoDesign={staff ? picked : undefined} />
    </Sheet>
  );
}
type Put = ReturnType<typeof useStore>["put"];
function savePick(s: SeedState, put: Put, byId: string, personId: string, occ: CardOccasion, d: CardDesign | undefined) {
  const cur = prefsOf(s, personId);
  put("cardPrefs", { ...cur, id: personId, designs: { ...cur?.designs, [occ]: d }, byId, at: new Date().toISOString() }, "picked a card design");
}

// ---------------------------------------------------------------- Seeing a card full size, and placing the photo
/** A card as wide as its column allows (full width on a phone), up to `max`. */
export function FitCard({ d, max = 460, id }: { d: CardData; max?: number; id?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.min(max, el.clientWidth)));
    ro.observe(el); return () => ro.disconnect();
  }, [max]);
  return <div ref={ref} className="flex w-full justify-center">{w > 0 && <CardPreview d={d} width={w} id={id} />}</div>;
}

/** Zoom and move the photo inside the card: drag with a finger (or mouse), pinch or use the slider. */
function PhotoAdjust({ c, staff, onClose }: { c: Celebration; staff: boolean; onClose: () => void }) {
  const { state, me, put, newId } = useStore();
  const base = cardDataFor(state, c);
  const ph = photoFor(state, c);
  const [fit, setFit] = useState<PhotoFit>(base.fit ?? { z: 1, x: 0, y: 0 });
  const [plain, setPlain] = useState(!!base.plain);
  const box = useRef<HTMLDivElement>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ fit: PhotoFit; dist: number; mid: { x: number; y: number } } | null>(null);
  if (!me || !ph) return null;
  const d = { ...base, fit, plain };
  const clamp = (f: PhotoFit): PhotoFit => ({ z: Math.min(3.5, Math.max(0.6, f.z)), x: Math.min(60, Math.max(-60, f.x)), y: Math.min(60, Math.max(-60, f.y)) });
  const snapshot = () => {
    const [a, b] = [...pts.current.values()];
    start.current = { fit, dist: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0, mid: b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a };
  };
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId) || !start.current) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const w = box.current?.clientWidth ?? 300;
    const [a, b] = [...pts.current.values()];
    const s0 = start.current;
    const mid = b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a;
    const z = b && s0.dist ? s0.fit.z * (Math.hypot(a.x - b.x, a.y - b.y) / s0.dist) : s0.fit.z;
    // A finger's move across the card is about 1.4× that much of the photo box
    setFit(clamp({ z, x: s0.fit.x + ((mid.x - s0.mid.x) / w) * 140 / s0.fit.z, y: s0.fit.y + ((mid.y - s0.mid.y) / w) * 140 / s0.fit.z }));
  };
  const save = () => {
    const real = "fallback" in ph ? undefined : ph;
    const fits = { ...real?.fits, [d.design]: fit };
    if (real && (staff || real.byId === me.id)) put("cardPhotos", { ...real, fits, plain }, "placed the photo on a celebration card");
    else put("cardPhotos", { id: newId("cp"), key: c.key, occasion: c.occasion, year: c.year, url: ph.url, byId: me.id, at: new Date().toISOString(), via: staff ? "staff" : "self", fits, plain }, "placed the photo on a celebration card");
    toast("Photo placed"); onClose();
  };
  const cuts = CUTOUT_DESIGNS.has(d.design);
  return (
    <Sheet open onClose={onClose} title="Place the photo" footer={<Button variant="primary" className="w-full py-3" onClick={save}>Save</Button>}>
      <p className="mb-3 flex items-center gap-1.5 text-[13.5px] text-ink-soft"><Move size={15} /> Drag the photo to move it. Pinch or use the slider to zoom.</p>
      <div ref={box} className="relative touch-none select-none" style={{ cursor: "grab" }}
        onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); snapshot(); }}
        onPointerMove={move}
        onPointerUp={(e) => { pts.current.delete(e.pointerId); if (pts.current.size) snapshot(); else start.current = null; }}
        onPointerCancel={(e) => { pts.current.delete(e.pointerId); start.current = null; }}
        onWheel={(e) => setFit((f) => clamp({ ...f, z: f.z * (e.deltaY < 0 ? 1.06 : 0.94) }))}>
        <FitCard d={d} max={440} />
      </div>
      <div className="mt-4 space-y-3">
        <label className="flex items-center gap-3 text-[13.5px]"><span className="w-12 text-muted">Zoom</span>
          <input type="range" min={0.6} max={3.5} step={0.01} value={fit.z} onChange={(e) => setFit(clamp({ ...fit, z: Number(e.target.value) }))} className="h-8 flex-1 accent-[var(--brand)]" aria-label="Zoom" />
        </label>
        {cuts && <ToggleRow on={!plain} onChange={(v) => setPlain(!v)} label="Remove the photo's background" hint="Stands them in front of the design, like the flyer. Switch off to keep the photo as it is." />}
        <Button onClick={() => setFit({ z: 1, x: 0, y: 0 })}><RotateCcw size={15} /> Reset</Button>
      </div>
    </Sheet>
  );
}

/** The card full size, with what can be done to it. */
function CardViewer({ c, staff, onClose, onAdjust, onDesign, onShare, onDownload, busy }: { c: Celebration; staff: boolean; onClose: () => void; onAdjust?: () => void; onDesign?: () => void; onShare?: () => void; onDownload?: () => void; busy?: boolean }) {
  const { state } = useStore();
  void staff;
  return (
    <Sheet open onClose={onClose} title={`${namesOf(c)}'s card`}>
      <FitCard d={cardDataFor(state, c)} max={520} />
      <div className="mt-4 grid grid-cols-2 gap-2">
        {onAdjust && <Button onClick={onAdjust}><Move size={15} /> Place photo</Button>}
        {onDesign && <Button onClick={onDesign}><Palette size={15} /> Design</Button>}
        {onShare && <Button variant="primary" disabled={busy} onClick={onShare}><WhatsAppIcon /> Share</Button>}
        {onDownload && <Button disabled={busy} onClick={onDownload}><Download size={15} /> Download</Button>}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- One card in a list
export function CelebrationTile({ c, staff }: { c: Celebration; staff: boolean }) {
  const { state, me, put } = useStore();
  const [photo, setPhoto] = useState(false);
  const [editing, setEditing] = useState(false);
  const [designs, setDesigns] = useState(false);
  const [adjust, setAdjust] = useState(false);
  const [view, setView] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const savePhoto = useSavePhoto();
  const ask = useAskForPhoto();
  if (!me) return null;
  const d = cardDataFor(state, c);
  const st = cardState(state, c);
  const rec = recordOf(state, c);
  const elId = `card-${recordId(c).replace(/[^a-z0-9]/gi, "")}`;
  const setRec = (patch: Partial<CelebrationCard>, log: string) => put("cards", { id: recordId(c), key: c.key, occasion: c.occasion, year: c.year, date: c.date, status: "approved", at: new Date().toISOString(), byId: me.id, ...rec, ...patch }, log);
  const theirs = c.people.some((p) => p.id === me.id) || askWho(state, c).some((p) => p.id === me.id);
  const el = () => document.getElementById(elId);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); } catch (e) { if ((e as Error)?.name !== "AbortError") toast("That didn't work. Try again."); } setBusy(false); };
  const share = () => run(async () => { const r = await shareCard(el()!, fileName(c), `${OCCASION[c.occasion].heading.join(" ")}, ${namesOf(c)}!`); if (staff) setRec({ status: "shared", sharedAt: new Date().toISOString() }, `shared ${namesOf(c)}'s card`); toast(r === "shared" ? "Shared" : "Saved to your downloads"); });
  const target = askWho(state, c)[0];
  return (
    <div className="card flex flex-col gap-3 p-4 sm:flex-row">
      <button type="button" onClick={() => setView(true)} aria-label={`See ${namesOf(c)}'s card full size`} className="w-full max-w-[300px] shrink-0 self-center sm:w-[216px]"><FitCard d={d} max={300} id={elId} /></button>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2"><b className="text-[16px]">{namesOf(c)}</b><Badge tone={STATE_LABEL[st].tone}>{STATE_LABEL[st].label}</Badge></div>
        <p className="text-[13.5px] text-ink-soft">{OCCASION[c.occasion].one} · {shortDate(c.date)}{c.n ? ` · ${c.occasion === "anniversary" ? `${c.n} years` : c.occasion.includes("birthday") ? `turns ${c.n}` : `${c.n} years`}` : ""} · {DESIGN_NAME[d.design]}</p>
        <p className="text-[13px]">{photoFor(state, c) ? (("fallback" in (photoFor(state, c) ?? {})) ? "Using their profile picture" : "Photo in") : <span className="text-glow-ink">No photo yet: the card shows the name in lettering</span>}{staff ? ` · ${publicOk(state, c) ? "OK to post publicly" : "Not for public posting"}` : ""}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          {staff && (st === "waiting" || st === "scheduled" || st === "held") && <Button variant="primary" onClick={() => setRec({ status: "approved" }, `approved ${namesOf(c)}'s card`)}><Play size={15} /> Approve</Button>}
          {staff && st !== "held" && st !== "shared" && <Button onClick={() => setRec({ status: "held" }, `held back ${namesOf(c)}'s card`)}><Pause size={15} /> Hold</Button>}
          {(staff || (theirs && !rec?.design)) && <Button onClick={() => setDesigns(true)}><Palette size={15} /> Design</Button>}
          {staff && <Button onClick={() => { setMsg(d.message); setEditing(true); }}>Message</Button>}
          <Button onClick={() => setPhoto(true)}><Camera size={15} /> Photo</Button>
          {d.photo && (staff || theirs) && <Button onClick={() => setAdjust(true)}><Move size={15} /> Place photo</Button>}
          {staff && !photoFor(state, c) && <Button onClick={() => ask(c)}><Send size={15} /> Ask {target ? target.firstName : ""}</Button>}
          {(staff || isOut(st)) && <Button disabled={busy} onClick={() => void share()}><WhatsAppIcon /> Share</Button>}
          {(staff || isOut(st)) && <Button disabled={busy} onClick={() => void run(() => downloadCard(el()!, fileName(c)))}><Download size={15} /> Download</Button>}
        </div>
      </div>
      {photo && <PhotoCrop title={c.occasion === "anniversary" ? "A couple or family photo" : c.occasion === "child_birthday" ? `A photo of ${c.people[0].firstName}` : "A photo for the card"} onClose={() => setPhoto(false)} onDone={async (b) => { await savePhoto(c, b, staff ? "staff" : "self"); setPhoto(false); }} />}
      {designs && <DesignSheet c={c} staff={staff} onClose={() => setDesigns(false)} />}
      {adjust && <PhotoAdjust c={c} staff={staff} onClose={() => setAdjust(false)} />}
      {view && <CardViewer c={c} staff={staff} busy={busy} onClose={() => setView(false)}
        onAdjust={d.photo && (staff || theirs) ? () => { setView(false); setAdjust(true); } : undefined}
        onDesign={staff || (theirs && !rec?.design) ? () => { setView(false); setDesigns(true); } : undefined}
        onShare={staff || isOut(st) ? () => void share() : undefined}
        onDownload={staff || isOut(st) ? () => void run(() => downloadCard(el()!, fileName(c))) : undefined} />}
      {editing && (
        <Sheet open onClose={() => setEditing(false)} title="The card's message" footer={<Button variant="primary" className="w-full" onClick={() => { setRec({ message: msg.trim() || undefined, status: rec?.status ?? "approved" }, `edited ${namesOf(c)}'s card`); setEditing(false); }}>Save</Button>}>
          <textarea className={cx(inputCls, "min-h-32")} maxLength={240} value={msg} onChange={(e) => setMsg(e.target.value)} /><p className="mt-1 text-[12.5px] text-muted">{msg.length}/240</p>
        </Sheet>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Each person's choices
export function CardChoices({ personId, onClose }: { personId: string; onClose: () => void }) {
  const { state, me, put } = useStore();
  const p = state.people.find((x) => x.id === personId);
  const cur = prefsOf(state, personId);
  const [v, setV] = useState({ off: !!cur?.off, publicOk: !!cur?.publicOk, showAge: !!cur?.showAge, designs: cur?.designs ?? {} });
  const [withPhoto, setWithPhoto] = useState(true);
  const days = useMemo(() => occasionsOf(state, personId, new Date(Date.now() + 36e5).toISOString().slice(0, 10)), [state, personId]);
  const [occ, setOcc] = useState<CardOccasion | undefined>(days[0]?.occasion);
  if (!p || !me) return null;
  const child = p.isChild;
  const c = days.find((x) => x.occasion === occ);
  // Preview with this sheet's choices, before they're saved
  const preview: SeedState = { ...state, cardPrefs: [...state.cardPrefs.filter((x) => x.id !== personId), { id: personId, ...v, byId: me.id, at: "" }] };
  const hasPhoto = !!(c && photoFor(state, c));
  return (
    <Sheet open onClose={onClose} title={child ? `${p.firstName}'s cards` : "My celebration cards"} footer={<Button variant="primary" className="w-full" onClick={() => { put("cardPrefs", { ...cur, id: personId, ...v, byId: me.id, at: new Date().toISOString() }, "changed card choices"); toast("Saved"); onClose(); }}>Save</Button>}>
      <div className="space-y-5">
        {c && !v.off && (
          <section className="space-y-3">
            <div><h3 className="font-display text-[17px] font-semibold">{child ? `Pick ${p.firstName}'s design` : "Pick your design"}</h3>
              <p className="text-[13px] text-muted">This is {child ? `${p.firstName}'s` : "your"} real card for {shortDate(c.date)}. Tap one to choose it.</p></div>
            {days.length > 1 && <div className="flex flex-wrap gap-2">{days.map((x) => (
              <button key={x.occasion} type="button" onClick={() => setOcc(x.occasion)} className={cx("rounded-full px-3 py-1.5 text-[13px] ring-1", x.occasion === occ ? "bg-brand text-white ring-brand" : "ring-line")}>{OCCASION[x.occasion].one}</button>))}</div>}
            {hasPhoto && <ToggleRow on={withPhoto} onChange={setWithPhoto} label="Show with the photo" />}
            <DesignGallery s={preview} c={c} value={v.designs[c.occasion]} options={designsOffered(state, c)} auto="Let the church choose" noPhoto={!withPhoto}
              onPick={(d) => setV({ ...v, designs: { ...v.designs, [c.occasion]: d } })} />
            {!hasPhoto && <p className="text-[12.5px] text-muted">No photo yet, so the card shows {child ? `${p.firstName}'s` : "your"} full name in lettering. A week before, we&apos;ll ask for one.</p>}
          </section>
        )}
        <section className="space-y-4">
          <ToggleRow on={!v.off} onChange={(x) => setV({ ...v, off: !x })} label={child ? `Send ${p.firstName} cards on special days` : "Send me cards on special days"} />
          <ToggleRow on={v.publicOk} onChange={(x) => setV({ ...v, publicOk: x })} label={child ? `The church may post ${p.firstName}'s card on its social media` : "The church may post my card on its social media"} />
          {!child && <ToggleRow on={v.showAge} onChange={(x) => setV({ ...v, showAge: x })} label="Show my age on my birthday card" />}
          <p className="text-[12.5px] text-muted">{child ? "Only a parent can agree to public posting for a child." : "Cards always go to you. Posting publicly is only with your OK."}</p>
        </section>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Home
/** On Home: my card today (and my children's), or a nudge to add a photo before the day. */
export function MyCelebrationCard() {
  const { state, me } = useStore();
  const [photo, setPhoto] = useState<Celebration | null>(null);
  const [choices, setChoices] = useState<string | null>(null);
  const savePhoto = useSavePhoto();
  if (!me) return null;
  const today = new Date(Date.now() + 36e5).toISOString().slice(0, 10);
  const mine = (c: Celebration) => c.people.some((p) => p.id === me.id) || askWho(state, c).some((p) => p.id === me.id);
  const now = upcomingFor(state, today, 0).filter(mine).filter((c) => isOut(cardState(state, c)));
  const soon = upcomingFor(state, today, 7).filter((c) => c.date > today && mine(c));
  if (!now.length && !soon.length) return null;
  return (
    <section className="card space-y-4 p-5">
      {now.map((c) => (
        <div key={recordId(c)} className="space-y-3">
          <h2 className="font-display text-[18px] font-semibold">{c.people.some((p) => p.id === me.id) ? "This is for you!" : `For ${namesOf(c)}`}</h2>
          <CelebrationTile c={c} staff={false} />
        </div>))}
      {soon.map((c) => { const need = needsPhoto(state, c); const who = c.occasion === "child_birthday" ? `${c.people[0].firstName}'s birthday` : c.occasion === "anniversary" ? "Your anniversary" : "Your special day"; return (
        <div key={recordId(c)} className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-soft p-3">
          <CardPreview d={cardDataFor(state, c)} width={64} />
          <p className="min-w-0 flex-1 text-[14px]">{who} is {shortDate(c.date)}. {need ? `Add ${c.occasion === "anniversary" ? "a couple or family photo" : "a photo"}, then pick a design for the church's card.` : "Here's a sneak peek of the card. Pick the design you like."}</p>
          <div className="flex gap-2">
            {need && <Button onClick={() => setPhoto(c)}><Upload size={15} /> Photo</Button>}
            <Button variant={need ? undefined : "primary"} onClick={() => setChoices(c.occasion === "child_birthday" ? c.people[0].id : me.id)}><Eye size={15} /> Preview</Button>
          </div>
        </div>); })}
      {photo && <PhotoCrop onClose={() => setPhoto(null)} onDone={async (b) => { await savePhoto(photo, b, "self"); setPhoto(null); }} />}
      {choices && <CardChoices personId={choices} onClose={() => setChoices(null)} />}
    </section>
  );
}
export const OCCASION_LIST = Object.keys(OCCASION) as CardOccasion[];
export { runsCards };
