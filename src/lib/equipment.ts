/**
 * Equipment: what each department owns. A member's item or change waits for the head of department; the head's is at once.
 * Nothing is deleted: items are retired. The database applies the same rules (round 12: equipment_guard).
 */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { SheetSpec } from "./download";
import type { Condition, Equipment, EquipmentFields, EquipmentIssue, EquipmentLoan, EquipmentStatus, FundRequest, Group, StockEntry, StockTake } from "./types";
import { actsAsHead, inGroup, isHeadOf, standsIn } from "./heads";
import { fullName } from "./format";

export const EQUIPMENT_STATUS: Record<EquipmentStatus, { label: string; tone: "neutral" | "brand" | "glow" | "good" | "alert" }> = {
  pending: { label: "Waiting for the head", tone: "glow" }, returned: { label: "Sent back", tone: "alert" }, rejected: { label: "Rejected", tone: "alert" },
  approved: { label: "Listed", tone: "good" }, retired: { label: "Retired", tone: "neutral" },
};
/** Round 13: condition is a label, shown everywhere the item appears. Kept apart from status (Waiting for the head, Listed, Retired). */
export const CONDITIONS: Condition[] = ["New", "Good", "Fair", "Needs repair", "Under repair", "Not working", "Missing"];
export const CONDITION_STYLE: Record<Condition, { icon: string; bg: string; fg: string; hint: string }> = {
  New: { icon: "✨", bg: "#E0ECFF", fg: "#1E4FB8", hint: "Unused or almost new" },
  Good: { icon: "✅", bg: "#DCF5E6", fg: "#17703F", hint: "Works well, normal wear" },
  Fair: { icon: "🟡", bg: "#FFF4CC", fg: "#8A6100", hint: "Works, but worn or ageing" },
  "Needs repair": { icon: "🔧", bg: "#FFE6D5", fg: "#B4470E", hint: "Faulty but fixable, or works with problems" },
  "Under repair": { icon: "🛠️", bg: "#EFE5FF", fg: "#6431C2", hint: "Out with a repairer right now" },
  "Not working": { icon: "⛔", bg: "#FDE2E2", fg: "#B42323", hint: "Can't be used" },
  Missing: { icon: "❓", bg: "#E6E6EA", fg: "#3D3D46", hint: "Can't be found" },
};
export const isCondition = (x?: string): x is Condition => !!x && (CONDITIONS as string[]).includes(x);
/** Can't be lent or used: not working, out for repair, or missing. */
export const unusable = (x?: string) => x === "Not working" || x === "Under repair" || x === "Missing";
export const needsAttention = (x?: string) => x === "Needs repair" || x === "Not working" || x === "Missing";

/** The fields someone fills in (everything else is the item's progress). */
export const FIELDS: (keyof EquipmentFields)[] = ["name", "note", "model", "serial", "size", "condition", "quantity", "location", "cost", "warranty", "photo", "rows"];
export const fieldsOf = (x: EquipmentFields): EquipmentFields => Object.fromEntries(FIELDS.filter((k) => x[k] !== undefined).map((k) => [k, x[k]])) as EquipmentFields;
/** Details only: is anything filled in beyond the name and note? */
export const hasDetails = (x: EquipmentFields) => FIELDS.slice(2).some((k) => (Array.isArray(x[k]) ? (x[k] as unknown[]).length : x[k]));

