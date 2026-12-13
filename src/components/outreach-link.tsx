"use client";

/**
 * Round 17: the outreach link. traqi.church/heirs/charisma26/outreach (or /heirs/outreach/<name> with no event).
 * Anyone on the team opens it, goes straight in (the shared link and the QR carry the four-digit code; it is asked only when someone types the bare link), says who they are, and adds each
 * person met on one card. Works with no signal: entries wait on the phone and send when it's back.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, CloudOff, HandHeart, Megaphone, Minus, Phone, Plus, Share2, Ticket, UserPlus, Users, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { LIVE, supabase } from "@/lib/supabase";
import { ticketCanvas } from "@/lib/keepsake";
import { ticketStatusText } from "@/lib/ticket-draw";
import { whenText } from "@/lib/events";
import { categoryColor } from "@/lib/event-page";
import { outreachSeenLive, type Seen } from "@/lib/live";
import { offlineError, outreachCaptureLive, outreachJoinLive, outreachMineLive, outreachOpenLive, sendTicketEmail, ticketLinkLive, type MinePerson, type OutreachInfo } from "@/lib/live";
import { OPEN_TO, seenBefore, capture, checkEntry, detailsText, linkOpen, shortTitle, ticketText, waLink, type CaptureResult, type Entry } from "@/lib/outreach";
import { contactPool, knownAs } from "./outreach";
import { WhatsAppIcon } from "./care";
import { Button, Field, cx, inputCls } from "./ui";
import type { OpenTo, Outreach } from "@/lib/types";

type Session = { token: string; volunteerId: string; name: string; area?: string; code: string; personId?: string; phone?: string };
type Queued = { entry: Entry; at: string; error?: string };
const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const dayLine = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Lagos" }) : "");
const timeLine = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" }).toUpperCase() : "");

export function OutreachLink({ church, event, slug }: { church: string; event?: string; slug?: string }) {
  const { state, put, putMany, newId } = useStore();
  const key = `tq-outreach:${church}/${event ?? `o/${slug}`}`;
  const [info, setInfo] = useState<OutreachInfo | null>(null);
  const [err, setErr] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [queue, setQueue] = useState<Queued[]>([]);
  const [added, setAdded] = useState(0);
  const [reached, setReached] = useState(0);
  const [card, setCardRaw] = useState<Partial<Entry> | null>(null);
  const [cardKey, setCardKey] = useState(0);
  /** A new card each time (so 'Add someone with them' starts fresh). */
  const setCard = (c: Partial<Entry> | null) => { setCardRaw(c); setCardKey((k) => k + 1); };
  const [tab, setTab] = useState<"add" | "mine">("add");
  const [mine, setMine] = useState<MinePerson[] | null>(null);

  // ---- Demo: the same rules, on this phone's demo church
  const demoOutreach = useCallback((code: string | null): Outreach | undefined => {
    if (church !== state.church.slug) return undefined;
    const e = event ? state.events.find((x) => x.slug === event) : undefined;
    const list = state.outreaches.filter((o) => (event ? !!e && o.eventId === e.id : o.slug === slug || o.id === slug)).sort((a, b) => b.date.localeCompare(a.date));
    return code === null ? list[0] : list.find((o) => o.code === code);
  }, [church, event, slug, state.church.slug, state.events, state.outreaches]);
  const demoInfo = useCallback((code: string | null): OutreachInfo => {
    const o = demoOutreach(code);
    if (!demoOutreach(null)) throw new Error("This outreach link isn't there");
    const e = o?.eventId ? state.events.find((x) => x.id === o.eventId) : event ? state.events.find((x) => x.slug === event) : undefined;
    const ch = { name: state.church.name, slug: state.church.slug, country: state.church.country, logo: state.church.profile?.logo, color: state.church.profile?.color };
    if (!code) return { needsCode: true, church: ch, event: e ? { title: e.title } : undefined };
    if (!o) throw new Error("That code isn't right. Ask the outreach lead for it.");
    if (!linkOpen(o)) throw new Error("This outreach link is closed. Ask the outreach lead.");
    return { outreach: { id: o.id, name: o.name, date: o.date, areas: o.areas ?? [], area: o.area }, church: ch,
      event: e ? { id: e.id, slug: e.slug, title: e.title, start: e.start, end: e.end, venue: e.venue, open: e.status === "published" } : undefined };
  }, [demoOutreach, event, state.church, state.events]);

  const open = useCallback(async (code: string | null) => {
    try { setErr(""); setInfo(LIVE ? await outreachOpenLive(church, event ?? null, slug ?? null, code) : demoInfo(code)); if (code) write(`${key}:code`, code); }
    catch (e) { setErr((e as Error).message.replace(/^.*?: /, "")); setInfo((x) => x ?? { needsCode: true, church: { name: "" } }); }
  }, [church, event, slug, demoInfo, key]);

  // First load: a saved session on this phone, or the code from the QR (?c=), or ask
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return; started.current = true;
    const s = read<Session | null>(`${key}:session`, null);
    setQueue(read<Queued[]>(`${key}:queue`, []));
    setAdded(read<number>(`${key}:added`, 0)); setReached(read<number>(`${key}:reached`, 0));
    const c = new URLSearchParams(location.search).get("c");
    if (s) { setSession(s); void open(s.code); } else void open(c && /^\d{4}$/.test(c) ? c : null);
  }, [key, open]);

  const saveQueue = (q: Queued[]) => { setQueue(q); write(`${key}:queue`, q); };
  /** Workers move between areas: the card starts on the area they used last, and areas they've typed become quick picks. */
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { setRecent(read<string[]>(`${key}:areas`, [])); }, [key]);
  const usedArea = (a?: string) => {
    const v = a?.trim(); if (!v) return;
    const next = [v, ...read<string[]>(`${key}:areas`, []).filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 8);
    write(`${key}:areas`, next); setRecent(next);
  };
  const lastArea = () => recent[0];
  const bump = (k: "added" | "reached", n = 1) => { const v = read<number>(`${key}:${k}`, 0) + n; write(`${key}:${k}`, v); (k === "added" ? setAdded : setReached)(v); };

  // ---- Sending one entry
  const send = useCallback(async (s: Session, x: Entry): Promise<CaptureResult> => {
    if (LIVE) {
      const r = await outreachCaptureLive(s.token, x as unknown as Record<string, unknown>);
      // Met again counts too: a second "Coming" registers them now (each email still goes only once)
      if (r.kind === "saved" && info?.event?.slug) {
        if (r.ticket && r.email && !r.already) void sendTicketEmail({ church, event: info.event.slug, ticket: r.ticket });
        // The ticket's own link for the WhatsApp message: WhatsApp shows the ticket itself as the preview
        if (r.ticket) { const link = await ticketLinkLive({ church, event: info.event.slug, ticket: r.ticket }); if (link) (r as { link?: string }).link = link; }
        if (!r.ticket && r.email && (x.openTo as string[]).includes("maybe")) void sendTicketEmail({ contact: x.id });
      }
      return r as CaptureResult;
    }
    const o = demoOutreach(s.code);
    if (!o) throw new Error("This outreach link is closed.");
    const w = capture(state, o, { personId: s.personId, volunteerId: s.volunteerId, name: s.name, phone: s.phone ?? "" }, x, { contact: x.id, reg: newId("rg") }, contactPool);
    if (w.outreach) put("outreaches", w.outreach);
    if (w.registration) putMany("registrations", [w.registration], `${w.registration.name} registered at ${o.name}`);
    if (w.contact) put("outreachContacts", w.contact, w.result.kind === "saved" && w.result.again ? `added more for ${w.contact.name}` : `${s.name} met ${w.contact.name} at ${o.name}`);
    if (w.prayer) put("prayers", w.prayer, `a prayer request from ${o.name}`);
    if (w.result.kind === "saved" && w.result.ticket && info?.event?.slug) w.result.link = `${location.origin}/${church}/${info.event.slug}/ticket/${w.result.ticket}?k=demo`;
    return w.result;
  }, [church, demoOutreach, info?.event?.slug, newId, put, putMany, state]);

  // "Already met?" while the phone number is typed
  const lookup = useCallback(async (phone: string) => {
    if (!session) return null;
    if (LIVE) return outreachSeenLive(session.token, phone);
    const o = demoOutreach(session.code);
    return o ? seenBefore(state, o, phone, session.volunteerId) : null;
  }, [session, demoOutreach, state]);

  // Entries that waited for a signal go when it's back
  const flushing = useRef(false);
  const flush = useCallback(async () => {
    if (!session || flushing.current) return;
    const q = read<Queued[]>(`${key}:queue`, []);
    if (!q.length) return;
    flushing.current = true;
    const left: Queued[] = [];
    for (const item of q) {
      try { await send(session, item.entry); }
      catch (e) { left.push(offlineError(e) ? item : { ...item, error: (e as Error).message.replace(/^.*?: /, "") }); if (offlineError(e)) { left.push(...q.slice(q.indexOf(item) + 1)); break; } }
    }
    saveQueue(left);
    flushing.current = false;
  }, [key, send, session]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = () => void flush();
    window.addEventListener("online", on);
    const t = setInterval(on, 20000);
    void flush();
    return () => { window.removeEventListener("online", on); clearInterval(t); };
  }, [flush]);

  const loadMine = useCallback(async () => {
    if (!session) return;
    if (LIVE) { try { setMine((await outreachMineLive(session.token)).people); } catch { setMine([]); } return; }
    setMine(state.outreachContacts.filter((c) => c.by?.volunteerId === session.volunteerId || (session.personId && c.byId === session.personId && c.outreachId === info?.outreach?.id))
      .sort((a, b) => b.at.localeCompare(a.at)).map((c) => ({ id: c.id, name: c.name, phone: c.phone, whatsapp: c.whatsapp ?? c.phone, openTo: c.openTo ?? [], ticket: c.ticket, at: c.at,
        came: !!state.registrations.find((r) => r.id === c.registrationId)?.checkins.length })));
  }, [info?.outreach?.id, session, state.outreachContacts, state.registrations]);
  useEffect(() => { if (tab === "mine") void loadMine(); }, [tab, loadMine]);

  const notInterested = async () => {
    if (!session) return;
    const x: Entry = { id: uid(), openTo: ["none"] };
    bump("reached");
    try { await send(session, x); } catch (e) { if (offlineError(e)) saveQueue([...read<Queued[]>(`${key}:queue`, []), { entry: x, at: new Date().toISOString() }]); }
  };

  // ---------------------------------------------------------------- Screens
  const ch = info?.church;
  const ev = info?.event;
  const shareText = ev?.slug && info?.outreach ? `You're invited to ${ev.title}${ev.start ? `, ${dayLine(ev.start)}` : ""}${ev.venue ? ` at ${ev.venue}` : ""}. Register free: ${location.origin}/${church}/${ev.slug}?from=${info.outreach.id}` : "";

  if (!info) return <Shell church="Traqi"><div className="skeleton h-64 rounded-[28px]" /></Shell>;

  if (!info.outreach || !session) {
    return (
      <Shell church={ch?.name || "Traqi"} logo={ch?.logo}>
        <div className="rounded-[28px] bg-surface p-6 shadow-xl shadow-ink/5 ring-1 ring-line">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Megaphone size={24} /></span>
          <h1 className="mt-4 font-display text-[24px] font-semibold leading-tight">{info.outreach?.name ?? (ev ? `${ev.title} outreach` : "Outreach")}</h1>
          {!info.outreach
            ? <CodeStep err={err} onCode={(c) => void open(c)} />
            : <JoinStep info={info} err={err} onJoin={async (who) => {
                const code = new URLSearchParams(location.search).get("c") ?? read<string>(`${key}:code`, "");
                try {
                  setErr("");
                  let s: Session;
                  if (LIVE) { const j = await outreachJoinLive(church, event ?? null, slug ?? null, code, who); s = { token: j.token, volunteerId: j.volunteerId, name: j.name, area: who.area, code }; }
                  else {
                    const p = who.phone ? knownAs(state, who.phone) : undefined;
                    const vid = `v-${uid().slice(0, 8)}`;
                    s = { token: `demo:${vid}`, volunteerId: vid, name: p ? `${p.firstName} ${p.lastName}` : `${who.firstName} ${who.lastName}`, area: who.area, code, personId: p?.id, phone: who.phone };
                  }
                  setSession(s); write(`${key}:session`, s);
                } catch (e) { setErr((e as Error).message.replace(/^.*?: /, "")); }
              }} />}
        </div>
      </Shell>
    );
  }

  const o = info.outreach;
  return (
    <Shell church={ch?.name || ""} logo={ch?.logo}>
      <div className="space-y-4">
        <section className="rounded-[28px] bg-surface p-5 shadow-xl shadow-ink/5 ring-1 ring-line">
          <p className="text-[12.5px] font-medium text-brand">{o.name}</p>
          <h1 className="mt-1 font-display text-[23px] font-semibold leading-tight">{ev?.title ?? o.name}</h1>
          {ev?.start && <p className="mt-1 text-[14px] text-ink-soft">{dayLine(ev.start)}, {timeLine(ev.start)}{ev.venue ? ` · ${ev.venue}` : ""}</p>}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-page px-3 py-2.5"><b className="num block text-[24px] leading-none">{added}</b><span className="text-[12.5px] text-muted">You&apos;ve added</span></div>
            <div className="rounded-2xl bg-page px-3 py-2.5"><b className="num block text-[24px] leading-none">{added + reached}</b><span className="text-[12.5px] text-muted">You&apos;ve reached</span></div>
          </div>
          {queue.length > 0 && (
            <div className="mt-3 rounded-2xl bg-glow-soft px-3.5 py-2.5 text-[13.5px] text-glow-ink">
              <p className="flex items-center gap-2 font-medium"><CloudOff size={16} /> {queue.filter((q) => !q.error).length > 0 ? `${queue.filter((q) => !q.error).length} waiting to send. They go when you have signal.` : "Some couldn't be saved"}</p>
              {queue.filter((q) => q.error).map((q) => (
                <p key={q.entry.id} className="mt-1.5 flex items-center gap-2"><span className="flex-1">{q.entry.firstName} {q.entry.lastName}: {q.error}</span>
                  <button type="button" className="min-h-9 rounded-lg px-2 font-medium underline" onClick={() => { setCard(q.entry); saveQueue(queue.filter((x) => x !== q)); }}>Fix</button></p>
              ))}
            </div>
          )}
        </section>

        <div className="flex gap-1 rounded-2xl bg-surface p-1 ring-1 ring-line" role="tablist">
          {(["add", "mine"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("min-h-11 flex-1 rounded-xl text-[14.5px] font-medium", tab === k ? "bg-brand text-white" : "text-ink-soft")}>{k === "add" ? "Add people" : "My people"}</button>
          ))}
        </div>

        {tab === "add" ? (
          <section className="space-y-2.5">
            <button type="button" onClick={() => setCard({ area: lastArea() })} className="flex min-h-[72px] w-full items-center justify-center gap-3 rounded-[22px] bg-brand px-5 text-[18px] font-semibold text-white shadow-lg shadow-brand/25 active:scale-[.99]"><UserPlus size={22} /> Add someone</button>
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => void notInterested()} className="flex min-h-14 flex-col items-center justify-center rounded-2xl bg-surface px-3 text-[14px] font-medium ring-1 ring-line active:bg-page"><span className="flex items-center gap-1.5"><Plus size={15} /> Not interested</span><span className="text-[11.5px] font-normal text-muted">Counts them, keeps nothing</span></button>
              {shareText ? <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" className="flex min-h-14 flex-col items-center justify-center rounded-2xl bg-surface px-3 text-[14px] font-medium text-[#128c4a] ring-1 ring-line"><span className="flex items-center gap-1.5"><Share2 size={15} /> Share {shortTitle(ev!.title)}</span><span className="text-[11.5px] font-normal text-muted">On WhatsApp</span></a>
                : <span />}
            </div>
            <p className="px-1 pt-1 text-[12.5px] text-muted">Signed in as {session.name}. <button type="button" className="font-medium text-brand underline" onClick={() => { write(`${key}:session`, null); setSession(null); }}>Not you?</button></p>
          </section>
        ) : (
          <MyPeople people={mine} ev={ev} church={ch?.name ?? ""} />
        )}
      </div>

      {card && (
        <CaptureCard key={cardKey} info={info} start={card} lookup={lookup} areas={mergeAreas(o.areas.length ? o.areas : o.area ? [o.area] : [], recent)} onClose={() => setCard(null)}
          onSave={async (x) => {
            try { const r = await send(session, x); bump("added"); usedArea(x.area); return { ok: r }; }
            catch (e) {
              if (offlineError(e)) { saveQueue([...read<Queued[]>(`${key}:queue`, []), { entry: x, at: new Date().toISOString() }]); bump("added"); usedArea(x.area); return { queued: true }; }
              return { error: (e as Error).message.replace(/^.*?: /, "") };
            }
          }}
          onWith={(x) => setCard({ openTo: x.openTo, area: x.area, help: x.help, consent: x.consent, withId: x.id })}
          onNext={() => setCard({ area: lastArea() })} />
      )}
    </Shell>
  );
}

