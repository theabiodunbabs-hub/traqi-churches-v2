"use client";

import { useMemo, useState } from "react";
import { Check, MapPin, Pencil, Plus, Trash2, UserPlus, Users, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { CONNECT_NAMES, JOIN_REASONS, NICHE_FIELDS, connectName, demoSuggestions, leadsCircle, managesCircle, myConnect, myNiches, nicheName, nicheOn, recommendConnect, runsConnect, runsNiches } from "@/lib/directory";
import { fullName } from "@/lib/format";
import type { ChatLink, Circle, CircleMember } from "@/lib/types";
import { allLinks, firstWhatsapp } from "@/lib/chat-links";
import { ChatLinkButtons, ChatLinksEditor, readyLinks } from "./chat-links";
import { DirectoryList, useDirectory } from "./directory-list";
import { PickPerson } from "./equipment";
import { Badge, Button, Field, Sheet, cx, inputCls, toast } from "./ui";

const now = () => new Date().toISOString();
const memberId = (circleId: string, personId: string) => `${circleId}|${personId}`;

/** The circle's people, with its lead first. */
function useCircle(c: Circle | undefined) {
  const { state } = useStore();
  return useMemo(() => {
    if (!c) return { members: [] as CircleMember[], pending: [] as CircleMember[], leads: [] as string[], links: [] as ChatLink[] };
    const all = state.circleMembers.filter((m) => m.circleId === c.id);
    return { members: all.filter((m) => m.status === "active"), pending: all.filter((m) => m.status === "pending"), leads: all.filter((m) => m.status === "active" && m.role === "lead").map((m) => m.personId),
      // Only the group's people (and those who run it) receive these from the database
      links: (() => { const l = state.circleLinks.find((y) => y.circleId === c.id); return allLinks(l?.links, l?.whatsapp); })() };
  }, [c, state.circleMembers, state.circleLinks]);
}

// =====================================================================================================
// Connect
// =====================================================================================================
export function ConnectTab() {
  const { state, access, me } = useStore();
  const [joining, setJoining] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [naming, setNaming] = useState(false);
  if (!access || !me) return null;
  const word = connectName(state.church.profile);
  const groups = state.circles.filter((c) => c.kind === "connect").sort((a, b) => a.name.localeCompare(b.name));
  const mine = myConnect(state, me.id);
  const asked = state.circleMembers.find((m) => m.personId === me.id && m.status === "pending" && groups.some((g) => g.id === m.circleId));
  const runs = runsConnect(access);
  const leads = groups.filter((g) => leadsCircle(state, me.id, g.id));
  const shown = groups.find((g) => g.id === open);
  return (
    <div className="space-y-5">
      {mine ? <CircleCard c={mine} onOpen={() => setOpen(mine.id)} /> : (
        <div className="rounded-[24px] bg-brand-soft/60 p-5 ring-1 ring-brand/20">
          <p className="font-display text-[19px] font-semibold">{asked ? `Waiting for ${state.circles.find((c) => c.id === asked.circleId)?.name}` : `Join a ${word} group`}</p>
          <p className="mt-1 text-[14px] text-ink-soft">{asked ? "Its lead will confirm you soon." : `A small group near you, to pray, grow and do life together.${me.location ? "" : " Tell us your area and we'll suggest one."}`}</p>
          {!asked && <Button variant="primary" className="mt-3" onClick={() => setJoining(true)}><UserPlus size={15} /> Join {word}</Button>}
        </div>
      )}
      {mine && <Members c={mine} scope="connect" />}
      {leads.filter((g) => g.id !== mine?.id).map((g) => <CircleCard key={g.id} c={g} onOpen={() => setOpen(g.id)} />)}
      {(runs || leads.length > 0) && <Requests kind="connect" />}
      {runs && <Suggestions />}
      {(runs || groups.length > 0) && (
        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[17px] font-semibold">All {word} groups</h2>
            {runs && <span className="flex gap-2"><Button onClick={() => setNaming(true)}><Pencil size={14} /> What we call them</Button><Button variant="primary" onClick={() => setMaking(true)}><Plus size={15} /> New {word} group</Button></span>}
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2">{groups.map((g) => (
            <li key={g.id}><button type="button" onClick={() => setOpen(g.id)} className="card card-hover w-full p-4 text-left">
              <b className="block">{g.name}</b>
              <span className="mt-0.5 flex items-center gap-1 text-[13px] text-muted"><MapPin size={13} /> {(g.areas ?? []).join(", ") || "No areas yet"}</span>
              {g.meeting && <span className="block text-[13px] text-ink-soft">{g.meeting}</span>}
            </button></li>
          ))}</ul>
          {!groups.length && <p className="rounded-2xl bg-page px-4 py-6 text-center text-[14px] text-muted">No {word} groups yet. Add the first one with the areas it covers.</p>}
        </section>
      )}
      {joining && <JoinConnect onClose={() => setJoining(false)} />}
      {shown && <CircleSheet c={shown} onClose={() => setOpen(null)} />}
      {making && <CircleForm kind="connect" onClose={() => setMaking(false)} />}
      {naming && <ConnectName onClose={() => setNaming(false)} />}
    </div>
  );
}

