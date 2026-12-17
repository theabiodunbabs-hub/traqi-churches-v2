"use client";

import { copyText } from "@/lib/share";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BarChart3, Copy, Megaphone, Pause, Pencil, Phone, Play, Plus, QrCode, Ticket } from "lucide-react";
import { useStore } from "@/lib/store";
import { Avatar, Badge, Button, Empty, Field, PageHeader, Sheet, Tabs, cx, inputCls, toast } from "@/components/ui";
import { OutreachReport, OutreachShare } from "@/components/outreach-admin";
import { OPEN_TO, has, newCode, outreachStats, slugify } from "@/lib/outreach";
import { WhatsAppIcon } from "@/components/care";
import { QR } from "@/components/public";
import { DownloadButton } from "@/components/download";
import { ExtraFollowersPicker, Leaderboard, MetSomeoneButton, cameToChurch, contactPool, knownAs } from "@/components/outreach";
import { isFollowLead } from "@/lib/metrics";
import { outreachSheet } from "@/lib/exports";
import { ago, fullName, shortDate, todayLagos } from "@/lib/format";
import type { ExtraFollowers, Outreach, OutreachContact } from "@/lib/types";

type Col = "call" | "touch" | "came";

/** Everyone met at outreaches or invited by members, at a glance, for the follow-up and outreach teams. */
export default function OutreachPage() {
  const { state, access, me, put, newId } = useStore();
  const [tab, setTab] = useState<Col>("call");
  const [only, setOnly] = useState<string>("");
  const [making, setMaking] = useState(false);
  const [sharing, setSharing] = useState<Outreach | null>(null);
  const [editing, setEditing] = useState<Outreach | null>(null);
  // Search opens the form ("new outreach") or an outreach's link sheet ("outreach link")
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.has("new")) setMaking(true);
    const id = q.get("link"); const o = id ? state.outreaches.find((x) => x.id === id) : undefined;
    if (o) setSharing(o);
  }, [state.outreaches]);
  const [report, setReport] = useState<Outreach | null>(null);
  const [assigning, setAssigning] = useState<OutreachContact | null>(null);
  if (!access || !me) return null;
  const lead = access.assignsCases || isFollowLead(state, access);
  const staff = access.seesAllCases || lead || access.isAdmin;
  const mine = (c: OutreachContact) => c.assigneeId === me.id || c.byId === me.id;
  const all = state.outreachContacts.filter((c) => staff || mine(c));
  const list = all.filter((c) => !only || (only === "own" ? !c.outreachId : c.outreachId === only));
  const col = (c: OutreachContact): Col => (cameToChurch(state, c) ? "came" : c.status === "reached" ? "touch" : "call");
  const shown = list.filter((c) => col(c) === tab).sort((a, b) => b.at.localeCompare(a.at));
  const count = (k: Col) => list.filter((c) => col(c) === k).length;
  const link = (o: Outreach) => `${typeof window !== "undefined" ? location.origin : ""}/met?o=${o.id}`;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Outreach" sub="People met at outreaches and invited by members. Everyone here agreed to be contacted."
        actions={<>
          {staff && <DownloadButton what="Outreach contacts" sheets={() => [outreachSheet(state, list)]} />}
          {staff && <Button onClick={() => setMaking(true)}><Plus size={16} /> New outreach</Button>}
          <MetSomeoneButton className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-3.5 text-sm font-medium text-white shadow-sm" />
        </>} />

      {state.outreaches.length > 0 && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...state.outreaches].sort((a, b) => b.date.localeCompare(a.date)).map((o) => {
            const st = outreachStats(state, o);
            const ev = state.events.find((e) => e.id === o.eventId);
            const came = st.registered ? st.came : state.outreachContacts.filter((c) => c.outreachId === o.id && cameToChurch(state, c)).length;
            return (
              <div key={o.id} className={cx("card p-4", only === o.id && "ring-2 ring-brand")}>
                <button type="button" onClick={() => setOnly(only === o.id ? "" : o.id)} className="block w-full text-left">
                  <span className="flex items-center gap-2"><Megaphone size={16} className="text-brand" /><b className="truncate font-medium">{o.name}</b>{o.paused && <Badge tone="glow">Paused</Badge>}</span>
                  <span className="mt-0.5 block text-[13px] text-muted">{shortDate(o.date)}{ev ? ` · ${ev.title}` : o.area ? ` · ${o.area}` : ""}</span>
                  <span className="mt-3 grid grid-cols-3 gap-2 text-[13px]">
                    <span><b className="num block text-[18px]">{st.reached}</b> reached</span>
                    {ev ? <span><b className="num block text-[18px]">{st.registered}</b> registered</span> : <span><b className="num block text-[18px]">{st.church}</b> for church</span>}
                    <span><b className="num block text-[18px]">{came}</b> came</span>
                  </span>
                </button>
                {staff && <div className="mt-3 grid grid-cols-3 gap-1.5">
                  <Button className="py-2 text-[13px]" onClick={() => setSharing(o)}><QrCode size={14} /> Link</Button>
                  <Button className="py-2 text-[13px]" onClick={() => setReport(o)}><BarChart3 size={14} /> Report</Button>
                  <Button className="py-2 text-[13px]" onClick={() => setEditing(o)}><Pencil size={14} /> Edit</Button>
                </div>}
              </div>
            );
          })}
        </div>
      )}

      {staff && list.length > 0 && (
        <details className="mb-6 rounded-3xl bg-surface p-5 ring-1 ring-line">
          <summary className="cursor-pointer font-display text-[17px] font-semibold">Who met the most people {only ? "here" : ""}</summary>
          <div className="mt-3"><Leaderboard contacts={list} /></div>
        </details>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs value={tab} onChange={setTab} items={[{ key: "call", label: "To call", count: count("call") }, { key: "touch", label: "In touch", count: count("touch") }, { key: "came", label: "Came to church", count: count("came") }]} />
        {only && <button type="button" onClick={() => setOnly("")} className="min-h-10 rounded-xl px-3 text-sm font-medium text-brand">Show everyone</button>}
        {!only && staff && <button type="button" onClick={() => setOnly("own")} className="min-h-10 rounded-xl px-3 text-sm text-ink-soft">Only people met personally</button>}
      </div>

      {shown.length === 0 ? (
        <Empty title={tab === "call" ? "Nobody waiting for a call" : tab === "touch" ? "Nobody here yet" : "Nobody yet"} body={tab === "came" ? "When someone you met comes to church, they show here by themselves." : "Tap “I met someone” to add a person you met or invited."} icon={<Megaphone size={26} />} />
      ) : (
        <ul className="space-y-2.5">
          {shown.map((c) => {
            const by = state.people.find((p) => p.id === c.byId);
            const who = state.people.find((p) => p.id === c.assigneeId);
            const known = knownAs(state, c.phone);
            const came = cameToChurch(state, c);
            const wa = `https://wa.me/${c.phone.replace(/\D/g, "").replace(/^0/, "234")}?text=${encodeURIComponent(`Hello ${c.name.split(" ")[0]}, it was lovely meeting you. This is ${me.firstName} from ${state.church.name}. We'd love to see you this Sunday!`)}`;
            return (
              <li key={c.id} className="card p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-j1 font-display text-sm font-semibold text-on-light">{c.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
                  <div className="min-w-[12rem] flex-1">
                    <p className="font-medium">{c.name}</p>
                    <p className="text-[13px] text-muted">{[c.area, c.outreachId ? state.outreaches.find((o) => o.id === c.outreachId)?.name : "Met personally", `by ${by ? fullName(by) : c.by?.name ?? "someone"}`, ago(c.at)].filter(Boolean).join(" · ")}</p>
                    {(c.openTo?.length || c.ticket) && <div className="mt-1.5 flex flex-wrap gap-1">
                      {c.openTo?.map((k) => <span key={k} className="rounded-full bg-brand-soft px-2 py-0.5 text-[12px] font-medium text-brand">{OPEN_TO.find((x) => x.key === k)?.label(state.events.find((e) => e.id === c.eventId)?.title)}</span>)}
                      {c.ticket && <span className="inline-flex items-center gap-1 rounded-full bg-good-soft px-2 py-0.5 text-[12px] font-medium text-good"><Ticket size={12} /> {c.ticket}</span>}
                    </div>}
                    {c.note && <p className="mt-2 whitespace-pre-line rounded-lg bg-page px-3 py-2 text-[13.5px] text-ink-soft">{c.note}</p>}
                    {c.contacts?.at(-1) && <p className="mt-2 text-[13px] text-ink-soft">Last: {c.contacts.at(-1)!.outcome}</p>}
                    {came ? <p className="mt-2"><Link href={`/people/${came.id}`} className="text-[13.5px] font-medium text-good">Came to church: open {came.firstName}&apos;s record</Link></p>
                      : known && <p className="mt-2 text-[13px] text-glow-ink">Already in Traqi as <Link href={`/people/${known.id}`} className="font-medium underline">{fullName(known)}</Link></p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a href={`tel:${c.phone}`} className="flex size-10 items-center justify-center rounded-xl bg-page ring-1 ring-line" aria-label={`Call ${c.name}`}><Phone size={16} /></a>
                    <a href={wa} target="_blank" rel="noreferrer" className="flex size-10 items-center justify-center rounded-xl bg-[#25D366]/12 text-[#128c4a] ring-1 ring-[#25D366]/30" aria-label={`WhatsApp ${c.name}`}><WhatsAppIcon size={16} /></a>
                    {c.status === "new" && !came && <Button className="py-2" onClick={async () => { put("outreachContacts", { ...c, status: "reached", contacts: [...(c.contacts ?? []), { at: new Date().toISOString(), byId: me.id, outcome: "Reached" }] }, `reached ${c.name}`); toast(`${c.name.split(" ")[0]} moved to In touch`); }}>Reached</Button>}
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-[13px]">
                  {who ? <span className="flex items-center gap-1.5 text-ink-soft"><Avatar person={who} size={20} />{who.id === me.id ? "You're following up" : `${who.firstName} is following up`}</span>
                    : c.followUp === "registrar" ? <span className="text-ink-soft">{by?.id === me.id ? "You registered them: remind them before the day" : `${by ? by.firstName : c.by?.name.split(" ")[0] ?? "The person who met them"} is following up personally`}</span>
                    : <Badge tone="glow">Waiting for someone</Badge>}
                  {(lead || access.isPastoral) && <button type="button" onClick={() => setAssigning(c)} className="ml-auto min-h-9 rounded-lg px-2.5 font-medium text-brand hover:bg-brand-soft">{who ? "Change" : "Assign"}</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* New outreach */}
      {(making || editing) && <OutreachForm o={editing ?? undefined} onClose={() => { setMaking(false); setEditing(null); }} onSave={(o) => {
        if (editing) { put("outreaches", { ...editing, ...o }, `changed ${o.name}`); setEditing(null); toast("Saved"); return; }
        const taken = state.outreaches.filter((x) => x.eventId && x.eventId === o.eventId).map((x) => x.code ?? "");
        const made: Outreach = { ...o, id: newId("or"), code: newCode(taken), slug: o.eventId ? undefined : `${slugify(o.name)}-${Math.random().toString(36).slice(2, 6)}`, createdById: me.id, at: new Date().toISOString() };
        put("outreaches", made, `planned ${o.name}`); setMaking(false); setSharing(made); toast(`${o.name} is ready. Share its link with the team.`);
      }} />}
      {report && <OutreachReport o={report} onClose={() => setReport(null)} />}

      {/* Link and QR for the team, and the flyer QR */}
      {sharing && <OutreachShare o={state.outreaches.find((x) => x.id === sharing.id) ?? sharing} onClose={() => setSharing(null)}
        onPause={(o) => put("outreaches", { ...o, paused: !o.paused || undefined }, o.paused ? `opened the link for ${o.name}` : `paused the link for ${o.name}`)} />}

      {/* Assign to someone on the follow-up team */}
      <Sheet open={!!assigning} onClose={() => setAssigning(null)} title={`Who will follow up ${assigning?.name.split(" ")[0] ?? ""}?`}>
        <ul className="divide-y divide-line">
          {contactPool(state, assigning?.outreachId ? state.outreaches.find((o) => o.id === assigning.outreachId)?.extraFollowers : assigning?.challengeId ? state.challenges.find((c) => c.id === assigning.challengeId)?.extraFollowers : undefined).map((id) => state.people.find((p) => p.id === id)).filter(Boolean).map((p) => (
            <li key={p!.id}><button type="button" onClick={() => { put("outreachContacts", { ...assigning!, assigneeId: p!.id }, `asked ${p!.firstName} to follow up ${assigning!.name}`); setAssigning(null); toast(`${p!.firstName} will follow up`); }} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-page">
              <Avatar person={p} size={34} /><span className="flex-1 font-medium">{fullName(p)}</span><span className="text-[12.5px] text-muted">{state.outreachContacts.filter((c) => c.assigneeId === p!.id && c.status === "new").length} to call</span>
            </button></li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}

type OutreachDraft = Pick<Outreach, "name" | "date" | "area" | "extraFollowers" | "eventId" | "areas" | "prayerGroupId">;
function OutreachForm({ o, onClose, onSave }: { o?: Outreach; onClose: () => void; onSave: (o: OutreachDraft) => void }) {
  const { state } = useStore();
  const [f, setF] = useState({ name: o?.name ?? "", date: o?.date ?? todayLagos(), eventId: o?.eventId ?? "", areas: (o?.areas ?? (o?.area ? [o.area] : [])).join(", "), prayerGroupId: o?.prayerGroupId ?? "" });
  const [extra, setExtra] = useState<ExtraFollowers>(o?.extraFollowers ?? {});
  const [err, setErr] = useState("");
  const events = state.events.filter((e) => Date.parse(e.end) > Date.now() - 864e5).sort((a, b) => a.start.localeCompare(b.start));
  const depts = state.groups.filter((g) => g.kind === "department");
  const save = () => {
    if (f.name.trim().length < 3) return setErr("Give it a name.");
    const areas = f.areas.split(",").map((x) => x.trim()).filter(Boolean);
    onSave({ name: f.name.trim(), date: f.date, eventId: f.eventId || undefined, areas: areas.length ? areas : undefined, area: areas[0], prayerGroupId: f.prayerGroupId || undefined, extraFollowers: extra });
  };
  return (
    <Sheet open onClose={onClose} title={o ? "Edit outreach" : "New outreach"} footer={<div className="space-y-2">{err && <p className="text-sm text-alert" role="alert">{err}</p>}<Button variant="primary" className="w-full py-3" onClick={save}>{o ? "Save" : "Create"}</Button></div>}>
      <div className="space-y-4">
        <Field label="Name"><input autoFocus className={inputCls} value={f.name} onChange={(e) => { setF({ ...f, name: e.target.value }); setErr(""); }} placeholder="Charisma outreach, Ikeja" /></Field>
        <Field label="Date"><input type="date" className={inputCls} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="For an event (optional)" hint="People who want to come are registered straight away and get their ticket.">
          <select className={inputCls} value={f.eventId} onChange={(e) => setF({ ...f, eventId: e.target.value })} disabled={!!o?.eventId}>
            <option value="">No event: an evangelism outing</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.title}{e.status !== "published" ? " (not published yet)" : ""}</option>)}
          </select>
        </Field>
        <Field label="Areas (optional)" hint="Leave empty when the team covers many places. Workers type each person's area as they go, and it stays set until they change it."><input className={inputCls} value={f.areas} onChange={(e) => setF({ ...f, areas: e.target.value })} placeholder="Ikeja, Ogba, Agege" /></Field>
        <ExtraFollowersPicker value={extra} onChange={setExtra} />
        <Field label="Prayer requests go to">
          <select className={inputCls} value={f.prayerGroupId} onChange={(e) => setF({ ...f, prayerGroupId: e.target.value })}>
            <option value="">The prayer department (or Follow-up if there isn't one)</option>
            {depts.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
        {!o && <p className="rounded-xl bg-page px-3.5 py-3 text-[13.5px] text-ink-soft">You&apos;ll get a link, a four-digit code and a QR code for the team, plus a QR for flyers. Anyone can use the link, even people not on Traqi.</p>}
      </div>
    </Sheet>
  );
}
