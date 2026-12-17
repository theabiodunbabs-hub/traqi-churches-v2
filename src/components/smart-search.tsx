"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Clock, CornerDownLeft, Lightbulb, Search, Sparkles, X, Zap } from "lucide-react";
import { useStore } from "@/lib/store";
import { allowed, ask, searchAll, type Answer } from "@/lib/ask";
import { loadHabits, noteUse, search, startPoints, suggest, type Action, type Ctx, type Rec, type Suggestion } from "@/lib/search";
import { fullName, stageInfo } from "@/lib/format";
import { DirectoryList, useDirectory } from "./directory-list";
import { useWords } from "./theme";
import { Avatar, cx } from "./ui";

/** Members find people by name, title, department, group or skill, with numbers only when allowed. */
function PaletteDirectory({ q }: { q: string }) {
  const r = useDirectory("search", q);
  return <DirectoryList {...r} empty="Nobody matches yet. Try a title, a department or a skill." />;
}

const Head = ({ children }: { children: string }) => <p className="px-3 pb-1 pt-3 text-[12px] font-semibold text-muted">{children}</p>;

/**
 * Round 19: one box to find anything and do anything. Actions, records, people, answers, how-to steps and settings,
 * in the church's own words, with typos and Nigerian phrasing, and suggestions while typing.
 */