/** The outreach's own areas first, then ones this worker has typed. */
function mergeAreas(set: string[], typed: string[]) {
  const out = [...set];
  for (const a of typed) if (!out.some((x) => x.toLowerCase() === a.toLowerCase())) out.push(a);
  return out.slice(0, 10);
}

/**
 * The ticket the person was given, exactly as they get it by email and WhatsApp (the same picture as the
 * event page's ticket). Live it comes from the server with the ticket's key; in the demo it's drawn here.
 */
function TicketPicture({ link, code }: { link?: string; code: string }) {
  const { state } = useStore();
  const [src, setSrc] = useState<string>("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!link) return;
    const u = new URL(link, location.origin);
    const [, church, event, , t] = u.pathname.split("/");
    const k = u.searchParams.get("k") ?? "";
    if (k !== "demo") { setSrc(`/api/tickets/image?church=${encodeURIComponent(church)}&event=${encodeURIComponent(event)}&t=${encodeURIComponent(decodeURIComponent(t))}&k=${encodeURIComponent(k)}`); return; }
    // Demo: draw it with the same drawing the server uses
    const e = state.events.find((x) => x.slug === event);
    const r = e && state.registrations.find((x) => x.eventId === e.id && x.ticket === code);
    if (!e || !r) return;
    const cat = e.categories?.find((c) => c.id === r.category);
    void ticketCanvas({ event: e.title, when: whenText(e), venue: e.mode === "virtual" ? "Online" : e.venue, name: r.name, code, status: ticketStatusText(r.status), label: cat?.name,
      church: { name: state.church.name, logo: state.church.profile?.logo, color: categoryColor(cat, e, state.church.profile?.color ?? "#4f46e5") } })
      .then((c) => setSrc(c.toDataURL("image/jpeg", 0.85))).catch(() => setFailed(true));
  }, [link, code, state]);
  if (!src || failed) {
    return <div className="mx-auto mt-4 w-fit rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft px-6 py-3"><p className="text-[12px] font-medium uppercase tracking-wider text-muted">Ticket</p><p className="num font-display text-[26px] font-bold tracking-wider text-brand">{code}</p></div>;
  }
  return (
    <a href={link} target="_blank" rel="noreferrer" className="mx-auto mt-4 block max-w-md">
      <img src={src} alt={`Ticket ${code}`} width={1600} height={700} className="h-auto w-full rounded-2xl shadow-lg" onError={() => setFailed(true)} />
    </a>
  );
}