function CircleCard({ c, onOpen }: { c: Circle; onOpen: () => void }) {
  const { state } = useStore();
  const x = useCircle(c);
  const lead = state.people.find((p) => p.id === x.leads[0]);
  return (
    <div className="hero relative overflow-hidden rounded-[28px] p-5 text-white md:p-6">
      <p className="text-[12.5px] font-semibold uppercase tracking-wider text-white/75">{c.kind === "connect" ? `Your ${connectName(state.church.profile)} group` : nicheName(state.church.profile)}</p>
      <h2 className="mt-1 font-display text-[26px] font-semibold leading-tight">{c.name}</h2>
      {c.description && <p className="mt-1 text-white/85">{c.description}</p>}
      <div className="mt-3 flex flex-wrap gap-2 text-[13.5px]">
        {lead && <span className="rounded-full bg-white/15 px-3 py-1">Led by {fullName(lead)}</span>}
        <span className="rounded-full bg-white/15 px-3 py-1">{x.members.length} {x.members.length === 1 ? "person" : "people"}</span>
        {c.meeting && <span className="rounded-full bg-white/15 px-3 py-1">{c.meeting}</span>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <ChatLinkButtons links={x.links} />
        <Button variant="light" onClick={onOpen}>Open</Button>
      </div>
      {x.links.length > 0 && <p className="mt-2 text-[13px] text-white/75">Tap a group link to join the group chat.</p>}
    </div>
  );
}

function Members({ c, scope }: { c: Circle; scope: "connect" | "niche" }) {
  const r = useDirectory(scope, undefined, scope === "niche" ? c.id : undefined);
  return <section><h2 className="mb-2 font-display text-[17px] font-semibold">People in {c.name}</h2><DirectoryList {...r} /></section>;
}

/** Join: the area first if we don't have it, the recommended group first, and why when choosing another. */
function JoinConnect({ onClose }: { onClose: () => void }) {
  const { state, me, put, updatePerson } = useStore();
  const [area, setArea] = useState(me?.location ?? "");
  const [pick, setPick] = useState("");
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  if (!me) return null;
  const groups = state.circles.filter((c) => c.kind === "connect");
  const rec = recommendConnect(groups, area);
  const ordered = [...(rec ? [rec] : []), ...groups.filter((g) => g.id !== rec?.id).sort((a, b) => a.name.localeCompare(b.name))];
  const needsWhy = !!pick && !!rec && pick !== rec.id;
  const word = connectName(state.church.profile);
  const send = () => {
    const why = reason === "Other" ? other.trim() : reason;
    if (needsWhy && !why) return toast("Tell the lead why you chose this group");
    if (area.trim() && area.trim() !== (me.location ?? "")) updatePerson(me.id, { location: area.trim() }, "self");
    const g = groups.find((x) => x.id === pick)!;
    put("circleMembers", { id: memberId(g.id, me.id), circleId: g.id, personId: me.id, role: "member", status: "pending", at: now(), ...(needsWhy ? { reason: why, recommendedId: rec!.id } : {}) }, `asked to join ${g.name}`);
    toast(`Sent to the ${g.name} lead`); onClose();
  };
  return (
    <Sheet open onClose={onClose} title={`Join a ${word} group`} footer={<Button variant="primary" className="w-full py-3" disabled={!pick} onClick={send}>Ask to join</Button>}>
      <div className="space-y-4">
        <Field label="Your area" hint="Only what you type. Traqi never tracks your location."><input className={inputCls} value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Obantoko" /></Field>
        <div role="radiogroup" aria-label={`${word} groups`} className="space-y-2">{ordered.map((g) => (
          <button type="button" role="radio" aria-checked={pick === g.id} key={g.id} onClick={() => setPick(g.id)} className={cx("w-full rounded-2xl p-3.5 text-left ring-1", pick === g.id ? "bg-brand-soft ring-2 ring-brand" : "bg-surface ring-line")}>
            <span className="flex items-center gap-2"><b>{g.name}</b>{g.id === rec?.id && <Badge tone="good">Recommended for you</Badge>}</span>
            {g.description && <span className="mt-0.5 block text-[13.5px] text-ink-soft">{g.description}</span>}
            <span className="block text-[13px] text-muted">{(g.areas ?? []).join(", ")}{g.meeting ? ` · ${g.meeting}` : ""}</span>
          </button>
        ))}</div>
        {groups.length > 0 && <p className="text-[13px] text-muted">Once the lead accepts you, the group&apos;s chat link (WhatsApp, Telegram or other) shows here so you can join it.</p>}
        {!groups.length && <p className="text-[14px] text-muted">There are no {word} groups yet. The admin has been told.</p>}
        {needsWhy && (
          <div>
            <p className="mb-2 text-[14px] font-medium">Why this one rather than {rec!.name}?</p>
            <div className="flex flex-wrap gap-1.5">{JOIN_REASONS.map((r) => <button type="button" key={r} onClick={() => setReason(r)} className={cx("min-h-10 rounded-full px-3.5 text-[13.5px] ring-1", reason === r ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{r}</button>)}</div>
            {reason === "Other" && <input className={cx(inputCls, "mt-2")} value={other} onChange={(e) => setOther(e.target.value)} placeholder="Tell the lead in a few words" />}
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** Join requests for the groups this person runs, with the reason. */
function Requests({ kind }: { kind: Circle["kind"] }) {
  const { state, access, me, put, drop } = useStore();
  if (!access || !me) return null;
  const mineToDecide = state.circleMembers.filter((m) => m.status === "pending" && state.circles.some((c) => c.id === m.circleId && c.kind === kind && managesCircle(state, access, c)) && m.personId !== me.id);
  if (!mineToDecide.length) return null;
  const decide = (m: CircleMember, yes: boolean) => {
    const c = state.circles.find((x) => x.id === m.circleId)!;
    const p = state.people.find((x) => x.id === m.personId);
    if (yes) {
      // One group at a time: their old group goes when this one says yes
      state.circleMembers.filter((x) => x.personId === m.personId && x.id !== m.id && state.circles.find((k) => k.id === x.circleId)?.kind === "connect").forEach((x) => drop("circleMembers", x.id));
      put("circleMembers", { ...m, status: "active", decidedById: me.id }, `added ${p ? fullName(p) : "someone"} to ${c.name}`);
    } else drop("circleMembers", m.id, `declined ${p ? fullName(p) : "someone"}'s request to join ${c.name}`);
  };
  return (
    <section className="rounded-2xl bg-glow-soft p-4">
      <p className="mb-2 font-semibold text-glow-ink">Asking to join</p>
      <ul className="space-y-2">{mineToDecide.map((m) => {
        const p = state.people.find((x) => x.id === m.personId); const c = state.circles.find((x) => x.id === m.circleId);
        return (
          <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-surface p-3">
            <span className="min-w-0 flex-1"><b className="block">{p ? fullName(p) : "A member"}</b><span className="text-[13px] text-ink-soft">{c?.name}{p?.location ? ` · lives in ${p.location}` : ""}{m.reason ? ` · “${m.reason}”` : ""}</span></span>
            <Button variant="primary" onClick={() => decide(m, true)}><Check size={14} /> Accept</Button><Button onClick={() => decide(m, false)}><X size={14} /> Decline</Button>
          </li>
        );
      })}</ul>
    </section>
  );
}

/** People with an area and no group: everyone for whoever runs Connect. */
function Suggestions() {
  const { state, access } = useStore();
  if (!access) return null;
  const list = state.connectSuggestions ?? demoSuggestions(state, access.personId, runsConnect(access));
  if (!list.length) return null;
  const groups = state.circles.filter((c) => c.kind === "connect");
  return (
    <details className="rounded-2xl bg-surface p-4 ring-1 ring-line">
      <summary className="cursor-pointer font-semibold">{list.length} {list.length === 1 ? "person has" : "people have"} no {connectName(state.church.profile)} group yet</summary>
      <ul className="mt-3 divide-y divide-line">{list.slice(0, 60).map((x) => { const r = recommendConnect(groups, x.area); return (
        <li key={x.personId} className="flex flex-wrap justify-between gap-2 py-2 text-[14px]"><span><b className="font-medium">{x.name}</b> <span className="text-muted">· {x.area}</span></span><span className="text-ink-soft">{r ? `Suggest ${r.name}` : "No group near them yet"}</span></li>
      ); })}</ul>
    </details>
  );
}

function ConnectName({ onClose }: { onClose: () => void }) {
  const { state, setCircleSettings } = useStore();
  const cur = connectName(state.church.profile);
  const [pick, setPick] = useState(CONNECT_NAMES.includes(cur) ? cur : "Other");
  const [own, setOwn] = useState(CONNECT_NAMES.includes(cur) ? "" : cur);
  const name = pick === "Other" ? own.trim() : pick;
  return (
    <Sheet open onClose={onClose} title="What does your church call these groups?" footer={<Button variant="primary" className="w-full py-3" disabled={name.length < 2} onClick={() => { void setCircleSettings("connect", { name }).then(() => { toast(`Now called ${name}`); onClose(); }).catch((e) => toast(e instanceof Error ? e.message : "That didn't work.")); }}>Save</Button>}>
      <div className="flex flex-wrap gap-1.5">{[...CONNECT_NAMES, "Other"].map((n) => <button type="button" key={n} onClick={() => setPick(n)} className={cx("min-h-10 rounded-full px-3.5 text-[14px] ring-1", pick === n ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{n}</button>)}</div>
      {pick === "Other" && <input autoFocus className={cx(inputCls, "mt-3")} value={own} onChange={(e) => setOwn(e.target.value)} placeholder="e.g. Koinonia" />}
      <p className="mt-3 text-[13px] text-muted">Used everywhere: the menu, the tab, Home and its leads (e.g. Cell Lead).</p>
    </Sheet>
  );
}

// =====================================================================================================
// Professional Niche
// =====================================================================================================
export function NicheTab() {
  const { state, access, me, setCircleSettings } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [settings, setSettings] = useState(false);
  if (!access || !me) return null;
  const word = nicheName(state.church.profile);
  const runs = runsNiches(state, access);
  if (!nicheOn(state.church.profile)) return (
    <div className="rounded-[24px] bg-page p-6 text-center ring-1 ring-line">
      <p className="font-display text-[19px] font-semibold">{word}</p>
      <p className="mt-1 text-[14px] text-ink-soft">Groups by field of work (Healthcare, Technology, Banking and more), where you meet others in your field, with each person&apos;s role.</p>
      {!(access.isPastoral || access.isAdmin) && <p className="mt-2 text-[14px] text-muted">Your church hasn&apos;t set this up yet.</p>}
      {(access.isPastoral || access.isAdmin) && <Button variant="primary" className="mt-3" onClick={() => void setCircleSettings("niche", { on: true }).then(() => toast(`${word} is on`)).catch((e) => toast(e instanceof Error ? e.message : "That didn't work."))}>Switch it on</Button>}
    </div>
  );
  const all = state.circles.filter((c) => c.kind === "niche").sort((a, b) => a.name.localeCompare(b.name));
  const mine = myNiches(state, me.id);
  const shown = all.find((c) => c.id === open);
  return (
    <div className="space-y-5">
      {mine.length > 0 && <section><h2 className="mb-2 font-display text-[17px] font-semibold">Your {word}</h2><div className="flex flex-wrap gap-2">{mine.map((n) => <button type="button" key={n.circle.id} onClick={() => setOpen(n.circle.id)} className="rounded-2xl bg-brand-soft px-4 py-2.5 text-left text-[14px] ring-1 ring-brand/20"><b className="block">{n.circle.name}</b><span className="text-ink-soft">{n.role ?? "Member"}</span></button>)}</div></section>}
      <Requests kind="niche" />
      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-[17px] font-semibold">All fields</h2>
          {runs && <span className="flex gap-2"><Button onClick={() => setSettings(true)}><Pencil size={14} /> Settings</Button><Button variant="primary" onClick={() => setMaking(true)}><Plus size={15} /> Add a field</Button></span>}
        </div>
        <ul className="grid gap-2.5 sm:grid-cols-2">{all.map((c) => {
          const n = state.circleMembers.filter((m) => m.circleId === c.id && m.status === "active").length;
          const joined = mine.some((x) => x.circle.id === c.id);
          return <li key={c.id}><button type="button" onClick={() => setOpen(c.id)} className={cx("card card-hover w-full p-4 text-left", joined && "ring-2 ring-brand/30")}><b className="block">{c.name}</b><span className="text-[13px] text-muted">{n} {n === 1 ? "person" : "people"}{(c.roles ?? []).length ? ` · ${(c.roles ?? []).slice(0, 3).join(", ")}` : ""}</span></button></li>;
        })}</ul>
        {!all.length && <p className="rounded-2xl bg-page px-4 py-6 text-center text-[14px] text-muted">No fields yet.{runs ? " Add one, or start from the ready-made list." : ""}</p>}
      </section>
      {shown && <CircleSheet c={shown} onClose={() => setOpen(null)} />}
      {making && <CircleForm kind="niche" onClose={() => setMaking(false)} />}
      {settings && <NicheSettings onClose={() => setSettings(false)} />}
    </div>
  );
}

function NicheSettings({ onClose }: { onClose: () => void }) {
  const { state, access, setCircleSettings } = useStore();
  const [name, setName] = useState(nicheName(state.church.profile));
  const [leads, setLeads] = useState<string[]>(state.church.profile?.niche?.leadIds ?? []);
  const [adding, setAdding] = useState(false);
  if (!access) return null;
  const choosesLeads = access.isPastoral || access.isAdmin;
  const save = () => void setCircleSettings("niche", { name: name.trim() || "Professional Niche", ...(choosesLeads ? { leadIds: leads } : {}) }).then(() => { toast("Saved"); onClose(); }).catch((e) => toast(e instanceof Error ? e.message : "That didn't work."));
  return (
    <Sheet open onClose={onClose} title="Professional Niche settings" footer={<Button variant="primary" className="w-full py-3" onClick={save}>Save</Button>}>
      <div className="space-y-4">
        <Field label="What your church calls it"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Professional Niche" /></Field>
        {choosesLeads && (
          <div>
            <p className="mb-2 text-[14px] font-medium">Niche Leads <span className="font-normal text-muted">(set up fields and run them)</span></p>
            <ul className="mb-2 space-y-1">{leads.map((id) => { const p = state.people.find((x) => x.id === id); return <li key={id} className="flex items-center justify-between rounded-xl bg-page px-3 py-2 text-[14px]">{p ? fullName(p) : "Someone"}<button type="button" onClick={() => setLeads(leads.filter((x) => x !== id))} aria-label="Remove" className="text-muted hover:text-alert"><X size={15} /></button></li>; })}</ul>
            <Button onClick={() => setAdding(true)}><Plus size={14} /> Add a Niche Lead</Button>
          </div>
        )}
        {(access.isPastoral || access.isAdmin) && <Button variant="ghost" className="text-alert" onClick={() => void setCircleSettings("niche", { on: false }).then(() => { toast("Switched off"); onClose(); })}>Switch {name} off</Button>}
      </div>
      {adding && <PickPerson title="Who will lead the niches?" exclude={leads} onClose={() => setAdding(false)} onPick={(p) => { setLeads([...leads, p.id]); setAdding(false); }} />}
    </Sheet>
  );
}

// =====================================================================================================
// One group: details, people, joining and leaving, and (for its leaders) editing
// =====================================================================================================
function CircleSheet({ c, onClose }: { c: Circle; onClose: () => void }) {
  const { state, access, me, put, drop } = useStore();
  const x = useCircle(c);
  const [editing, setEditing] = useState(false);
  const [role, setRole] = useState("");
  const [lead, setLead] = useState(false);
  if (!access || !me) return null;
  const mine = state.circleMembers.find((m) => m.circleId === c.id && m.personId === me.id);
  const manages = managesCircle(state, access, c);
  const word = c.kind === "connect" ? connectName(state.church.profile) : nicheName(state.church.profile);
  const joinNiche = () => { if (!role.trim()) return toast("Choose or type your role"); put("circleMembers", { id: memberId(c.id, me.id), circleId: c.id, personId: me.id, role: "member", status: "active", nicheRole: role.trim(), at: now() }, `joined ${c.name}`); toast(`You're in ${c.name}. Add your skills on the People tab.`); };
  return (
    <Sheet open onClose={onClose} wide title={c.name}>
      <p className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-brand">{word}</p>
      {c.description && <p className="mb-3 text-[14.5px] text-ink-soft">{c.description}</p>}
      <div className="mb-4 flex flex-wrap gap-2 text-[13.5px]">
        {c.meeting && <span className="rounded-full bg-page px-3 py-1 ring-1 ring-line">{c.meeting}</span>}
        {(c.areas ?? []).length > 0 && <span className="rounded-full bg-page px-3 py-1 ring-1 ring-line">Areas: {(c.areas ?? []).join(", ")}</span>}
      </div>
      {x.links.length > 0 && <div className="mb-4"><p className="mb-1.5 text-[13.5px] font-medium">Join the group chat</p><ChatLinkButtons links={x.links} /></div>}
      <div className="mb-4 flex flex-wrap gap-2">
        {manages && <Button onClick={() => setEditing(true)}><Pencil size={14} /> Edit details</Button>}
        {manages && <Button onClick={() => setLead(true)}><Users size={14} /> Choose its lead</Button>}
        {mine && <Button variant="ghost" onClick={() => { drop("circleMembers", mine.id, `left ${c.name}`); toast(`You left ${c.name}`); }}>Leave {c.name}</Button>}
      </div>
      {c.kind === "niche" && !mine && (
        <div className="mb-4 rounded-2xl bg-brand-soft/60 p-4">
          <p className="mb-2 font-semibold">Join {c.name}</p>
          <div className="flex flex-wrap gap-1.5">{(c.roles ?? []).map((r) => <button type="button" key={r} onClick={() => setRole(r)} className={cx("min-h-9 rounded-full px-3 text-[13px] ring-1", role === r ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{r}</button>)}</div>
          <div className="mt-2 flex gap-2"><input className={inputCls} value={role} onChange={(e) => setRole(e.target.value)} placeholder="Your role, e.g. Nurse" /><Button variant="primary" onClick={joinNiche}>Join</Button></div>
        </div>
      )}
      {c.kind === "niche" && mine && (
        <div className="mb-4 flex gap-2"><input className={inputCls} defaultValue={mine.nicheRole ?? ""} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (mine.nicheRole ?? "")) put("circleMembers", { ...mine, nicheRole: v || undefined }, ""); }} placeholder="Your role in it" aria-label="Your role" /></div>
      )}
      {(mine?.status === "active" || manages || c.kind === "niche") && <CircleMembers c={c} />}
      {editing && <CircleForm kind={c.kind} c={c} onClose={() => setEditing(false)} />}
      {lead && <PickPerson title={`Who leads ${c.name}?`} onClose={() => setLead(false)} onPick={(p) => {
        const cur = state.circleMembers.find((m) => m.circleId === c.id && m.personId === p.id);
        put("circleMembers", { ...(cur ?? { id: memberId(c.id, p.id), circleId: c.id, personId: p.id, at: now() }), role: "lead", status: "active", decidedById: me.id } as CircleMember, `made ${p.name} lead of ${c.name}`);
        setLead(false); toast(`${p.name} now leads ${c.name}`);
      }} />}
    </Sheet>
  );
}
function CircleMembers({ c }: { c: Circle }) {
  const r = useDirectory(c.kind === "niche" ? "niche" : "connect", undefined, c.kind === "niche" ? c.id : undefined);
  const { state, me } = useStore();
  // Someone who runs Connect but isn't in this group sees its people from the church's records
  const inIt = c.kind === "niche" || state.circleMembers.some((m) => m.circleId === c.id && m.personId === me?.id && m.status === "active");
  const all = useDirectory(inIt ? null : "church");
  if (!inIt) {
    const ids = new Set(state.circleMembers.filter((m) => m.circleId === c.id && m.status === "active").map((m) => m.personId));
    return <DirectoryList list={all.list.filter((e) => ids.has(e.id))} loading={all.loading} error={all.error} />;
  }
  return <DirectoryList {...r} />;
}

function CircleForm({ kind, c, onClose }: { kind: Circle["kind"]; c?: Circle; onClose: () => void }) {
  const { state, me, put, drop, newId } = useStore();
  const link = c ? state.circleLinks.find((l) => l.circleId === c.id) : undefined;
  const [f, setF] = useState({ name: c?.name ?? "", description: c?.description ?? "", meeting: c?.meeting ?? "", list: (kind === "connect" ? c?.areas : c?.roles)?.join(", ") ?? "" });
  const [links, setLinks] = useState<ChatLink[]>(() => allLinks(link?.links, link?.whatsapp));
  const taken = new Set(state.circles.filter((x) => x.kind === "niche").map((x) => x.name.toLowerCase()));
  if (!me) return null;
  const save = () => {
    if (f.name.trim().length < 2) return toast("Give it a name");
    const ready = readyLinks(links);
    if (ready.error) return toast(ready.error);
    const list = f.list.split(",").map((s) => s.trim()).filter(Boolean);
    const x: Circle = { ...(c ?? { id: newId(kind === "connect" ? "cn" : "nc"), kind, createdById: me.id, at: now() }), name: f.name.trim(), description: f.description.trim() || undefined, meeting: f.meeting.trim() || undefined,
      ...(kind === "connect" ? { areas: list } : { roles: list }) } as Circle;
    put("circles", x, `${c ? "updated" : "added"} ${x.name}`);
    if (ready.links.length) put("circleLinks", { id: x.id, circleId: x.id, links: ready.links, whatsapp: firstWhatsapp(ready.links) }, "");
    else if (link) drop("circleLinks", link.id, "");
    toast(c ? "Saved" : `${x.name} added`); onClose();
  };
  return (
    <Sheet open onClose={onClose} title={c ? `Edit ${c.name}` : kind === "connect" ? `New ${connectName(state.church.profile)} group` : "Add a field"} footer={<div className="flex gap-2">{c && <Button variant="ghost" className="text-alert" onClick={() => { drop("circles", c.id, `removed ${c.name}`); onClose(); }}><Trash2 size={14} /> Remove</Button>}<Button variant="primary" className="flex-1 py-3" onClick={save}>Save</Button></div>}>
      <div className="space-y-4">
        {kind === "niche" && !c && <div><p className="mb-2 text-[14px] font-medium">Start from a ready-made field</p><div className="flex flex-wrap gap-1.5">{NICHE_FIELDS.filter((n) => !taken.has(n.name.toLowerCase())).map((n) => <button type="button" key={n.name} onClick={() => setF({ ...f, name: n.name, list: n.roles.join(", ") })} className={cx("min-h-9 rounded-full px-3 text-[13px] ring-1", f.name === n.name ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{n.name}</button>)}</div></div>}
        <Field label="Name"><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={kind === "connect" ? "Obantoko Connect" : "Healthcare"} /></Field>
        <Field label="About" hint="A short line on who it's for and what you do together."><textarea className={cx(inputCls, "min-h-16")} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder={kind === "connect" ? "Friends from Obantoko and Asero" : "Doctors, nurses and everyone in health"} /></Field>
        <Field label="When it meets (optional)"><input className={inputCls} value={f.meeting} onChange={(e) => setF({ ...f, meeting: e.target.value })} placeholder="Wednesdays, 6:30 PM" /></Field>
        <Field label={kind === "connect" ? "Areas it covers (commas between them)" : "Roles in it (commas between them)"} hint={kind === "connect" ? "Used to recommend it to people who live there." : undefined}><input className={inputCls} value={f.list} onChange={(e) => setF({ ...f, list: e.target.value })} placeholder={kind === "connect" ? "Obantoko, Asero" : "Doctor, Nurse, Pharmacist"} /></Field>
        <div><p className="mb-1 text-sm font-medium">Group links (optional)</p><p className="mb-2 text-[12.5px] text-muted">WhatsApp, Telegram or another platform. Only people who have joined see them.</p>
          <ChatLinksEditor value={links} onChange={setLinks} /></div>
      </div>
    </Sheet>
  );
}

/** Home: my Connect group (or an invitation to join one) and my niches. */
export function CircleCards({ className }: { className?: string }) {
  const { state, me } = useStore();
  if (!me) return null;
  const mine = myConnect(state, me.id);
  const niches = myNiches(state, me.id);
  const groups = state.circles.filter((c) => c.kind === "connect");
  if (!mine && !groups.length && !niches.length) return null;
  const word = connectName(state.church.profile);
  const asked = state.circleMembers.some((m) => m.personId === me.id && m.status === "pending" && groups.some((g) => g.id === m.circleId));
  const rec = recommendConnect(groups, me.location);
  return (
    <div className={cx("space-y-3", className)}>
      {mine ? <CircleCard c={mine} onOpen={() => { location.href = "/people?tab=connect"; }} />
        : groups.length > 0 && !asked && (
          <a href="/people?tab=connect" className="card card-hover flex items-center gap-4 p-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Users size={20} /></span>
            <span className="min-w-0 flex-1"><b className="block">{rec ? `Based on your address, join ${rec.name}` : `Join a ${word} group`}</b><span className="text-[13.5px] text-ink-soft">A small group near you, to pray, grow and do life together.</span></span>
          </a>
        )}
      {niches.length > 0 && <a href="/people?tab=niche" className="card card-hover block p-4"><span className="text-[12px] font-semibold uppercase tracking-wider text-brand">{nicheName(state.church.profile)}</span><span className="mt-1 block text-[14.5px]">{niches.map((n) => `${n.role ?? "Member"}, ${n.circle.name}`).join(" · ")}</span></a>}
    </div>
  );
}
