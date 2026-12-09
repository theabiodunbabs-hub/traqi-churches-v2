"use client";

import { copyText } from "@/lib/share";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, Copy as CopyIcon, Link2, Search, Trash2, Upload, UserMinus, UserPlus, Users, X } from "lucide-react";
import { JoinersSheet } from "@/components/joiners";
import { RemovedSheet } from "@/components/remove-entry";
import { isUnconfirmed } from "@/lib/domain";
import { useStore } from "@/lib/store";
import { Avatar, Button, Empty, PageHeader, Sheet, StageChip, cx, inputCls, toast } from "@/components/ui";
import { DownloadButton } from "@/components/download";
import { canDownloadAll, peopleSheet } from "@/lib/exports";
import { QR } from "@/components/public";
import { STAGES_NOW, digits, fullName, shortDate, stageInfo } from "@/lib/format";
import type { Person, Stage } from "@/lib/types";
import { Tabs } from "@/components/ui";
import { useWords } from "@/components/theme";
import { ConnectTab, NicheTab } from "@/components/circles";
import { DirectoryList, MyDirectoryCard, useDirectory } from "@/components/directory-list";
import { connectName, defaultTab, myConnect, myDepts, nicheName, rankOf, searchTextOf, viewerOf } from "@/lib/directory";
import { ChevronDown, Pencil, Plus } from "lucide-react";
import { DeptAboutCard } from "@/components/department-extras";
import { ChatLinkButtons, ChatLinksEditor, readyLinks } from "@/components/chat-links";
import { allLinks } from "@/lib/chat-links";
import { Inbox, unreadCount } from "@/components/inbox";
import type { ChatLink } from "@/lib/types";
import { telLink, waLink } from "@/lib/format";

type Tab = "people" | "connect" | "dept" | "niche" | "inbox";

/**
 * People (round 14): one page, four tabs (round 15: members and workers have a fifth, their Inbox). Everyone opens on the tab most useful to them: a pastor on People,
 * a worker on their department, a member on Connect. Highest roles are listed first.
 */
export default function PeoplePage() {
  const { access, state, me } = useStore();
  const w = useWords();
  const [tab, setTab] = useState<Tab | null>(null);
  useEffect(() => {
    const t = new URLSearchParams(location.search).get("tab") as Tab | null;
    if (t && ["people", "connect", "dept", "niche", "inbox"].includes(t)) setTab(t);
  }, []);
  // The sidebar's Connect and Niche links change the address without reloading
  useEffect(() => {
    // (the shell only redraws when the address really changed, so this is cheap)
    const read = () => { const t = new URLSearchParams(location.search).get("tab") as Tab | null; if (t) { setTab(t); window.dispatchEvent(new Event("traqi:url")); } };
    window.addEventListener("popstate", read);
    const i = setInterval(read, 400);
    return () => { window.removeEventListener("popstate", read); clearInterval(i); };
  }, []);
  if (!access || !me) return null;
  // The pastorate, the admin and heads read their Inbox in Messages
  if (tab === "inbox" && !access.isMemberOnly) { location.replace(`/messages?tab=inbox${location.search.includes("to=") ? `&to=${new URLSearchParams(location.search).get("to")}` : ""}`); return null; }
  const everyone = viewerOf(state, access).everyone;
  const cur: Tab = tab ?? defaultTab(state, access);
  const pick = (t: Tab) => { setTab(t); history.replaceState(null, "", `/people?tab=${t}`); window.dispatchEvent(new Event("traqi:url")); };
  // Always four tabs; Your Niche shows even before the church sets one up
  const items = [
    { key: "people" as Tab, label: "People" },
    { key: "connect" as Tab, label: `Your ${connectName(state.church.profile)}` },
    { key: "dept" as Tab, label: `Your ${w.department}` },
    { key: "niche" as Tab, label: "Your Niche" },
    // Round 15: members and workers read and send messages here
    ...(access.isMemberOnly ? [{ key: "inbox" as Tab, label: "Inbox", count: unreadCount(state.inbox, me.id) || undefined }] : []),
  ];
  const brief: Record<Tab, string | null> = {
    people: null,
    connect: `Connect with people in ${state.church.name} who live around you.`,
    dept: `This is where the ${w.lower("department")} you serve in shows, with the people you serve with.`,
    niche: `${nicheName(state.church.profile)}: meet people in ${state.church.name} who work in the same field as you.`,
    inbox: `Messages from ${state.church.name}, and from anyone in it. Send a message to anyone on Traqi, or on WhatsApp when you have their number.`,
  };
  return (
    <div>
      <Tabs className="mb-5" value={cur} onChange={pick} items={items} />
      <div key={cur} className="rise">
        {brief[cur] && <p className="mb-4 text-[14.5px] text-ink-soft">{brief[cur]}</p>}
        {cur === "people" && <OfficialGroups />}
        {cur === "people" && (everyone ? <Everyone /> : <MemberPeople onDept={() => pick("dept")} />)}
        {cur === "connect" && <ConnectTab />}
        {cur === "dept" && <DeptTab />}
        {cur === "niche" && <NicheTab />}
        {cur === "inbox" && <Inbox />}
      </div>
    </div>
  );
}

