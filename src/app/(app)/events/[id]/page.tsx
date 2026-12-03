"use client";

import { ageGroups } from "@/lib/family";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BellRing, Check, CheckCircle2, Copy, CopyPlus, Download, Eye, Handshake, Image as ImageIcon, MessageSquareText, MonitorUp, ScanLine, Send, Sparkle, Trophy, UserPlus, Users, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { CommitteePanel } from "@/components/committee";
import { EventBriefing } from "@/components/event-briefing";
import { EventDoor, TeamsPanel } from "@/components/event-door";
import { checksIn, committeeRights, managesEvent, managesTeams, onDuty } from "@/lib/event-mgmt";
import { Badge, Button, CountUp, Empty, Panel, ProgressRing, Sheet, Tabs, cx, inputCls, toast } from "@/components/ui";
import { COVERS } from "@/components/brand";
import { QR } from "@/components/public";
import { WhatsAppIcon } from "@/components/care";
import { EventLanding, whenLine, type MemberReg, type RegInput, type RegResult } from "@/components/event-landing";
import { registerEvent, registerEventMember } from "@/lib/live";
import { officialLink } from "@/lib/invite-link";
import { DIRECT_LABEL, directKind, faceKey, faceOn, inviteFace, inviterLine, type DirectKind } from "@/lib/invites";
import { CorrectInviter } from "@/components/invite-bits";
import { InviteChallenges } from "@/components/invite-challenges";
import { LOOKS, lookOf } from "@/lib/event-page";
import { EventEditor } from "@/components/event-editor";
import { VenueCheckinCard } from "@/components/venue-codes";
import { DownloadButton } from "@/components/download";
import { useDemoRegister } from "@/components/event-page";
import { STATE_BADGE, canCreateEvents, eventCounts, eventState } from "@/lib/domain";
import { registrationsSheet } from "@/lib/exports";
import { TestimonyLinkCard } from "@/components/testimony-link";
import { makesLinkFor } from "@/lib/testimonies";
import { daysOf, duplicateEvent, happeningNow, themeOf } from "@/lib/events";
import { shareImage } from "@/lib/share-image";
import { saveBlob } from "@/lib/download";
import { copyText, savePicture } from "@/lib/share";
import { dayName, digits, todayLagos, waLink } from "@/lib/format";
import type { ChurchEvent, EventLook, Registration } from "@/lib/types";

type Tab = "overview" | "people" | "door" | "teams" | "share" | "feedback" | "committee" | "briefing" | "challenge" | "edit" | "page";
const TABS: Tab[] = ["overview", "people", "door", "teams", "share", "feedback", "committee", "briefing", "challenge", "edit", "page"];

