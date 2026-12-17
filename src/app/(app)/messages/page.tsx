"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Cake, Check, Heart, MoonStar } from "lucide-react";
import { useStore } from "@/lib/store";
import { Avatar, Badge, Empty, Panel, Tabs, Toggle, cx, toast } from "@/components/ui";
import { TemplatePicker, WhatsAppIcon } from "@/components/care";
import { MessageComposer } from "@/components/message-composer";
import { Inbox, unreadCount } from "@/components/inbox";
import { daysToBirthday, fullName } from "@/lib/format";
import type { Person } from "@/lib/types";

const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Days until the next anniversary of a YYYY-MM-DD date (0 = today). */
const daysTo = (d?: string) => daysToBirthday(d);

type MsgTab = "celebrate" | "announce" | "inbox" | "settings";

export default function Messages() {
  const { access, state, me } = useStore();
  const [tab, setTab] = useState<MsgTab>("celebrate");
  // ?tab=inbox (the message icon), ?event= (an event's "Announce"), ?to= (a person's "Message")
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const t = q.get("tab") as MsgTab | null;
    if (t && ["celebrate", "announce", "inbox", "settings"].includes(t)) setTab(t);
    else if (q.get("event") || q.get("to") || q.get("group") || q.get("all")) setTab("announce");
    // The message icon beside the bell, tapped while already here
    const f = () => setTab("inbox");
    window.addEventListener("traqi:inbox", f);
    return () => window.removeEventListener("traqi:inbox", f);
  }, []);
  if (!access) return null;
  const pick = (t: MsgTab) => { setTab(t); history.replaceState(null, "", `/messages?tab=${t}`); };
  const unread = unreadCount(state.inbox, me?.id);
  // The pastorate and the admin email anyone from here, so the tab says so
  const sendsEmail = access.isPastoral || access.isLead || access.isAdmin || access.can("messages.bulk");
  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6">
        <h1 className="font-display text-[30px] font-semibold tracking-tight md:text-[34px]">Messages</h1>
        <p className="mt-1 text-ink-soft">Celebrate your people, message anyone by email, in Traqi or on WhatsApp, and read your Inbox.</p>
      </header>
      <Tabs className="mb-5" value={tab} onChange={pick} items={[{ key: "celebrate", label: "Celebrations" }, { key: "announce", label: sendsEmail ? "Announcements and emails" : "Announcements" }, { key: "inbox", label: "Inbox", count: unread || undefined }, { key: "settings", label: "Your notifications" }]} />
      <div key={tab} className="rise">
        {tab === "celebrate" && <Celebrations />}
        {tab === "announce" && <MessageComposer />}
        {tab === "inbox" && <Inbox />}
        {tab === "settings" && <MySettings />}
      </div>
    </div>
  );
}

