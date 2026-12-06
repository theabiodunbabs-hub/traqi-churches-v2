"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Download, ImagePlus, Pause, Play, Send, Shuffle, Upload } from "lucide-react";
import { useStore } from "@/lib/store";
import { Badge, Button, Sheet, Toggle, cx, inputCls, toast } from "./ui";
import { CardPreview, downloadCard, shareCard, type CardData } from "./celebration-card";
import { WhatsAppIcon } from "./care";
import { LIVE } from "@/lib/supabase";
import { uploadFileLive } from "@/lib/live";
import { SITE } from "@/lib/invite-link";
import { fullName, initials, shortDate, waLink } from "@/lib/format";
import {
  DESIGNS_FOR, DESIGN_NAME, OCCASION, SCRIPTURE, anniversaryName, askWho, cardState, defaultMessage, designFor, isOut, namesOf, needsPhoto, paletteFrom,
  photoFor, prefsOf, publicOk, recordId, recordOf, runsCards, showsAge, signOffOf, upcoming as upcomingFor, type CardState, type Celebration,
} from "@/lib/cards";
import type { SeedState } from "@/lib/seed";
import type { CardDesign, CardOccasion, CardPhoto, CelebrationCard } from "@/lib/types";

/** Everything a card shows, from the church, the person, this year's choices and the photo. */
export function cardDataFor(s: SeedState, c: Celebration, over: { design?: CardDesign; message?: string } = {}): CardData {
  const rec = recordOf(s, c);
  const ph = photoFor(s, c);
  const heading = c.occasion === "anniversary" && c.n && anniversaryName(c.n) && c.milestone ? ["Happy", `${anniversaryName(c.n)} Anniversary`] as [string, string] : OCCASION[c.occasion].heading;
  return {
    design: designFor(c, over.design ?? rec?.design), occasion: c.occasion, palette: paletteFrom(s.church.profile?.color),
    heading, names: c.occasion === "anniversary" ? namesOf(c) : c.occasion === "birthday" ? fullName(c.people[0]) : c.people[0].firstName,
    message: over.message ?? rec?.message ?? defaultMessage(c, s.church.name), signOff: signOffOf(s),
    church: { name: s.church.name, logo: s.church.profile?.logo }, photo: ph?.url,
    initials: c.people.length === 2 ? `${c.people[0].firstName[0]}&${c.people[1].firstName[0]}` : initials(c.people[0]),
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

// ---------------------------------------------------------------- One card in a list
export function CelebrationTile({ c, staff }: { c: Celebration; staff: boolean }) {
  const { state, me, put } = useStore();
  const [photo, setPhoto] = useState(false);
  const [editing, setEditing] = useState(false);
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
  const pool = DESIGNS_FOR[c.occasion].concat(c.milestone && c.occasion !== "child_birthday" ? ["milestone"] : []);
  const nextDesign = () => setRec({ design: pool[(pool.indexOf(d.design) + 1) % pool.length], status: rec?.status ?? (st === "held" ? "held" : "approved") }, `changed the design of ${namesOf(c)}'s card`);
  const el = () => document.getElementById(elId);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); } catch (e) { if ((e as Error)?.name !== "AbortError") toast("That didn't work. Try again."); } setBusy(false); };
  const share = () => run(async () => { const r = await shareCard(el()!, fileName(c), `${OCCASION[c.occasion].heading.join(" ")}, ${namesOf(c)}!`); if (staff) setRec({ status: "shared", sharedAt: new Date().toISOString() }, `shared ${namesOf(c)}'s card`); toast(r === "shared" ? "Shared" : "Saved to your downloads"); });
  const target = askWho(state, c)[0];
  return (
    <div className="card flex flex-col gap-3 p-4 sm:flex-row">
      <div className="shrink-0 self-center"><CardPreview d={d} width={216} id={elId} /></div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2"><b className="text-[16px]">{namesOf(c)}</b><Badge tone={STATE_LABEL[st].tone}>{STATE_LABEL[st].label}</Badge></div>
        <p className="text-[13.5px] text-ink-soft">{OCCASION[c.occasion].one} · {shortDate(c.date)}{c.n ? ` · ${c.occasion === "anniversary" ? `${c.n} years` : c.occasion.includes("birthday") ? `turns ${c.n}` : `${c.n} years`}` : ""} · {DESIGN_NAME[d.design]}</p>
        <p className="text-[13px]">{photoFor(state, c) ? (("fallback" in (photoFor(state, c) ?? {})) ? "Using their profile picture" : "Photo in") : <span className="text-glow-ink">No photo yet: the card uses initials</span>}{staff ? ` · ${publicOk(state, c) ? "OK to post publicly" : "Not for public posting"}` : ""}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          {staff && (st === "waiting" || st === "scheduled" || st === "held") && <Button variant="primary" onClick={() => setRec({ status: "approved" }, `approved ${namesOf(c)}'s card`)}><Play size={15} /> Approve</Button>}
          {staff && st !== "held" && st !== "shared" && <Button onClick={() => setRec({ status: "held" }, `held back ${namesOf(c)}'s card`)}><Pause size={15} /> Hold</Button>}
          {staff && <Button onClick={nextDesign}><Shuffle size={15} /> Design</Button>}
          {staff && <Button onClick={() => { setMsg(d.message); setEditing(true); }}>Message</Button>}
          <Button onClick={() => setPhoto(true)}><Camera size={15} /> Photo</Button>
          {staff && !photoFor(state, c) && <Button onClick={() => ask(c)}><Send size={15} /> Ask {target ? target.firstName : ""}</Button>}
          {(staff || isOut(st)) && <Button disabled={busy} onClick={() => void share()}><WhatsAppIcon /> Share</Button>}
          {(staff || isOut(st)) && <Button disabled={busy} onClick={() => void run(() => downloadCard(el()!, fileName(c)))}><Download size={15} /> Download</Button>}
        </div>
      </div>
      {photo && <PhotoCrop title={c.occasion === "anniversary" ? "A couple or family photo" : c.occasion === "child_birthday" ? `A photo of ${c.people[0].firstName}` : "A photo for the card"} onClose={() => setPhoto(false)} onDone={async (b) => { await savePhoto(c, b, staff ? "staff" : "self"); setPhoto(false); }} />}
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
  const [v, setV] = useState({ off: !!cur?.off, publicOk: !!cur?.publicOk, showAge: !!cur?.showAge });
  if (!p || !me) return null;
  const child = p.isChild;
  return (
    <Sheet open onClose={onClose} title={child ? `${p.firstName}'s cards` : "My celebration cards"} footer={<Button variant="primary" className="w-full" onClick={() => { put("cardPrefs", { id: personId, ...v, byId: me.id, at: new Date().toISOString() }, `updated ${child ? `${p.firstName}'s` : "their"} card choices`); toast("Saved"); onClose(); }}>Save</Button>}>
      <div className="space-y-4">
        <Toggle on={!v.off} onChange={(x) => setV({ ...v, off: !x })} label={child ? `Send ${p.firstName} cards on special days` : "Send me cards on special days"} />
        <Toggle on={v.publicOk} onChange={(x) => setV({ ...v, publicOk: x })} label={child ? `The church may post ${p.firstName}'s card on its social media` : "The church may post my card on its social media"} />
        {!child && <Toggle on={v.showAge} onChange={(x) => setV({ ...v, showAge: x })} label="Show my age on my birthday card" />}
        <p className="text-[12.5px] text-muted">{child ? "Only a parent can agree to public posting for a child." : "Cards always go to you. Posting publicly is only with your OK."}</p>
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
  const soon = upcomingFor(state, today, 7).filter((c) => c.date > today && mine(c) && needsPhoto(state, c));
  if (!now.length && !soon.length) return null;
  return (
    <section className="card space-y-4 p-5">
      {now.map((c) => (
        <div key={recordId(c)} className="space-y-3">
          <h2 className="font-display text-[18px] font-semibold">{c.people.some((p) => p.id === me.id) ? "This is for you!" : `For ${namesOf(c)}`}</h2>
          <CelebrationTile c={c} staff={false} />
        </div>))}
      {soon.map((c) => (
        <div key={recordId(c)} className="flex items-center gap-3 rounded-2xl bg-brand-soft p-3">
          <Camera size={20} className="shrink-0 text-brand" />
          <p className="min-w-0 flex-1 text-[14px]">{c.occasion === "child_birthday" ? `${c.people[0].firstName}'s birthday` : c.occasion === "anniversary" ? "Your anniversary" : "Your special day"} is {shortDate(c.date)}. Add {c.occasion === "anniversary" ? "a couple or family photo" : "a photo"} for the church&apos;s card.</p>
          <Button onClick={() => setPhoto(c)}><Upload size={15} /> Add</Button>
          <button type="button" className="text-[12.5px] text-muted underline" onClick={() => setChoices(c.occasion === "child_birthday" ? c.people[0].id : me.id)}>Choices</button>
        </div>))}
      {photo && <PhotoCrop onClose={() => setPhoto(null)} onDone={async (b) => { await savePhoto(photo, b, "self"); setPhoto(null); }} />}
      {choices && <CardChoices personId={choices} onClose={() => setChoices(null)} />}
    </section>
  );
}
export const OCCASION_LIST = Object.keys(OCCASION) as CardOccasion[];
export { runsCards };
