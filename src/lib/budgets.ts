/**
 * Round 13: budgets made smarter. Everything here is worked out from the church's own records, with no AI:
 * the worker's simple view, combining, price memory, "we already have this", deadline realism, money going out,
 * allowances, quiet flags, plain summaries and event budgets that learn.
 */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { ChurchEvent, Equipment, FundLine, FundRequest } from "./types";
import { committeeReviewers, headsOf, isHeadOf, parentOf, standsIn } from "./heads";
import { isFinance, linesTotal, paidOf, setupOf, spentOf, startStage, totalOf } from "./funds";
import { fullName, money, shortDate } from "./format";

const DAY = 864e5;

// ---------------- Who sees "Raise a budget" and who sees "Budgets" ----------------
/** Reviews budgets at some stage: heads and assistants, committee reviewers, finance, the admin, pastors, or whoever stands in. */
export function reviewsBudgets(s: SeedState, a: Access) {
  if (a.isPastoral || a.isAdmin || isFinance(a) || a.isLead) return true;
  if (s.groups.some((g) => g.leaderIds.includes(a.personId) || g.assistants?.some((x) => x.personId === a.personId))) return true;
  if (s.events.some((e) => Date.parse(e.end) > Date.now() - 30 * DAY && committeeReviewers(s, e.id).includes(a.personId))) return true;
  return s.funds.some((f) => f.stage === "department" && standsIn(s, a.personId, f.groupId, f.byId));
}
export const budgetsLabel = (s: SeedState, a: Access) => (reviewsBudgets(s, a) ? "Budgets" : "Raise a budget");

/** Raised by a worker, so it went to their head first. */
export const fromWorker = (s: SeedState, f: FundRequest) => !!f.groupId && !isHeadOf(s, f.groupId, f.byId) && f.combinedBy !== "committee";

export type WorkerState = "with_head" | "changes" | "accepted" | "not_accepted" | "receipts";
/** What a worker sees: only where it is with their head. Nothing after the head. */
export function workerState(s: SeedState, f: FundRequest): WorkerState {
  if (f.parentId && s.funds.find((x) => x.id === f.parentId)?.combinedBy === "head") return "accepted";
  if (f.stage === "department") return "with_head";
  if (f.stage === "returned") return f.returnedFrom === "department" || !f.returnedFrom ? "changes" : "with_head";
  if (f.stage === "declined") return f.declinedAt === "department" || !f.history.some((h) => /head/i.test(h.action) && /accept|approv|sent/i.test(h.action)) ? "not_accepted" : "accepted";
  if (f.stage === "paid" && !f.report && f.reportById === f.byId) return "receipts";
  return "accepted";
}
export const WORKER_STATE: Record<WorkerState, { label: string; tone: "brand" | "glow" | "good" | "alert" }> = {
  with_head: { label: "With your head", tone: "brand" }, changes: { label: "Your head asked for changes", tone: "glow" },
  accepted: { label: "Accepted by your head", tone: "good" }, not_accepted: { label: "Not accepted", tone: "alert" }, receipts: { label: "Paid: please send receipts", tone: "glow" },
};

// ---------------- Totals that go all the way down ----------------
/** Lines from this budget and everything combined into it (department → workers). */
export function allLines(s: SeedState, f: FundRequest, seen = new Set<string>()): (FundLine & { from: FundRequest })[] {
  if (seen.has(f.id)) return [];
  seen.add(f.id);
  const own = f.lines.map((l) => ({ ...l, from: f }));
  const kids = s.funds.filter((x) => f.childIds?.includes(x.id)).flatMap((k) => allLines(s, k, seen));
  return [...own, ...kids];
}
/** The breakdown for finance: event → departments → workers. */
export type Tree = { f: FundRequest; total: number; kids: Tree[] };
export function breakdown(s: SeedState, f: FundRequest, depth = 0): Tree {
  const kids = depth > 4 ? [] : s.funds.filter((x) => f.childIds?.includes(x.id)).map((k) => breakdown(s, k, depth + 1));
  return { f, total: linesTotal(f.lines) + kids.reduce((t, k) => t + k.total, 0), kids };
}