// ---------------- Placeholders that follow the department ----------------
type Hints = { name: string; note: string; model: string; serial: string; size: string; location: string };
const HINTS: { tag?: string; match: RegExp; h: Hints }[] = [
  { tag: "media", match: /media|camera|photo|video|stream|broadcast/i, h: { name: "Canon EOS R6 camera", note: "Main camera for Sunday services", model: "EOS R6 Mark II", serial: "0123456789", size: "Body with 24-105mm lens", location: "Media room, cabinet 2" } },
  { match: /choir|worship|music|band|praise/i, h: { name: "Yamaha PSR-SX900 keyboard", note: "Used at every service", model: "PSR-SX900", serial: "YM-00921", size: "61 keys", location: "Choir stand" } },
  { match: /technical|sound|audio|engineer/i, h: { name: "Behringer X32 mixer", note: "Front of house sound", model: "X32 Producer", serial: "S1100382", size: "40 channels", location: "Sound booth" } },
  { tag: "ushering", match: /usher|protocol|hospitality/i, h: { name: "Offering baskets", note: "Set of 12 for both services", model: "Woven, brown", serial: "None", size: "30 cm", location: "Ushers' store" } },
  { tag: "children", match: /child|kid|teen|nursery|sunday school/i, h: { name: "Children's plastic chairs", note: "For the toddlers' class", model: "Stackable", serial: "None", size: "Ages 3 to 6", location: "Children's church hall" } },
  { tag: "welfare", match: /welfare|kitchen|catering/i, h: { name: "Chest freezer", note: "Keeps the welfare store's food", model: "Thermocool 300L", serial: "HTF-319", size: "300 litres", location: "Welfare store" } },
  { tag: "training", match: /train|class|school|discipleship/i, h: { name: "Epson projector", note: "For Foundation School", model: "EB-X06", serial: "X8K2340", size: "3,600 lumens", location: "Classroom 1" } },
  { tag: "outreach", match: /outreach|evangel|mission|follow/i, h: { name: "Portable PA speaker", note: "For street outreach", model: "JBL EON One", serial: "JB-5521", size: "10 inch", location: "Outreach office" } },
  { match: /transport|bus|driver/i, h: { name: "Toyota Hiace bus", note: "Sunday pick-up route", model: "Hiace 2016", serial: "Chassis number", size: "14 seats", location: "Car park" } },
  { match: /security|traffic/i, h: { name: "Two-way radios", note: "Pair for the gates", model: "Motorola T62", serial: "MT-20931", size: "Set of 2", location: "Security post" } },
  { match: /decor|sanctuary|clean|facility|maintenance/i, h: { name: "Industrial vacuum cleaner", note: "For the main auditorium", model: "Karcher WD 5", serial: "KR-88213", size: "25 litres", location: "Cleaning store" } },
];
const ANY: Hints = { name: "Office printer", note: "What it is used for", model: "HP LaserJet M111w", serial: "VNB3K12345", size: "A4", location: "Church office" };
/** By the department's tag, then its name (a unit takes its department's when its own name says nothing). */
export function placeholders(g?: Group, parent?: Group): Hints {
  const by = (x?: Group) => x && (HINTS.find((y) => y.tag && x.tags?.includes(y.tag as never)) ?? HINTS.find((y) => y.match.test(x.name)));
  return (by(g) ?? by(parent))?.h ?? ANY;
}

// ---------------- Who may do what ----------------
export function seesEquipment(s: SeedState, a: Access, x: Equipment) {
  return x.byId === a.personId || inGroup(s, x.groupId, a.personId) || a.isPastoral || a.isAdmin || a.can("finance.review") || x.delegatedToId === a.personId
    || actsAsHead(s, a.personId, x.groupId, undefined, x.delegatedToId);
}
/** The departments and units someone may add an item to. */
export const addsTo = (s: SeedState, a: Access) => s.groups.filter((g) => !g.tags?.includes("family") || g.leaderIds.includes(a.personId)).filter((g) => inGroup(s, g.id, a.personId) || isHeadOf(s, g.id, a.personId) || a.isPastoral || a.isAdmin);
/** A head's item is listed at once; anyone else's waits. */
export const startStatus = (s: SeedState, a: Pick<Access, "personId">, groupId: string): EquipmentStatus => (isHeadOf(s, groupId, a.personId) ? "approved" : "pending");

/** Decides on new items and changes: heads, and whoever stands in for a missing one (never on their own). */
export function decidesItem(s: SeedState, a: Pick<Access, "personId">, x: Equipment) {
  return isHeadOf(s, x.groupId, a.personId) || actsAsHead(s, a.personId, x.groupId, x.pending?.byId ?? x.byId, x.delegatedToId);
}
export type ItemAction = "approve" | "return" | "reject" | "confirm" | "refuse" | "edit" | "suggest" | "resend" | "withdraw" | "retire" | "restore" | "delegate";
export function itemActions(s: SeedState, a: Pick<Access, "personId">, x: Equipment): ItemAction[] {
  const out: ItemAction[] = [];
  const decides = decidesItem(s, a, x);
  const mine = x.byId === a.personId;
  if (x.status === "pending" && decides) out.push("approve", "return", "reject");
  if ((x.status === "pending" || x.status === "returned") && mine && !decides) out.push("resend");
  if (x.status === "approved") {
    if (x.pending && decides && x.pending.byId !== a.personId) out.push("confirm", "refuse");
    if (x.pending?.byId === a.personId && !isHeadOf(s, x.groupId, a.personId)) out.push("withdraw");
    if (decides) out.push("edit", "retire");
    else if (!x.pending || x.pending.byId === a.personId) if (inGroup(s, x.groupId, a.personId) || mine) out.push("suggest");
  }
  if ((x.status === "retired" || x.status === "rejected") && decides) out.push("restore");
  if ((x.status === "pending" || x.pending) && standsIn(s, a.personId, x.groupId, x.byId)) out.push("delegate");
  return out;
}
/** Waiting on this person. */
export const waitsOn = (s: SeedState, a: Pick<Access, "personId">, x: Equipment) => itemActions(s, a, x).some((k) => k === "approve" || k === "confirm");

