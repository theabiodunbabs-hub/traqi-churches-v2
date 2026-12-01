"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Search, UserPlus, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { invitePeople } from "@/lib/live";
import { demoFeed, inviterLine } from "@/lib/invites";
import { fullName } from "@/lib/format";
import type { ChurchEvent, Registration } from "@/lib/types";
import { Button, Sheet, cx, inputCls, toast } from "./ui";

/** Home: "You invited Ada Obi for Rise 2026. Yes or No?", and the registrations just credited to this person. */
export function InviteAsks({ className }: { className?: string }) {
  const { state, me, answerInvite } = useStore();
  const [busy, setBusy] = useState("");
  const feed = useMemo(() => (me ? state.inviteFeed ?? demoFeed(state, me.id) : { asks: [], credits: [] }), [state, me]);
  if (!me || (!feed.asks.length && !feed.credits.length)) return null;
  const answer = async (id: string, yes: boolean) => {
    setBusy(id);
    try { await answerInvite(id, yes); toast(yes ? "Thank you. It counts for you." : "Thank you for telling us."); }
    catch (x) { toast(x instanceof Error ? x.message : "That didn't work. Try again."); }
    setBusy("");
  };
  const names = feed.credits.slice(0, 3).map((c) => c.name);
  return (
    <div id="invites" className={cx("space-y-3", className)}>
      {feed.asks.map((a) => (
        <div key={a.regId} className="card border-l-4 border-glow p-4">
          <p className="text-[16px] font-semibold">You invited {a.name}{a.more ? ` and ${a.more} more` : ""} for {a.event}. Yes or No?</p>
          {a.typed && <p className="mt-0.5 text-[13.5px] text-ink-soft">They typed “{a.typed}” as the person who invited them.</p>}
          <div className="mt-3 flex gap-2">
            <Button variant="primary" disabled={!!busy} onClick={() => void answer(a.regId, true)}><Check size={15} /> Yes</Button>
            <Button disabled={!!busy} onClick={() => void answer(a.regId, false)}><X size={15} /> No</Button>
          </div>
        </div>
      ))}
      {feed.credits.length > 0 && (
        <div className="card flex items-center gap-3 p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-good-soft text-good"><UserPlus size={19} /></span>
          <span className="min-w-0 flex-1 text-[14px]"><b className="block">{feed.credits.length} {feed.credits.length === 1 ? "person" : "people"} you invited registered in the last two weeks</b>
            <span className="block truncate text-ink-soft">{names.join(", ")}{feed.credits.length > 3 ? ` and ${feed.credits.length - 3} more` : ""}</span></span>
        </div>
      )}
    </div>
  );
}

/** The committee and editors correct who invited someone. */
export function CorrectInviter({ e, reg, onClose }: { e: ChurchEvent; reg: Registration; onClose: () => void }) {
  const { state, mode, correctInviter } = useStore();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ id: string; name: string; dept?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) { setFound([]); return; }
    if (mode !== "live") {
      setFound(state.people.filter((p) => !p.inactive && `${p.firstName} ${p.lastName} ${p.firstName}`.toLowerCase().includes(t)).slice(0, 12)
        .map((p) => ({ id: p.id, name: fullName(p), dept: state.groups.find((g) => g.memberIds.includes(p.id))?.name })));
      return;
    }
    const id = setTimeout(() => { invitePeople(state.church.id!, e.id, t).then(setFound).catch(() => setFound([])); }, 250);
    return () => clearTimeout(id);
  }, [q, mode, state.people, state.groups, state.church.id, e.id]);
  const save = async (p?: { id: string; name: string }) => {
    setBusy(true);
    try { await correctInviter(reg.id, p); toast(p ? `${p.name} is now the inviter` : "Now a direct registration"); onClose(); }
    catch (x) { toast(x instanceof Error ? x.message : "That didn't work. Try again."); setBusy(false); }
  };
  return (
    <Sheet open onClose={onClose} title={`Who invited ${reg.name}?`}>
      <p className="mb-3 text-[14px] text-ink-soft">Now: {inviterLine(reg) || "direct, nobody recorded"}. The change is kept in the activity log.</p>
      <div className="relative"><Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" /><input autoFocus className={cx(inputCls, "pl-10")} value={q} onChange={(x) => setQ(x.target.value)} placeholder="Search a name in the church, e.g. Chucks Adeyemi" autoComplete="off" /></div>
      <ul className="mt-3 divide-y divide-line">{found.filter((p) => p.id !== reg.personId).map((p) => (
        <li key={p.id}><button type="button" disabled={busy} onClick={() => void save(p)} className="flex w-full items-center justify-between gap-3 px-1 py-3 text-left hover:bg-page"><b className="font-medium">{p.name}</b><span className="truncate text-[13px] text-muted">{p.dept}</span></button></li>
      ))}</ul>
      {q.trim().length >= 2 && !found.length && <p className="py-4 text-center text-sm text-muted">Nobody found with that name.</p>}
      {(reg.invitedById || reg.inviteAsk) && <Button className="mt-4 w-full" disabled={busy} onClick={() => void save()}>Nobody invited them (direct)</Button>}
    </Sheet>
  );
}