export default function EventPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { state, access, me, mode, put, drop, newId, updatePerson, refreshRegistrations, shareFace } = useStore();
  const demoRegister = useDemoRegister();
  // Live: the database registers, numbers the ticket and works out who invited them; then it's shown here
  const registerHere = async (ev: ChurchEvent, r: RegInput): Promise<RegResult> => {
    if (mode !== "live") return demoRegister(ev, r);
    const x = (await registerEvent(state.church.slug, ev.slug, r as unknown as Record<string, unknown>)) as RegResult;
    await refreshRegistrations(ev.id).catch(() => {});
    return x;
  };
  const registerMe = async (ev: ChurchEvent, r: MemberReg): Promise<RegResult> => {
    if (mode !== "live") { if (!me!.birthday && r.birthday) updatePerson(me!.id, { birthday: r.birthday }, "self"); return demoRegister(ev, r, me!.id); }
    const x = (await registerEventMember(state.church.slug, ev.slug, r as unknown as Record<string, unknown>)) as RegResult;
    await refreshRegistrations(ev.id).catch(() => {});
    return x;
  };
  const [tab, setTab] = useState<Tab>("overview");
  const [preview, setPreview] = useState<ChurchEvent | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(location.search);
    const t = q.get("tab") as Tab | null;
    if (q.get("edit")) setTab("edit"); else if (t && TABS.includes(t)) setTab(t);
  }, []);
  const e = state.events.find((x) => x.id === id);
  if (!access || !me) return null;
  if (!e) return <Empty title="Event not found" body="It may have been removed." action={<Link href="/events" className="text-brand">Back to events</Link>} />;

  const myInvite = me.inviteCode ? { code: me.inviteCode, ...inviteFace(me, faceOn(me, state.inviteFaces[faceKey(me.id, id)])) } : null;
  const manage = canCreateEvents(access) || managesEvent(state, e, access);
  const s = eventState(e); const b = STATE_BADGE[s]; const c = eventCounts(state, e);
  const church = { name: state.church.name, slug: state.church.slug, profile: state.church.profile };
  const cr = committeeRights(e, access);
  const atDoor = checksIn(state, e, access) && e.status === "published";
  const teams = managesTeams(e, access);
  const onTeam = (["followup", "registration"] as const).some((d) => onDuty(state, e, me.id, d));

  // Committee members, the Registration Lead and the check-in team get their own workspace
  if (!manage && !preview && (cr.sees || atDoor || teams || onTeam)) {
    const items = [
      ...(cr.sees ? [{ key: "committee" as Tab, label: "Committee" }, { key: "briefing" as Tab, label: "Briefing" }] : []),
      ...(e.status === "published" || cr.sees ? [{ key: "challenge" as Tab, label: "Invite challenge" }] : []),
      ...(atDoor ? [{ key: "door" as Tab, label: "Check-in" }] : []),
      ...(teams ? [{ key: "teams" as Tab, label: "Teams" }] : []),
      ...(onTeam || teams ? [{ key: "people" as Tab, label: "Registrations", count: c.regs.length }] : []),
      { key: "page" as Tab, label: "Event page" },
    ];
    const cur = items.some((x) => x.key === tab) ? tab : items[0].key;
    return (
      <div className="mx-auto max-w-5xl">
        <Link href="/today" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft size={15} /> Home</Link>
        <div className="mb-4"><Badge tone={b.tone}>{b.label}</Badge><h1 className="mt-2 font-display text-[28px] font-semibold leading-tight tracking-tight md:text-[34px]">{e.title}</h1><p className="text-ink-soft">{whenLine(e)}{e.venue && e.mode !== "virtual" ? ` · ${e.venue}` : ""}</p></div>
        <Tabs className="mb-5" value={cur} onChange={setTab} items={items} />
        <div key={cur} className="rise">
          {cur === "committee" && <CommitteePanel e={e} />}
          {cur === "briefing" && <EventBriefing e={e} />}
          {cur === "challenge" && <InviteChallenges e={e} />}
          {cur === "door" && <>{e.venueCheckin?.on && <VenueCheckinCard e={e} canEdit={false} />}<EventDoor e={e} /></>}
          {cur === "teams" && <TeamsPanel e={e} />}
          {cur === "people" && <People e={e} />}
          {cur === "page" && <div className="-mx-4 md:-mx-8"><EventLanding e={e} church={church} registered={c.people} recent={c.confirmed.slice(-4).map((r) => r.name)} onRegister={(r) => registerHere(e, r)} preview mine={myInvite} onShared={() => shareFace(e)} /></div>}
        </div>
      </div>
    );
  }

  // Everyone in the church sees the event's invite challenges
  if (!manage && !preview && tab === "challenge" && e.status === "published") {
    return (
      <div className="mx-auto max-w-5xl">
        <button type="button" onClick={() => setTab("overview")} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft size={15} /> {e.title}</button>
        <h1 className="mb-5 font-display text-[28px] font-semibold leading-tight tracking-tight md:text-[34px]">Invite challenge</h1>
        <InviteChallenges e={e} />
      </div>
    );
  }
  if (!manage || preview) {
    const shown = preview ?? e;
    const onCommittee = !preview && (committeeRights(e, access).sees || (!!e.committee?.members.length && state.groups.some((g) => access.leads.has(g.id) && g.kind === "department")));
    return (
      <div className="-mx-4 -mt-5 md:-mx-8 md:-mt-8">
        {onCommittee && <div className="mx-auto max-w-5xl px-4 pb-2 pt-5 md:px-8"><CommitteePanel e={e} /></div>}
        {!preview && e.status === "published" && state.eventChallenges.some((x) => x.eventId === e.id) && (
          <div className="mx-auto max-w-5xl px-4 pb-3 pt-5 md:px-8"><button type="button" onClick={() => setTab("challenge")} className="card card-hover flex w-full items-center gap-3 p-4 text-left"><span className="flex size-10 items-center justify-center rounded-2xl bg-glow-soft text-glow-ink"><Trophy size={19} /></span><span className="flex-1"><b className="block">Invite challenge</b><span className="text-[13px] text-ink-soft">See who is inviting the most people, and your place.</span></span></button></div>
        )}
        {preview && <div className="sticky top-14 z-50 flex justify-center md:top-3"><Button className="shadow-lg" onClick={() => setPreview(null)}><X size={15} /> Close preview</Button></div>}
        <EventLanding e={shown} church={church} registered={c.people} recent={c.confirmed.slice(-4).map((r) => r.name)} onRegister={(r) => registerHere(e, r)} preview={!!preview} mine={myInvite} onShared={() => shareFace(e)}
          member={{
            known: true,
            // Signed in already: their own details fill the form, and the ticket is theirs
            status: async () => ({ signedIn: true, member: true, email: me.email, person: { firstName: me.firstName, lastName: me.lastName, phone: me.phone, birthday: me.birthday, gender: me.gender, email: me.email },
              tickets: state.registrations.filter((r) => r.eventId === e.id && r.personId === me.id).map((r) => ({ name: r.name, ticket: r.ticket, status: r.status })) }),
            google: async () => {},
            register: (r) => registerMe(e, r),
            dashboard: () => router.push("/today"),
          }} />
      </div>
    );
  }

  const myGroups = state.groups.filter((g) => access.leads.has(g.id) && !e.coOrganisers.some((x) => x.groupId === g.id));
  const pendingCo = e.coOrganisers.filter((x) => x.status === "requested");
  const duplicate = () => {
    const copy = duplicateEvent(e, newId("ev"), me.id);
    let slug = copy.slug; let n = 2;
    while (state.events.some((x) => x.slug === slug)) slug = `${copy.slug}-${n++}`;
    put("events", { ...copy, slug }, `made a copy of ${e.title}`);
    toast("Copied with next year's dates. Check the details, then publish.");
    router.push(`/events/${copy.id}?edit=1`);
  };

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/events" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft size={15} /> Events</Link>
      <section className="relative mb-5 overflow-hidden rounded-[28px] p-6 text-white md:p-8" style={{ background: e.flyer ? `linear-gradient(100deg, rgba(10,8,20,.88) 30%, rgba(10,8,20,.4)), url(${e.flyer}) center/cover` : COVERS[e.cover % COVERS.length] }}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <Badge tone={b.tone}>{b.label}</Badge>
            <h1 className="mt-3 font-display text-[32px] font-semibold leading-tight tracking-tight md:text-[42px]">{e.title}</h1>
            {themeOf(e) && <p className="mt-1 text-[17px] text-white/85">{themeOf(e)}</p>}
            <p className="mt-1 text-white/75">{whenLine(e)}{e.venue && e.mode !== "virtual" ? ` · ${e.venue}` : e.mode === "virtual" ? " · Online" : ""}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setPreview(e)}><Eye size={15} /> Preview</Button>
            <Button onClick={duplicate}><CopyPlus size={15} /> Duplicate</Button>
            {e.status === "draft" && <Button variant="light" onClick={() => { put("events", { ...e, status: access.isPastoral ? "published" : "pending", approvedById: access.isPastoral ? me.id : undefined }, access.isPastoral ? `published the event ${e.title}` : `sent ${e.title} for approval`); toast(access.isPastoral ? "Published. Share the link!" : "Sent to a pastor for approval"); }}><Send size={15} /> {access.isPastoral ? "Publish" : "Send for approval"}</Button>}
            {e.status === "pending" && access.isPastoral && <Button variant="light" onClick={() => { put("events", { ...e, status: "published", approvedById: me.id }, `approved the event ${e.title}`); toast("Approved and published"); }}><CheckCircle2 size={15} /> Approve and publish</Button>}
          </div>
        </div>
        {e.status === "pending" && !access.isPastoral && <p className="glass mt-4 rounded-2xl px-4 py-2.5 text-sm">A pastor needs to approve this before it goes public.</p>}
      </section>

      {pendingCo.length > 0 && access.can("roles.manage") && (
        <div className="card mb-5 flex flex-wrap items-center gap-3 p-4">
          <Handshake size={20} className="text-brand" />
          <span className="flex-1 text-sm">{pendingCo.map((x) => state.groups.find((g) => g.id === x.groupId)?.name).join(", ")} asked to co-organise.</span>
          <Button variant="primary" onClick={() => { put("events", { ...e, coOrganisers: e.coOrganisers.map((x) => ({ ...x, status: "approved" as const })) }, `approved co-organisers for ${e.title}`); toast("Co-organisers approved"); }}>Approve</Button>
        </div>
      )}
      {myGroups.length > 0 && !canCreateEvents(access) && e.createdById !== me.id && (
        <div className="card mb-5 flex flex-wrap items-center gap-3 p-4">
          <Handshake size={20} className="text-brand" /><span className="flex-1 text-sm">Want {myGroups[0].name} to help run this event?</span>
          <Button onClick={() => { put("events", { ...e, coOrganisers: [...e.coOrganisers, { groupId: myGroups[0].id, status: "requested" }] }, `asked to co-organise ${e.title}`); toast("Request sent to the admin"); }}>Request to co-organise</Button>
        </div>
      )}

      <Tabs className="mb-5" value={tab} onChange={setTab} items={[
        { key: "overview", label: "Overview" }, { key: "people", label: "Registrations", count: c.regs.length },
        { key: "committee", label: "Committee", count: e.committee?.members.length || undefined }, { key: "briefing", label: "Briefing" },
        { key: "challenge", label: "Invite challenge", count: state.eventChallenges.filter((x) => x.eventId === e.id).length || undefined },
        { key: "door", label: "Check-in" }, { key: "teams", label: "Teams" }, { key: "share", label: "Share" },
        ...(e.feedback?.on ? [{ key: "feedback" as Tab, label: "Feedback", count: c.regs.filter((r) => r.feedback).length }] : []),
        { key: "edit", label: "Edit" },
      ]} />

      <div key={tab} className="rise">
        {tab === "overview" && <Overview e={e} />}
        {tab === "people" && <People e={e} />}
        {tab === "door" && (e.status === "published" ? <><VenueCheckinCard e={e} canEdit /><EventDoor e={e} /></> : <Empty title="Not open yet" body="Check-in opens once a pastor publishes the event." icon={<ScanLine size={26} />} />)}
        {tab === "teams" && <TeamsPanel e={e} />}
        {tab === "briefing" && <EventBriefing e={e} />}
        {tab === "challenge" && <InviteChallenges e={e} />}
        {tab === "share" && <Share e={e} />}
        {tab === "feedback" && <FeedbackResults e={e} />}
        {tab === "committee" && <CommitteePanel e={e} onEdit={() => setTab("edit")} />}
        {tab === "page" && <Overview e={e} />}
        {tab === "edit" && <EventEditor key={e.id} e={e.draft?.event ?? e} published={e.status === "published"} onPreview={setPreview}
          onAutosave={(x) => {
            // Published: changes wait in a draft until "Update page". Otherwise the event saves as they type.
            const cur = state.events.find((y) => y.id === e.id) ?? e;
            if (cur.status === "published") put("events", { ...cur, draft: { event: { ...x, draft: undefined }, at: new Date().toISOString() } }, "");
            else put("events", { ...x, status: cur.status, draft: undefined }, "");
          }}
          onDiscard={e.draft ? () => { put("events", { ...e, draft: undefined }, `discarded changes to ${e.title}`); toast("Changes discarded"); setTab("overview"); } : undefined}
          onSave={(x) => {
            const cur = state.events.find((y) => y.id === e.id) ?? e;
            const moved = cur.status === "published" && (x.start !== cur.start || x.venue !== cur.venue || x.link !== cur.link || x.days.join() !== cur.days.join());
            const next = { ...x, landscapeLook: cur.landscapeLook, status: cur.status, approvedById: cur.approvedById, draft: undefined };
            put("events", moved && !access.isPastoral ? { ...next, status: "pending" } : next, cur.status === "published" ? `updated the page for ${x.title}` : `updated the event ${x.title}`);
            toast(moved && !access.isPastoral ? "Saved. The date or venue changed, so a pastor must approve again." : cur.status === "published" ? "Page updated" : "Event saved");
            setTab("overview");
          }} onDelete={e.status !== "published" ? () => { drop("events", e.id, `deleted the event ${e.title}`); router.push("/events"); } : undefined} />}
      </div>
    </div>
  );
}