const note = (x: Equipment, byId: string, action: string, text?: string, at = new Date().toISOString()) => [...x.history, { at, byId, action, note: text || undefined }];
/** An action's result, or an error in plain words. */
export function act(s: SeedState, a: Pick<Access, "personId">, x: Equipment, k: ItemAction, o: { fields?: EquipmentFields; text?: string; toId?: string } = {}): Equipment {
  if (!itemActions(s, a, x).includes(k)) throw new Error("Only the head of department can do that");
  const me = a.personId, at = new Date().toISOString();
  const bare = (): Equipment => { const { pending: _p, ...rest } = x; return rest; };
  const strip = (y: Equipment): Equipment => { const z = { ...y } as Record<string, unknown>; FIELDS.forEach((f) => delete z[f]); return z as unknown as Equipment; };
  switch (k) {
    case "approve": return { ...x, status: "approved", approvedById: me, approvedAt: at, history: note(x, me, "Approved", o.text, at) };
    case "return": if (!o.text?.trim()) throw new Error("Say what needs fixing"); return { ...x, status: "returned", history: note(x, me, "Sent back", o.text, at) };
    case "reject": return { ...x, status: "rejected", history: note(x, me, "Rejected", o.text, at) };
    case "resend": return { ...strip(x), ...o.fields!, status: "pending", history: note(x, me, "Sent again", o.text, at) };
    case "edit": return { ...strip(x), ...o.fields!, history: note(x, me, "Changed", o.text, at) };
    case "suggest": return { ...x, pending: { byId: me, at, next: o.fields! }, history: note(x, me, "Suggested a change", o.text, at) };
    case "confirm": { const { pending: _p, ...rest } = strip(x); return { ...rest, ...x.pending!.next, history: note(x, me, "Confirmed the change", o.text, at) }; }
    case "refuse": return { ...bare(), history: note(x, me, "Kept as it was", o.text, at) };
    case "withdraw": return { ...bare(), history: note(x, me, "Withdrew the change", o.text, at) };
    case "retire": return { ...bare(), status: "retired", history: note(x, me, "Retired", o.text, at) };
    case "restore": return { ...x, status: "approved", approvedById: me, approvedAt: at, history: note(x, me, "Listed again", o.text, at) };
    case "delegate": if (!o.toId) throw new Error("Choose who decides"); return { ...x, delegatedToId: o.toId, history: note(x, me, "Passed on", o.text, at) };
  }
}
/** What a change alters, for the head to read before confirming. */
export function changes(x: Equipment): { k: keyof EquipmentFields; from: string; to: string }[] {
  if (!x.pending) return [];
  const show = (v: unknown) => (Array.isArray(v) ? v.map((r) => `${(r as { label: string }).label}: ${(r as { value: string }).value}`).join(", ") : v === undefined || v === "" ? "" : String(v));
  return FIELDS.map((k) => ({ k, from: show(x[k]), to: show(x.pending!.next[k]) })).filter((c) => c.from !== c.to);
}
export const FIELD_LABEL: Record<keyof EquipmentFields, string> = { name: "Name", note: "Note", model: "Model number", serial: "Serial number", size: "Size", condition: "Condition", quantity: "Quantity", location: "Where it is kept", cost: "Cost", warranty: "Warranty until", photo: "Photo", rows: "Other details" };