function Shell({ church, logo, children }: { church: string; logo?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-page">
      <div className="relative overflow-hidden bg-deep px-5 pb-20 pt-6 text-white">
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-28 size-[360px] rounded-full bg-brand/50 blur-3xl" />
        <div className="relative mx-auto flex max-w-lg items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo ? <img src={logo} alt="" className="size-9 rounded-xl bg-white object-cover" /> : null}
          <span className="font-display text-lg font-semibold">{church}</span>
        </div>
      </div>
      <main className="relative mx-auto -mt-14 max-w-lg px-4 pb-16">{children}</main>
      <p className="pb-8 text-center text-xs text-muted">Powered by Traqi</p>
    </div>
  );
}

function CodeStep({ err, onCode }: { err: string; onCode: (c: string) => void }) {
  const [c, setC] = useState("");
  return (
    <form className="mt-2" onSubmit={(e) => { e.preventDefault(); if (/^\d{4}$/.test(c)) onCode(c); }}>
      <p className="text-[15px] text-ink-soft">Enter the four-digit code from the outreach lead. You only do this once on this phone.</p>
      <input autoFocus inputMode="numeric" pattern="\d{4}" maxLength={4} aria-label="Outreach code" value={c} onChange={(e) => setC(e.target.value.replace(/\D/g, "").slice(0, 4))}
        className="mt-4 w-full rounded-2xl bg-page px-4 py-4 text-center font-display text-[34px] tracking-[0.5em] ring-1 ring-line outline-none focus:ring-2 focus:ring-brand" placeholder="0000" />
      {err && <p className="mt-2 text-[14px] text-alert" role="alert">{err}</p>}
      <Button variant="primary" className="mt-4 w-full py-3.5 text-[16px]" disabled={c.length !== 4}>Open</Button>
    </form>
  );
}

