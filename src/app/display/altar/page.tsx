"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { useStore } from "@/lib/store";
import { QR } from "@/components/public";
import { ChurchMark } from "@/components/brand";
import { CountUp } from "@/components/ui";
import { LIVE } from "@/lib/supabase";
import { altarCallPublicLive } from "@/lib/live";

export default function AltarDisplayPage() { return <Suspense><AltarDisplay /></Suspense>; }

/** Round 15: the altar call on the projector: the call's name, a big QR code, the short link and a live count. */
function AltarDisplay() {
  const q = useSearchParams();
  const { state } = useStore();
  const call = state.altarCalls.find((c) => c.id === q.get("c")) ?? [...state.altarCalls].filter((c) => c.status === "open").sort((a, b) => b.at.localeCompare(a.at))[0];
  const [url, setUrl] = useState("");
  const [liveCount, setLiveCount] = useState<number | null>(null);
  useEffect(() => { if (call) setUrl(`${location.origin}/respond/${state.church.slug || "demo"}?c=${call.id}&via=screen`); }, [call, state.church.slug]);
  useEffect(() => {
    if (!LIVE || !call || !state.church.slug) return;
    const tick = () => altarCallPublicLive(state.church.slug, call.id).then((x) => setLiveCount(x.count ?? 0)).catch(() => {});
    tick(); const t = setInterval(tick, 10000); return () => clearInterval(t);
  }, [call, state.church.slug]);
  const n = LIVE ? liveCount ?? 0 : state.altarResponses.filter((r) => r.callId === call?.id).length;
  const color = state.church.profile?.color ?? "#4f46e5";
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden px-8 py-10 text-white" style={{ background: `radial-gradient(900px 600px at 100% 0%, ${color}aa, transparent 65%), radial-gradient(700px 500px at 0% 100%, #f59e0b33, transparent 70%), var(--color-deep)` }}>
      <Link href="/altar" className="absolute right-5 top-5 flex size-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20" aria-label="Close"><X size={20} /></Link>
      <header className="flex items-center gap-4">
        <ChurchMark church={state.church} size={56} className="ring-2 ring-white/20" />
        <p className="font-display text-2xl font-semibold">{state.church.name}</p>
      </header>
      {!call ? <p className="m-auto text-2xl text-white/70">No altar call is open.</p> : (
        <div className="m-auto flex w-full max-w-6xl flex-col items-center gap-12 text-center lg:flex-row lg:text-left">
          <div className="flex-1">
            <h1 className="font-display text-[52px] font-semibold leading-[1.04] tracking-tight md:text-[76px]">{call.title}</h1>
            {call.theme && <p className="mt-4 text-[24px] text-white/75">{call.theme}</p>}
            <p className="mt-6 text-[22px] text-white/75">Point your phone camera at the code, or tell an usher. It takes one minute.</p>
            <p className="mt-6 font-display text-[22px] text-white/60">{url.replace(/^https?:\/\//, "").replace(/&via=screen$/, "")}</p>
            {call.showCount !== false && n > 0 && <p className="mt-10 font-display text-[30px]"><CountUp to={n} /> <span className="text-white/70">{n === 1 ? "person has" : "people have"} responded</span></p>}
          </div>
          <div className="rounded-[32px] bg-surface p-6 shadow-2xl">{url && <QR value={url} size={360} />}</div>
        </div>
      )}
    </div>
  );
}
