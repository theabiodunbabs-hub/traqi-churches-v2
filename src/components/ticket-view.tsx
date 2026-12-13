"use client";

import { useEffect, useState } from "react";
import { ArrowRight, CalendarPlus, Ticket } from "lucide-react";
import { useStore } from "@/lib/store";
import { eventPage } from "@/lib/live";
import { ChurchMark } from "./brand";
import { cx } from "./ui";
import { usePublicTheme } from "./theme";
import { EV_CSS, TicketCard, eventVars, evCard, icsFile, whenLine, type RegTicket } from "./event-landing";
import { lookOf } from "@/lib/event-page";
import type { ChurchEvent, ChurchProfile } from "@/lib/types";

type Info = { church: { name: string; slug: string; profile: Partial<ChurchProfile> }; event: ChurchEvent };

/**
 * One person's ticket on its own page, opened from the email or the WhatsApp message.
 * The same ticket card as the event page, with Image, PDF and Send.
 */
export function TicketView({ church, event, code }: { church: string; event: string; code: string }) {
  const { ready, mode, state } = useStore();
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [t, setT] = useState<RegTicket | null | undefined>(undefined);

  useEffect(() => {
    if (mode !== "live") return;
    const k = new URLSearchParams(location.search).get("k") ?? "";
    eventPage(church, event).then((x) => setInfo(x as Info | null)).catch(() => setInfo(null));
    fetch(`/api/tickets/view?church=${encodeURIComponent(church)}&event=${encodeURIComponent(event)}&t=${encodeURIComponent(code)}&k=${encodeURIComponent(k)}`, { cache: "no-store" })
      .then((r) => r.json()).then((x: { found?: boolean; ticket?: RegTicket }) => setT(x.found && x.ticket ? x.ticket : null)).catch(() => setT(null));
  }, [mode, church, event, code]);

  // Demo: straight from this device's data
  const demoE = state.events.find((x) => x.slug === event && x.status === "published");
  const demoR = demoE && state.registrations.find((r) => r.eventId === demoE.id && r.ticket.toUpperCase() === code);
  const data: Info | null | undefined = mode === "live" ? info : demoE ? { church: { name: state.church.name, slug: state.church.slug, profile: state.church.profile ?? {} }, event: demoE } : null;
  const ticket: RegTicket | null | undefined = mode === "live" ? t : demoR ? { name: demoR.name, ticket: demoR.ticket, status: demoR.status as RegTicket["status"], category: demoR.category } : null;
  usePublicTheme(data?.church.profile);

  if (!ready || data === undefined || ticket === undefined) return <div className="skeleton h-screen rounded-none" />;
  if (!data || !ticket) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <Ticket size={36} className="text-muted" />
        <p className="font-display text-2xl font-semibold">We couldn&apos;t open this ticket</p>
        <p className="max-w-sm text-[15px] text-ink-soft">Open it from the link in your email or WhatsApp message. At the door, your phone number works too.</p>
        {data && <a href={`/${church}/${event}`} className="mt-2 font-semibold text-brand">See the event</a>}
      </div>
    );
  }
  const { church: c, event: e } = data;
  const url = `${location.origin}/${c.slug}/${e.slug}`;
  const H = "ev-d";
  return (
    <div className="ev min-h-screen bg-[var(--ev-page)] text-[var(--ev-fg)]" data-look={lookOf(e)} style={eventVars(e, c.profile.color ?? "#4f46e5")}>
      <style>{EV_CSS}</style>
      <header className="mx-auto flex max-w-xl items-center gap-3 px-4 py-4">
        <ChurchMark church={{ name: c.name, profile: c.profile as ChurchProfile }} size={36} />
        <span className="min-w-0 truncate font-semibold">{c.name}</span>
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-4 pb-16">
        <div>
          <h1 className={cx(H, "text-[30px] font-bold leading-tight")}>{ticket.name ? `${ticket.name.split(" ")[0]}, here's your ticket` : "Your ticket"}</h1>
          <p className="mt-1 text-[14.5px] text-[var(--ev-muted)]">{e.title} · {whenLine(e)}. Show it at the door, or just give your phone number.</p>
        </div>
        <TicketCard e={e} church={c} url={url} t={ticket} />
        <div className={cx(evCard, "flex flex-wrap gap-2 p-2.5")}>
          <button type="button" onClick={() => icsFile(e, c.name, url)} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-[14.5px] font-semibold ring-1 ring-[var(--ev-line)]"><CalendarPlus size={16} /> Add to calendar</button>
          <a href={`/${c.slug}/${e.slug}`} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--ev-accent)] px-4 text-[14.5px] font-semibold text-[var(--ev-on-accent)]">Event details <ArrowRight size={16} /></a>
        </div>
      </main>
    </div>
  );
}