/**
 * The top of People: the church's official groups (WhatsApp, Telegram or others), for everyone in the church.
 * The pastorate and the admin add and change them here.
 */
function OfficialGroups() {
  const { state, access, me, setCircleSettings } = useStore();
  const [editing, setEditing] = useState(false);
  const [links, setLinks] = useState<ChatLink[]>([]);
  const [busy, setBusy] = useState(false);
  if (!access || !me) return null;
  const profile = state.church.profile;
  const shown = profile?.official?.links ?? [];
  const canEdit = access.isPastoral || access.isAdmin;
  // People who joined through Traqi search see them only if the church allows it (as with the WhatsApp community link)
  if (isUnconfirmed(me) && !profile?.whatsappForUnconfirmed && !canEdit) return null;
  if (!shown.length && !canEdit) return null;
  const open = () => { setLinks(profile?.official?.links ?? allLinks(undefined, profile?.whatsapp)); setEditing(true); };
  const save = async () => {
    const r = readyLinks(links); if (r.error) return toast(r.error);
    setBusy(true);
    try { await setCircleSettings("official", { links: r.links }); toast("Saved"); setEditing(false); }
    catch (e) { toast(e instanceof Error ? e.message : "That didn't save. Try again."); }
    finally { setBusy(false); }
  };
  return (
    <section className="mb-5 rounded-[24px] bg-surface p-4 ring-1 ring-line md:p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[18px] font-semibold">{state.church.name}&apos;s official groups</h2>
          <p className="mt-0.5 text-[14px] text-ink-soft">{shown.length ? "Join the church's groups to get news and stay in touch." : "Add the church's official WhatsApp, Telegram or other group links. Everyone in the church will see them here."}</p>
        </div>
        {canEdit && <Button onClick={open}>{shown.length ? <><Pencil size={14} /> Edit</> : <><Plus size={14} /> Add links</>}</Button>}
      </div>
      <ChatLinkButtons className="mt-3" links={shown} />
      {editing && (
        <Sheet open onClose={() => setEditing(false)} title="The church's official groups" footer={<Button variant="primary" className="w-full py-3" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</Button>}>
          <p className="mb-3 text-[14px] text-ink-soft">Everyone in {state.church.name} sees these at the top of People. Choose WhatsApp, Telegram or Other for each.</p>
          <ChatLinksEditor value={links} onChange={setLinks} labelHint={`Name, e.g. ${state.church.name} Official`} />
        </Sheet>
      )}
    </section>
  );
}

/**
 * Members and workers see only who they need: the pastors and the admin, their Connect group's lead,
 * and (folded away) the leaders of their own department.
 */