function JoinStep({ info, err, onJoin }: { info: OutreachInfo; err: string; onJoin: (who: { firstName?: string; lastName?: string; phone?: string; area?: string }) => Promise<void> }) {
  const [f, setF] = useState({ firstName: "", lastName: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { if (LIVE && supabase) void supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session)); }, []);
  const go = async (who: typeof f | Record<string, never>) => { setBusy(true); await onJoin(who); setBusy(false); };
  return (
    <div className="mt-2 space-y-4">
      <p className="text-[15px] text-ink-soft">{info.event ? `${info.event.title}${info.event.start ? `, ${dayLine(info.event.start)}` : ""}.` : ""} Tell us who you are, then add everyone you meet.</p>
      {signedIn ? (
        <Button variant="primary" className="w-full py-3.5" disabled={busy} onClick={() => void go({})}>Start as myself</Button>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="First name"><input autoComplete="given-name" className={inputCls} value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
            <Field label="Last name"><input autoComplete="family-name" className={inputCls} value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
          </div>
          <Field label="Your phone number"><input autoComplete="tel" inputMode="tel" className={inputCls} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="0803 123 4567" /></Field>
        </>
      )}
      {err && <p className="text-[14px] text-alert" role="alert">{err}</p>}
      {!signedIn && <Button variant="primary" className="w-full py-3.5 text-[16px]" disabled={busy || !f.firstName.trim() || !f.lastName.trim() || f.phone.replace(/\D/g, "").length < 10} onClick={() => void go(f)}>Start</Button>}
    </div>
  );
}