// ---------------- On a budget ----------------
/** Items that can be put on a budget: listed ones, of that department, its units or (for a unit) its department. */
export const pickable = (s: SeedState, groupId?: string) => (groupId ? s.equipment.filter((x) => x.status === "approved" && (x.groupId === groupId
  || s.groups.find((g) => g.id === x.groupId)?.parentId === groupId || s.groups.find((g) => g.id === groupId)?.parentId === x.groupId)).sort((a, b) => a.name.localeCompare(b.name)) : []);
/** A copy kept on the request, so it still reads right years later. */
export const snapshotItem = (x: Equipment): NonNullable<FundRequest["equipment"]>[number] => ({ id: x.id, name: x.name, note: x.note, model: x.model, serial: x.serial, condition: x.condition, location: x.location, quantity: x.quantity });
export const PURPOSES: { k: NonNullable<FundRequest["equipmentPurpose"]>; label: string }[] = [
  { k: "repair", label: "Repair" }, { k: "replace", label: "Replace" }, { k: "service", label: "Service" }, { k: "parts", label: "Parts or accessories" }, { k: "other", label: "Something else" },
];

export function equipmentSheet(s: SeedState, list: Equipment[]): SheetSpec<Equipment> {
  const who = (id?: string) => { const p = s.people.find((x) => x.id === id); return p ? fullName(p) : ""; };
  return {
    name: "Equipment", rows: list,
    columns: [
      { key: "name", label: "Item", value: (x) => x.name, width: 30 }, { key: "dept", label: "Department", value: (x) => s.groups.find((g) => g.id === x.groupId)?.name ?? "", width: 22 },
      { key: "status", label: "Status", value: (x) => EQUIPMENT_STATUS[x.status].label, width: 18 }, { key: "qty", label: "Quantity", value: (x) => x.quantity ?? 1 },
      { key: "condition", label: "Condition", value: (x) => x.condition, width: 14 }, { key: "model", label: "Model number", value: (x) => x.model, width: 18 }, { key: "serial", label: "Serial number", value: (x) => x.serial, width: 18 },
      { key: "size", label: "Size", value: (x) => x.size, width: 14 }, { key: "location", label: "Where it is kept", value: (x) => x.location, width: 22 }, { key: "cost", label: "Cost", value: (x) => x.cost, width: 14 },
      { key: "warranty", label: "Warranty until", value: (x) => x.warranty, width: 14 }, { key: "note", label: "Note", value: (x) => x.note, width: 34 },
      { key: "rows", label: "Other details", value: (x) => (x.rows ?? []).map((r) => `${r.label}: ${r.value}`).join("; "), width: 34 }, { key: "by", label: "Added by", value: (x) => who(x.byId), width: 22 },
    ],
  };
}

// =============================================================================================
// Round 13: availability, issues, stock-taking, borrowing
// =============================================================================================
const DAY = 864e5;
const today = () => new Date().toISOString().slice(0, 10);

export type Availability = "available" | "on_loan" | "booked" | "not_available";
export const AVAILABILITY: Record<Availability, { label: string; dot: string }> = {
  available: { label: "Available", dot: "bg-good" }, on_loan: { label: "On loan", dot: "bg-brand" }, booked: { label: "Booked", dot: "bg-glow" }, not_available: { label: "Not available", dot: "bg-ink" },
};
const live = (l: EquipmentLoan) => ["requested", "endorsed", "approved", "out"].includes(l.status);
export function availability(s: SeedState, x: Equipment, on = today()): Availability {
  if (unusable(x.condition) || x.status !== "approved") return "not_available";
  const loans = s.loans.filter((l) => live(l) && l.items.some((i) => i.itemId === x.id));
  if (loans.some((l) => l.status === "out")) return "on_loan";
  if (loans.some((l) => l.from <= on && l.to >= on && l.status === "approved")) return "on_loan";
  if (loans.some((l) => l.to >= on)) return "booked";
  return "available";
}
/** Dates this item is already booked, so nothing is lent twice. */
export const bookings = (s: SeedState, itemId: string) => s.loans.filter((l) => live(l) && l.items.some((i) => i.itemId === itemId)).map((l) => ({ from: l.from, to: l.to, id: l.id }));
export const clashes = (s: SeedState, itemIds: string[], from: string, to: string, except?: string) =>
  s.loans.filter((l) => l.id !== except && live(l) && l.items.some((i) => itemIds.includes(i.itemId)) && l.from <= to && l.to >= from);