// ---------------- Combining ----------------
/** Where a worker's budget is headed once the head accepts it. */
export const destinationOf = (f: FundRequest) => (f.eventId ? `event:${f.eventId}` : "general");
/** The head's waiting budgets, grouped by where they're going; groups of two or more can be combined. */
export function waitingForHead(s: SeedState, a: Pick<Access, "personId">) {
  const mine = s.funds.filter((f) => f.stage === "department" && !f.parentId && f.byId !== a.personId && isHeadOf(s, f.groupId, a.personId));
  const groups = new Map<string, FundRequest[]>();
  mine.forEach((f) => groups.set(destinationOf(f), [...(groups.get(destinationOf(f)) ?? []), f]));
  return [...groups].map(([key, list]) => ({ key, eventId: key.startsWith("event:") ? key.slice(6) : undefined, list: list.sort((x, y) => x.at.localeCompare(y.at)) }));
}
/** "3 budgets for Convention are waiting. Combine them?" */
export function combineHints(s: SeedState, a: Pick<Access, "personId">) {
  return waitingForHead(s, a).filter((g) => g.list.length >= 2).map((g) => ({ ...g, title: g.eventId ? s.events.find((e) => e.id === g.eventId)?.title ?? "a programme" : "general church operations" }));
}
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
/** Identical items from different workers become one line (quantities added). */
export function mergeLines(lines: FundLine[]): FundLine[] {
  const out: FundLine[] = [];
  for (const l of lines) {
    const same = out.find((x) => norm(x.item) === norm(l.item) && norm(x.spec ?? "") === norm(l.spec ?? "") && x.unit === l.unit && !x.equip && !l.equip);
    if (same) same.qty += l.qty; else out.push({ ...l });
  }
  return out;
}
/** The same item asked for by several departments of one event: buy it once. */
export function sharedItems(s: SeedState, eventId: string) {
  const lines = s.funds.filter((f) => f.eventId === eventId && f.stage === "committee" && !f.parentId).flatMap((f) => f.lines.map((l) => ({ l, f })));
  const by = new Map<string, { item: string; groups: Set<string>; qty: number }>();
  lines.forEach(({ l, f }) => { const k = norm(l.item); const x = by.get(k) ?? { item: l.item, groups: new Set(), qty: 0 }; x.groups.add(f.groupId ?? f.id); x.qty += l.qty; by.set(k, x); });
  return [...by.values()].filter((x) => x.groups.size > 1).map((x) => ({ item: x.item, departments: x.groups.size, qty: x.qty }));
}

// ---------------- Price memory ----------------
const words = (t: string) => new Set(norm(t).split(" ").filter((w) => w.length > 2 && !["for", "the", "and", "new", "with"].includes(w)));
/** How alike two item names are, 0 to 1. */
export function likeness(a: string, b: string) {
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return 0;
  let both = 0; x.forEach((w) => { if (y.has(w)) both++; });
  return both / Math.max(x.size, y.size);
}
export type PastPrice = { unit: number; at: string; item: string; spec?: string; exact: boolean; months: number };
/** What the church paid for this before: like with like (same model or size) first, "similar item" otherwise. A reference, never a verdict. */
export function priceMemory(s: SeedState, line: Pick<FundLine, "item" | "spec">, exceptId?: string): PastPrice[] {
  if (line.item.trim().length < 3) return [];
  const done = s.funds.filter((f) => f.id !== exceptId && ["approved", "paid", "closed"].includes(f.stage));
  const out: PastPrice[] = [];
  for (const f of done) for (const l of [...(f.report?.lines ?? []), ...f.lines]) {
    const like = likeness(line.item, l.item);
    if (like < 0.5 || !l.unit) continue;
    const exact = like === 1 && norm(line.spec ?? "") === norm(l.spec ?? "");
    const at = f.report?.at ?? f.payments.at(-1)?.at ?? f.at;
    if (out.some((x) => x.at === at && x.unit === l.unit)) continue;
    out.push({ unit: l.unit, at, item: l.item, spec: l.spec, exact, months: Math.max(0, Math.round((Date.now() - Date.parse(at)) / (30 * DAY))) });
  }
  return out.sort((a, b) => Number(b.exact) - Number(a.exact) || b.at.localeCompare(a.at)).slice(0, 3);
}
export const priceWords = (p: PastPrice) => `${money(p.unit)}${p.spec ? ` (${p.spec})` : ""}, ${shortDate(p.at.slice(0, 10))} (${p.months < 1 ? "this month" : `${p.months} month${p.months > 1 ? "s" : ""} ago`})${p.exact ? "" : " · similar item"}`;

