"use client";

import { useRef, useState } from "react";
import { Camera, UserRound } from "lucide-react";
import { useStore } from "@/lib/store";
import { MAX_PHOTO_MB, uploadImage } from "@/lib/upload";
import { faceKey, faceOn } from "@/lib/invites";
import { fullName } from "@/lib/format";
import type { ChurchEvent, InviteFrame } from "@/lib/types";
import { Button, Sheet, Toggle, cx, toast } from "./ui";

/** A person's picture in their chosen frame: a circle, or a square with soft corners. */
export function FaceFrame({ photo, frame, size, ring }: { photo: string; frame?: InviteFrame; size: number; ring?: string }) {
  const r = frame === "square" ? size * 0.24 : size;
  const edge = ring ? Math.max(2, Math.round(size / 24)) : 0;
  return (
    <span className="inline-block shrink-0 shadow-lg" style={{ width: size, height: size, borderRadius: r, padding: edge, background: ring }}>
      <img src={photo} alt="" className="h-full w-full object-cover" style={{ borderRadius: Math.max(0, r - edge) }} />
    </span>
  );
}

/** "My picture": opens the settings for the picture on their invite link and share pictures. */
export function FaceSettingsButton({ e }: { e: Pick<ChurchEvent, "id" | "slug" | "title"> }) {
  const { me, state } = useStore();
  const [open, setOpen] = useState(false);
  if (!me) return null;
  const on = faceOn(me, state.inviteFaces[faceKey(me.id, e.id)]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-full bg-page py-1 pl-1 pr-3 text-[12.5px] font-medium ring-1 ring-line">
        {me.photo ? <span className={cx(!on && "opacity-40 grayscale")}><FaceFrame photo={me.photo} frame={me.prefs?.inviteFrame} size={26} /></span> : <span className="flex size-[26px] items-center justify-center rounded-full bg-surface text-muted"><UserRound size={14} /></span>}
        My picture: {on ? "on" : "off"}
      </button>
      {open && <FaceSettings e={e} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * The picture on someone's invite to one event. Private until they share that event's invite; then on by default, if they've
 * uploaded one (off and locked until then). They can switch it off for this event, and choose a circle or a square with soft corners.
 */
export function FaceSettings({ e, onClose }: { e: Pick<ChurchEvent, "id" | "slug" | "title">; onClose: () => void }) {
  const { me, state, updatePerson, setFace } = useStore();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const choice = state.inviteFaces[faceKey(me.id, e.id)];
  const on = faceOn(me, choice);
  const frame: InviteFrame = me.prefs?.inviteFrame === "square" ? "square" : "circle";
  const save = (p: { inviteFrame: InviteFrame }) => updatePerson(me.id, { prefs: { ...(me.prefs ?? {}), ...p } }, "self");
  const upload = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try { updatePerson(me.id, { photo: await uploadImage(f, "photo", 512) }, "self"); toast("Picture added to your invite"); }
    catch (x) { toast(x instanceof Error ? x.message : "Couldn't add that picture."); }
    setBusy(false);
  };
  return (
    <Sheet open onClose={onClose} title="Your picture on your invite" footer={<Button variant="primary" className="w-full py-3" onClick={onClose}>Done</Button>}>
      {/* How it looks */}
      <div className="overflow-hidden rounded-[28px] bg-gradient-to-br from-[#14102b] via-[#3b2a8c] to-[#f59e0b] p-5 text-white">
        <div className="flex items-center gap-4 rounded-[24px] bg-white/15 p-3.5 ring-1 ring-white/25 backdrop-blur">
          {on ? <FaceFrame photo={me.photo!} frame={frame} size={76} ring="#ffffff" /> : <span className="flex size-[76px] shrink-0 items-center justify-center rounded-full border-2 border-dashed border-white/40 text-white/60"><UserRound size={30} /></span>}
          <span className="min-w-0"><b className="block truncate text-[19px] leading-tight">{fullName(me)}</b><span className="text-[14px] text-white/80">is inviting you</span></span>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-4 rounded-2xl bg-page p-4 ring-1 ring-line">
        <span className="min-w-0"><b className="block text-[15px]">Include my picture</b><span className="block text-[13px] text-ink-soft">{me.photo ? choice === true ? `Public on your invite to ${e.title}: your invite page, the WhatsApp preview and your share pictures. Anyone with the link sees it.` : choice === false ? `Off for ${e.title}. Nobody sees it on your invite.` : `Private for now. It shows on your invite to ${e.title} once you share it. Other events are not affected.` : "Add a picture first, then you can switch this on."}</span></span>
        <Toggle on={on} disabled={!me.photo} onChange={(v) => void setFace(e, v).catch((x) => toast(x instanceof Error ? x.message : "That didn't work."))} label="Include my picture" />
      </div>
      <div className={cx("mt-3", !on && "pointer-events-none opacity-45")} role="radiogroup" aria-label="Frame">
        <p className="mb-2 text-[14px] font-semibold">Frame</p>
        <div className="grid grid-cols-2 gap-2">{(["circle", "square"] as const).map((k) => (
          <button type="button" role="radio" aria-checked={frame === k} key={k} disabled={!on} onClick={() => save({ inviteFrame: k })} className={cx("flex flex-col items-center gap-2.5 rounded-2xl p-4 ring-1", frame === k && on ? "bg-brand-soft ring-2 ring-brand" : "bg-surface ring-line")}>
            {me.photo ? <FaceFrame photo={me.photo} frame={k} size={64} ring="var(--color-brand, #4f46e5)" /> : <span className="size-16 bg-page ring-1 ring-line" style={{ borderRadius: k === "square" ? 15 : 64 }} />}
            <span className="text-[13.5px] font-medium">{k === "circle" ? "Circle" : "Rounded square"}</span>
          </button>
        ))}</div>
      </div>
      <input ref={file} type="file" accept="image/*" className="hidden" onChange={(x) => { const f = x.target.files?.[0]; x.target.value = ""; void upload(f); }} />
      <Button className="mt-4 w-full" disabled={busy} onClick={() => file.current?.click()}><Camera size={15} /> {busy ? "Adding…" : me.photo ? "Change my picture" : "Add my picture"}</Button>
      <p className="mt-2 text-center text-[12.5px] text-muted">Up to {MAX_PHOTO_MB} MB.</p>
    </Sheet>
  );
}