// ---------------- Adding items ----------------
const COMMON: Record<string, string[]> = {
  media: ["Camera", "Tripod", "Projector", "HDMI cable", "Laptop", "Video switcher", "Memory card", "Ring light"],
  ushering: ["Offering baskets", "Chairs", "Name tags", "Torch", "Walkie-talkies"],
  children: ["Children's chairs", "Toys", "Whiteboard", "Crayons", "First-aid box"],
  welfare: ["Chest freezer", "Cooking pots", "Gas cylinder"],
  _: ["Microphone", "Speaker", "Extension box", "Keyboard", "Mixer", "Generator", "Canopy", "Plastic chairs", "Table", "Printer"],
};
/** Suggestions as you type: what the church already has first (with how many), then common items for the department. */
export function suggestItems(s: SeedState, q: string, groupId?: string) {
  const t = q.trim().toLowerCase();
  if (t.length < 2) return [];
  const g = s.groups.find((x) => x.id === groupId);
  const have = new Map<string, { name: string; model?: string; size?: string; count: number; where: string }>();
  s.equipment.filter((x) => x.status === "approved" && x.name.toLowerCase().includes(t)).forEach((x) => {
    const k = `${x.name}|${x.model ?? ""}`; const cur = have.get(k);
    have.set(k, { name: x.name, model: x.model, size: x.size, count: (cur?.count ?? 0) + (x.quantity ?? 1), where: s.groups.find((y) => y.id === x.groupId)?.name ?? "" });
  });
  const common = [...(COMMON[g?.tags?.find((x) => COMMON[x]) ?? "_"] ?? []), ...COMMON._].filter((n, i, a) => a.indexOf(n) === i && n.toLowerCase().includes(t) && ![...have.values()].some((h) => h.name.toLowerCase() === n.toLowerCase()));
  return [...[...have.values()].slice(0, 5).map((h) => ({ ...h, hint: `${h.where} has ${h.count}` })), ...common.slice(0, 4).map((n) => ({ name: n, count: 0, hint: "Common item", model: undefined, size: undefined, where: "" }))];
}
/** "Track each one" turns a quantity into separate items, each with its own serial number and condition. */
export function splitItems(base: Equipment, n: number, newId: () => string): Equipment[] {
  return Array.from({ length: n }, (_, i) => ({ ...base, id: i === 0 ? base.id : newId(), quantity: 1, isSet: false, name: n > 1 ? `${base.name} ${i + 1}` : base.name }));
}
/** "Is it still new?" after about two months. */
export function stillNew(s: SeedState, a: Pick<Access, "personId">) {
  const days = s.church.profile?.equipment?.newDays ?? 60;
  return s.equipment.filter((x) => x.status === "approved" && x.condition === "New" && isHeadOf(s, x.groupId, a.personId)
    && Date.now() - Date.parse(x.history.filter((h) => /condition|added|approved|listed/i.test(h.action)).at(-1)?.at ?? x.at) > days * DAY);
}
/** Items needing attention in the departments this person heads. */
export const attentionFor = (s: SeedState, a: Pick<Access, "personId">) => s.equipment.filter((x) => x.status === "approved" && needsAttention(x.condition) && isHeadOf(s, x.groupId, a.personId));

// ---------------- Issues ----------------
export const ISSUE_STATUS: Record<EquipmentIssue["status"], { label: string; tone: "glow" | "good" | "alert" | "neutral" | "brand" }> = {
  pending: { label: "With the head", tone: "glow" }, accepted: { label: "Accepted", tone: "brand" }, returned: { label: "Sent back", tone: "alert" }, rejected: { label: "Not accepted", tone: "neutral" }, fixed: { label: "Fixed", tone: "good" },
};
export function decidesIssue(s: SeedState, a: Pick<Access, "personId">, i: EquipmentIssue) {
  return isHeadOf(s, i.groupId, a.personId) || actsAsHead(s, a.personId, i.groupId, i.byId);
}
/** Someone already reported this item and it's still open. */
export const openIssueFor = (s: SeedState, itemId: string, except?: string) => s.issues.find((i) => i.itemId === itemId && i.id !== except && ["pending", "accepted"].includes(i.status));
/** Past repairs on this item, and what they cost. */
export function repairHistory(s: SeedState, itemId: string, year = new Date().getFullYear()) {
  const fixes = s.funds.filter((f) => !f.parentId && f.at.startsWith(String(year)) && f.stage !== "declined"
    && (f.lines.some((l) => l.equip?.itemId === itemId && l.equip.kind === "repair") || (f.equipmentIds?.includes(itemId) && f.equipmentPurpose === "repair")));
  const cost = fixes.reduce((t, f) => t + f.lines.filter((l) => !l.equip || l.equip.itemId === itemId).reduce((u, l) => u + l.qty * l.unit, 0), 0);
  return { count: fixes.length, cost };
}
export const underWarranty = (x: Equipment) => !!x.warranty && x.warranty >= today();