// ---------------- "We already have this" ----------------
/** Listed items like this one, anywhere in the church, with whether they're working. */
export function alreadyHave(s: SeedState, name: string, groupId?: string) {
  if (name.trim().length < 3) return [];
  return s.equipment.filter((x) => x.status === "approved" && likeness(name, x.name) >= 0.5)
    .map((x) => ({ item: x, group: s.groups.find((g) => g.id === x.groupId)?.name ?? "A department", mine: x.groupId === groupId || parentOf(s, x.groupId) === groupId, working: !["Not working", "Missing", "Under repair"].includes(x.condition ?? "") }))
    .sort((a, b) => Number(b.mine) - Number(a.mine));
}
export function haveWords(list: ReturnType<typeof alreadyHave>) {
  if (!list.length) return "";
  const by = new Map<string, { n: number; broken: number }>();
  list.forEach((x) => { const c = by.get(x.group) ?? { n: 0, broken: 0 }; c.n += x.item.quantity ?? 1; if (!x.working) c.broken += x.item.quantity ?? 1; by.set(x.group, c); });
  return [...by].map(([g, c]) => `${g} has ${c.n}${c.broken ? ` (${c.broken} not usable)` : ""}`).join(" · ");
}

// ---------------- Deadline realism ----------------
/** How many days approvals usually take here (from sending to approval). 6 when there's no history yet. */
export function usualDays(s: SeedState) {
  const spans = s.funds.filter((f) => !f.parentId && ["approved", "paid", "closed"].includes(f.stage)).map((f) => {
    const ok = f.history.find((h) => /^approved$|approved$/i.test(h.action) || h.action === "Approved");
    return ok ? (Date.parse(ok.at) - Date.parse(f.at)) / DAY : null;
  }).filter((x): x is number => x !== null && x >= 0);
  if (spans.length < 3) return 6;
  spans.sort((a, b) => a - b);
  return Math.max(1, Math.round(spans[Math.floor(spans.length / 2)]));
}
/** "Approvals here usually take 6 days." when the need is sooner. */
export function deadlineWarning(s: SeedState, neededBy?: string, from = Date.now()) {
  if (!neededBy || !/^\d{4}-\d{2}-\d{2}/.test(neededBy)) return null;
  const left = Math.ceil((Date.parse(`${neededBy}T12:00:00Z`) - from) / DAY);
  const usual = usualDays(s);
  if (left >= usual) return null;
  return left < 0 ? "That date has passed." : `Needed in ${left} day${left === 1 ? "" : "s"}, but approvals here usually take ${usual} days. Raise it earlier, or ask your head to mark it urgent.`;
}
/** Budgets waiting with the same person for too long: reminded, then raised to the admin. */
export function stuck(s: SeedState, days = 4) {
  return s.funds.filter((f) => !f.parentId && ["department", "committee", "finance", "pastor"].includes(f.stage)).map((f) => {
    const since = f.history.at(-1)?.at ?? f.at;
    return { f, days: Math.floor((Date.now() - Date.parse(since)) / DAY) };
  }).filter((x) => x.days >= days).sort((a, b) => b.days - a.days);
}

// ---------------- Money going out (outflow only) ----------------
export function outflow(s: SeedState, now = Date.now()) {
  const top = s.funds.filter((f) => !f.parentId);
  const approved = top.filter((f) => f.stage === "approved" || (f.stage === "paid" && paidOf(f) < totalOf(s, f)));
  const owed = (f: FundRequest) => totalOf(s, f) - paidOf(f);
  const due = (days: number) => approved.filter((f) => f.neededBy && Date.parse(`${f.neededBy}T12:00:00Z`) <= now + days * DAY).reduce((t, f) => t + owed(f), 0);
  const waiting = top.filter((f) => ["department", "committee", "finance", "pastor"].includes(f.stage)).reduce((t, f) => t + totalOf(s, f), 0);
  return { unpaid: approved.reduce((t, f) => t + owed(f), 0), due7: due(7), due30: due(30), waiting, count: approved.length };
}