function Overview({ e }: { e: ChurchEvent }) {
  const { state } = useStore();
  const c = eventCounts(state, e);
  const days = daysOf(e).map((d) => ({ d: d.date, n: c.regs.filter((r) => r.days.includes(d.date)).length, inn: c.regs.filter((r) => r.checkins.includes(d.date)).length }));
  const types = { individual: 0, group: 0, online: 0 } as Record<string, number>;
  c.regs.forEach((r) => { types[r.type ?? "individual"] = (types[r.type ?? "individual"] ?? 0) + 1; });
  const live = happeningNow(e);
  const goal = e.regTarget ?? e.capacity;
  return (
    <div className="space-y-5">
      {live && <div className="flex items-center gap-3 rounded-2xl bg-alert px-4 py-3 text-white"><span className="size-2.5 animate-pulse rounded-full bg-white" /><b>Happening now</b><span className="truncate">{live.session?.title ?? `Day ${live.dayIndex + 1}`}</span></div>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card flex items-center gap-4 p-4">
          {goal ? <span className="text-brand"><ProgressRing value={Math.min(1, c.people / goal)} size={56}>{Math.round((c.people / goal) * 100)}%</ProgressRing></span> : null}
          <div><p className="num text-[28px] font-semibold"><CountUp to={c.people} /></p><p className="text-[13px] text-ink-soft">registered{e.regTarget ? ` of ${e.regTarget.toLocaleString("en-NG")} target` : e.capacity ? ` of ${e.capacity} places` : ""}</p>
            {e.regTarget ? <p className="text-[12px] text-muted">{Math.max(0, e.regTarget - c.people).toLocaleString("en-NG")} to reach the target</p> : null}</div>
        </div>
        <div className="card p-4"><p className="num text-[28px] font-semibold text-good"><CountUp to={c.checkedIn} /></p><p className="text-[13px] text-ink-soft">checked in</p></div>
        <div className="card p-4"><p className="num text-[28px] font-semibold text-brand"><CountUp to={c.newContacts} /></p><p className="text-[13px] text-ink-soft">new to the church</p></div>
        <div className="card p-4"><p className="num text-[28px] font-semibold text-glow-ink"><CountUp to={c.pending + c.waitlist} /></p><p className="text-[13px] text-ink-soft">waiting or pending</p></div>
      </div>
      {(() => {
        // Round 13: children registered with their parents, by age group and day (for feeding, seats and the children's programme)
        const kids = c.regs.filter((r) => r.answers?.__child === "yes");
        if (!kids.length) return null;
        const groups = ageGroups(state);
        const by = groups.map((g) => ({ g, n: kids.filter((r) => { const a = Number(r.answers.__age); return a >= g.from && a <= g.to; }).length })).filter((x) => x.n);
        return <Panel title={`Children (${kids.length})`} className="mb-5"><div className="flex flex-wrap gap-2 text-[13.5px]">{by.map((x) => <span key={x.g.id} className="rounded-full bg-page px-3 py-1.5 ring-1 ring-line">{x.g.name}: <b>{x.n}</b></span>)}</div>
          {days.length > 1 && <p className="mt-2 text-[13px] text-muted">{days.map((x, i) => `Day ${i + 1}: ${kids.filter((r) => !r.days?.length || r.days.includes(x.d)).length}`).join(" · ")}</p>}</Panel>;
      })()}
      <div className="grid gap-5 md:grid-cols-[1fr_280px]">
        <Panel title="Each day">
          <ul className="space-y-4">{days.map((x, i) => (
            <li key={x.d}>
              <div className="mb-1.5 flex justify-between text-[14px]"><span className="font-medium">Day {i + 1} · {dayName(x.d, { weekday: "short", day: "numeric", month: "short" })}</span><span className="text-muted">{x.inn} in · {x.n} registered</span></div>
              <div className="relative h-3 rounded-full bg-page"><div className="absolute inset-y-0 left-0 rounded-full bg-j2" style={{ width: `${(x.n / Math.max(1, c.regs.length)) * 100}%` }} /><div className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${(x.inn / Math.max(1, c.regs.length)) * 100}%` }} /></div>
            </li>
          ))}</ul>
        </Panel>
        <Panel title="How they're coming">
          <ul className="space-y-2.5 text-[14px]">
            {[["individual", "Just themselves"], ["group", "In a group"], ["online", "Online"]].map(([k, l]) => <li key={k} className="flex justify-between"><span className="text-ink-soft">{l}</span><b className="num">{types[k] ?? 0}</b></li>)}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function People({ e }: { e: ChurchEvent }) {
  const { state, put, drop, access } = useStore();
  const c = eventCounts(state, e);
  const [q, setQ] = useState("");
  const [toFollow, setToFollow] = useState(false);
  const [how, setHow] = useState<"all" | "invited" | "direct" | DirectKind>("all");
  const [by, setBy] = useState("");
  const [fixing, setFixing] = useState<Registration | null>(null);
  // Committee members and editors may correct who invited someone
  const fixes = !!access && (canCreateEvents(access) || managesEvent(state, e, access) || committeeRights(e, access).sees);
  const inviters = [...new Map(c.regs.filter((r) => r.invitedById).map((r) => [r.invitedById!, r.invitedByName ?? "Someone"])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const kinds = (Object.keys(DIRECT_LABEL) as DirectKind[]).filter((k) => c.regs.some((r) => directKind(r) === k));
  const fits = (r: Registration) => (how === "all" || (how === "invited" ? !!r.invitedById : how === "direct" ? !r.invitedById : directKind(r) === how)) && (!by || r.invitedById === by);
  const fresh = c.regs.filter((r) => !r.personId && digits(r.phone).length >= 10 && r.status === "confirmed" && !c.regs.some((x) => x !== r && x.personId && digits(x.phone).slice(-10) === digits(r.phone).slice(-10)));
  const list = c.regs.filter(fits).filter((r) => !q || `${r.name} ${r.phone} ${r.ticket} ${r.email ?? ""} ${r.invitedByName ?? ""}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.at.localeCompare(a.at));
  const leadOf = (r: Registration) => (r.byRegId ? c.regs.find((x) => x.id === r.byRegId) : undefined);
  return (
    <Panel title="Registrations" action={<DownloadButton what={`${e.title} registrations`} sheets={() => [registrationsSheet(state, e)]} />}>
      {e.followup && fresh.length > 0 && access?.can("followup.assign") && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-brand-soft/60 p-3.5 ring-1 ring-brand/20">
          <UserPlus size={18} className="text-brand" />
          <span className="flex-1 text-[14px]"><b>{fresh.length} {fresh.length === 1 ? "person is" : "people are"} new to the church.</b> Add them to follow-up so someone reaches out.</span>
          <Button variant="primary" onClick={() => setToFollow(true)}>Add to follow-up</Button>
        </div>
      )}
      {toFollow && <ToFollowUp e={e} regs={fresh} onClose={() => setToFollow(false)} />}
      <input className={cx(inputCls, "mb-3")} value={q} onChange={(x) => setQ(x.target.value)} placeholder="Search name, phone, email, ticket ID or inviter" />
      <div className="mb-3 flex flex-wrap gap-2">
        <select aria-label="How they came" className="min-h-10 rounded-xl bg-page px-3 text-[14px] ring-1 ring-line" value={how} onChange={(x) => setHow(x.target.value as typeof how)}>
          <option value="all">Everyone</option><option value="invited">Invited by someone</option><option value="direct">Direct</option>
          {kinds.map((k) => <option key={k} value={k}>Direct: {DIRECT_LABEL[k].toLowerCase()}</option>)}
        </select>
        {inviters.length > 0 && <select aria-label="Invited by" className="min-h-10 rounded-xl bg-page px-3 text-[14px] ring-1 ring-line" value={by} onChange={(x) => setBy(x.target.value)}><option value="">Any inviter</option>{inviters.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>}
        {(how !== "all" || by) && <span className="self-center text-[13px] text-muted">{list.length} shown</span>}
      </div>
      {fixing && <CorrectInviter e={e} reg={fixing} onClose={() => setFixing(null)} />}
      {list.length === 0 ? <p className="py-6 text-center text-sm text-muted">{c.regs.length ? "Nobody matches. Try another search or filter." : "No registrations yet. Share the link to get started."}</p> : (
        <ul className="divide-y divide-line">{list.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-brand-soft font-semibold text-brand">{r.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
            <span className="min-w-[11rem] flex-1">
              <span className="block font-medium">{r.name}</span>
              <span className="block text-[13px] text-muted">{r.phone} · {r.ticket}{r.type === "online" ? " · online" : ""}{leadOf(r) ? ` · with ${leadOf(r)!.name}` : ""}{!r.personId ? " · new to the church" : ""}</span>
              <span className="block text-[13px] text-ink-soft">{inviterLine(r) || "Direct"}{fixes && <button type="button" onClick={() => setFixing(r)} className="ml-2 font-medium text-brand">Change</button>}</span>
            </span>
            {r.checkins.length > 0 && <Badge tone="good"><Check size={12} /> In</Badge>}
            {r.status === "confirmed" ? <Badge tone="brand">Confirmed</Badge> : r.status === "waitlist" ? (
              <span className="flex items-center gap-1.5"><Badge tone="glow">Waiting list</Badge><Button onClick={() => { put("registrations", { ...r, status: "confirmed" }, `gave ${r.name} a place at ${e.title}`); toast(`${r.name.split(" ")[0]} has a place now`); }}>Give a place</Button></span>
            ) : (
              <span className="flex gap-1.5"><Button onClick={() => { put("registrations", { ...r, status: "confirmed" }); toast(`${r.name.split(" ")[0]} confirmed`); }}>Accept</Button><Button variant="ghost" onClick={() => drop("registrations", r.id)}>Decline</Button></span>
            )}
          </li>
        ))}</ul>
      )}
    </Panel>
  );
}

/** Registrants new to the church become first-timers, assigned like anyone else. */
function ToFollowUp({ e, regs, onClose }: { e: ChurchEvent; regs: Registration[]; onClose: () => void }) {
  const { addFirstTimer, put } = useStore();
  const [g, setG] = useState<Record<string, "M" | "F">>(() => Object.fromEntries(regs.map((r) => [r.id, /^(m|male)$/i.test(r.answers.gender ?? "") ? "M" : /^(f|female)$/i.test(r.answers.gender ?? "") ? "F" : undefined]).filter(([, v]) => v)) as Record<string, "M" | "F">);
  const ready = regs.filter((r) => g[r.id]);
  return (
    <Sheet open onClose={onClose} title="Add to follow-up" footer={<Button variant="primary" className="w-full py-3" disabled={!ready.length} onClick={() => {
      for (const r of ready) {
        const [firstName, ...rest] = r.name.trim().split(/\s+/);
        const pid = addFirstTimer({ firstName, lastName: rest.join(" ") || "-", gender: g[r.id], phone: r.phone, email: r.email, heardFrom: e.title, consent: { at: r.at, via: "welcome-form" } });
        put("registrations", { ...r, personId: pid });
      }
      toast(`${ready.length} added to follow-up`); onClose();
    }}>Add {ready.length || ""} to follow-up</Button>}>
      <p className="mb-4 text-sm text-ink-soft">Choose each person&apos;s gender so they&apos;re matched well. They&apos;re assigned automatically.</p>
      <ul className="divide-y divide-line">{regs.map((r) => (
        <li key={r.id} className="flex items-center gap-3 py-2.5">
          <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.name}</span><span className="text-[12.5px] text-muted">{r.phone}</span></span>
          {(["M", "F"] as const).map((x) => <button type="button" key={x} onClick={() => setG({ ...g, [r.id]: x })} className={cx("rounded-lg px-3 py-1.5 text-[13px] ring-1", g[r.id] === x ? "bg-deep text-white ring-deep" : "bg-page ring-line")}>{x === "M" ? "Male" : "Female"}</button>)}
        </li>
      ))}</ul>
    </Sheet>
  );
}

function Share({ e }: { e: ChurchEvent }) {
  const { state, put, access } = useStore();
  const [wide, setWide] = useState(false);
  const [look, setLook] = useState<EventLook>(e.landscapeLook ?? lookOf(e));
  const [thumb, setThumb] = useState("");
  const brand = useMemo(() => ({ name: state.church.name, color: state.church.profile?.color, logo: state.church.profile?.logo }), [state.church.name, state.church.profile?.color, state.church.profile?.logo]);
  const official = officialLink(state.church.slug, e.slug);
  // The landscape invite as it will look, for the chosen theme
  useEffect(() => {
    if (!wide) return;
    let off = false, made = "";
    setThumb("");
    shareImage(e, brand, official, "landscape", look).then((b) => { if (off) return; made = URL.createObjectURL(b); setThumb(made); }).catch(() => { if (!off) setThumb("error"); });
    return () => { off = true; if (made) URL.revokeObjectURL(made); };
  }, [wide, look, e, brand, official]);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  // Everything made here uses the official link: the live address, lower case, nobody's name
  const url = officialLink(state.church.slug, e.slug);
  const msg = `*${e.title}*${themeOf(e) ? `\n${themeOf(e)}` : ""}\n${whenLine(e)}${e.venue && e.mode !== "virtual" ? `\n${e.venue}` : ""}\n\nRegister free: ${url}`;
  const c = eventCounts(state, e);
  const reminder = useMemo(() => `Hello! A reminder that *${e.title}* is ${daysOf(e).length > 1 ? "starting" : "on"} ${whenLine(e)}. Please come with your ticket (the code you got when you registered).${e.mode !== "physical" && e.link ? `\nWatch online: ${e.link}` : ""}\nDetails: ${url}`, [e, url]);
  if (e.status !== "published") return <Empty title="Not public yet" body="Once a pastor approves this event, its link, QR code and share image appear here." icon={<Send size={26} />} />;
  const img = async (size: "story" | "square" | "landscape") => { setBusy(true); try { await savePicture(await shareImage(e, brand, url, size, look), `${e.slug}-${size}.png`, { title: e.title, text: msg }); } catch { toast("Couldn't make the picture. Try again."); } finally { setBusy(false); } };
  return (
    <div className="space-y-5">
      <div className="grid gap-5 md:grid-cols-[1fr_300px]">
        <Panel title="Share the event">
          <div className="flex items-center gap-2 rounded-2xl bg-page p-2 pl-4 ring-1 ring-line"><span className="flex-1 truncate text-[14.5px] font-medium">{url.replace(/^https?:\/\//, "")}</span><Button onClick={() => { void copyText(url).then((ok) => { if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1500); } }); }}>{copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}</Button></div>
          <div className="mt-4 whitespace-pre-line rounded-2xl bg-[#e7fbe9] p-4 text-[14px] text-[#14361f]">{msg}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-[#25d366] px-3.5 py-2 text-sm font-medium text-white"><WhatsAppIcon /> Share on WhatsApp</a>
            <Button disabled={busy} onClick={() => img("story")}><ImageIcon size={15} /> Status image</Button>
            <Button disabled={busy} onClick={() => img("square")}><ImageIcon size={15} /> Square image</Button>
            <Button disabled={busy} variant={wide ? "primary" : undefined} aria-expanded={wide} onClick={() => setWide(!wide)}><MonitorUp size={15} /> Landscape invite</Button>
            <Link href={`/messages?event=${e.id}`}><Button><Send size={15} /> Announce to the church</Button></Link>
          </div>
          {wide && (
            <div className="mt-5 rounded-2xl bg-page p-4 ring-1 ring-line">
              <p className="text-[14.5px] font-semibold">Landscape invite, for projecting on screens</p>
              <p className="text-[13px] text-ink-soft">1920 x 1080, with the official link and a big QR code. Choose a theme.</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Landscape theme">{LOOKS.map((l) => (
                <button type="button" role="radio" aria-checked={look === l.k} key={l.k} onClick={() => { setLook(l.k); put("events", { ...e, landscapeLook: l.k }, ""); }} className={cx("rounded-2xl p-3 text-left ring-1", look === l.k ? "bg-brand-soft ring-2 ring-brand" : "bg-surface ring-line")}>
                  <b className="block text-[14px]">{l.name}</b><span className="text-[12.5px] text-ink-soft">{l.k === "cinematic" ? "Dark and dramatic, soft glow" : l.k === "editorial" ? "Light paper, elegant serif, fine frames" : "Strong colour blocks, heavy type"}</span>
                </button>
              ))}</div>
              <div className="mt-3 aspect-video overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
                {thumb === "error" ? <p className="flex h-full items-center justify-center p-4 text-center text-sm text-muted">Couldn&apos;t make the picture. Check your connection and try again.</p>
                  : thumb ? <img src={thumb} alt={`Landscape invite for ${e.title}`} className="h-full w-full object-contain" /> : <div className="skeleton h-full w-full" />}
              </div>
              <Button variant="primary" className="mt-3" disabled={busy || !thumb || thumb === "error"} onClick={() => img("landscape")}><Download size={15} /> {busy ? "Saving…" : "Save the landscape invite"}</Button>
            </div>
          )}
        </Panel>
        <div className="card flex flex-col items-center p-6 text-center"><div className="rounded-3xl bg-surface p-3 shadow-lg ring-1 ring-line"><QR value={url} size={200} /></div><Button className="mt-4" onClick={() => window.print()}>Print the QR code</Button></div>
      </div>
      {access && makesLinkFor(access, e) && (
        <Panel title={<span className="flex items-center gap-2"><Sparkle size={17} className="text-brand" /> Testimony link</span>}>
          <p className="mb-3 text-[13.5px] text-ink-soft">Send this during or after the programme. Every testimony that comes through it is counted as fruit of {e.title}.</p>
          <TestimonyLinkCard event={e} />
        </Panel>
      )}
      {e.reminders?.whatsapp && (
        <Panel title={<span className="flex items-center gap-2"><BellRing size={17} className="text-brand" /> WhatsApp reminder</span>} action={<span className="text-xs text-muted">{c.confirmed.length} people</span>}>
          <p className="text-[13.5px] text-ink-soft">Ready to send {(e.reminders.daysBefore ?? [1]).map((n) => (n === 1 ? "the day before" : `${n} days before`)).join(" and ")}. Copy it to your broadcast list, or send one by one.</p>
          <div className="mt-3 whitespace-pre-line rounded-2xl bg-[#e7fbe9] p-4 text-[14px] text-[#14361f]">{reminder}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => { void copyText(reminder, "Copy the reminder").then((ok) => ok && toast("Reminder copied")); }}><Copy size={15} /> Copy</Button>
            <details className="w-full">
              <summary className="cursor-pointer text-[13.5px] font-medium text-brand">Send one by one</summary>
              <ul className="mt-2 max-h-72 divide-y divide-line overflow-y-auto rounded-xl ring-1 ring-line">
                {c.confirmed.filter((r) => digits(r.phone).length >= 10).map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-[14px]"><span className="flex-1 truncate">{r.name}</span>
                    <a href={waLink(r.phone, reminder.replace("Hello!", `Hello ${r.name.split(" ")[0]}!`))} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-[#25d366] px-2.5 py-1 text-[12.5px] font-medium text-white"><WhatsAppIcon size={13} /> Send</a></li>
                ))}
              </ul>
            </details>
          </div>
        </Panel>
      )}
    </div>
  );
}

