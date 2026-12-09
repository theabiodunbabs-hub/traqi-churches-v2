"use client";

/**
 * The Inbox (round 15). Everyone has one: the pastorate, the admin and heads find it in Messages; members and workers
 * as the last tab of People. Messages sent to many arrive here too. Any member can message any other member in Traqi;
 * WhatsApp is offered only when the round 14 rules already show that person's number to this viewer.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Inbox as InboxIcon, Megaphone, PenSquare, Search, Send } from "lucide-react";
import { useStore } from "@/lib/store";
import { inboxLive } from "@/lib/live";
import { entryFor, type DirEntry } from "@/lib/directory";
import { ago, fullName, waLink } from "@/lib/format";
import type { InboxItem } from "@/lib/types";
import { useDirectory } from "./directory-list";
import { WhatsAppIcon } from "./care";
import { Button, Empty, Sheet, cx, inputCls, toast } from "./ui";

/** Messages waiting to be read by this person. */
export const unreadCount = (inbox: InboxItem[], meId?: string) => (meId ? inbox.filter((i) => i.personId === meId && !i.readAt).length : 0);

/** Checks the database for new messages now and then (live only), so the badge and the Inbox stay fresh. */
export function useInboxPoll(every = 60000) {
  const { mode, state, absorb, ready } = useStore();
  const church = state.church.id;
  useEffect(() => {
    if (mode !== "live" || !church || !ready) return;
    let off = false;
    const pull = () => { if (document.visibilityState === "visible") inboxLive(church).then((x) => { if (!off && x.length) absorb("inbox", x); }).catch(() => {}); };
    pull();
    const t = setInterval(pull, every);
    return () => { off = true; clearInterval(t); };
    // absorb changes on every render; the church and the mode are what matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, church, ready, every]);
}

type Thread = { other: string; name: string; items: InboxItem[]; last: InboxItem; unread: number };

export function Inbox() {
  const { state, me, access, put, putMany, newId } = useStore();
  useInboxPoll(30000);
  const [open, setOpen] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [known, setKnown] = useState<Record<string, { name: string; phone?: string }>>({});
  // ?to=<person> opens a new message to them
  useEffect(() => {
    const to = new URLSearchParams(location.search).get("to");
    if (!to || !me || to === me.id) return;
    const p = state.people.find((x) => x.id === to);
    if (p) { setKnown((k) => ({ ...k, [to]: { name: fullName(p) } })); setOpen(to); }
    // only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const threads = useMemo<Thread[]>(() => {
    if (!me) return [];
    const by = new Map<string, InboxItem[]>();
    for (const i of state.inbox) {
      if (i.personId !== me.id && i.fromId !== me.id) continue;
      const other = i.fromId === me.id ? i.personId : i.fromId ?? "church";
      by.set(other, [...(by.get(other) ?? []), i]);
    }
    return [...by.entries()].map(([other, items]) => {
      const sorted = items.sort((a, b) => a.at.localeCompare(b.at));
      const last = sorted[sorted.length - 1];
      const theirs = sorted.find((i) => i.fromId === other);
      const mine = sorted.find((i) => i.personId === other);
      return { other, items: sorted, last, unread: sorted.filter((i) => i.personId === me.id && !i.readAt).length,
        name: theirs?.fromName || mine?.toName || known[other]?.name || fullName(state.people.find((p) => p.id === other)) || "Someone" };
    }).sort((a, b) => b.last.at.localeCompare(a.last.at));
  }, [state.inbox, state.people, me, known]);

  if (!me || !access) return null;
  const phoneOf = (id: string) => {
    if (known[id]?.phone) return known[id].phone;
    const p = state.people.find((x) => x.id === id);
    return p && !p.isChild ? entryFor(state, p, access).phone : undefined;
  };
  const cur = open ? threads.find((t) => t.other === open) ?? { other: open, name: known[open]?.name ?? fullName(state.people.find((p) => p.id === open)) ?? "", items: [], last: undefined, unread: 0 } : null;

  const sendTo = (to: string, name: string, body: string) => {
    if (!body.trim()) return false;
    put("inbox", { id: newId("ib"), personId: to, fromId: me.id, fromName: fullName(me), toName: name, body: body.trim(), at: new Date().toISOString() });
    return true;
  };
  const markRead = (t: { items: InboxItem[] }) => {
    const unread = t.items.filter((i) => i.personId === me.id && !i.readAt);
    if (unread.length) putMany("inbox", unread.map((i) => ({ ...i, readAt: new Date().toISOString() })));
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
      <section className={cx("rounded-[24px] bg-surface p-3 ring-1 ring-line", cur && "hidden lg:block")}>
        <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-1">
          <h2 className="font-display text-[18px] font-semibold">Inbox</h2>
          <Button variant="primary" onClick={() => setComposing(true)}><PenSquare size={15} /> New message</Button>
        </div>
        {threads.length === 0 ? (
          <Empty title="No messages yet" body="Messages from your church, and from anyone in it, arrive here. Send someone a message on Traqi or WhatsApp." icon={<InboxIcon size={26} />} />
        ) : (
          <ul className="space-y-1">
            {threads.map((t) => (
              <li key={t.other}>
                <button type="button" onClick={() => { setOpen(t.other); markRead(t); }} className={cx("flex w-full items-start gap-3 rounded-2xl p-3 text-left transition", open === t.other ? "bg-brand-soft" : "hover:bg-page")}>
                  <span className={cx("flex size-10 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold", t.last.messageId ? "bg-deep text-white" : "bg-page text-ink-soft ring-1 ring-line")}>
                    {t.last.messageId ? <Megaphone size={16} /> : t.name.split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><b className={cx("truncate text-[15px]", t.unread ? "font-semibold" : "font-medium")}>{t.name}</b><span className="ml-auto shrink-0 text-[12px] text-muted">{ago(t.last.at)}</span></span>
                    <span className={cx("block truncate text-[13.5px]", t.unread ? "text-ink" : "text-muted")}>{t.last.fromId === me.id ? "You: " : ""}{t.last.title ? `${t.last.title}: ` : ""}{t.last.body}</span>
                  </span>
                  {t.unread > 0 && <span className="mt-1 flex min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[12px] font-bold leading-5 text-white">{t.unread}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {cur ? <ThreadView key={cur.other} name={cur.name} other={cur.other} items={cur.items} meId={me.id} phone={cur.other === "church" ? undefined : phoneOf(cur.other)}
        onBack={() => setOpen(null)} onSend={(body) => sendTo(cur.other, cur.name, body)} />
        : <section className="hidden items-center justify-center rounded-[24px] bg-surface p-10 text-center ring-1 ring-line lg:flex"><p className="text-ink-soft">Choose a conversation, or start a new message.</p></section>}

      {composing && <NewMessage onClose={() => setComposing(false)} onPick={(e) => { setKnown((k) => ({ ...k, [e.id]: { name: `${e.firstName} ${e.lastName}`, phone: e.phone } })); setOpen(e.id); setComposing(false); }} />}
    </div>
  );
}

function ThreadView({ name, other, items, meId, phone, onBack, onSend }: { name: string; other: string; items: InboxItem[]; meId: string; phone?: string; onBack: () => void; onSend: (body: string) => boolean }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [items.length]);
  const canReply = other !== "church";
  return (
    <section className="flex min-h-[60vh] flex-col rounded-[24px] bg-surface ring-1 ring-line">
      <header className="flex items-center gap-2 border-b border-line p-3">
        <button type="button" onClick={onBack} className="rounded-lg p-2 hover:bg-page lg:hidden" aria-label="Back to Inbox"><ArrowLeft size={18} /></button>
        <b className="min-w-0 flex-1 truncate text-[16px]">{name}</b>
        {phone && <a href={waLink(phone, text || `Hello ${name.split(" ")[0]}, `)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-[#e7f8ee] px-3 py-2 text-[13.5px] font-medium text-[#0f7a3d] hover:bg-[#d6f3e2]"><WhatsAppIcon size={15} /> WhatsApp</a>}
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto p-4" style={{ maxHeight: "60vh" }}>
        {items.length === 0 && <p className="py-8 text-center text-[14px] text-muted">Say hello to {name.split(" ")[0] || "them"}. Your message arrives in their Inbox on Traqi.</p>}
        {items.map((i) => {
          const mine = i.fromId === meId;
          return (
            <div key={i.id} className={cx("flex", mine ? "justify-end" : "justify-start")}>
              <div className={cx("max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[14.5px] leading-relaxed", mine ? "rounded-br-md bg-brand text-white" : "rounded-bl-md bg-page ring-1 ring-line")}>
                {i.messageId && <p className={cx("mb-1 flex items-center gap-1 text-[11.5px] font-semibold uppercase tracking-wide", mine ? "text-white/80" : "text-brand")}><Megaphone size={12} /> Message to the church</p>}
                {i.title && <p className="font-semibold">{i.title}</p>}
                <p className="whitespace-pre-line">{i.body}</p>
                <p className={cx("mt-1 text-right text-[11.5px]", mine ? "text-white/70" : "text-muted")}>{ago(i.at)}{mine && i.readAt ? " · Read" : ""}</p>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {canReply && (
        <div className="flex items-end gap-2 border-t border-line p-3">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} className={cx(inputCls, "min-h-[44px] flex-1 resize-none")} placeholder={`Message ${name.split(" ")[0] || ""} on Traqi`}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (onSend(text)) setText(""); } }} />
          <Button variant="primary" disabled={!text.trim()} onClick={() => { if (onSend(text)) { setText(""); toast("Sent"); } }}><Send size={15} /> Send</Button>
        </div>
      )}
    </section>
  );
}

/** Find anyone in the church (as the People search shows them) to message. */
function NewMessage({ onClose, onPick }: { onClose: () => void; onPick: (e: DirEntry) => void }) {
  const { me } = useStore();
  const [q, setQ] = useState("");
  const { list, loading, error } = useDirectory(q.trim().length >= 2 ? "search" : null, q.trim());
  const people = list.filter((e) => e.id !== me?.id).slice(0, 30);
  return (
    <Sheet open onClose={onClose} title="New message">
      <label className="relative block">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input autoFocus className={cx(inputCls, "pl-9")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, department or skill" aria-label="Search people" />
      </label>
      <div className="mt-3 space-y-1">
        {q.trim().length < 2 ? <p className="px-1 text-[14px] text-muted">Type at least 2 letters of their name.</p>
          : loading ? <p className="px-1 text-[14px] text-muted">Searching…</p>
          : error ? <p className="px-1 text-[14px] text-alert">{error}</p>
          : people.length === 0 ? <p className="px-1 text-[14px] text-muted">Nobody found.</p>
          : people.map((e) => (
            <button type="button" key={e.id} onClick={() => onPick(e)} className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left hover:bg-page">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-page text-[13px] font-semibold ring-1 ring-line">{`${e.firstName[0] ?? ""}${e.lastName[0] ?? ""}`.toUpperCase()}</span>
              <span className="min-w-0 flex-1"><b className="block truncate text-[15px] font-medium">{e.firstName} {e.lastName}</b><span className="block truncate text-[12.5px] text-muted">{[...e.titles, ...e.depts].slice(0, 2).join(" · ") || "Member"}</span></span>
              {e.phone && <span className="text-[#0f7a3d]" title="WhatsApp available"><WhatsAppIcon size={15} /></span>}
            </button>
          ))}
      </div>
    </Sheet>
  );
}
