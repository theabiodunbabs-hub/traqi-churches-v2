"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Gift, Globe, Megaphone, Pencil, Plus, Trash2, Trophy, Users } from "lucide-react";
import { useStore } from "@/lib/store";
import { eventLeaderboard, myChallenges } from "@/lib/live";
import { byDepartment, challengeRegs, challengeSheets, challengeState, conversion, demoCards, leaderboard, runsChallenges, seesDirectNames, type Board, type BoardRow, type ChallengeCard } from "@/lib/invite-challenge";
import { DIRECT_LABEL, directKind, inviterLine, type DirectKind } from "@/lib/invites";
import { myInviteLink, here } from "@/lib/invite-link";
import { copyText } from "@/lib/share";
import { shortDate, todayLagos } from "@/lib/format";
import { canDownloadAll } from "@/lib/exports";
import type { ChurchEvent, EventChallenge, Registration } from "@/lib/types";
import { CorrectInviter } from "./invite-bits";
import { DownloadButton } from "./download";
import { Badge, Button, Empty, Field, Panel, Sheet, Toggle, confirmAsk, cx, inputCls, toast } from "./ui";

const pct = (n: number) => `${Math.round(n * 100)}%`;
const STATE = { open: { label: "Open", tone: "good" }, coming: { label: "Coming up", tone: "glow" }, ended: { label: "Ended", tone: "neutral" }, closed: { label: "Closed", tone: "neutral" } } as const;

