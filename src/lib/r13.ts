/** Round 13: what's waiting on someone across budgets, equipment, borrowing, testimonies and family. */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { Person } from "./types";
import type { Note } from "./domain";
import { attentionFor, decidesIssue, loanActions, overdueLoans, stillNew, stockStatus } from "./equipment";
import { combineHints, openTasksFor, workerState } from "./budgets";
import { testimonyNotes } from "./testimonies";
import { childrenOf, comingOfAge, pendingLinksFor } from "./family";
import { fullName, shortDate } from "./format";
import { isHeadOf } from "./heads";

/** The gate team: members of the department the admin chose (e.g. Security), or the named team; the admin and Lead Pastor too. */
export function gateTeam(s: SeedState, a: Pick<Access, "personId" | "isAdmin" | "isLead">) {
  const e = s.church.profile?.equipment;
  if (a.isAdmin || a.isLead) return true;
  if (e?.gateTeam?.includes(a.personId)) return true;
  const g = s.groups.find((x) => x.id === e?.gateGroupId);
  return !!g && (g.memberIds.includes(a.personId) || g.leaderIds.includes(a.personId));
}

export function round13Notes(s: SeedState, a: Access, me: Person): Note[] {
  const out: Note[] = [];
  const now = new Date().toISOString();
  // Budgets
  openTasksFor(s, me.id).forEach((t) => out.push({ key: `bt-${t.id}`, title: "Your head asked you to prepare a budget", body: t.title + (t.due ? ` · by ${shortDate(t.due)}` : ""), href: `/budgets?task=${t.id}`, tone: "brand", at: t.at }));
  s.funds.filter((f) => f.byId === me.id && workerState(s, f) === "changes" && f.groupId && !isHeadOf(s, f.groupId, me.id)).forEach((f) => out.push({ key: `bc-${f.id}-${f.history.length}`, title: "Your head asked for changes", body: f.title, href: `/budgets?id=${f.id}`, tone: "glow", at: f.history.at(-1)?.at ?? f.at }));
  s.funds.filter((f) => f.reportById === me.id && f.stage === "paid" && !f.report).forEach((f) => out.push({ key: `br-${f.id}`, title: "Please send the receipts", body: f.title, href: `/budgets?id=${f.id}`, tone: "glow", at: f.payments.at(-1)?.at ?? f.at }));
  combineHints(s, a).forEach((g) => out.push({ key: `bh-${g.key}-${g.list.length}`, title: `${g.list.length} budgets for ${g.title} are waiting`, body: "Combine them into one?", href: "/budgets", tone: "brand", at: g.list[0].at }));
  // Equipment
  s.issues.filter((i) => i.status === "pending" && i.byId !== me.id && decidesIssue(s, a, i)).forEach((i) => out.push({ key: `ei-${i.id}`, title: "An equipment issue needs you", body: `${s.equipment.find((x) => x.id === i.itemId)?.name ?? "An item"}: ${i.condition}`, href: `/equipment?issue=${i.id}`, tone: "glow", at: i.at }));
  s.issues.filter((i) => i.byId === me.id && i.status === "returned").forEach((i) => out.push({ key: `eir-${i.id}-${i.history.length}`, title: "Your head sent back an issue you logged", body: i.history.at(-1)?.note ?? "", href: `/equipment?issue=${i.id}`, tone: "alert", at: i.history.at(-1)?.at ?? i.at }));
  const att = attentionFor(s, a);
  if (att.length) out.push({ key: `ea-${att.length}`, title: `${att.length} item${att.length > 1 ? "s" : ""} need attention`, body: "Needs repair, not working or missing", href: "/equipment?attention=1", tone: "alert", at: now });
  stillNew(s, a).slice(0, 3).forEach((x) => out.push({ key: `en-${x.id}`, title: `Is the ${x.name} still new?`, body: "Tap to update its condition", href: `/equipment?item=${x.id}`, tone: "brand", at: x.at }));
  s.groups.filter((g) => isHeadOf(s, g.id, me.id) && g.kind === "department" && s.equipment.some((x) => x.groupId === g.id && x.status === "approved")).forEach((g) => {
    const st = stockStatus(s, g.id);
    if (st.overdue || st.soon) out.push({ key: `es-${g.id}-${st.next}`, title: st.overdue ? `${g.name}'s stock-take is overdue` : `${g.name}'s stock-take is due ${shortDate(st.next!)}`, body: `${s.equipment.filter((x) => x.groupId === g.id && x.status === "approved").length} items`, href: `/equipment?stock=${g.id}`, tone: st.overdue ? "alert" : "brand", at: now });
  });
  s.stockTakes.filter((t) => t.status === "open" && t.assigneeIds.includes(me.id)).forEach((t) => out.push({ key: `est-${t.id}`, title: "You're on a stock-take", body: s.groups.find((g) => g.id === t.groupId)?.name ?? "", href: `/equipment?take=${t.id}`, tone: "brand", at: t.at }));
  s.stockTakes.filter((t) => t.status === "submitted" && isHeadOf(s, t.groupId, me.id)).forEach((t) => out.push({ key: `esc-${t.id}`, title: "A stock-take is ready to confirm", body: s.groups.find((g) => g.id === t.groupId)?.name ?? "", href: `/equipment?take=${t.id}`, tone: "glow", at: t.at }));
  // Borrowing
  s.loans.forEach((l) => {
    const acts = loanActions(s, a, l);
    const item = l.items.map((i) => i.name).join(", ");
    if (acts.some((k) => ["endorseOwn", "approveLender", "endorseOwner", "approveAdmin", "leadOk"].includes(k))) out.push({ key: `lo-${l.id}-${l.status}`, title: l.kind === "external" ? "An external loan needs your approval" : "A department wants to borrow", body: item, href: `/equipment?loan=${l.id}`, tone: "glow", at: l.at });
    if (l.byId === me.id && ["approved", "declined"].includes(l.status)) out.push({ key: `lm-${l.id}-${l.status}`, title: l.status === "approved" ? "Your borrowing request was approved" : "Your borrowing request was declined", body: item, href: `/equipment?loan=${l.id}`, tone: l.status === "approved" ? "good" : "alert", at: l.history.at(-1)?.at ?? l.at });
  });
  overdueLoans(s).filter((l) => l.byId === me.id || isHeadOf(s, l.groupId, me.id) || (a.isAdmin && l.kind === "external")).forEach((l) => out.push({ key: `lod-${l.id}`, title: "A loan is overdue", body: `${l.items.map((i) => i.name).join(", ")} was due back ${shortDate(l.to)}`, href: `/equipment?loan=${l.id}`, tone: "alert", at: l.to }));
  // Testimonies
  out.push(...testimonyNotes(s, a));
  // Family
  pendingLinksFor(s, me.id).forEach((r) => { const by = s.people.find((p) => p.id === r.byId); out.push({ key: `fl-${r.id}`, title: `${by ? fullName(by) : "Someone"} added you as family`, body: "Confirm or decline", href: "/today#family", tone: "brand", at: r.at }); });
  childrenOf(s, me.id).forEach((k) => (s.childSafety.find((x) => x.id === k.id)?.views ?? []).filter((v) => Date.now() - Date.parse(v.at) < 7 * 864e5).forEach((v) => {
    const by = s.people.find((p) => p.id === v.byId);
    out.push({ key: `fe-${k.id}-${v.at}`, title: `${k.firstName}'s medical notes were opened in an emergency`, body: `${by ? fullName(by) : "A pastor"}: ${v.reason}`, href: `/people/${k.id}`, tone: "alert", at: v.at });
  }));
  if (a.isAdmin || a.can("people.edit")) {
    const c = comingOfAge(s);
    if (c.adults.length) out.push({ key: `fa-${c.adults.length}`, title: `${c.adults.length} young ${c.adults.length === 1 ? "person has" : "people have"} turned 18`, body: "Make them their own adult record, with their own consent", href: `/people/${c.adults[0].id}`, tone: "brand", at: now });
  }
  return out;
}
