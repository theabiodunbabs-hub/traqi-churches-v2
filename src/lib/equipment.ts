/**
 * Equipment: what each department owns. A member's item or change waits for the head of department; the head's is at once.
 * Nothing is deleted: items are retired. The database applies the same rules (round 12: equipment_guard).
 */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { SheetSpec } from "./download";
import type { Equipment, EquipmentFields, EquipmentStatus, FundRequest, Group } from "./types";
import { actsAsHead, inGroup, isHeadOf, standsIn } from "./heads";
import { fullName } from "./format";

export const EQUIPMENT_STATUS: Record<EquipmentStatus, { label: string; tone: "neutral" | "brand" | "glow" | "good" | "alert" }> = {
  pending: { label: "Waiting for the head", tone: "glow" }, returned: { label: "Sent back", tone: "alert" }, rejected: { label: "Rejected", tone: "alert" },
  approved: { label: "Listed", tone: "good" }, retired: { label: "Retired", tone: "neutral" },
};
export const CONDITIONS = ["New", "Good", "Fair", "Needs repair", "Not working"];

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