export function SmartSearch({ open, onClose, pages, canAdd, onAdd }: { open: boolean; onClose: () => void; pages: string[]; canAdd: boolean; onAdd: () => void }) {
  const { access, state, me } = useStore();
  const words = useWords();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState<Answer | null>(null);
  const [list, setList] = useState(false);
  const [habits, setHabits] = useState<{ usage: Record<string, number>; recent: string[] }>({ usage: {}, recent: [] });
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!open) { setQ(""); setAsked(null); setList(false); } else if (me) setHabits(loadHabits(me.id)); }, [open, me]);

  const ctx = useMemo<Ctx | null>(() => (access && me ? { s: state, a: access, meId: me.id, pages: new Set(pages), canAdd, terms: words, usage: habits.usage } : null),
    [state, access, me, pages, canAdd, words, habits.usage]);
  const questions = useMemo(() => (access ? allowed(access).map((i) => i.label) : []), [access]);
  const typed = q.trim();
  const found = useMemo(() => (ctx && typed ? search(typed, ctx) : null), [ctx, typed]);
  const sugg = useMemo(() => (ctx && typed ? suggest(q, ctx, questions, habits.recent) : { ghost: "", list: [] as Suggestion[], fixed: undefined }), [ctx, q, typed, questions, habits.recent]);
  const starts = useMemo(() => (ctx ? startPoints(ctx) : null), [ctx]);
  if (!open || !access || !me || !ctx) return null;

  const { people, answer: guessed } = typed ? searchAll(state, access, typed) : { people: [], answer: null };
  const top = found?.actions[0];
  // An answer shows for a question, or when no action fits well; never beside how-to steps or for one half-typed word
  const answer = guessed && (found?.question || !top || (!found?.howto && typed.split(/\s+/).length > 1 && top.score < 1.2)) ? guessed : null;
  const shown = asked ?? answer;
  const rec = found?.records[0];
  // The single best match: steps for "how do I", then a strong action, then an answer, then a record
  const best: { kind: "action"; f: Action; steps: boolean } | { kind: "answer" } | { kind: "record"; r: Rec } | null =
    top && found!.howto ? { kind: "action", f: top.action, steps: true }
    : shown && (found?.question || asked) ? { kind: "answer" }
    : top && top.score >= 1.2 ? { kind: "action", f: top.action, steps: false }
    : shown ? { kind: "answer" }
    : top && (!rec || top.score >= rec.score) ? { kind: "action", f: top.action, steps: false }
    : rec ? { kind: "record", r: rec } : top ? { kind: "action", f: top.action, steps: false } : null;

  const go = (href: string) => { onClose(); router.push(href); };
  const run = (x: Action) => { noteUse(me.id, x.key, typed || undefined); if (x.run === "add-first-timer") { onClose(); onAdd(); } else go(x.href); };
  const openRec = (r: { href: string }) => { noteUse(me.id, undefined, typed || undefined); go(r.href); };
  const pick = (sg: Suggestion) => {
    if (sg.href) { noteUse(me.id, sg.key, sg.text); if (sg.run === "add-first-timer") { onClose(); onAdd(); } else go(sg.href); return; }
    setQ(sg.text); setAsked(sg.kind === "question" ? ask(state, access, sg.text) : null); input.current?.focus();
  };
  const accept = () => { if (sugg.ghost) setQ(q + sugg.ghost); };
  const enter = () => {
    if (!best) { if (typed) setAsked(ask(state, access, typed)); return; }
    if (best.kind === "action") run(best.f);
    else if (best.kind === "record") openRec(best.r);
    else if (shown?.href) go(shown.href);
  };
  // Only close matches: loosely related actions are noise
  const otherActions = (found?.actions ?? []).filter((f) => !(best?.kind === "action" && best.f.key === f.action.key) && f.score >= (top?.score ?? 0) * 0.6).slice(0, 3);
  const otherRecs = (found?.records ?? []).filter((r) => !(best?.kind === "record" && best.r.key === r.key)).slice(0, 3);
  const suggestions = sugg.list.filter((x) => clean(x.text) !== clean(best?.kind === "action" ? best.f.label : "")).slice(0, 4);
  const nothing = typed && !best && !people.length && !suggestions.length && !found?.cant;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[8vh] sm:px-4 sm:pt-[12vh]" role="dialog" aria-modal aria-label="Search">
      <button type="button" aria-label="Close" className="fade absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={onClose} />
      <div className="rise relative w-full max-w-lg overflow-hidden rounded-2xl bg-surface shadow-2xl ring-1 ring-line">
        <form className="flex items-center gap-3 border-b border-line px-4" onSubmit={(e) => { e.preventDefault(); enter(); }}>
          <Search size={18} className="shrink-0 text-muted" />
          <div className="relative min-w-0 flex-1">
            {/* The likeliest ending, shown faintly; Tab or → fills it in */}
            {sugg.ghost && <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre text-[16px]"><span className="invisible">{q}</span><span className="text-muted/70">{sugg.ghost}</span></span>}
            <input
              ref={input} autoFocus value={q} placeholder="What do you want to do?" aria-label="Search Traqi" autoComplete="off" enterKeyHint="go"
              onChange={(e) => { setQ(e.target.value); setAsked(null); setList(false); }}
              onKeyDown={(e) => {
                if (e.key === "Escape") onClose();
                if ((e.key === "Tab" || e.key === "ArrowRight") && sugg.ghost && e.currentTarget.selectionStart === q.length) { e.preventDefault(); accept(); }
              }}
              className="relative h-14 w-full bg-transparent text-[16px] placeholder:text-muted" style={{ outline: "none" }}
            />
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-muted hover:bg-page" aria-label="Close"><X size={17} /></button>
        </form>

        <div className="max-h-[65vh] overflow-y-auto p-2">
          {sugg.fixed && !best && <button type="button" onClick={() => setQ(sugg.fixed!)} className="w-full px-3 py-2 text-left text-[14px] text-ink-soft">Did you mean <b className="text-brand">{sugg.fixed}</b>?</button>}

          {/* The best match, with its button */}
          {best?.kind === "action" && (
            <div className="pop m-1 rounded-2xl bg-brand-soft/60 p-4">
              <p className="text-[12px] font-semibold text-brand">{best.f.area}</p>
              <p className="font-display text-[17px] font-semibold">{best.f.label}</p>
              {best.steps && <ol className="mt-2 space-y-1 text-[14px] text-ink-soft">{best.f.howto.map((h, i) => <li key={i} className="flex gap-2"><span className="num font-semibold text-brand">{i + 1}.</span><span>{h}</span></li>)}</ol>}
              <button type="button" onClick={() => run(best.f)} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-[14.5px] font-semibold text-white">
                {best.steps ? "Do it now" : best.f.label} <ArrowRight size={16} />
              </button>
              <span className="ml-3 hidden text-[12px] text-muted sm:inline-flex sm:items-center sm:gap-1"><CornerDownLeft size={12} /> Enter</span>
            </div>
          )}
          {best?.kind === "record" && (
            <div className="pop m-1 rounded-2xl bg-brand-soft/60 p-4">
              <p className="text-[12px] font-semibold text-brand">{best.r.sub}</p>
              <p className="font-display text-[17px] font-semibold">{best.r.label}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => openRec(best.r)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-[14.5px] font-semibold text-white">Open <ArrowRight size={16} /></button>
                {best.r.next?.map((n) => <button key={n.href} type="button" onClick={() => openRec(n)} className="min-h-11 rounded-xl bg-surface px-4 text-[14px] font-medium ring-1 ring-line">{n.label}</button>)}
              </div>
            </div>
          )}
          {shown && (
            <div className="pop m-1 rounded-2xl bg-brand-soft/50 p-4">
              <div className="flex items-start gap-3">
                {shown.number ? <span className="num shrink-0 text-[32px] font-semibold leading-none text-brand">{shown.number}</span> : <Sparkles size={18} className="mt-0.5 shrink-0 text-brand" />}
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[16px] font-semibold">{shown.title}</p>
                  <p className="mt-0.5 text-[14px] text-ink-soft">{shown.text}</p>
                  <div className="mt-2 flex flex-wrap gap-3 text-[13.5px] font-medium">
                    {shown.people && shown.people.length > 0 && <button type="button" className="min-h-9 text-brand" onClick={() => setList(!list)}>{list ? "Hide" : `See the ${shown.people.length} ${shown.people.length === 1 ? "person" : "people"}`}</button>}
                    {shown.href && <button type="button" className="min-h-9 text-brand" onClick={() => go(shown.href!)}>Open</button>}
                  </div>
                </div>
              </div>
              {list && shown.people && <ul className="mt-2 space-y-0.5">{shown.people.map((p) => (
                <li key={p.id}><button type="button" onClick={() => go(`/people/${p.id}`)} className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-surface"><Avatar person={p} size={28} /><span className="truncate text-[14px] font-medium">{fullName(p)}</span></button></li>
              ))}</ul>}
            </div>
          )}
          {found?.cant && (
            <div className="m-1 rounded-2xl bg-page p-4 ring-1 ring-line">
              <p className="font-semibold">{found.cant.label}</p>
              <p className="mt-0.5 text-[14px] text-ink-soft">That isn&apos;t part of your role. {found.cant.text}</p>
            </div>
          )}

          {/* While typing: ways to finish the request */}
          {suggestions.length > 0 && (
            <ul className="mt-1">{suggestions.map((sg) => (
              <li key={sg.text}><button type="button" onClick={() => pick(sg)} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-page">
                {sg.kind === "recent" ? <Clock size={15} className="shrink-0 text-muted" /> : sg.kind === "question" ? <Sparkles size={15} className="shrink-0 text-muted" /> : <Search size={15} className="shrink-0 text-muted" />}
                <span className="min-w-0 flex-1 truncate text-[14.5px]">{highlight(sg.text, typed)}</span>
                {sg.href && <ArrowRight size={15} className="shrink-0 text-muted" />}
              </button></li>
            ))}</ul>
          )}

          {otherActions.length > 0 && (
            <>
              <Head>Things to do</Head>
              <ul>{otherActions.map((f) => (
                <li key={f.action.key}><button type="button" onClick={() => run(f.action)} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-page">
                  <Zap size={15} className="shrink-0 text-brand" /><span className="min-w-0 flex-1 truncate font-medium">{f.action.label}</span><span className="text-[12px] text-muted">{f.action.area}</span>
                </button></li>
              ))}</ul>
            </>
          )}
          {otherRecs.length > 0 && (
            <>
              <Head>In your church</Head>
              <ul>{otherRecs.map((r) => (
                <li key={r.key}><button type="button" onClick={() => openRec(r)} className="flex min-h-11 w-full flex-col justify-center rounded-xl px-3 py-1.5 text-left hover:bg-page">
                  <span className="truncate font-medium">{r.label}</span><span className="truncate text-[12.5px] text-muted">{r.sub}</span>
                </button></li>
              ))}</ul>
            </>
          )}
          {access.isMemberOnly && typed.length >= 2 && !shown && !best && <div className="p-2"><PaletteDirectory q={typed} /></div>}
          {people.length > 0 && (
            <>
              <Head>People</Head>
              <ul>{people.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => go(`/people/${p.id}`)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-page">
                    <Avatar person={p} size={34} />
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{fullName(p)}</span><span className="block truncate text-[12.5px] text-muted">{[stageInfo(p.stage).label, p.location].filter(Boolean).join(" · ")}</span></span>
                  </button>
                </li>
              ))}</ul>
            </>
          )}
          {nothing && (
            <div className="px-3 py-5 text-center text-sm text-muted">
              Nothing matches “{typed}” yet.
              <button type="button" onClick={() => setAsked(ask(state, access, typed))} className="mt-2 block w-full font-medium text-brand">Ask Traqi instead</button>
            </div>
          )}

          {/* Before typing: what this person most likely came for */}
          {!typed && starts && (
            <div className="pb-1">
              {starts.now.length > 0 && <><Head>Right now</Head><ActionRows xs={starts.now} onRun={run} /></>}
              {starts.usual.length > 0 && <><Head>Your usual</Head><ActionRows xs={starts.usual} onRun={run} /></>}
              {habits.recent.length > 0 && (
                <>
                  <Head>Recent</Head>
                  <ul>{habits.recent.map((t) => <li key={t}><button type="button" onClick={() => setQ(t)} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-page"><Clock size={15} className="text-muted" /><span className="truncate text-[14.5px]">{t}</span></button></li>)}</ul>
                </>
              )}
              <Head>Try asking</Head>
              <div className="flex flex-wrap gap-2 px-3 pb-2">
                {[...starts.tries, ...questions.slice(0, access.isMemberOnly ? 2 : 3)].map((t) => (
                  <button type="button" key={t} onClick={() => { setQ(t); if (questions.includes(t)) setAsked(ask(state, access, t)); input.current?.focus(); }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-page px-3 text-[13px] text-ink-soft ring-1 ring-line hover:ring-brand/40"><Lightbulb size={13} className="text-brand" />{t}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ActionRows({ xs, onRun }: { xs: Action[]; onRun: (x: Action) => void }) {
  return <ul>{xs.map((x) => (
    <li key={x.key}><button type="button" onClick={() => onRun(x)} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-page">
      <Zap size={15} className="shrink-0 text-brand" /><span className="min-w-0 flex-1 truncate font-medium">{x.label}</span><ArrowRight size={15} className="text-muted" />
    </button></li>
  ))}</ul>;
}

const clean = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
/** The part the person hasn't typed yet, in bold. */
function highlight(text: string, typed: string) {
  const i = text.toLowerCase().indexOf(typed.toLowerCase());
  if (i !== 0 || !typed) return text;
  return <><span className="text-ink-soft">{text.slice(0, typed.length)}</span><b className="font-semibold">{text.slice(typed.length)}</b></>;
}
