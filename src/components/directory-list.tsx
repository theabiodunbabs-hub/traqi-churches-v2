"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Phone, Search, Tags } from "lucide-react";
import { useStore } from "@/lib/store";
import { peopleDirectory } from "@/lib/live";
import { directory, isKeyPerson, type DirEntry, type DirScope } from "@/lib/directory";
import { telLink, waLink } from "@/lib/format";
import { WhatsAppIcon } from "./care";
import { Toggle, cx, inputCls, toast } from "./ui";

/** A list the database works out for whoever is asking (live), or the same rules on this device's data (demo). */
export function useDirectory(scope: DirScope | null, q?: string, circleId?: string) {
  const { state, access, mode } = useStore();
  const [live, setLive] = useState<{ key: string; list: DirEntry[]; error?: string } | null>(null);
  const key = `${scope}|${q ?? ""}|${circleId ?? ""}`;
  useEffect(() => {
    if (mode !== "live" || !scope || !state.church.id) return;
    let off = false;
    const t = setTimeout(() => {
      peopleDirectory(state.church.id!, scope, q, circleId).then((list) => { if (!off) setLive({ key, list }); })
        .catch((e) => { if (!off) setLive({ key, list: [], error: e instanceof Error ? e.message : "Couldn't load the list." }); });
    }, scope === "search" ? 300 : 0);
    return () => { off = true; clearTimeout(t); };
  }, [mode, scope, q, circleId, state.church.id, key]);
  if (!scope || !access) return { list: [] as DirEntry[], loading: false };
  if (mode === "live") return live?.key === key ? { list: live.list, loading: false, error: live.error } : { list: [] as DirEntry[], loading: true };
  try { return { list: directory(state, access, scope, q, circleId), loading: false }; }
  catch (e) { return { list: [] as DirEntry[], loading: false, error: e instanceof Error ? e.message : "Not allowed" }; }
}

const initials = (e: DirEntry) => `${e.firstName[0] ?? ""}${e.lastName[0] ?? ""}`.toUpperCase();