function Celebrations() {
  const { state, access, me, put } = useStore();
  const [picking, setPicking] = useState<{ p: Person; kind: "birthday" | "anniversary" } | null>(null);
  const year = new Date().getFullYear();
  const family = state.groups.some((g) => g.tags?.includes("family") && (g.leaderIds.includes(me!.id) || g.overseerId === me!.id));
  const membership = state.groups.some((g) => g.tags?.includes("membership") && (g.leaderIds.includes(me!.id) || g.overseerId === me!.id));
  const everyone = access!.isLead || membership || family;
  const pool = (everyone ? state.people : access!.visiblePeople()).filter((p) => !p.inactive && p.id !== me!.id);
  const rows = useMemo(() => [
    ...pool.filter((p) => !p.isChild && (daysTo(p.birthday) ?? 99) <= 6).map((p) => ({ p, kind: "birthday" as const, d: daysTo(p.birthday)! })),
    ...(family || access!.isLead || membership || access!.isPastoral ? pool : []).filter((p) => (daysTo(p.anniversary) ?? 99) <= 6).map((p) => ({ p, kind: "anniversary" as const, d: daysTo(p.anniversary)! })),
  ].sort((a, b) => a.d - b.d), [pool, family, membership, access]);
  const sentBy = (p: Person, kind: string) => state.wishes.filter((w) => w.personId === p.id && w.kind === kind && w.year === year);
  const today = rows.filter((r) => r.d === 0);

  if (!rows.length) return <Empty title="No celebrations this week" body="Birthdays and wedding anniversaries for the people in your care show up here." icon={<Cake size={26} />} />;
  return (
    <div className="space-y-5">
      {today.length > 0 && (
        <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#fff6e5] via-white to-[#eef0ff] p-6 ring-1 ring-line md:p-8">
          <div aria-hidden className="absolute -right-6 -top-6 text-[120px] leading-none opacity-20">🎉</div>
          <p className="text-[13px] font-semibold uppercase tracking-[.18em] text-glow-ink">Today</p>
          <p className="mt-1 font-display text-2xl font-semibold tracking-tight">{today.map((r) => r.p.firstName).join(", ")} {today.length > 1 ? "are" : "is"} celebrating</p>
          <div className="mt-4 flex -space-x-2">{today.slice(0, 8).map((r) => <span key={r.p.id + r.kind} className="rounded-full ring-4 ring-surface"><Avatar person={r.p} size={44} /></span>)}</div>
        </section>
      )}
      <Panel title="This week">
        <ul className="divide-y divide-line">
          {rows.map(({ p, kind, d }) => {
            const sent = sentBy(p, kind);
            const mine = sent.some((w) => w.byId === me!.id);
            return (
              <li key={p.id + kind} className="flex flex-wrap items-center gap-3 py-3">
                <span className="relative"><Avatar person={p} size={44} /><span className={cx("absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full ring-2 ring-surface", kind === "birthday" ? "bg-glow text-white" : "bg-alert text-white")}>{kind === "birthday" ? <Cake size={11} /> : <Heart size={11} />}</span></span>
                <span className="min-w-[11rem] flex-1">
                  <Link href={`/people/${p.id}`} className="block font-medium hover:text-brand">{fullName(p)}</Link>
                  <span className="block text-[13px] text-muted">{kind === "birthday" ? "Birthday" : "Wedding anniversary"} · {d === 0 ? "today" : d === 1 ? "tomorrow" : WEEK[(new Date().getDay() + d) % 7]}{sent.length > 0 && ` · wished by ${sent.map((w) => (w.byId === me!.id ? "you" : state.people.find((x) => x.id === w.byId)?.firstName)).join(", ")}`}</span>
                </span>
                {mine ? <Badge tone="good"><Check size={12} /> Sent</Badge> : access!.canSeeContacts(p) && <button type="button" onClick={() => setPicking({ p, kind })} className="inline-flex items-center gap-1.5 rounded-xl bg-[#e7f8ee] px-3.5 py-2 text-sm font-medium text-[#0f7a3d] hover:bg-[#d6f3e2]"><WhatsAppIcon /> Send wishes</button>}
              </li>
            );
          })}
        </ul>
      </Panel>
      {picking && <TemplatePicker person={picking.p} category={picking.kind} onClose={() => setPicking(null)} onSent={() => { put("wishes", { personId: picking.p.id, kind: picking.kind, year, byId: me!.id, at: new Date().toISOString() }); toast("Wishes sent. That will make their day."); }} />}
    </div>
  );
}

function MySettings() {
  const { me, updatePerson, access } = useStore();
  const prefs = me!.prefs ?? {};
  return (
    <Panel title="How Traqi reaches you">
      <div className="space-y-3">
        {!access!.isMemberOnly && (
          <label className="flex items-center justify-between gap-4 rounded-2xl bg-page p-4 ring-1 ring-line">
            <span><b className="block font-semibold">Daily email at 7:00 AM</b><span className="text-[13.5px] text-muted">A short list of what needs you today. Only sent when there&apos;s something.</span></span>
            <Toggle label="Daily email" on={!prefs.noNudgeEmail} onChange={(v) => { updatePerson(me!.id, { prefs: { ...prefs, noNudgeEmail: !v } }, "self"); toast(v ? "Daily email on" : "Daily email off"); }} />
          </label>
        )}
        {(access!.isLead || access!.can("roles.manage")) && (
          <label className="flex items-center justify-between gap-4 rounded-2xl bg-page p-4 ring-1 ring-line">
            <span><b className="block font-semibold">Monday summary and month-end report</b><span className="text-[13.5px] text-muted">Monday at 7:00 AM, and 8:00 PM on the last day of each month.</span></span>
            <Toggle label="Report emails" on={!prefs.noReportEmails} onChange={(v) => { updatePerson(me!.id, { prefs: { ...prefs, noReportEmails: !v } }, "self"); toast(v ? "Report emails on" : "Report emails off"); }} />
          </label>
        )}
        <label className="flex items-center justify-between gap-4 rounded-2xl bg-page p-4 ring-1 ring-line">
          <span><b className="block font-semibold">Church announcements</b><span className="text-[13.5px] text-muted">News from your pastors and departments.</span></span>
          <Toggle label="Announcements" on={!prefs.noAnnouncements} onChange={(v) => { updatePerson(me!.id, { prefs: { ...prefs, noAnnouncements: !v } }, "self"); toast(v ? "Announcements on" : "Announcements off"); }} />
        </label>
        <p className="flex items-center gap-2 px-1 pt-1 text-[13px] text-muted"><MoonStar size={14} /> No emails between 10:00 PM and 6:00 AM. Messages to you in Traqi always reach your Inbox.</p>
      </div>
    </Panel>
  );
}