function MemberPeople({ onDept }: { onDept: () => void }) {
  const { state, me } = useStore();
  const w = useWords();
  const key = useDirectory("key");
  const group = me ? myConnect(state, me.id) : undefined;
  const connect = useDirectory(group ? "connect" : null);
  const depts = me ? myDepts(state, me.id) : [];
  const dept = useDirectory(depts.length ? "dept" : null);
  const line = state.church.profile?.phone;
  if (!me) return null;
  const leadIds = new Set(state.circleMembers.filter((m) => group && m.circleId === group.id && m.status === "active" && m.role === "lead").map((m) => m.personId));
  // The pastorate first, then the admin, then heads of department, then the Connect lead
  const top = [...key.list.filter((x) => x.rank <= 3), ...connect.list.filter((x) => leadIds.has(x.id))]
    .filter((x, i, all) => x.id !== me.id && all.findIndex((y) => y.id === x.id) === i)
    .sort((a, b) => a.rank - b.rank || a.firstName.localeCompare(b.firstName));
  const deptLeads = dept.list.filter((x) => x.id !== me.id && x.rank <= 4);
  return (
    <div className="space-y-5">
      <PageHeader title="People" />
      <DirectoryList list={top} loading={key.loading || connect.loading} error={key.error} empty="Nobody listed yet." />
      {line && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
          <span className="min-w-0 flex-1"><b className="block">The church&apos;s line</b><span className="text-[14px] text-ink-soft">{line}</span></span>
          <a href={telLink(line)} className="rounded-xl bg-page px-3.5 py-2 text-[14px] font-semibold ring-1 ring-line">Call</a>
          <a href={waLink(line, "Hello, ")} target="_blank" rel="noreferrer" className="rounded-xl bg-[#25d366] px-3.5 py-2 text-[14px] font-semibold text-white">WhatsApp</a>
        </div>
      )}
      {depts.length > 0 && (
        <details className="group rounded-2xl bg-surface p-4 ring-1 ring-line">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
            <span><b className="block">Your {w.department}</b><span className="text-[14px] text-ink-soft">{depts.map((g) => g.name).join(", ")}</span></span>
            <ChevronDown size={18} className="shrink-0 text-muted transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-3 space-y-3">
            <DirectoryList list={deptLeads} loading={dept.loading} error={dept.error} empty={`No leaders listed for your ${w.lower("department")} yet.`} />
            <Button onClick={onDept}>Open Your {w.department}</Button>
          </div>
        </details>
      )}
      <MyDirectoryCard />
    </div>
  );
}

/** Your department, and for heads and leads: Leaders, then the Entire Church, with numbers. */
function DeptTab() {
  const { state, access } = useStore();
  const w = useWords();
  const [scope, setScope] = useState<"dept" | "leaders" | "church">("dept");
  const r = useDirectory(scope);
  if (!access) return null;
  const heads = viewerOf(state, access).heads;
  const inDept = myDepts(state, access.personId).length > 0 || heads;
  // Each department I serve in (a unit shows as itself): its About and group links
  const serving = state.groups.filter((g) => !g.tags?.includes("family") && (g.memberIds.includes(access.personId) || g.leaderIds.includes(access.personId)));
  return (
    <div className="space-y-4">
      {serving.map((g) => <DeptAboutCard key={g.id} group={g} />)}
      {heads && (
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-page p-1 ring-1 ring-line" role="tablist" aria-label="Who to show">
          {([["dept", `Your ${w.department}`], ["leaders", "Leaders"], ["church", "Entire Church"]] as const).map(([k, l]) => (
            <button type="button" role="tab" aria-selected={scope === k} key={k} onClick={() => setScope(k)} className={cx("min-h-11 rounded-xl text-[14px] font-medium", scope === k ? "bg-surface text-brand shadow-sm ring-1 ring-line" : "text-ink-soft")}>{l}</button>
          ))}
        </div>
      )}
      {/* In a department or not comes from the groups list, so a slow or failed list never says "not in one" */}
      {scope === "dept" && !inDept
        ? <p className="rounded-2xl bg-page px-4 py-6 text-center text-[14px] text-muted">You&apos;re not in a {w.lower("department")} yet. Ask to join one from Home.</p>
        : <DirectoryList {...r} />}
    </div>
  );
}

