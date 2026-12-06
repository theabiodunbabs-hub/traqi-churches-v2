/** Round 15: what's waiting on someone for altar calls, pledges and celebration cards. */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { Person } from "./types";
import type { Note } from "./domain";
import { callList, escalations, overdue, pledgeDue, pledgeStatus, runsAltar, seesResponse } from "./altar";
import { askWho, cardState, namesOf, needsPhoto, runsCards, upcoming } from "./cards";
import { fullName, money, shortDate } from "./format";

export function round15Notes(s: SeedState, a: Access, me: Person, now = Date.now()): Note[] {
  const out: Note[] = [];
  const iso = new Date(now).toISOString();
  // Altar calls: my calls today, people nobody has reached, responses waiting to be routed
  const mine = callList(s, me.id, now);
  if (mine.length) out.push({ key: `ac-mine-${mine.length}-${iso.slice(0, 10)}`, title: `Call ${mine.length === 1 ? fullName(mine[0].p) : `${mine.length} people`} today`, body: mine.slice(0, 3).map((x) => `${x.p.firstName}: ${x.why}`).join(" · "), href: "/altar?tab=mine", tone: mine.some((x) => x.urgent) ? "alert" : "brand", at: mine[0].r.at });
  if (runsAltar(a)) {
    const esc = escalations(s, now).filter((x) => seesResponse(a, x.r));
    const lvl2 = esc.filter((x) => x.level === 2);
    if (esc.length) out.push({ key: `ac-esc-${esc.length}-${lvl2.length}`, title: `${esc.length} altar call ${esc.length === 1 ? "response hasn't" : "responses haven't"} been reached`, body: lvl2.length ? `${lvl2.length} waited over 4 days: give them to someone else` : "Nobody has called them in 48 hours", href: "/altar?tab=responses", tone: "alert", at: esc[0].r.at });
    const unrouted = s.altarResponses.filter((r) => !r.route && r.consent);
    if (unrouted.length) out.push({ key: `ac-new-${unrouted.length}`, title: `${unrouted.length} new altar call response${unrouted.length === 1 ? "" : "s"}`, body: "Open to assign them", href: "/altar?tab=responses", tone: "glow", at: unrouted[0].at });
  }
  // Class team: people to enrol after an altar call
  if (a.can("classes.manage")) {
    const toEnrol = s.altarResponses.filter((r) => { const c = s.altarCalls.find((x) => x.id === r.callId); return c?.steps.class && c.settings.classId && !r.done.includes("class") && !s.enrolments.some((e) => e.personId === r.personId && e.programmeId === c.settings.classId) && r.stage !== "unreachable"; });
    if (toEnrol.length) out.push({ key: `ac-class-${toEnrol.length}`, title: `${toEnrol.length} from altar calls to enrol in class`, body: "Open each to enrol them", href: "/altar?tab=responses", tone: "brand", at: toEnrol[0].at });
  }
  // Pledges: mine due soon; Finance: overdue
  s.pledges.filter((p) => p.personId === me.id && pledgeDue(p, now)).forEach((p) => out.push({ key: `pl-due-${p.id}-${p.payments.length}`, title: overdue(p, now) ? "Your pledge is past its date" : "Your pledge is due soon", body: `${p.purpose}${p.amount ? `: ${money(p.amount)}` : ""}${p.due ? ` · ${shortDate(p.due)}` : ""}`, href: "/today", tone: "brand", at: p.due ?? p.at }));
  if (a.isPastoral || a.canFinance || a.can("finance.review")) {
    const od = s.pledges.filter((p) => overdue(p, now) && pledgeStatus(p) !== "released");
    if (od.length) out.push({ key: `pl-od-${od.length}`, title: `${od.length} pledge${od.length === 1 ? " is" : "s are"} overdue`, body: "Send a kind reminder", href: "/altar?tab=pledges", tone: "glow", at: od[0].due ?? od[0].at });
  }
  // Cards: photos I'm asked for; the cards team: today's cards and photos needed this week
  const today = new Date(now + 36e5).toISOString().slice(0, 10);
  const week = upcoming(s, today, 7);
  week.filter((c) => c.date > today && c.inDays <= 7 && needsPhoto(s, c) && askWho(s, c).some((p) => p.id === me.id)).forEach((c) => out.push({
    key: `cd-ask-${c.key}-${c.occasion}-${c.year}-${c.inDays <= 3 ? 3 : 7}`, title: c.occasion === "child_birthday" ? `Add a photo for ${c.people[0].firstName}'s birthday card` : c.occasion === "anniversary" ? "Add a photo for your anniversary card" : "Add a photo for your birthday card",
    body: `The church is celebrating on ${shortDate(c.date)}`, href: "/today", tone: "brand", at: iso }));
  if (runsCards(s, a)) {
    const todays = week.filter((c) => c.date === today);
    const review = todays.filter((c) => ["waiting", "scheduled"].includes(cardState(s, c, new Date(now))));
    if (review.length) out.push({ key: `cd-today-${today}-${review.length}`, title: `${review.length} celebration card${review.length === 1 ? "" : "s"} today`, body: review.slice(0, 3).map((c) => namesOf(c)).join(", "), href: "/celebrations", tone: "glow", at: iso });
    const photos = week.filter((c) => c.date > today && needsPhoto(s, c));
    if (photos.length) out.push({ key: `cd-photos-${today}-${photos.length}`, title: `${photos.length} card${photos.length === 1 ? " needs a photo" : "s need photos"} this week`, body: "Ask them with one tap", href: "/celebrations?tab=week", tone: "brand", at: iso });
  }
  return out;
}