// ---------------- Allowances (optional; monthly, quarterly or yearly) ----------------
export function periodStart(period: "month" | "quarter" | "year", d = new Date()) {
  return period === "year" ? new Date(d.getFullYear(), 0, 1) : period === "quarter" ? new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1) : new Date(d.getFullYear(), d.getMonth(), 1);
}
const shift = (period: "month" | "quarter" | "year", d: Date) => period === "year" ? new Date(d.getFullYear() - 1, 0, 1) : period === "quarter" ? new Date(d.getFullYear(), d.getMonth() - 3, 1) : new Date(d.getFullYear(), d.getMonth() - 1, 1);
const spentIn = (s: SeedState, groupId: string, from: Date, to?: Date) => s.funds.filter((f) => !f.parentId && !f.eventId && (f.groupId === groupId || parentOf(s, f.groupId) === groupId)
  && new Date(f.at) >= from && (!to || new Date(f.at) < to) && !["declined", "returned"].includes(f.stage))
  .reduce((t, f) => t + (paidOf(f) || (f.stage === "approved" ? totalOf(s, f) : 0)), 0);
/** Each department's allowance: used, available (with last period's unspent money if it carries over). Event budgets sit outside. */
export function allowances(s: SeedState, now = new Date()) {
  return (setupOf(s).budgets ?? []).filter((b) => b.amount > 0).map((b) => {
    const period = b.period ?? "year";
    const from = periodStart(period, now);
    const used = spentIn(s, b.groupId, from);
    const carried = b.carry ? Math.max(0, b.amount - spentIn(s, b.groupId, shift(period, from), from)) : 0;
    const available = b.amount + carried;
    return { ...b, period, used, carried, available, pct: available ? Math.round((used / available) * 100) : 0, name: s.groups.find((g) => g.id === b.groupId)?.name ?? "Department" };
  });
}
export const PERIOD_WORD = { month: "this month", quarter: "this quarter", year: "this year" } as const;
export function allowanceLine(s: SeedState, groupId?: string) {
  const a = allowances(s).find((x) => x.groupId === groupId || x.groupId === parentOf(s, groupId));
  return a ? `${a.name}: ${money(a.used)} of ${money(a.available)} used ${PERIOD_WORD[a.period]}` : null;
}

// ---------------- Quiet flags: information only ----------------
export type Flag = { key: string; text: string };
/** Shown only to finance and pastors. Never blocks or changes anything; "Checked, it's fine" clears one. */
export function flagsFor(s: SeedState, f: FundRequest): Flag[] {
  const out: Flag[] = [];
  const set = setupOf(s);
  const limit = set.route === 3 ? set.limit : set.leadLimit;
  const total = totalOf(s, f);
  if (limit && f.groupId && total <= limit && total >= limit * 0.8) {
    const week = s.funds.filter((x) => x.id !== f.id && !x.parentId && x.groupId === f.groupId && Math.abs(Date.parse(x.at) - Date.parse(f.at)) < 7 * DAY)
      .filter((x) => { const t = totalOf(s, x); return t <= limit && t >= limit * 0.8; });
    if (week.length) out.push({ key: "split", text: `${week.length + 1} budgets from ${s.groups.find((g) => g.id === f.groupId)?.name ?? "this department"} this week, each just under the ${money(limit)} limit.` });
  }
  const priced = f.lines.filter((l) => l.unit > 0);
  if (priced.length && priced.every((l) => l.unit >= 10000 && l.unit % 10000 === 0) && !f.quotes?.length) out.push({ key: "round", text: "Round-number estimates with no quote attached." });
  if (f.vendor && f.groupId) {
    const mine = s.funds.filter((x) => x.groupId === f.groupId && x.vendor && !x.parentId);
    if (mine.length >= 4 && mine.every((x) => norm(x.vendor!) === norm(f.vendor!))) out.push({ key: "vendor", text: `Every recent budget from this department uses ${f.vendor}.` });
  }
  return out.filter((x) => !f.flagsOk?.includes(x.key));
}

// ---------------- Plain summaries (no AI) ----------------
export function summaryOf(s: SeedState, f: FundRequest) {
  const g = s.groups.find((x) => x.id === f.groupId)?.name;
  const ev = s.events.find((x) => x.id === f.eventId)?.title;
  const lines = allLines(s, f);
  const quotes = f.quotes?.length ?? 0;
  return [`${g ? `${g}: ` : ""}${f.title}${ev ? ` for ${ev}` : ""}`, `${lines.length} item${lines.length === 1 ? "" : "s"}`, money(totalOf(s, f)),
    quotes ? `${quotes} quote${quotes > 1 ? "s" : ""} attached` : "", f.neededBy ? `needed by ${shortDate(f.neededBy)}` : f.timeline ? `needed ${f.timeline}` : ""].filter(Boolean).join(", ") + ".";
}

