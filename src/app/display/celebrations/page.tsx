"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { useStore } from "@/lib/store";
import { ChurchMark } from "@/components/brand";
import { OCCASION, namesOf, photoFor, publicOk, recordId, upcoming } from "@/lib/cards";
import { shortDate } from "@/lib/format";

/** Round 15: "Celebrating this week" for the projector on Sunday. Only those who agreed to be shown publicly. */
export default function CelebrationsDisplay() {
  const { state } = useStore();
  const from = new Date(Date.now() + 36e5 - 6 * 864e5).toISOString().slice(0, 10);
  const list = upcoming(state, from, 13).filter((c) => publicOk(state, c));
  const color = state.church.profile?.color ?? "#4f46e5";
  return (
    <div className="relative min-h-screen overflow-hidden px-10 py-10 text-white" style={{ background: `radial-gradient(900px 600px at 100% 0%, ${color}aa, transparent 65%), radial-gradient(700px 500px at 0% 100%, #f59e0b40, transparent 70%), var(--color-deep)` }}>
      <Link href="/celebrations" className="absolute right-5 top-5 flex size-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20" aria-label="Close"><X size={20} /></Link>
      <header className="flex items-center gap-4"><ChurchMark church={state.church} size={56} className="ring-2 ring-white/20" /><p className="font-display text-2xl font-semibold">{state.church.name}</p></header>
      <h1 className="mt-10 font-display text-[64px] font-semibold leading-none tracking-tight">Celebrating this week</h1>
      {list.length === 0 ? <p className="mt-10 text-2xl text-white/70">No celebrations to show this week.</p> : (
        <div className="mt-10 grid grid-cols-2 gap-6 md:grid-cols-3 xl:grid-cols-4">{list.slice(0, 12).map((c) => { const ph = photoFor(state, c); return (
          <div key={recordId(c)} className="rounded-3xl bg-white/10 p-4 text-center backdrop-blur">
            {ph ? <img src={ph.url} alt="" className="mx-auto aspect-square w-full rounded-2xl object-cover" /> : <div className="mx-auto grid aspect-square w-full place-items-center rounded-2xl bg-white/10 font-display text-6xl">{c.people.map((p) => p.firstName[0]).join("&")}</div>}
            <p className="mt-3 font-display text-[24px] font-semibold leading-tight">{namesOf(c)}</p>
            <p className="text-[16px] text-white/70">{OCCASION[c.occasion].heading.join(" ")} · {shortDate(c.date)}</p>
          </div>); })}</div>
      )}
    </div>
  );
}