function FeedbackResults({ e }: { e: ChurchEvent }) {
  const { state } = useStore();
  const got = eventCounts(state, e).regs.filter((r) => r.feedback);
  const qs = e.feedback?.questions ?? [];
  if (!got.length) return <Empty title="No feedback yet" body="Once the event ends, the feedback form shows on the event page. Answers appear here." icon={<MessageSquareText size={26} />} />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted"><Users size={14} className="mr-1 inline" />{got.length} people gave feedback.</p>
      {qs.map((q) => {
        const answers = got.map((r) => r.feedback!.answers[q.id]).filter(Boolean);
        if (q.type === "choice" || q.type === "yesno" || q.type === "multi") {
          const opts = q.type === "yesno" ? ["Yes", "No"] : q.options ?? [];
          const counts = opts.map((o) => ({ o, n: answers.filter((a) => a.split(" | ").includes(o)).length }));
          return (
            <Panel key={q.id} title={q.label}>
              <ul className="space-y-2.5">{counts.map((x) => (
                <li key={x.o}><div className="mb-1 flex justify-between text-[14px]"><span>{x.o}</span><span className="text-muted">{x.n}</span></div><div className="h-2.5 rounded-full bg-page"><div className="h-full rounded-full bg-brand" style={{ width: `${(x.n / Math.max(1, answers.length)) * 100}%` }} /></div></li>
              ))}</ul>
            </Panel>
          );
        }
        return (
          <Panel key={q.id} title={q.label}>
            <ul className="space-y-2">{answers.map((a, i) => <li key={i} className="rounded-xl bg-page px-3.5 py-2.5 text-[14.5px]">{a}</li>)}</ul>
          </Panel>
        );
      })}
    </div>
  );
}