type SaveOutcome = { ok?: CaptureResult; queued?: boolean; error?: string };

/** One person met. Only "What are they open to?" must be answered; the rest shows when it applies. */
function CaptureCard({ info, start, areas, onClose, onSave, onWith, onNext, lookup }: {
  info: OutreachInfo; start: Partial<Entry>; areas: string[]; onClose: () => void;
  /** Already met? Asked as soon as the phone number is long enough. */ lookup: (phone: string) => Promise<Seen | null>;
  onSave: (x: Entry) => Promise<SaveOutcome>; onWith: (x: Entry) => void; onNext: () => void;
}) {
  const ev = info.event;
  const [x, setX] = useState<Entry>(() => ({ id: uid(), openTo: [], consent: false, ...start } as Entry));
  const [same, setSame] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<SaveOutcome | null>(null);
  const [otherArea, setOtherArea] = useState(!!start.area && !areas.includes(start.area));
  const open = x.openTo as OpenTo[];
  const isOn = (k: OpenTo) => open.includes(k);
  const toggle = (k: OpenTo) => {
    let next = isOn(k) ? open.filter((v) => v !== k) : [...open, k];
    if (k === "coming" && !isOn(k)) next = next.filter((v) => v !== "maybe");
    if (k === "maybe" && !isOn(k)) next = next.filter((v) => v !== "coming");
    setX({ ...x, openTo: next }); setErr("");
  };
  const set = (p: Partial<Entry>) => { setX({ ...x, ...p }); setErr(""); };
  const coming = isOn("coming") && !!ev;
  // As soon as the phone number is complete: has someone on the team met them already?
  const [seen, setSeen] = useState<Seen | null>(null);
  const phoneDigits = (x.phone ?? "").replace(/\D/g, "");
  useEffect(() => {
    if (phoneDigits.length < 10) { setSeen(null); return; }
    let live = true;
    const t = setTimeout(() => { void lookup(phoneDigits).then((r) => { if (live) setSeen(r); }).catch(() => {}); }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [phoneDigits, lookup]);
  const label = (o: string[]) => o.map((k) => OPEN_TO.find((c) => c.key === k)?.label(ev?.title)).filter(Boolean).join(", ");
  const save = async () => {
    const entry: Entry = { ...x, whatsapp: same ? undefined : x.whatsapp, email: x.email?.trim() || undefined };
    const e = checkEntry(entry);
    if (e) { setErr(e); return; }
    setBusy(true);
    const r = await onSave(entry);
    setBusy(false);
    if (r.error) setErr(r.error); else { setDone(r); setX(entry); }
  };
  const first = x.firstName?.trim().split(" ")[0] ?? "";
  const saved = done?.ok?.kind === "saved" ? done.ok : null;
  const evLink = ev?.slug && info.church.slug ? `${location.origin}/${info.church.slug}/${ev.slug}` : "";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-page" role="dialog" aria-modal="true" aria-label={done ? "Saved" : "Someone you met"}>
      <header className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2.5">
        <button type="button" onClick={onClose} className="flex size-11 items-center justify-center rounded-xl" aria-label="Close"><ChevronLeft size={22} /></button>
        <p className="flex-1 font-display text-[17px] font-semibold">{done ? "Saved" : start.withId ? "Someone with them" : "Someone you met"}</p>
      </header>

      {done ? (
        <div className="flex-1 overflow-y-auto px-5 py-8 text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-good-soft text-good"><Check size={30} /></span>
          {done.queued ? (
            <><p className="mt-4 font-display text-[22px] font-semibold">{first} is saved on this phone</p>
              <p className="mt-1 text-[15px] text-ink-soft">No signal right now. It sends by itself when the signal is back{coming ? ", with the ticket" : ""}.</p></>
          ) : saved?.ticket ? (
            <><p className="mt-4 font-display text-[22px] font-semibold">{saved.already ? `${first} was already registered` : `${first} is registered`}</p>
              <TicketPicture link={saved.link} code={saved.ticket} />
              <p className="mt-3 text-[14.5px] text-ink-soft">{saved.email && !saved.already ? `The ticket is on its way to ${saved.email}.` : "Send the ticket to their WhatsApp so they have it."}</p>
              {ev && <a href={waLink(saved.whatsapp, ticketText(saved.name, { title: ev.title, start: ev.start ?? "", venue: ev.venue }, saved.ticket, saved.link || evLink, info.church.name))} target="_blank" rel="noreferrer"
                className="mx-auto mt-4 flex min-h-12 max-w-xs items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-5 font-semibold text-white"><WhatsAppIcon size={18} /> Send ticket on WhatsApp</a>}</>
          ) : (
            <><p className="mt-4 font-display text-[22px] font-semibold">{saved?.again ? `${first} was already on the list` : `${first} is on the list`}</p>
              <p className="mt-1 text-[15px] text-ink-soft">{isOn("maybe") ? (saved?.email ? `The details are on their way to ${saved.email}.` : "Send them the details so they can decide.") : "The team will reach out. Thank you for sharing the love of God."}</p>
              {isOn("maybe") && ev && saved && <a href={waLink(saved.whatsapp, detailsText(saved.name, { title: ev.title, start: ev.start ?? "", venue: ev.venue }, evLink, info.church.name))} target="_blank" rel="noreferrer"
                className="mx-auto mt-4 flex min-h-12 max-w-xs items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-5 font-semibold text-white"><WhatsAppIcon size={18} /> Send details on WhatsApp</a>}</>
          )}
          <div className="mx-auto mt-8 grid max-w-xs gap-2.5">
            <Button className="py-3.5 text-[15px]" onClick={() => onWith(x)}><Users size={17} /> Add someone with them</Button>
            <Button variant="primary" className="py-3.5 text-[15px]" onClick={onNext}><UserPlus size={17} /> Next person</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 space-y-6 overflow-y-auto px-4 py-4">
            {/* 1. Who they are: what you learn first in a conversation */}
            <section className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="First name"><input autoFocus autoCapitalize="words" className={inputCls} value={x.firstName ?? ""} onChange={(e) => set({ firstName: e.target.value })} /></Field>
                <Field label="Last name"><input autoCapitalize="words" className={inputCls} value={x.lastName ?? ""} onChange={(e) => set({ lastName: e.target.value })} /></Field>
              </div>
              <Field label="Phone number"><input inputMode="tel" autoComplete="off" className={inputCls} value={x.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} placeholder="0803 123 4567" /></Field>
              {seen && (
                <p className="rounded-xl bg-glow-soft px-3.5 py-2.5 text-[14px] leading-snug text-ink" role="status">
                  {seen.firstName
                    ? <>{seen.mine ? "You" : seen.by ?? "Someone on the team"} already met <b>{seen.firstName}</b>{seen.openTo?.length ? ` (${label(seen.openTo)})` : ""}. Saving adds to the same person{seen.registered ? "; they're registered already" : ""}.</>
                    : <>This number is already registered for {ev?.title ?? "the event"}. Saving keeps their ticket.</>}
                </p>
              )}
              <label className="flex min-h-11 items-center gap-3 text-[14.5px]"><input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} className="size-5 accent-brand" /> WhatsApp is the same as phone number</label>
              {!same && <Field label="WhatsApp number"><input inputMode="tel" className={inputCls} value={x.whatsapp ?? ""} onChange={(e) => set({ whatsapp: e.target.value })} placeholder="0812 345 6789" /></Field>}
            </section>

            {/* 2. What they said: one or more */}
            <section>
              <h2 className="text-[15px] font-semibold">What did they say?</h2>
              <p className="mb-2 text-[13px] text-muted">Tap all that apply.</p>
              <div className="grid grid-cols-2 gap-2">
                {OPEN_TO.filter((c) => ev || (c.key !== "coming" && c.key !== "maybe")).map((c) => (
                  <button key={c.key} type="button" aria-pressed={isOn(c.key)} onClick={() => toggle(c.key)}
                    className={cx("flex min-h-[60px] flex-col items-start justify-center rounded-2xl px-3.5 py-2 text-left ring-1 transition", isOn(c.key) ? "bg-brand text-white ring-brand" : "bg-surface ring-line", c.key === "coming" && "col-span-2")}>
                    <span className="flex items-center gap-1.5 text-[15px] font-semibold">{isOn(c.key) && <Check size={16} />}{c.key === "coming" && <Ticket size={16} />}{c.key === "prayer" && <HandHeart size={16} />} {c.label(ev?.title)}</span>
                    <span className={cx("text-[12px]", isOn(c.key) ? "text-white/80" : "text-muted")}>{c.hint}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* 3. Only what those answers need */}
            {(coming || isOn("maybe")) && <Field label={coming ? "Email, for their ticket (optional)" : "Email, for the details (optional)"}><input type="email" inputMode="email" autoCapitalize="off" className={inputCls} value={x.email ?? ""} onChange={(e) => set({ email: e.target.value })} placeholder="name@email.com" /></Field>}
            {coming && (
              <section className="space-y-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[14.5px] font-medium">Coming with children?</span>
                  <span className="flex items-center gap-1">
                    <button type="button" aria-label="Fewer children" onClick={() => set({ children: Math.max(0, (x.children ?? 0) - 1) })} className="flex size-11 items-center justify-center rounded-xl bg-page ring-1 ring-line"><Minus size={16} /></button>
                    <span className="num w-8 text-center text-[18px] font-semibold">{x.children ?? 0}</span>
                    <button type="button" aria-label="More children" onClick={() => set({ children: Math.min(12, (x.children ?? 0) + 1) })} className="flex size-11 items-center justify-center rounded-xl bg-page ring-1 ring-line"><Plus size={16} /></button>
                  </span>
                </div>
                <div>
                  <p className="mb-2 text-[14.5px] font-medium">What would help them come?</p>
                  <div className="flex flex-wrap gap-2">
                    {([["reminders", "Reminders"], ["transport", "Transport"], ["childcare", "Childcare"], ["other", "Something else"]] as const).map(([k, label]) => {
                      const on = k === "transport" ? x.help?.transport !== undefined : k === "other" ? x.help?.other !== undefined : !!x.help?.[k];
                      return <button key={k} type="button" aria-pressed={on} onClick={() => set({ help: { ...x.help, [k]: on ? undefined : k === "transport" ? (x.area ?? "") : k === "other" ? "" : true } })}
                        className={cx("min-h-10 rounded-full px-3.5 text-[14px] ring-1", on ? "bg-brand text-white ring-brand" : "bg-page ring-line")}>{on && <Check size={14} className="-ml-0.5 mr-1 inline" />}{label}</button>;
                    })}
                  </div>
                  {x.help?.transport !== undefined && <Field label="Pick-up area"><input className={cx(inputCls, "mt-2")} value={x.help.transport} onChange={(e) => set({ help: { ...x.help, transport: e.target.value } })} placeholder="Ikeja under bridge" /></Field>}
                  {x.help?.other !== undefined && <Field label="What would help?"><input className={cx(inputCls, "mt-2")} value={x.help.other} onChange={(e) => set({ help: { ...x.help, other: e.target.value } })} /></Field>}
                </div>
              </section>
            )}

            {isOn("prayer") && <Field label="Prayer point (optional)"><textarea className={cx(inputCls, "min-h-20")} value={x.prayerPoint ?? ""} onChange={(e) => set({ prayerPoint: e.target.value })} placeholder="It goes to the church's prayer team" /></Field>}

            {/* 4. The rest, then consent */}
            <section className="space-y-3">
                <Field label="Their area (optional)">
                  <div className="flex flex-wrap gap-2">
                    {areas.map((a) => <button key={a} type="button" onClick={() => { set({ area: a }); setOtherArea(false); }} className={cx("min-h-10 rounded-full px-3.5 text-[14px] ring-1", x.area === a && !otherArea ? "bg-brand text-white ring-brand" : "bg-surface ring-line")}>{a}</button>)}
                    <button type="button" onClick={() => { setOtherArea(true); set({ area: "" }); }} className={cx("min-h-10 rounded-full px-3.5 text-[14px] ring-1", otherArea || !areas.length ? "bg-brand-soft text-brand ring-brand/40" : "bg-surface ring-line")}>{areas.length ? "Another area" : "Type it"}</button>
                  </div>
                  {(otherArea || !areas.length) && <input className={cx(inputCls, "mt-2")} value={x.area ?? ""} onChange={(e) => set({ area: e.target.value })} placeholder="e.g. Ogba" autoCapitalize="words" />}
                </Field>
                <Field label="Gender (optional)">
                  <div className="flex gap-2">{(["M", "F"] as const).map((g) => <button key={g} type="button" aria-pressed={x.gender === g} onClick={() => set({ gender: x.gender === g ? undefined : g })} className={cx("min-h-10 flex-1 rounded-xl text-[14px] ring-1", x.gender === g ? "bg-brand text-white ring-brand" : "bg-surface ring-line")}>{g === "M" ? "Male" : "Female"}</button>)}</div>
                </Field>
            </section>

            {(
              <label className="flex gap-3 rounded-2xl bg-surface p-4 text-[14px] leading-snug ring-1 ring-line">
                <input type="checkbox" checked={!!x.consent} onChange={(e) => set({ consent: e.target.checked })} className="mt-0.5 size-5 shrink-0 accent-brand" />
                <span>They agree that {info.church.name} may contact them about {ev ? ev.title : "this"} and the church.</span>
              </label>
            )}
          </div>
          <footer className="border-t border-line bg-surface px-4 py-3">
            {err && <p className="mb-2 text-[14px] text-alert" role="alert">{err}</p>}
            <div className="flex gap-2">
              <Button className="py-3.5" onClick={onClose}><X size={17} /></Button>
              <Button variant="primary" className="flex-1 py-3.5 text-[16px]" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : coming ? (x.email?.trim() ? "Register and email the ticket" : "Register and save") : "Save"}</Button>
            </div>
          </footer>
        </>
      )}
    </div>
  );
}

/** The people this phone recorded: call or WhatsApp them before the event (registrar follow-up). */
function MyPeople({ people, ev, church }: { people: MinePerson[] | null; ev?: OutreachInfo["event"]; church: string }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => (people ?? []).filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())), [people, q]);
  if (!people) return <div className="skeleton h-40 rounded-3xl" />;
  if (!people.length) return <p className="rounded-3xl bg-surface p-6 text-center text-[15px] text-ink-soft ring-1 ring-line">Nobody yet. Everyone you add shows here, so you can remind them before the day.</p>;
  const label = (o: string[]) => o.map((k) => OPEN_TO.find((c) => c.key === k)?.label(ev?.title)).filter(Boolean).join(", ");
  return (
    <section className="space-y-2">
      {people.length > 6 && <input className={inputCls} placeholder="Find someone" value={q} onChange={(e) => setQ(e.target.value)} />}
      <ul className="space-y-2">{shown.map((p) => (
        <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-surface p-3 ring-1 ring-line">
          <span className="min-w-0 flex-1"><b className="block truncate text-[15px] font-medium">{p.name}</b><span className="block truncate text-[12.5px] text-muted">{p.came ? "Came" : p.ticket ? `Ticket ${p.ticket}` : label(p.openTo)}</span></span>
          <a href={`tel:${p.phone}`} className="flex size-11 items-center justify-center rounded-xl bg-page ring-1 ring-line" aria-label={`Call ${p.name}`}><Phone size={17} /></a>
          <a href={waLink(p.whatsapp, ev ? `Hello ${p.name.split(" ")[0]}, it's me from ${church}. Just reminding you about ${ev.title}${ev.start ? ` on ${dayLine(ev.start)}` : ""}. See you there!` : `Hello ${p.name.split(" ")[0]}, lovely meeting you!`)}
            target="_blank" rel="noreferrer" className="flex size-11 items-center justify-center rounded-xl bg-[#25D366]/12 text-[#128c4a] ring-1 ring-[#25D366]/30" aria-label={`WhatsApp ${p.name}`}><WhatsAppIcon size={18} /></a>
        </li>
      ))}</ul>
    </section>
  );
}