// ---------------- Event budgets that learn ----------------
const stem = (t: string) => norm(t).replace(/\b(19|20)\d\d\b/g, "").replace(/\s+/g, " ").trim();
/** Last year's (or the last) event like this one, to start from. */
export function lastLike(s: SeedState, e: ChurchEvent) {
  return s.events.filter((x) => x.id !== e.id && Date.parse(x.end) < Date.parse(e.start) && (stem(x.title) === stem(e.title) || likeness(x.title, e.title) >= 0.6))
    .sort((a, b) => b.start.localeCompare(a.start))[0];
}
export function linesOfEvent(s: SeedState, eventId: string) {
  return s.funds.filter((f) => f.eventId === eventId && !f.combinedBy && f.stage !== "declined").flatMap((f) => f.lines.map((l) => ({ ...l, id: `${l.id}c`, groupId: f.groupId, receipt: undefined })));
}
/** Planned against actual, and cost per person, for the event report. */
export function plannedVsActual(s: SeedState, eventId: string) {
  const top = s.funds.filter((f) => f.eventId === eventId && !f.parentId && f.stage !== "declined");
  const planned = top.reduce((t, f) => t + totalOf(s, f), 0);
  const approved = top.filter((f) => ["approved", "paid", "closed"].includes(f.stage)).reduce((t, f) => t + totalOf(s, f), 0);
  const paid = top.reduce((t, f) => t + paidOf(f), 0);
  const spent = top.reduce((t, f) => t + (spentOf(f) || 0), 0);
  const came = s.registrations.filter((r) => r.eventId === eventId && r.checkins?.length).length;
  return { planned, approved, paid, spent, came, perPerson: came ? Math.round((spent || paid) / came) : 0 };
}

// ---------------- Equipment lines ----------------
export const EQUIP_KINDS: { k: NonNullable<FundLine["equip"]>["kind"]; label: string; hint: string }[] = [
  { k: "buy", label: "Buy", hint: "Something new" }, { k: "repair", label: "Repair", hint: "Fix a listed item" }, { k: "replace", label: "Replace", hint: "The old one is retired once the new one arrives" },
  { k: "rent", label: "Rent", hint: "For the dates needed" }, { k: "service", label: "Service", hint: "Maintenance" },
];
/** Lines that look like listed equipment: "Is this about Media's Behringer X32 mixer?" */
export function equipmentGuess(s: SeedState, line: Pick<FundLine, "item" | "equip">, groupId?: string): Equipment | undefined {
  if (line.equip || line.item.trim().length < 3) return undefined;
  return alreadyHave(s, line.item, groupId).find((x) => x.mine)?.item;
}
/** Item ids on equipment lines, kept in step with the round 12 equipment list on the budget. */
export function equipmentOnLines(s: SeedState, lines: FundLine[]) {
  const ids = [...new Set(lines.map((l) => l.equip?.itemId).filter((x): x is string => !!x))];
  return s.equipment.filter((x) => ids.includes(x.id));
}
/** After payment, what the budget's equipment lines mean for the list. */
export function afterPaid(s: SeedState, f: FundRequest) {
  return allLines(s, f).filter((l) => l.equip).map((l) => ({ line: l, kind: l.equip!.kind, item: s.equipment.find((x) => x.id === l.equip!.itemId) }));
}

// ---------------- The head's tasks for workers ----------------
export const openTasksFor = (s: SeedState, personId: string) => s.budgetTasks.filter((t) => t.toId === personId && t.status === "open");

// ---------------- Words ----------------
export const PRIORITY: Record<NonNullable<FundRequest["priority"]>, { label: string; tone: "alert" | "neutral" | "brand" }> = {
  urgent: { label: "Urgent", tone: "alert" }, normal: { label: "Normal", tone: "neutral" }, later: { label: "Can wait", tone: "brand" },
};
export const whoName = (s: SeedState, id?: string) => { const p = s.people.find((x) => x.id === id); return p ? fullName(p) : ""; };
export const headName = (s: SeedState, groupId?: string, byId?: string) => whoName(s, headsOf(s, groupId).find((x) => x !== byId) ?? headsOf(s, parentOf(s, groupId)).find((x) => x !== byId));
export const startsWithHead = (s: SeedState, byId: string, groupId?: string, eventId?: string) => startStage(s, byId, groupId, eventId) === "department";