/** People as the directory shows them: highest roles first, titles and groups, a number only when allowed. */
export function DirectoryList({ list, loading, error, empty = "Nobody here yet.", note }: { list: DirEntry[]; loading?: boolean; error?: string; empty?: string; note?: (e: DirEntry) => string | undefined }) {
  const { access, state } = useStore();
  const [limit, setLimit] = useState(40);
  if (loading) return <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16 rounded-2xl" />)}</div>;
  if (error) return <p className="rounded-2xl bg-alert-soft px-4 py-3 text-[14px] text-alert" role="alert">{error}</p>;
  if (!list.length) return <p className="rounded-2xl bg-page px-4 py-6 text-center text-[14px] text-muted">{empty}</p>;
  const opens = new Set((access?.visiblePeople() ?? []).map((p) => p.id));
  return (
    <div className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
      <ul className="divide-y divide-line">{list.slice(0, limit).map((e) => {
        const photo = e.photo ?? state.people.find((p) => p.id === e.id)?.photo;
        const sub = [e.depts.join(", "), e.connect, e.niches.map((n) => (n.role ? `${n.role} (${n.name})` : n.name)).join(", "), note?.(e)].filter(Boolean).join(" · ");
        const name = <span className="block truncate font-medium">{e.firstName} {e.lastName}</span>;
        return (
          <li key={e.id} className="flex items-center gap-3 px-4 py-3">
            {photo ? <img src={photo} alt="" className="size-11 shrink-0 rounded-full object-cover" /> : <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft font-display text-[15px] font-semibold text-brand">{initials(e)}</span>}
            <span className="min-w-0 flex-1">
              {opens.has(e.id) ? <Link href={`/people/${e.id}`} className="hover:text-brand">{name}</Link> : name}
              {e.titles.length > 0 && <span className="mt-0.5 flex flex-wrap gap-1">{e.titles.slice(0, 3).map((t) => <span key={t} className="rounded-full bg-brand-soft px-2 py-0.5 text-[11.5px] font-medium text-brand">{t}</span>)}</span>}
              {sub && <span className="block truncate text-[12.5px] text-muted">{sub}</span>}
              {!!e.skills?.length && <span className="flex items-center gap-1 truncate text-[12.5px] text-ink-soft"><Tags size={12} className="shrink-0" />{e.skills.join(", ")}</span>}
            </span>
            {e.phone && e.id !== access?.personId && (
              <span className="flex shrink-0 gap-1.5">
                <a href={telLink(e.phone)} className="flex size-10 items-center justify-center rounded-xl bg-page text-ink-soft ring-1 ring-line hover:text-brand" aria-label={`Call ${e.firstName}`} title={e.phone}><Phone size={16} /></a>
                <a href={waLink(e.phone, `Hello ${e.firstName}, `)} target="_blank" rel="noreferrer" className="flex size-10 items-center justify-center rounded-xl bg-[#25d366] text-white" aria-label={`WhatsApp ${e.firstName}`}><WhatsAppIcon size={16} /></a>
              </span>
            )}
          </li>
        );
      })}</ul>
      {list.length > limit && <button type="button" onClick={() => setLimit(limit + 40)} className="w-full border-t border-line px-5 py-3 text-sm font-medium text-brand hover:bg-brand-soft/50">Show more <span className="font-normal text-muted">({limit} of {list.length})</span></button>}
    </div>
  );
}

/** Search everyone by name, title, department, Connect group, niche role or skill. Numbers stay private unless allowed. */
export function DirectorySearch({ placeholder, autoFocus }: { placeholder?: string; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const r = useDirectory(q.trim().length >= 2 ? "search" : null, q.trim());
  return (
    <div className="space-y-3">
      <div className="relative"><Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input autoFocus={autoFocus} className={cx(inputCls, "bg-surface pl-10")} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder ?? "Search a name, title, department, group, profession or skill"} aria-label="Search people" />
      </div>
      {q.trim().length >= 2 && <DirectoryList {...r} empty="Nobody matches. Try another word, e.g. a title like “Associate Pastor” or a skill like “Excel”." />}
    </div>
  );
}

/** What others see about me: skills, the skills search, and (for key people) my number. */
export function MyDirectoryCard() {
  const { state, me, updatePerson } = useStore();
  const [skill, setSkill] = useState("");
  if (!me) return null;
  const key = isKeyPerson(state, me.id);
  const skills = me.skills ?? [];
  const save = (patch: Parameters<typeof updatePerson>[1]) => updatePerson(me.id, patch, "self");
  const add = () => { const s = skill.trim(); if (!s) return; if (!skills.some((x) => x.toLowerCase() === s.toLowerCase())) save({ skills: [...skills, s] }); setSkill(""); };
  return (
    <div className="rounded-2xl bg-surface p-4 ring-1 ring-line">
      <p className="font-display text-[16px] font-semibold">How others find me</p>
      <p className="mt-0.5 text-[13px] text-ink-soft">Your skills help people in the church find the right person, e.g. “project management” or “Excel”.</p>
      <div className="mt-3 flex flex-wrap gap-1.5">{skills.map((s) => (
        <button type="button" key={s} onClick={() => save({ skills: skills.filter((x) => x !== s) })} className="rounded-full bg-page px-3 py-1.5 text-[13px] ring-1 ring-line hover:ring-alert" aria-label={`Remove ${s}`}>{s} ×</button>
      ))}</div>
      <div className="mt-2 flex gap-2"><input className={inputCls} value={skill} onChange={(e) => setSkill(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} placeholder="Add a skill, e.g. Excel" /><button type="button" onClick={add} className="shrink-0 rounded-xl bg-brand px-4 text-[14px] font-semibold text-white">Add</button></div>
      <label className="mt-3 flex items-center justify-between gap-3 text-[14px]"><span>Show me in skills search</span><Toggle label="Show me in skills search" on={me.prefs?.inSkillSearch !== false} onChange={(v) => save({ prefs: { ...(me.prefs ?? {}), inSkillSearch: v } })} /></label>
      {key && <label className="mt-2 flex items-center justify-between gap-3 text-[14px]"><span>Show my number to members, workers and leaders<span className="block text-[12.5px] text-muted">Off: they see the church&apos;s line instead.</span></span><Toggle label="Show my number" on={!!me.prefs?.showNumber} onChange={(v) => { save({ prefs: { ...(me.prefs ?? {}), showNumber: v } }); toast(v ? "Your number now shows to everyone in the church" : "Your number is hidden from members"); }} /></label>}
    </div>
  );
}