// ---------------- Stock-taking ----------------
/** Months between stock-takes for this department: its own, else the church's, else every quarter. */
export const stockEvery = (s: SeedState, groupId: string) => s.church.profile?.equipment?.groupEvery?.[groupId] ?? s.church.profile?.equipment?.stockEvery ?? 3;
export function lastStockTake(s: SeedState, groupId: string) {
  return s.stockTakes.filter((t) => t.groupId === groupId && t.status === "confirmed").sort((a, b) => (b.confirmedAt ?? b.at).localeCompare(a.confirmedAt ?? a.at))[0];
}
/** When the next one is due: counted from the department's last stock-take (or when its first item was listed). */
export function nextStockDate(s: SeedState, groupId: string) {
  const last = lastStockTake(s, groupId);
  const firstItem = s.equipment.filter((x) => x.groupId === groupId && x.status === "approved").map((x) => x.at).sort()[0];
  const from = last?.confirmedAt ?? firstItem;
  if (!from) return null;
  const d = new Date(from); d.setMonth(d.getMonth() + stockEvery(s, groupId));
  return d.toISOString().slice(0, 10);
}
export function stockStatus(s: SeedState, groupId: string) {
  const next = nextStockDate(s, groupId);
  const open = s.stockTakes.find((t) => t.groupId === groupId && (t.status === "open" || t.status === "submitted"));
  const last = lastStockTake(s, groupId);
  const days = next ? Math.ceil((Date.parse(next) - Date.now()) / DAY) : null;
  return { next, open, last, overdue: days !== null && days < 0 && !open, soon: days !== null && days >= 0 && days <= 7 };
}
/** What a stock-take found, for the head to review. */
export function stockSummary(s: SeedState, t: StockTake) {
  const items = s.equipment.filter((x) => x.groupId === t.groupId && x.status === "approved");
  const by = (id?: string) => t.entries.find((e) => e.itemId === id);
  const changed = t.entries.filter((e) => { const x = items.find((i) => i.id === e.itemId); return x && e.condition && e.condition !== x.condition; });
  const short = t.entries.filter((e) => { const x = items.find((i) => i.id === e.itemId); return x && e.quantity !== undefined && e.quantity < (x.quantity ?? 1); });
  return { total: items.length, checked: items.filter((i) => by(i.id)).length, fine: t.entries.filter((e) => e.itemId && e.found === "found" && !changed.includes(e) && !short.includes(e)).length,
    changed, missing: t.entries.filter((e) => e.found === "missing"), moved: t.entries.filter((e) => e.found === "moved"), short, extra: t.entries.filter((e) => !e.itemId), items };
}
/** Applying a confirmed stock-take to the list: each item's condition, quantity, place and "last checked". */
export function applyStockTake(s: SeedState, t: StockTake, byId: string): Equipment[] {
  const at = new Date().toISOString();
  return t.entries.filter((e) => e.itemId).map((e) => {
    const x = s.equipment.find((i) => i.id === e.itemId)!;
    if (!x) return null;
    const cond: Condition | undefined = e.found === "missing" ? "Missing" : e.condition ?? (isCondition(x.condition) ? x.condition : undefined);
    const notes = [cond !== x.condition && `${x.condition ?? "No label"} → ${cond}`, e.quantity !== undefined && e.quantity !== (x.quantity ?? 1) && `quantity ${x.quantity ?? 1} → ${e.quantity}`, e.found === "moved" && e.location && `moved to ${e.location}`].filter(Boolean).join(", ");
    return { ...x, condition: cond, quantity: e.quantity ?? x.quantity, location: e.found === "moved" && e.location ? e.location : x.location, checkedAt: at,
      history: [...x.history, { at, byId, action: "Checked in a stock-take", note: notes || undefined }] } as Equipment;
  }).filter((x): x is Equipment => !!x);
}
export const blankEntry = (byId: string, itemId?: string): StockEntry => ({ itemId, found: "found", byId, at: new Date().toISOString() });

