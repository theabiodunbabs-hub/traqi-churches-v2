"use client";

import { use, useEffect, useState } from "react";
import { Camera, Check } from "lucide-react";
import { PublicFrame } from "@/components/public";
import { Button } from "@/components/ui";
import { PhotoCrop } from "@/components/celebrations";
import { useStore } from "@/lib/store";
import { LIVE } from "@/lib/supabase";
import { cardPhotoByLinkLive, cardRequestPublicLive, type CardRequestInfo } from "@/lib/live";
import { OCCASION } from "@/lib/cards";
import { shortDate } from "@/lib/format";

/** Round 15: send a photo for a celebration card, from a link, without logging in. */
export default function CardPhotoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const { state, put, newId } = useStore();
  const [info, setInfo] = useState<CardRequestInfo | null>(null);
  const [crop, setCrop] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (LIVE) { cardRequestPublicLive(token).then(setInfo).catch(() => setInfo({ found: false })); return; }
    const r = state.cardRequests.find((x) => x.token === token);
    setInfo(r ? { found: true, church: state.church.name, names: r.key.split("|").map((id) => state.people.find((p) => p.id === id)?.firstName).join(" & "), occasion: r.occasion, date: r.date, open: r.status === "open" } : { found: false });
  }, [token, state]);
  const send = async (b: Blob) => {
    if (LIVE) await cardPhotoByLinkLive(info!.churchId!, token, b);
    else {
      const r = state.cardRequests.find((x) => x.token === token)!;
      const url = await new Promise<string>((res) => { const f = new FileReader(); f.onload = () => res(f.result as string); f.readAsDataURL(b); });
      const id = newId("cp");
      put("cardPhotos", { id, key: r.key, occasion: r.occasion, year: r.year, url, byId: "", at: new Date().toISOString(), via: "link" });
      put("cardRequests", { ...r, status: "done", photoId: id });
    }
    setCrop(false); setDone(true);
  };
  const occ = info?.occasion ? OCCASION[info.occasion] : null;
  return (
    <PublicFrame church={info?.church ?? "Traqi"}>
      <div className="rounded-[28px] bg-surface p-6 text-center shadow-xl shadow-ink/5 ring-1 ring-line md:p-8">
        {!info ? <p className="text-muted">Loading…</p>
          : !info.found || !info.open ? <p className="text-[15px]">This link has expired or was already used. Please ask the church for a new one.</p>
          : done ? <>
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-good-soft text-good"><Check size={26} /></span>
            <h1 className="mt-4 font-display text-[24px] font-semibold">Thank you!</h1>
            <p className="mt-2 text-[15px] text-ink-soft">Your photo is in. Look out for the card on {shortDate(info.date)}.</p>
          </> : <>
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Camera size={26} /></span>
            <h1 className="mt-4 font-display text-[24px] font-semibold">A photo for {info.names}&apos;s card</h1>
            <p className="mt-2 text-[15px] text-ink-soft">{info.church} is celebrating {occ ? occ.heading.join(" ").toLowerCase().replace("happy ", "") : "a special day"} on {shortDate(info.date)}. {info.occasion === "anniversary" ? "A photo of you both, or the family, works best." : "A clear, bright photo works best."}</p>
            <Button variant="primary" className="mt-6 w-full py-3" onClick={() => setCrop(true)}><Camera size={16} /> Choose a photo</Button>
          </>}
      </div>
      {crop && <PhotoCrop onClose={() => setCrop(false)} onDone={send} />}
    </PublicFrame>
  );
}
