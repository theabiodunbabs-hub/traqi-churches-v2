"use client";

import { Suspense, use, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { HeartHandshake } from "lucide-react";
import { PublicFrame } from "@/components/public";
import { Button } from "@/components/ui";
import { ResponseForm, type AltarAnswers, type FormInfo } from "@/components/altar-form";
import { useStore } from "@/lib/store";
import { LIVE } from "@/lib/supabase";
import { altarCallPublicLive, altarRespondPublicLive } from "@/lib/live";
import { builtInTemplates, routeResponse, alwaysCall } from "@/lib/altar";
import type { AltarResponse } from "@/lib/types";

/** Round 15: respond to an altar call from the screen's QR code, a shared link, or the church page's standing link. */
export default function RespondPage({ params }: { params: Promise<{ church: string }> }) {
  const { church } = use(params);
  return <Suspense><Respond church={church} /></Suspense>;
}

function Respond({ church }: { church: string }) {
  const q = useSearchParams();
  const callId = q.get("c") || "always";
  const via = q.get("via") === "screen" ? "screen" : callId === "always" ? "always" : "link";
  const { state, findByPhone, addFirstTimer, put, newId } = useStore();
  const [info, setInfo] = useState<(FormInfo & { open: boolean; church: string }) | null | "missing">(null);
  const [done, setDone] = useState<{ fresh: boolean; family: string } | null>(null);
  useEffect(() => {
    if (!LIVE) return;
    altarCallPublicLive(church, callId).then((x) => {
      if (!x.found) return setInfo("missing");
      const t = x.call ?? (x.templates ?? builtInTemplates({ groups: [], programmes: [] })).find((y) => y.family === "decision") ?? builtInTemplates({ groups: [], programmes: [] })[0];
      setInfo({ title: x.call?.title ?? ("name" in t ? t.name : "Give your life to Christ"), theme: x.call?.theme, family: t.family, calls: t.calls, questions: t.questions, open: !!x.open, church: x.church });
    }).catch(() => setInfo("missing"));
  }, [church, callId]);
  const demo = !LIVE ? (callId === "always" ? alwaysCall(state) : state.altarCalls.find((c) => c.id === callId)) : undefined;
  const shown = LIVE ? info : demo ? { title: demo.title, theme: demo.theme, family: demo.family, calls: demo.calls, questions: demo.questions, open: demo.status === "open" || (!!demo.until && Date.parse(demo.until) > Date.now()), church: state.church.name } : "missing";

  const submit = async (f: AltarAnswers) => {
    const family = shown && shown !== "missing" ? shown.family : "decision";
    const body = { ...f, via, details: String(f.answers.details ?? ""), choices: f.choices };
    if (LIVE) { const r = await altarRespondPublicLive(church, callId, body); setDone({ fresh: r.new, family }); return; }
    // Demo: as the database does it, and routed at once
    const known = findByPhone(f.phone);
    const pid = known?.id ?? addFirstTimer({ firstName: f.firstName.trim(), lastName: f.lastName.trim(), gender: f.gender as "M" | "F", phone: f.phone.trim(), location: f.area || undefined, heardFrom: "Altar call" });
    const r: AltarResponse = { id: newId("ar"), callId, family, personId: pid, at: new Date().toISOString(), choices: f.choices, answers: f.answers, via, online: f.online, talk: f.talk,
      details: String(f.answers.details ?? "") || undefined, stage: "new", outcomes: [], done: [], consent: true };
    const call = demo ?? alwaysCall(state);
    put("altarResponses", call ? { ...r, ...routeResponse(state, call, r) } : r);
    setDone({ fresh: !known, family });
  };

  return (
    <PublicFrame church={shown && shown !== "missing" ? shown.church : church}>
      <div className="rounded-[28px] bg-surface p-6 shadow-xl shadow-ink/5 ring-1 ring-line md:p-8">
        {shown === null ? <p className="text-center text-muted">Loading…</p>
          : shown === "missing" ? <p className="text-center text-[15px]">This altar call link isn&apos;t working. Please speak to an usher or a pastor.</p>
          : done ? (
            <div className="text-center">
              <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-good-soft text-good"><HeartHandshake size={26} /></span>
              <h1 className="mt-4 font-display text-[24px] font-semibold">{done.family === "giving" ? "Thank you for your pledge" : done.family === "decision" ? "Welcome! We're so glad" : "Thank you"}</h1>
              <p className="mt-2 text-[15px] text-ink-soft">{done.family === "giving" ? "The church will be in touch about your pledge." : "Someone from the church will call you soon. We're with you on this walk."}</p>
              {done.fresh && done.family !== "giving" && <Link href={`/welcome?church=${church}`}><Button className="mt-6 w-full py-3">Tell us a little more about you</Button></Link>}
            </div>
          ) : !shown.open ? (
            <p className="text-center text-[15px]">This altar call has closed. Please speak to an usher or a pastor. We&apos;d love to pray with you.</p>
          ) : (
            <div className="space-y-4">
              <div>
                <h1 className="font-display text-[24px] font-semibold leading-tight">{shown.title}</h1>
                {shown.theme && <p className="mt-1 text-[14.5px] text-ink-soft">Today&apos;s message: {shown.theme}</p>}
              </div>
              <ResponseForm info={shown} showOnline={via !== "screen"} onSubmit={submit} known={LIVE ? undefined : (ph) => findByPhone(ph)} />
            </div>
          )}
      </div>
    </PublicFrame>
  );
}