/** The event's Invite challenge tab: pick a challenge, see both boards, and how people came. */
export function InviteChallenges({ e }: { e: ChurchEvent }) {
  const { state, access, me, mode, shareFace } = useStore();
  const list = useMemo(() => state.eventChallenges.filter((c) => c.eventId === e.id).sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name)), [state.eventChallenges, e.id]);
  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState<EventChallenge | "new" | null>(null);
  const [live, setLive] = useState<Board | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { const q = new URLSearchParams(location.search).get("c"); if (q) setPicked(q); }, []);
  const today = todayLagos();
  const c = list.find((x) => x.id === picked) ?? list.find((x) => challengeState(x, today) === "open") ?? list[0];
  // Live: the database ranks everyone (members can't see other people's registrations); refreshed while the tab is open
  useEffect(() => {
    if (mode !== "live" || !c || !state.church.id) return;
    let off = false;
    const go = () => eventLeaderboard(state.church.id!, c.id).then((b) => { if (!off) { setLive(b); setErr(""); } }).catch((x) => { if (!off) setErr(x instanceof Error ? x.message : "Couldn't load the board."); });
    setLive(null); void go();
    const t = setInterval(go, 15000);
    return () => { off = true; clearInterval(t); };
  }, [mode, c, state.church.id]);
  const demo = useMemo(() => (mode === "demo" && c ? leaderboard(state, c, me?.id) : null), [mode, c, state, me?.id]);
  if (!access || !me) return null;
  const runs = runsChallenges(state, e, access);
  const board = mode === "live" ? live : demo;
  const mine = board?.rows.find((r) => r.me);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Challenges">
        {list.map((x) => (
          <button type="button" role="tab" aria-selected={c?.id === x.id} key={x.id} onClick={() => setPicked(x.id)} className={cx("min-h-11 rounded-2xl px-4 text-[14.5px] ring-1", c?.id === x.id ? "bg-deep font-semibold text-white ring-deep" : "bg-surface ring-line hover:bg-page")}>{x.name}</button>
        ))}
        {runs && <Button onClick={() => setEditing("new")}><Plus size={15} /> New challenge</Button>}
      </div>

      {!c ? (
        <Empty title="No invite challenge yet" body={runs ? "Start one: give it a name, dates, a target and a prize. The whole church sees the board." : "When the team starts one, the board shows here."} icon={<Trophy size={26} />} />
      ) : (
        <>
          <section className="hero relative overflow-hidden rounded-[28px] p-6 text-white md:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-2xl">
                <Badge tone={STATE[challengeState(c, today)].tone}>{STATE[challengeState(c, today)].label}</Badge>
                <h2 className="mt-2 font-display text-[26px] font-semibold leading-tight md:text-[32px]">{c.name}</h2>
                <p className="mt-1 text-white/80">{shortDate(c.start)} to {shortDate(c.end)}{c.includeEarlier ? ", counting registrations from before it started" : ""}</p>
                {c.description && <p className="mt-2 whitespace-pre-line text-white/85">{c.description}</p>}
              </div>
              {runs && <Button variant="light" onClick={() => setEditing(c)}><Pencil size={15} /> Edit</Button>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2 text-[14px]">
              {c.prize && <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5"><Gift size={15} /> {c.prize}</span>}
              {!!c.target && <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5"><Trophy size={15} /> {board ? board.total.toLocaleString("en-NG") : "…"} of {c.target.toLocaleString("en-NG")}</span>}
              <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5"><Users size={15} /> {mine ? `You are number ${mine.rank} with ${mine.registered}` : "You haven't invited anyone in this challenge yet"}</span>
            </div>
            {!!c.target && board && <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-white" style={{ width: `${Math.min(100, (board.total / c.target) * 100)}%` }} /></div>}
            {me.inviteCode && challengeState(c, today) === "open" && (
              <Button variant="light" className="mt-4" onClick={() => { shareFace(e); void copyText(myInviteLink(state.church.slug, e.slug, me.inviteCode, here()), "Copy your invite link").then((ok) => ok && toast("Your invite link is copied")); }}>Copy my invite link</Button>
            )}
          </section>

          {err && <p className="rounded-2xl bg-alert-soft px-4 py-3 text-[14px] text-alert" role="alert">{err}</p>}
          {!board ? <div className="skeleton h-72" /> : <Boards e={e} c={c} b={board} names={seesDirectNames(state, e, access)} excel={runs || canDownloadAll(access)} />}
        </>
      )}
      {editing && <ChallengeForm e={e} c={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} onSaved={(id) => setPicked(id)} />}
    </div>
  );
}

function Boards({ e, c, b, names, excel }: { e: ChurchEvent; c: EventChallenge; b: Board; names: boolean; excel: boolean }) {
  const ranked = b.rows.filter((r) => r.rank);
  const lines = b.rows.filter((r) => !r.rank);
  const inn = ranked.filter((r) => r.inRank).sort((x, y) => x.inRank! - y.inRank! || x.rank! - y.rank!);
  const depts = byDepartment(b.rows);
  const top = Math.max(1, ...b.trend.map((t) => t.n));
  const topDept = Math.max(1, ...depts.map((d) => d.registered));
  const invited = ranked.reduce((n, r) => n + r.registered, 0);
  const came = ranked.reduce((n, r) => n + r.checkedIn, 0);
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title={<span className="flex items-center gap-2"><Trophy size={17} className="text-brand" /> Most registered</span>} action={<span className="flex items-center gap-1.5 text-[12.5px] font-medium text-good"><span className="size-2 animate-pulse rounded-full bg-good" /> Live</span>}>
          <BoardList rows={ranked} value={(r) => r.registered} rank={(r) => r.rank!} empty="Nobody yet. Be the first: share your invite link." />
          {lines.length > 0 && <Unranked rows={lines} value={(r) => r.registered} />}
        </Panel>
        <Panel title={<span className="flex items-center gap-2"><Users size={17} className="text-good" /> Most checked in</span>}>
          {!b.started ? <p className="py-10 text-center text-[15px] text-ink-soft">This board starts when the event begins.</p>
            : <><BoardList rows={inn} value={(r) => r.checkedIn} rank={(r) => r.inRank!} empty="Nobody has been checked in yet." />
              {lines.some((r) => r.checkedIn) && <Unranked rows={lines.filter((r) => r.checkedIn)} value={(r) => r.checkedIn} />}</>}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Registrations a day">
          {b.trend.length === 0 ? <p className="text-sm text-muted">No registrations in these dates yet.</p> : (
            <>
              <div className="flex h-36 items-end gap-1" role="img" aria-label="Registrations a day, invited and direct">{b.trend.slice(-31).map((t) => (
                <div key={t.d} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${day(t.d)}: ${t.n} registered, ${t.invited} invited`}>
                  <span className="num text-center text-[10.5px] text-muted">{t.n}</span>
                  <div className="flex w-full flex-col justify-end overflow-hidden rounded-t-md bg-j2" style={{ height: `${(t.n / top) * 82}%` }}><div className="w-full bg-brand" style={{ height: `${(t.invited / t.n) * 100}%` }} /></div>
                </div>
              ))}</div>
              <div className="mt-1 flex justify-between text-[11px] text-muted"><span>{day(b.trend.slice(-31)[0].d)}</span><span>{day(b.trend.at(-1)!.d)}</span></div>
              <div className="mt-2 flex gap-4 text-[12.5px] text-ink-soft"><span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-brand" /> Invited</span><span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-j2" /> Direct</span></div>
            </>
          )}
        </Panel>
        <Panel title="Departments">
          {depts.length === 0 ? <p className="text-sm text-muted">No one has invited anyone yet.</p> : (
            <ul className="space-y-2.5">{depts.slice(0, 8).map((d) => (
              <li key={d.name}><div className="mb-1 flex justify-between gap-2 text-[13.5px]"><span className="truncate">{d.name} <span className="text-muted">· {d.people} inviting</span></span><span className="num shrink-0">{d.registered}{b.started ? <span className="text-muted"> · {d.checkedIn} in</span> : null}</span></div>
                <div className="h-2.5 rounded-full bg-page"><div className="h-full rounded-full bg-brand" style={{ width: `${(d.registered / topDept) * 100}%` }} /></div></li>
            ))}</ul>
          )}
          <p className="mt-4 rounded-2xl bg-page px-4 py-3 text-[13.5px]">{b.started ? <>Of <b className="num">{invited}</b> invited, <b className="num">{came}</b> came ({pct(conversion({ registered: invited, checkedIn: came }))}).</> : <>How many of those invited come shows here once the event begins.</>}</p>
        </Panel>
      </div>

      <DirectAnalysis e={e} c={c} b={b} names={names} />
      {excel && <div className="flex justify-end"><DownloadButton what={`${c.name} board`} label="Download (Excel or CSV)" sheets={() => challengeSheets(c, b)} /></div>}
    </>
  );
}

function BoardList({ rows, value, rank, empty }: { rows: BoardRow[]; value: (r: BoardRow) => number; rank: (r: BoardRow) => number; empty: string }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <p className="py-10 text-center text-[15px] text-ink-soft">{empty}</p>;
  const shown = all ? rows : rows.slice(0, 10);
  const me = rows.find((r) => r.me);
  const medal = (n: number) => (n === 1 ? "bg-[#f5b544] text-[#3b2500]" : n === 2 ? "bg-[#c9ccd6] text-[#23262f]" : n === 3 ? "bg-[#d99b6c] text-[#3a1d08]" : "bg-page text-ink-soft");
  const line = (r: BoardRow, i: number | string) => (
    <li key={i} className={cx("flex items-center gap-3 rounded-2xl px-2.5 py-2", r.me && "bg-brand-soft ring-1 ring-brand/30", r.direct && "bg-page")}>
      <span className={cx("num flex size-9 shrink-0 items-center justify-center rounded-full text-[14px] font-bold", medal(rank(r)))}>{rank(r)}</span>
      <span className="min-w-0 flex-1"><b className="block truncate text-[15px] font-medium">{r.name}{r.me ? " (you)" : ""}</b>{r.dept && <span className="block truncate text-[12.5px] text-muted">{r.dept}</span>}</span>
      <b className="num text-[19px]">{value(r)}</b>
    </li>
  );
  return (
    <>
      <ol className="space-y-1">{shown.map(line)}{!all && me && !shown.includes(me) && line(me, "me")}</ol>
      {rows.length > 10 && <button type="button" onClick={() => setAll(!all)} className="mt-2 min-h-10 text-sm font-medium text-brand">{all ? "Show the top 10" : `Show all ${rows.length}`}</button>}
    </>
  );
}

/** Outreach lines and Direct invite: shown with their counts, not ranked with people (round 17). */
function Unranked({ rows, value }: { rows: BoardRow[]; value: (r: BoardRow) => number }) {
  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="mb-1.5 px-1 text-[12.5px] font-medium text-muted">Not ranked</p>
      <ul className="space-y-1">{rows.map((r) => (
        <li key={r.name} className="flex items-center gap-3 rounded-2xl bg-page px-2.5 py-2">
          <span className={cx("flex size-9 shrink-0 items-center justify-center rounded-full", r.outreach ? "bg-brand-soft text-brand" : "bg-surface text-ink-soft ring-1 ring-line")}>{r.outreach ? <Megaphone size={16} /> : <Globe size={16} />}</span>
          <span className="min-w-0 flex-1"><b className="block truncate text-[15px] font-medium">{r.name}</b><span className="block truncate text-[12.5px] text-muted">{r.outreach ? "Outreach" : "Registered themselves"}</span></span>
          <b className="num text-[19px]">{value(r)}</b>
        </li>
      ))}</ul>
    </div>
  );
}

/** How the direct registrations came. Everyone sees the totals; the committee and editors open the names and can correct one. */
function DirectAnalysis({ e, c, b, names }: { e: ChurchEvent; c: EventChallenge; b: Board; names: boolean }) {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<DirectKind | null>(null);
  const [fixing, setFixing] = useState<Registration | null>(null);
  const regs = useMemo(() => (names ? challengeRegs(state.registrations, c).filter((r) => !r.outreachId && directKind(r)) : []), [names, state.registrations, c]);
  return (
    <div className="card overflow-hidden p-0">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 p-5 text-left">
        <span className="flex-1"><b className="block font-display text-[17px] font-semibold">Direct invite analysis</b><span className="text-[13.5px] text-ink-soft"><b className="num">{b.direct.total}</b> of {b.total} registered without an inviter or an outreach</span></span>
        <ChevronDown size={18} className={cx("transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="divide-y divide-line border-t border-line">{(Object.keys(DIRECT_LABEL) as DirectKind[]).map((k) => {
          const list = regs.filter((r) => directKind(r) === k);
          return (
            <li key={k}>
              <button type="button" disabled={!names || !b.direct.kinds[k]} onClick={() => setKind(kind === k ? null : k)} aria-expanded={kind === k} className="flex w-full items-center gap-3 px-5 py-3 text-left disabled:cursor-default">
                <span className="flex-1 text-[14.5px]">{DIRECT_LABEL[k]}</span><b className="num">{b.direct.kinds[k]}</b>{names && b.direct.kinds[k] > 0 && <ChevronDown size={16} className={cx("text-muted transition-transform", kind === k && "rotate-180")} />}
              </button>
              {kind === k && names && (
                <ul className="divide-y divide-line bg-page/60 px-5">{list.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-2.5 text-[14px]"><span className="min-w-0 flex-1"><b className="block truncate font-medium">{r.name}</b><span className="block truncate text-[12.5px] text-muted">{inviterLine(r) || shortDate(r.at.slice(0, 10))}</span></span><Button onClick={() => setFixing(r)}>Correct</Button></li>
                ))}{!list.length && <li className="py-3 text-[13px] text-muted">The names are still loading. Reload to see them.</li>}</ul>
              )}
            </li>
          );
        })}</ul>
      )}
      {fixing && <CorrectInviter e={e} reg={fixing} onClose={() => setFixing(null)} />}
    </div>
  );
}

function ChallengeForm({ e, c, onClose, onSaved }: { e: ChurchEvent; c?: EventChallenge; onClose: () => void; onSaved: (id: string) => void }) {
  const { me, put, drop, newId } = useStore();
  const [f, setF] = useState(() => ({ name: c?.name ?? "", description: c?.description ?? "", start: c?.start ?? todayLagos(), end: c?.end ?? e.days.at(-1) ?? todayLagos(), target: c?.target ? String(c.target) : "", prize: c?.prize ?? "",
    includeDirect: !!c?.includeDirect, outreachCounts: !!c?.outreachCounts, includeEarlier: !!c?.includeEarlier, status: c?.status ?? "open" as EventChallenge["status"] }));
  const [err, setErr] = useState("");
  if (!me) return null;
  const save = () => {
    if (f.name.trim().length < 2) return setErr("Give the challenge a name.");
    if (!f.start || !f.end) return setErr("Choose when it starts and ends.");
    if (f.end < f.start) return setErr("It ends before it starts. Check the dates.");
    const x: EventChallenge = { id: c?.id ?? newId("ec"), eventId: e.id, createdById: c?.createdById ?? me.id, at: c?.at ?? new Date().toISOString(), name: f.name.trim(), description: f.description.trim() || undefined, start: f.start, end: f.end,
      target: Number(f.target) > 0 ? Math.round(Number(f.target)) : undefined, prize: f.prize.trim() || undefined, includeDirect: f.includeDirect, outreachCounts: f.outreachCounts || undefined, includeEarlier: f.includeEarlier, status: f.status };
    put("eventChallenges", x, `${c ? "updated" : "started"} the invite challenge ${x.name} for ${e.title}`);
    toast(c ? "Challenge saved" : "Challenge started"); onSaved(x.id); onClose();
  };
  const row = (label: string, hint: string, on: boolean, set: (v: boolean) => void) => (
    <div className="flex items-center justify-between gap-4 rounded-2xl bg-page p-4 ring-1 ring-line"><span><b className="block text-[14.5px]">{label}</b><span className="block text-[13px] text-ink-soft">{hint}</span></span><Toggle on={on} onChange={set} label={label} /></div>
  );
  return (
    <Sheet open onClose={onClose} title={c ? "Edit the challenge" : "New invite challenge"} footer={<div className="space-y-2">{err && <p className="text-sm text-alert" role="alert">{err}</p>}<Button variant="primary" className="w-full py-3" onClick={save}>{c ? "Save" : "Start the challenge"}</Button></div>}>
      <div className="space-y-4">
        <Field label="Name"><input autoFocus className={inputCls} value={f.name} onChange={(x) => { setF({ ...f, name: x.target.value }); setErr(""); }} placeholder="Week 1 challenge" /></Field>
        <Field label="About it (optional)"><textarea className={cx(inputCls, "min-h-20")} value={f.description} onChange={(x) => setF({ ...f, description: x.target.value })} placeholder="Invite as many friends as you can this week." /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Starts"><input type="date" className={inputCls} value={f.start} onChange={(x) => setF({ ...f, start: x.target.value })} /></Field>
          <Field label="Ends"><input type="date" className={inputCls} value={f.end} onChange={(x) => setF({ ...f, end: x.target.value })} /></Field>
          <Field label="Target registrations (optional)"><input className={inputCls} type="number" min={1} inputMode="numeric" value={f.target} onChange={(x) => setF({ ...f, target: x.target.value })} placeholder="300" /></Field>
          <Field label="Prize (optional)"><input className={inputCls} value={f.prize} onChange={(x) => setF({ ...f, prize: x.target.value })} placeholder="A study Bible" /></Field>
        </div>
        {row("Outreach registrations count for the worker", "People registered at an outreach count for the member who recorded them. Off: each outreach shows as its own line, not ranked.", f.outreachCounts, (v) => setF({ ...f, outreachCounts: v }))}
        {row("Include earlier registrations", "Also count registrations from before it started.", f.includeEarlier, (v) => setF({ ...f, includeEarlier: v }))}
        {c && row("Open", "Switch off to close the challenge. The board stays.", f.status === "open", (v) => setF({ ...f, status: v ? "open" : "closed" }))}
        {c && <Button variant="ghost" className="text-alert" onClick={async () => { if (await confirmAsk(`Delete ${c.name}?`, { body: "The board goes. Registrations and who invited them stay.", ok: "Delete", danger: true })) { drop("eventChallenges", c.id, `deleted the invite challenge ${c.name}`); onClose(); } }}><Trash2 size={15} /> Delete this challenge</Button>}
      </div>
    </Sheet>
  );
}

/** Home: one card for each open invite challenge, with my rank, my count and my link. */
export function ChallengeCards({ className }: { className?: string }) {
  const { state, me, mode, shareFace } = useStore();
  const [live, setLive] = useState<ChallengeCard[]>([]);
  useEffect(() => { if (mode === "live" && state.church.id && me) myChallenges(state.church.id).then(setLive).catch(() => {}); }, [mode, state.church.id, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const demo = useMemo(() => (mode === "demo" && me ? demoCards(state, me.id) : []), [mode, state, me]);
  const cards = mode === "live" ? live : demo;
  if (!me || !cards.length) return null;
  return (
    <div className={cx("space-y-3", className)}>{cards.map((c) => {
      const e = state.events.find((x) => x.id === c.eventId);
      return (
        <div key={c.id} className="card flex flex-wrap items-center gap-4 p-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-glow-soft text-glow-ink"><Trophy size={22} /></span>
          <Link href={`/events/${c.eventId}?tab=challenge&c=${c.id}`} className="min-w-[10rem] flex-1">
            <span className="block text-[12px] font-semibold uppercase tracking-wider text-glow-ink">Invite challenge · {c.event}</span>
            <b className="flex items-center gap-1 text-[16px]">{c.name} <ChevronRight size={16} className="text-muted" /></b>
            <span className="block text-[13.5px] text-ink-soft">{c.rank ? `You're number ${c.rank} with ${c.registered} registered` : "Nobody registered with your link yet"}{c.prize ? ` · Prize: ${c.prize}` : ""}</span>
          </Link>
          {me.inviteCode && e && <Button onClick={() => { shareFace(e); void copyText(myInviteLink(state.church.slug, e.slug, me.inviteCode, here()), "Copy your invite link").then((ok) => ok && toast("Your invite link is copied")); }}>Copy my link</Button>}
        </div>
      );
    })}</div>
  );
}