/** Pastors, the admin and everyone who already sees the whole church: the full table, as before. */
function Everyone() {
  const { access, state, updatePerson, addToGroup, put, removedPeople } = useStore();
  const [showInactive, setShowInactive] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkDept, setBulkDept] = useState(false);
  const [dupes, setDupes] = useState(false);
  const [joiners, setJoiners] = useState(false);
  const [removedOpen, setRemovedOpen] = useState(false);
  useEffect(() => { if (new URLSearchParams(location.search).get("joined")) setJoiners(true); }, []);
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<Stage | "all">("all");
  const [dept, setDept] = useState("all");
  const [branch, setBranch] = useState("all");
  const branches = state.church.profile?.branches ?? [];
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [limit, setLimit] = useState(20);

  const everyone = useMemo(() => (access?.visiblePeople() ?? []).filter((p) => !p.isChild), [access]);
  const all = everyone.filter((p) => (showInactive ? p.inactive : !p.inactive));
  const inactiveCount = everyone.filter((p) => p.inactive).length;
  const dupGroups = useMemo(() => {
    const m = new Map<string, Person[]>();
    everyone.filter((p) => !p.inactive && digits(p.phone).length >= 10).forEach((p) => { const k = digits(p.phone).slice(-10); m.set(k, [...(m.get(k) ?? []), p]); });
    return [...m.values()].filter((g) => g.length > 1);
  }, [everyone]);
  const canEditAll = access?.can("people.edit") ?? false;
  const toggle = (id: string) => { const n = new Set(picked); if (n.has(id)) n.delete(id); else n.add(id); setPicked(n); };
  const groupsOf = (id: string) => state.groups.filter((g) => g.kind === "department" && g.memberIds.includes(id));

  const list = all
    .filter((p) => stage === "all" || p.stage === stage)
    .filter((p) => branch === "all" || (branch === "hq" ? !p.branchId : p.branchId === branch))
    .filter((p) => dept === "all" || state.groups.some((g) => (g.id === dept || g.parentId === dept) && g.memberIds.includes(p.id)))
    // By name, phone or area, and now by title, department, group, profession or skill too
    .filter((p) => !q || q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => `${p.firstName} ${p.lastName} ${p.phone} ${p.location ?? ""} ${findText(p.id)}`.toLowerCase().includes(w)))
    // The pastorate first, then the admin, then heads of department, then everyone else by name
    .map((p) => ({ p, r: rankOf(state, p.id) }))
    .sort((a, b) => a.r - b.r || a.p.firstName.localeCompare(b.p.firstName))
    .map((x) => x.p);

  // A person's titles, departments, groups and skills, for the search box
  function findText(id: string) { const p = state.people.find((x) => x.id === id); return p && access ? searchTextOf(state, p) : ""; }
  const counts = STAGES_NOW().map((s) => ({ ...s, n: all.filter((p) => p.stage === s.key).length }));
  if (!access) return null;

  return (
    <div>
      <PageHeader
        title="People"
        sub={`${all.length} people ${access.perms.get("people.view") === "church" ? `at ${state.church.name}` : "in your care"}`}
        actions={access.can("people.edit") || canDownloadAll(access) ? (
          <>
            {canDownloadAll(access) && <DownloadButton what="People" sheets={() => [peopleSheet(state, access, list)]} />}
            {access.can("people.edit") && <Button variant="ghost" onClick={() => setSharing(true)}><Link2 size={16} /> Update-details link</Button>}
            {access.can("people.edit") && <Link href="/people/import" className="inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium text-ink-soft hover:bg-ink/5"><Upload size={16} /> Import from Excel</Link>}
          </>
        ) : undefined}
      />

      {/* Journey distribution doubles as the stage filter */}
      <section className="mb-6 rounded-2xl bg-surface p-5 ring-1 ring-line">
        <div className="flex h-4 gap-1 overflow-hidden rounded-full">
          {counts.filter((c) => c.n > 0).map((c) => (
            <button type="button" key={c.key} onClick={() => setStage(stage === c.key ? "all" : c.key)} tabIndex={-1} aria-hidden
              className={cx("h-full transition-opacity", c.tone, stage !== "all" && stage !== c.key && "opacity-25")} style={{ flexGrow: c.n }} />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-1 gap-y-1">
          {counts.map((c) => (
            <button type="button" key={c.key} onClick={() => setStage(stage === c.key ? "all" : c.key)} aria-pressed={stage === c.key}
              className={cx("flex min-h-10 items-center gap-2 rounded-xl px-2.5 text-sm", stage === c.key ? "bg-brand-soft font-semibold text-ink" : "text-ink-soft hover:bg-page hover:text-ink")}>
              <span className={cx("size-2.5 rounded-full", c.tone)} />{c.label}<span className="num text-muted">{c.n}</span>
            </button>
          ))}
          {stage !== "all" && <button type="button" onClick={() => setStage("all")} className="min-h-10 px-2.5 text-sm font-medium text-brand">Show everyone</button>}
        </div>
      </section>

      {(canEditAll || access.confirmsJoiners) && everyone.some(isUnconfirmed) && (
        <button type="button" onClick={() => setJoiners(true)} className="mb-3 flex w-full items-center gap-3 rounded-2xl bg-brand-soft px-4 py-3 text-left text-[14px] text-brand ring-1 ring-brand/20">
          <UserPlus size={17} /> <span className="flex-1"><b>{everyone.filter(isUnconfirmed).length} new {everyone.filter(isUnconfirmed).length === 1 ? "person" : "people"}</b> joined by themselves. They can already use Traqi; confirm them to add them to your records.</span><span className="font-semibold">Review</span>
        </button>
      )}
      {access.removesEntries && removedPeople.length > 0 && (
        <button type="button" onClick={() => setRemovedOpen(true)} className="mb-3 flex w-full items-center gap-3 rounded-2xl bg-page px-4 py-3 text-left text-[14px] text-ink-soft ring-1 ring-line">
          <Trash2 size={17} /> <span className="flex-1"><b className="text-ink">{removedPeople.length} removed</b> in the last 30 days. See why, or restore.</span><span className="font-semibold text-brand">Removed</span>
        </button>
      )}
      <RemovedSheet open={removedOpen} onClose={() => setRemovedOpen(false)} />
      {canEditAll && dupGroups.length > 0 && (
        <button type="button" onClick={() => setDupes(true)} className="mb-4 flex w-full items-center gap-3 rounded-2xl bg-glow-soft px-4 py-3 text-left text-[14px] text-glow-ink">
          <CopyIcon size={17} /> <span className="flex-1"><b>{dupGroups.length} possible duplicate{dupGroups.length > 1 ? "s" : ""}</b>: people sharing a phone number. Check and merge.</span><span className="font-semibold">Review</span>
        </button>
      )}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input className={cx(inputCls, "bg-surface pl-10")} placeholder="Search a name, phone, area, title, department, group or skill" value={q} onChange={(e) => { setQ(e.target.value); setLimit(20); }} />
        </div>
        {branches.length > 0 && (
          <select className={cx(inputCls, "bg-surface sm:w-52")} value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Branch">
            <option value="all">All branches</option><option value="hq">Headquarters</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <select className={cx(inputCls, "bg-surface sm:w-64")} value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department">
          <option value="all">All departments</option>
          {state.groups.filter((g) => g.kind === "department").map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        {inactiveCount > 0 && <button type="button" onClick={() => setShowInactive(!showInactive)} className={cx("shrink-0 rounded-xl px-3.5 py-2 text-sm ring-1", showInactive ? "bg-deep text-white ring-deep" : "bg-surface text-ink-soft ring-line")}>{showInactive ? "Showing not active" : `Not active (${inactiveCount})`}</button>}
      </div>

      {list.length === 0 ? (
        <Empty title="No one matches" body="Try a different name, or clear the stage and department filters." />
      ) : (
        <div className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
          <table className="w-full text-left text-[14.5px]">
            <thead className="hidden border-b border-line text-[13px] text-muted md:table-header-group">
              <tr>
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="px-3 py-3 font-medium">Journey</th>
                <th className="px-3 py-3 font-medium">Department</th>
                <th className="px-5 py-3 font-medium text-right">Last seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.slice(0, limit).map((p) => {
                const gs = groupsOf(p.id);
                return (
                  <tr key={p.id} className="group hover:bg-page/60">
                    <td className="px-4 py-3 md:px-5">
                      <span className="flex items-center gap-3">
                        {canEditAll && <button type="button" onClick={() => toggle(p.id)} aria-label={`Select ${fullName(p)}`} className={cx("hidden size-5 shrink-0 items-center justify-center rounded-md md:flex", picked.has(p.id) ? "bg-brand text-white" : "ring-2 ring-line opacity-0 group-hover:opacity-100", picked.size > 0 && "opacity-100")}>{picked.has(p.id) && <Check size={13} />}</button>}
                        <Link href={`/people/${p.id}`} className="flex min-w-0 items-center gap-3">
                          <Avatar person={p} size={40} />
                          <span className="min-w-0">
                            <span className="block truncate font-medium group-hover:text-brand">{fullName(p)}</span>
                            <span className="flex items-center gap-1.5 truncate text-[13px] text-muted"><span className={cx("size-2 shrink-0 rounded-full md:hidden", stageInfo(p.stage).tone)} />{access.canSeeContacts(p) ? p.phone : p.location}{p.inactive && " · not active"}</span>
                          </span>
                        </Link>
                      </span>
                    </td>
                    <td className="hidden px-3 py-3 md:table-cell"><StageChip stage={p.stage} /></td>
                    <td className="hidden max-w-48 truncate px-3 py-3 text-ink-soft md:table-cell">{gs.map((g) => g.name).join(", ") || <span className="text-muted">None yet</span>}</td>
                    <td className={cx("px-4 py-3 text-right text-[13px] md:px-5", p.missedInARow >= 3 ? "font-medium text-alert" : "text-muted")}>
                      {p.lastSeen ? shortDate(p.lastSeen) : "Not yet"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {list.length > limit && (
            <button type="button" onClick={() => setLimit(limit + 20)} className="w-full border-t border-line px-5 py-3.5 text-sm font-medium text-brand hover:bg-brand-soft/50">
              Show more <span className="font-normal text-muted">({limit} of {list.length})</span>
            </button>
          )}
        </div>
      )}
      {picked.size > 0 && (
        <div className="toast fixed inset-x-0 bottom-24 z-40 mx-auto flex w-fit items-center gap-2 rounded-2xl bg-deep p-2 pl-4 text-sm text-white shadow-2xl md:bottom-8">
          <span className="font-medium">{picked.size} selected</span>
          <button type="button" onClick={() => setBulkDept(true)} className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 hover:bg-white/20"><Users size={15} /> Add to department</button>
          <button type="button" onClick={() => { const ids = [...picked]; const at = new Date().toISOString(); ids.forEach((id) => updatePerson(id, { inactive: { reason: "other", at } })); setPicked(new Set()); toast(`${ids.length} marked not active`, { undo: () => ids.forEach((id) => updatePerson(id, { inactive: undefined })) }); }} className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 hover:bg-white/20"><UserMinus size={15} /> Not active</button>
          <button type="button" onClick={() => setPicked(new Set())} className="rounded-xl p-1.5 hover:bg-white/10" aria-label="Clear selection"><X size={16} /></button>
        </div>
      )}
      <JoinersSheet open={joiners} onClose={() => setJoiners(false)} />
      <Sheet open={bulkDept} onClose={() => setBulkDept(false)} title={`Add ${picked.size} people to a department`}>
        <div className="grid gap-2">{state.groups.filter((g) => g.kind === "department").map((g) => (
          <button type="button" key={g.id} onClick={() => { picked.forEach((id) => addToGroup(g.id, id)); toast(`${picked.size} added to ${g.name}`); setPicked(new Set()); setBulkDept(false); }} className="rounded-2xl bg-surface px-4 py-3 text-left ring-1 ring-line hover:ring-brand"><b className="block font-medium">{g.name}</b><span className="text-[13px] text-muted">{g.memberIds.length} people</span></button>
        ))}</div>
      </Sheet>
      <Sheet open={dupes} onClose={() => setDupes(false)} title="Possible duplicates">
        <p className="mb-4 text-sm text-ink-soft">These people share a phone number. Keep the right one, and Traqi moves the other&apos;s details, departments and attendance across.</p>
        <div className="space-y-4">{dupGroups.map((g) => (
          <div key={g[0].id} className="rounded-2xl p-3 ring-1 ring-line">
            {g.map((keep) => (
              <div key={keep.id} className="flex items-center gap-3 py-1.5">
                <Avatar person={keep} size={34} /><span className="min-w-0 flex-1"><b className="block truncate text-[14px] font-medium">{fullName(keep)}</b><span className="text-[12px] text-muted">{stageInfo(keep.stage).label} · first visit {shortDate(keep.firstVisit)}</span></span>
                <Button onClick={() => {
                  g.filter((x) => x.id !== keep.id).forEach((other) => {
                    const fill: Partial<Person> = {};
                    (["whatsapp", "email", "birthday", "location", "occupation", "householdId", "anniversary", "photo"] as const).forEach((k) => { if (!keep[k] && other[k]) (fill as Record<string, unknown>)[k] = other[k]; });
                    updatePerson(keep.id, fill);
                    state.groups.filter((x) => x.memberIds.includes(other.id)).forEach((x) => addToGroup(x.id, keep.id));
                    state.attendance.filter((a) => a.personId === other.id).forEach((a) => put("attendance", { ...a, personId: keep.id }));
                    updatePerson(other.id, { inactive: { reason: "other", note: `Merged into ${fullName(keep)}`, at: new Date().toISOString() } });
                  });
                  toast(`Merged into ${keep.firstName}`);
                }}>Keep this one</Button>
              </div>
            ))}
          </div>
        ))}</div>
      </Sheet>
      <Sheet open={sharing} onClose={() => setSharing(false)} title="Ask everyone to update their details">
        <p className="text-ink-soft">Post this link in your church WhatsApp groups or show the code on screen. Each person confirms their phone number, then fills in what&apos;s missing.</p>
        <div className="mt-5 flex justify-center rounded-3xl bg-page p-5"><QR value={typeof location !== "undefined" ? `${location.origin}/update` : "/update"} size={200} /></div>
        <div className="mt-4 flex items-center gap-2 rounded-xl bg-page p-2 pl-3.5 ring-1 ring-line">
          <span className="flex-1 truncate text-sm">{typeof location !== "undefined" ? `${location.origin}/update` : "/update"}</span>
          <Button onClick={async () => { if (await copyText(`${location.origin}/update`)) { setCopied(true); setTimeout(() => setCopied(false), 1800); } }}>{copied ? "Copied" : "Copy"}</Button>
        </div>
        <Link href="/update" className="mt-4 inline-block text-sm font-medium text-brand">See what members see</Link>
      </Sheet>
    </div>
  );
}