// ---------------- Borrowing ----------------
export const LOAN_STATUS: Record<EquipmentLoan["status"], { label: string; tone: "glow" | "good" | "alert" | "neutral" | "brand" }> = {
  asked: { label: "Waiting for their head", tone: "glow" }, requested: { label: "Waiting for the lending head", tone: "glow" }, endorsed: { label: "Waiting for the admin", tone: "glow" },
  approved: { label: "Approved", tone: "brand" }, out: { label: "On loan", tone: "brand" }, returned: { label: "Returned", tone: "good" }, declined: { label: "Declined", tone: "alert" }, cancelled: { label: "Cancelled", tone: "neutral" },
};
export type LoanAction = "endorseOwn" | "approveLender" | "endorseOwner" | "approveAdmin" | "leadOk" | "decline" | "handOver" | "takeBack" | "cancel" | "idSeen";
/** Inside the church: worker → their own head → the lending head (admin informed). External: owner's head endorses → the admin approves. */
export function loanActions(s: SeedState, a: Pick<Access, "personId" | "isAdmin" | "isLead">, l: EquipmentLoan): LoanAction[] {
  const me = a.personId; const out: LoanAction[] = [];
  const lender = isHeadOf(s, l.groupId, me) || inGroup(s, l.groupId, me) || actsAsHead(s, me, l.groupId, l.byId);
  const leadAbove = s.church.profile?.equipment?.leadAbove;
  if (me !== l.byId) {
    if (l.kind === "internal" && l.status === "asked" && (isHeadOf(s, l.toGroupId, me) || actsAsHead(s, me, l.toGroupId, l.byId))) out.push("endorseOwn", "decline");
    if (l.kind === "internal" && l.status === "requested" && (isHeadOf(s, l.groupId, me) || actsAsHead(s, me, l.groupId, l.byId))) out.push("approveLender", "decline");
    if (l.kind === "external" && l.status === "asked" && (isHeadOf(s, l.groupId, me) || actsAsHead(s, me, l.groupId, l.byId))) out.push("endorseOwner", "decline");
    if (l.kind === "external" && l.status === "endorsed") {
      const big = !!leadAbove && loanValue(s, l) > leadAbove;
      if (a.isLead && big && !l.leadOk) out.push("leadOk");
      if (a.isAdmin || a.isLead) out.push("approveAdmin", "decline");
    }
  }
  if (l.status === "approved" && lender) { if (l.kind === "external" && !l.borrower?.idSeen) out.push("idSeen"); out.push("handOver"); }
  if (l.status === "out" && lender) out.push("takeBack");
  if (me === l.byId && ["asked", "requested", "endorsed", "approved"].includes(l.status)) out.push("cancel");
  return out;
}
export const loanValue = (s: SeedState, l: EquipmentLoan) => l.items.reduce((t, i) => t + (s.equipment.find((x) => x.id === i.itemId)?.cost ?? 0) * Math.max(1, i.quantity), 0);
/** Late back: past the "to" date and still out. */
export const overdueLoans = (s: SeedState) => s.loans.filter((l) => l.status === "out" && l.to < today());
/** Waiting on this person: approvals and handovers. */
export const loansWaiting = (s: SeedState, a: Pick<Access, "personId" | "isAdmin" | "isLead">) => s.loans.filter((l) => loanActions(s, a, l).some((k) => !["cancel", "handOver", "takeBack", "idSeen"].includes(k)));
/** Record of a borrower: loans, late returns and damage. */
export function borrowerRecord(s: SeedState, key: { groupId?: string; phone?: string }) {
  const mine = s.loans.filter((l) => (key.groupId && l.toGroupId === key.groupId) || (key.phone && l.borrower?.phone.replace(/\D/g, "").slice(-10) === key.phone.replace(/\D/g, "").slice(-10)));
  return { loans: mine.length, late: mine.filter((l) => l.back && l.back.at.slice(0, 10) > l.to).length, damaged: mine.filter((l) => l.back?.issueId).length };
}
