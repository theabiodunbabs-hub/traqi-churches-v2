/** Round 15: altar calls. Templates, who may take and capture them, routing, assignment, next steps, the daily call list and the report. */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { AltarCall, AltarFamily, AltarResponse, AltarStage, AltarStep, AltarTemplate, FollowerPick, Person, Pledge } from "./types";
import { isVisitor, kindOf } from "./journey";
import { ageOf } from "./family";
import { fullName, hhmm12, waLink } from "./format";
import { isHeadOf } from "./heads";

type Who = Pick<Access, "personId" | "isPastoral" | "isAdmin" | "isLead" | "can" | "isMediaHead">;

export const FAMILY: Record<AltarFamily, { name: string; says: string; icon: string }> = {
  decision: { name: "Decision", says: "Give my life to Christ, rededicate, restoration", icon: "✝" },
  ministry: { name: "Ministry", says: "Holy Spirit baptism, healing, deliverance, prayer", icon: "🕊" },
  giving: { name: "Giving", says: "Pledges of money, materials or service", icon: "🎁" },
  custom: { name: "Custom", says: "Anything your church creates", icon: "✦" },
};

export const STEP_ORDER: AltarStep[] = ["message", "followup", "counselling", "discipler", "class", "meeting", "prayer", "baptism", "pledge", "checkins"];
const NO_ONE: FollowerPick = { groupIds: [], include: [], exclude: [] };

/** Traqi's ready-made templates. Each church can change them and save its own. */
export function builtInTemplates(s: Pick<SeedState, "groups" | "programmes">): AltarTemplate[] {
  const tag = (t: string) => s.groups.filter((g) => g.tags?.includes(t as never)).map((g) => g.id);
  const foundation = s.programmes.find((p) => /foundation|discipleship|believers/i.test(p.name)) ?? s.programmes[0];
  return [
    { id: "t-decision", family: "decision", name: "Give your life to Christ", builtIn: true,
      calls: [{ key: "salvation", label: "I'm giving my life to Christ for the first time", on: true }, { key: "rededicate", label: "I'm rededicating my life to Christ", on: true },
        { key: "restoration", label: "I've made a decision from today's message and need help", on: true }],
      questions: [{ id: "baptise", label: "Would you like to be baptised?", type: "yesno", required: false }],
      steps: { message: true, followup: true, counselling: true, discipler: true, class: !!foundation, meeting: true, baptism: true, checkins: true },
      settings: { within: 48, classId: foundation?.id, meeting: { weekday: 0, time: "13:00", venue: "After service, in the church hall" } },
      followers: { ...NO_ONE, groupIds: tag("followup") }, serious: { ...NO_ONE, pastors: true }, share: "matched", privacy: "followup" },
    { id: "t-ministry", family: "ministry", name: "Ministry and prayer", builtIn: true,
      calls: [{ key: "holy_spirit", label: "Holy Spirit baptism", on: true }, { key: "healing", label: "Healing", on: true }, { key: "deliverance", label: "Deliverance", on: true }, { key: "prayer", label: "Prayer", on: true }],
      questions: [{ id: "details", label: "Tell us what you need (only the prayer team and pastors will see this)", type: "long", required: false }],
      steps: { message: true, followup: true, counselling: true, prayer: true, checkins: true },
      settings: { within: 48 },
      followers: { ...NO_ONE, groupIds: tag("membership").length ? tag("membership") : tag("welfare") }, serious: { ...NO_ONE, pastors: true }, share: "matched", privacy: "confidential" },
    { id: "t-giving", family: "giving", name: "Pledge", builtIn: true,
      calls: [{ key: "money", label: "Money", on: true }, { key: "materials", label: "Materials", on: true }, { key: "service", label: "My time and service", on: true }],
      questions: [],
      steps: { message: true, pledge: true },
      settings: { purpose: "Building fund" },
      followers: { ...NO_ONE }, serious: { ...NO_ONE, pastors: true }, share: "manual", privacy: "finance" },
  ];
}

/** The church's templates: its saved ones, with the built-in ones it hasn't replaced. */
export function templatesOf(s: SeedState): AltarTemplate[] {
  const saved = s.church.profile?.altar?.templates ?? [];
  const builtIn = builtInTemplates(s).filter((t) => !saved.some((x) => x.id === t.id));
  return [...builtIn, ...saved];
}
export const blankTemplate = (id: string, from?: AltarTemplate): AltarTemplate => from
  ? { ...JSON.parse(JSON.stringify(from)), id, name: `${from.name} (copy)`, builtIn: undefined }
  : { id, family: "custom", name: "New altar call", calls: [{ key: "yes", label: "Yes, I'm responding", on: true }], questions: [], steps: { message: true, followup: true }, settings: { within: 48 },
      followers: { ...NO_ONE }, serious: { ...NO_ONE, pastors: true }, share: "even", privacy: "followup" };

/** A new call from a template, for today. */
export function callFrom(t: AltarTemplate, id: string, byId: string, extra: Partial<AltarCall> = {}): AltarCall {
  const { id: _t, builtIn: _b, name, ...rest } = JSON.parse(JSON.stringify(t)) as AltarTemplate;
  void _t; void _b;
  return { ...rest, id, templateId: t.id, title: name, at: new Date().toISOString(), byId, status: "open", showCount: true, ...extra };
}

const inTag = (s: SeedState, id: string, tag: string) => s.groups.some((g) => g.tags?.includes(tag as never) && (g.leaderIds.includes(id) || g.memberIds.includes(id)));
/** Pastors, the admin, Media and the follow-up heads start altar calls. */
export const takesAltarCalls = (s: SeedState, a: Who) => a.isPastoral || a.isAdmin || a.isMediaHead || a.can("followup.assign") || inTag(s, a.personId, "media");
/** Ushers, the follow-up team and any department leader can capture responses. */
export const capturesResponses = (s: SeedState, a: Who) => takesAltarCalls(s, a) || inTag(s, a.personId, "ushering") || inTag(s, a.personId, "followup") || s.groups.some((g) => g.leaderIds.includes(a.personId));
/** Sets up templates, assigns and reassigns. */
export const runsAltar = (a: Who) => a.isPastoral || a.isAdmin || a.can("followup.assign");
/** Sees a response: by its privacy, or because it's theirs to follow up. */
export function seesResponse(a: Who & { canFinance?: boolean }, r: AltarResponse) {
  if (a.isPastoral) return true;
  if (r.assigneeId === a.personId || r.disciplerId === a.personId || r.byId === a.personId) return true;
  if (r.family === "giving") return !!a.canFinance || a.can("finance.review");
  if (r.family === "ministry") return false;
  return a.isAdmin || a.can("followup.assign");
}

const pastorIds = (s: SeedState) => s.assignments.filter((x) => { const r = s.roles.find((y) => y.id === x.roleId); return r && ["lead", "pastor"].includes(r.key ?? ""); }).map((x) => x.personId);
const leaderIds = (s: SeedState) => [...new Set([...s.groups.filter((g) => g.kind === "department").flatMap((g) => g.leaderIds), ...s.people.filter((p) => p.isLeader).map((p) => p.id)])];
/** Everyone a pick covers: whole groups, leaders, pastors and people picked one by one, less those unticked. */
export function poolOf(s: SeedState, pick: FollowerPick): string[] {
  const ids = new Set<string>();
  for (const gid of pick.groupIds) { const g = s.groups.find((x) => x.id === gid); g?.leaderIds.forEach((i) => ids.add(i)); (g?.followup?.team ?? g?.memberIds ?? []).forEach((i) => ids.add(i)); }
  if (pick.leaders) leaderIds(s).forEach((i) => ids.add(i));
  if (pick.pastors) pastorIds(s).forEach((i) => ids.add(i));
  pick.include.forEach((i) => ids.add(i));
  pick.exclude.forEach((i) => ids.delete(i));
  return [...ids].filter((i) => { const p = s.people.find((x) => x.id === i); return p && !p.removed && !p.inactive && !p.unavailable && !p.isChild; });
}
/** Groups a pick can start from, with what each covers. */
export function pickGroups(s: SeedState) {
  return s.groups.filter((g) => g.kind === "department").map((g) => ({ id: g.id, name: g.name, ids: [...new Set([...g.leaderIds, ...(g.followup?.team ?? g.memberIds)])] }));
}

const OPEN: AltarStage[] = ["new", "contacted"];
/** Someone's open altar call people (and disciples). */
export const loadOf = (s: SeedState, id: string) => s.altarResponses.filter((r) => (r.assigneeId === id && OPEN.includes(r.stage)) || (r.disciplerId === id && r.stage !== "member" && r.stage !== "serving" && r.stage !== "unreachable")).length;
export const limitOf = (s: SeedState) => s.church.profile?.altar?.limit ?? 5;
const sameArea = (a?: string, b?: string) => !!a && !!b && a.toLowerCase().split(/[ ,]+/).some((w) => w.length > 3 && b.toLowerCase().includes(w));

/** Share by load (even), or by gender, area and age first (matched). Manual: nobody, the head assigns. */
export function pickFollower(s: SeedState, pool: string[], person: Person | undefined, share: AltarTemplate["share"], extraLoad: Record<string, number> = {}): string | undefined {
  if (share === "manual" || !pool.length) return undefined;
  const load = (id: string) => loadOf(s, id) + (extraLoad[id] ?? 0);
  const free = pool.filter((id) => load(id) < limitOf(s));
  if (!free.length) return undefined;
  let list = free;
  if (share === "matched" && person) {
    const same = free.filter((id) => s.people.find((p) => p.id === id)?.gender === person.gender);
    if (same.length) list = same;
    const near = list.filter((id) => sameArea(s.people.find((p) => p.id === id)?.location, person.location));
    if (near.length) list = near;
  }
  return [...list].sort((x, y) => load(x) - load(y) || x.localeCompare(y))[0];
}

/** Already part of the church: past the visitor stages, or serving somewhere. */
export const isMemberLike = (s: SeedState, p: Person) => !isVisitor(p.stage) || s.groups.some((g) => g.memberIds.includes(p.id) || g.leaderIds.includes(p.id));
/** A member's own leader: their department head, else their Connect group lead. */
export function ownLeader(s: SeedState, p: Person): string | undefined {
  const g = s.groups.find((x) => x.kind === "department" && x.memberIds.includes(p.id) && x.leaderIds.length && !x.leaderIds.includes(p.id));
  if (g) return g.leaderIds[0];
  const cm = s.circleMembers.find((m) => m.personId === p.id && m.status === "active" && m.role === "member");
  return cm ? s.circleMembers.find((m) => m.circleId === cm.circleId && m.role === "lead")?.personId : undefined;
}
const childrenLead = (s: SeedState) => s.groups.find((g) => g.tags?.includes("children" as never) && g.kind === "department")?.leaderIds[0];

/** Where a response goes, and who takes it. */
export function routeResponse(s: SeedState, call: Pick<AltarCall, "family" | "followers" | "serious" | "share" | "steps" | "id">, r: AltarResponse, extraLoad: Record<string, number> = {}): Pick<AltarResponse, "route" | "assigneeId" | "disciplerId" | "member" | "repeat" | "minor"> {
  const p = s.people.find((x) => x.id === r.personId);
  const age = ageOf(p?.birthday);
  const minor = !!p?.isChild || (age !== null && age < 18);
  const repeat = s.altarResponses.some((x) => x.personId === r.personId && x.id !== r.id && x.family === r.family && x.at < r.at);
  const member = !!p && isMemberLike(s, p);
  let route: AltarResponse["route"] = "followup";
  let assigneeId: string | undefined;
  if (minor) { route = "children"; assigneeId = childrenLead(s); }
  else if (r.talk || r.needsPastor || repeat) { route = "pastor"; assigneeId = pickFollower(s, poolOf(s, call.serious), p, "matched", extraLoad) ?? poolOf(s, call.serious)[0]; }
  else if (member && call.family === "decision" && p) { route = "leader"; assigneeId = ownLeader(s, p) ?? pickFollower(s, poolOf(s, call.followers), p, call.share, extraLoad); }
  else assigneeId = pickFollower(s, poolOf(s, call.followers), p, call.share, extraLoad);
  const disciplerId = call.steps.discipler && call.family === "decision" && !minor && r.choices.includes("salvation") ? pickDiscipler(s, p, extraLoad) : undefined;
  return { route, assigneeId, disciplerId, member, repeat, minor };
}
export function pickDiscipler(s: SeedState, p: Person | undefined, extraLoad: Record<string, number> = {}) {
  const pool = (s.church.profile?.altar?.disciplers ?? []).filter((d) => loadOf(s, d.personId) + (extraLoad[d.personId] ?? 0) < d.limit && d.personId !== p?.id);
  const same = pool.filter((d) => s.people.find((x) => x.id === d.personId)?.gender === p?.gender);
  return (same.length ? same : pool).sort((a, b) => loadOf(s, a.personId) - loadOf(s, b.personId))[0]?.personId;
}

/** Route every response nobody has taken yet (run when a pastor or follow-up head opens Traqi). */
export function routeWaiting(s: SeedState): AltarResponse[] {
  const extra: Record<string, number> = {};
  const out: AltarResponse[] = [];
  for (const r of s.altarResponses.filter((x) => !x.route && x.consent)) {
    const call = s.altarCalls.find((c) => c.id === r.callId) ?? alwaysCall(s);
    if (!call) continue;
    const patch = routeResponse(s, call, r, extra);
    if (patch.assigneeId) extra[patch.assigneeId] = (extra[patch.assigneeId] ?? 0) + 1;
    if (patch.disciplerId) extra[patch.disciplerId] = (extra[patch.disciplerId] ?? 0) + 1;
    out.push({ ...r, ...patch });
  }
  return out;
}
/** The always-open "Give your life to Christ" link uses the Decision template. */
export function alwaysCall(s: SeedState): AltarCall | undefined {
  const t = templatesOf(s).find((x) => x.family === "decision");
  return t ? { ...callFrom(t, "always", ""), title: t.name, status: "open" } : undefined;
}

/** The next steps, written as sentences the pastor switches on or off. */
export function stepSentences(s: SeedState, t: Pick<AltarTemplate, "steps" | "settings" | "family">): { key: AltarStep; text: string; on: boolean }[] {
  const prog = s.programmes.find((p) => p.id === t.settings.classId);
  const m = t.settings.meeting;
  const day = m ? ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][m.weekday] : "";
  const text: Record<AltarStep, string> = {
    message: t.family === "giving" ? "Send a thank-you message the same day" : "Send a welcome message the same day",
    followup: `Someone calls within ${t.settings.within ?? 48} hours`,
    counselling: "People who ask to speak to someone go to the counselling team or pastors",
    discipler: "Give each new believer a discipler (2–3 people each)",
    class: prog ? `Enrol them in the next ${prog.name}` : "Enrol them in the next discipleship class",
    meeting: m ? `Invite them to a meeting: ${day} ${hhmm12(m.time)}${m.venue ? `, ${m.venue}` : ""}` : "Invite them to a meeting for new believers",
    prayer: "The prayer team prays with them",
    baptism: "Add those who want to be baptised to the baptism list",
    pledge: "Record the pledge, then send reminders and thank-yous",
    checkins: "Check in on day 7, 14 and 30",
  };
  const fits = (k: AltarStep) => t.family === "giving" ? ["message", "pledge", "followup"].includes(k) : t.family === "ministry" ? !["discipler", "class", "baptism", "pledge"].includes(k) : k !== "pledge";
  return STEP_ORDER.filter(fits).map((k) => ({ key: k, text: text[k], on: !!t.steps[k] }));
}

/** The messages that go with a response (sent through the Comms Center when it's on; until then, one tap on WhatsApp). */
export function messagesFor(s: SeedState, call: Pick<AltarCall, "family" | "theme" | "settings" | "steps" | "byId" | "preacherId">, r: Pick<AltarResponse, "choices" | "at">, p: Person) {
  const church = s.church.name;
  const pastor = s.people.find((x) => x.id === (call.preacherId ?? call.byId));
  const by = pastor ? `Pastor ${pastor.firstName}` : "the pastors";
  const t0 = call.theme?.replace(/^on /i, "").trim();
  const theme = t0 ? ` on ${t0.charAt(0).toLowerCase()}${t0.slice(1)}` : "";
  const out: { key: string; day: number; text: string }[] = [];
  if (call.steps.message) {
    if (call.family === "giving") out.push({ key: "message:thanks", day: 0, text: `${p.firstName}, thank you for your pledge${call.settings.purpose ? ` to the ${call.settings.purpose.toLowerCase()}` : ""}. May God reward your giving. ${church}` });
    else if (call.family === "ministry") out.push({ key: "message:welcome", day: 0, text: `${p.firstName}, thank you for coming forward today. We're praying with you, and someone from ${church} will call you soon.` });
    else if (r.choices.includes("salvation")) out.push({ key: "message:welcome", day: 0, text: `${p.firstName}, welcome to God's family! Today you responded to the message${theme}. ${by} and all of us at ${church} are glad. Someone will call you this week.` });
    else out.push({ key: "message:welcome", day: 0, text: `${p.firstName}, thank you for responding today. We're with you on this walk. Someone from ${church} will be in touch soon.` });
  }
  if (call.steps.meeting && call.settings.meeting) {
    const m = call.settings.meeting; const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][m.weekday];
    out.push({ key: "message:meeting", day: 3, text: `${p.firstName}, you're invited to our meeting for new believers this ${day} at ${hhmm12(m.time)}${m.venue ? ` (${m.venue.charAt(0).toLowerCase()}${m.venue.slice(1)})` : ""}. We'd love to see you.` });
  }
  if (call.steps.class) { const prog = s.programmes.find((x) => x.id === call.settings.classId); if (prog) out.push({ key: "message:class", day: 3, text: `${p.firstName}, the next ${prog.name} is for you. It's where your new walk with God takes root. Reply and we'll save you a seat.` }); }
  if (call.steps.checkins) out.push({ key: "message:day7", day: 7, text: `${p.firstName}, "Therefore if any man be in Christ, he is a new creature" (2 Corinthians 5:17). See you on Sunday! ${church}` });
  return out;
}
export const whatsappTo = (p: Person, text: string) => waLink(p.whatsapp || p.phone, text);

const DAY = 864e5;
const reached = (r: AltarResponse) => r.outcomes.some((o) => o.outcome === "reached" || o.outcome === "met" || o.outcome === "prayed");
/** Hours since the response with nobody reaching them; null once someone has. */
export const waitingHours = (r: AltarResponse, now = Date.now()) => reached(r) ? null : (now - Date.parse(r.at)) / 36e5;
export const contactedWithin = (r: AltarResponse, hours = 48) => { const o = r.outcomes.find((x) => x.outcome === "reached" || x.outcome === "met" || x.outcome === "prayed"); return !!o && Date.parse(o.at) - Date.parse(r.at) <= hours * 36e5; };

export type CallItem = { r: AltarResponse; p: Person; why: string; urgent: boolean; role: "follower" | "discipler" };
/** "Call these people today": first calls, tries again after no answer, and the day 7, 14 and 30 check-ins. */
export function callList(s: SeedState, me: string, now = Date.now()): CallItem[] {
  const out: CallItem[] = [];
  const today = new Date(now).toISOString().slice(0, 10);
  for (const r of s.altarResponses) {
    const p = s.people.find((x) => x.id === r.personId);
    if (!p || ["member", "serving", "unreachable", "completed"].includes(r.stage)) continue;
    const call = s.altarCalls.find((c) => c.id === r.callId);
    const last = r.outcomes.at(-1);
    const calledToday = r.outcomes.some((o) => o.byId === me && o.at.slice(0, 10) === today);
    if (r.assigneeId === me && !calledToday && (call?.steps.followup ?? r.family !== "giving")) {
      const h = (now - Date.parse(r.at)) / 36e5;
      if (!reached(r)) out.push({ r, p, why: last?.outcome === "no_answer" ? "Try again: no answer last time" : r.route === "pastor" ? "Asked to speak to someone" : "First call", urgent: h > (call?.settings.within ?? 48) || r.route === "pastor", role: "follower" });
      else if (call?.steps.checkins ?? true) {
        const days = Math.floor((now - Date.parse(r.at)) / DAY);
        const due = [7, 14, 30].filter((d) => days >= d && !r.done.includes(`checkin:${d}`)).at(-1);
        if (due) out.push({ r, p, why: `Day ${due} check-in`, urgent: false, role: "follower" });
      }
    }
    if (r.disciplerId === me && !calledToday && reached(r)) {
      const lastMine = [...r.outcomes].reverse().find((o) => o.byId === me);
      if (!lastMine || now - Date.parse(lastMine.at) > 7 * DAY) out.push({ r, p, why: `Week ${weekOf(r, now)} with your disciple`, urgent: false, role: "discipler" });
    }
  }
  return out.sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.r.at.localeCompare(b.r.at));
}
export const weekOf = (r: Pick<AltarResponse, "at">, now = Date.now()) => Math.max(1, Math.floor((now - Date.parse(r.at)) / (7 * DAY)) + 1);
export const DEFAULT_GUIDE = ["Assurance of salvation", "Prayer and the Word", "The church family", "Baptism and the Holy Spirit", "Sharing your faith", "Serving God with your gifts"];
export const guideOf = (s: SeedState) => s.church.profile?.altar?.guide?.length ? s.church.profile.altar.guide : DEFAULT_GUIDE;

/** After one tap on the call list: the outcome, the stage, and a pastor if needed. */
export function withOutcome(r: AltarResponse, outcome: AltarResponse["outcomes"][number]["outcome"], byId: string, note?: string, checkinDay?: number): AltarResponse {
  const at = new Date().toISOString();
  const next: AltarResponse = { ...r, outcomes: [...r.outcomes, { at, byId, outcome, note }] };
  if ((outcome === "reached" || outcome === "met" || outcome === "prayed") && r.stage === "new") next.stage = "contacted";
  if (outcome === "needs_pastor") { next.needsPastor = true; next.route = "pastor"; }
  if (outcome === "wrong_number" && r.outcomes.filter((o) => o.outcome === "wrong_number").length >= 1) next.stage = "unreachable";
  if (checkinDay) next.done = [...r.done, `checkin:${checkinDay}`];
  return next;
}

/** Nobody has reached them: a reminder after the first wait, reassign after the second. */
export function escalations(s: SeedState, now = Date.now()) {
  const e = s.church.profile?.altar?.escalate ?? { first: 48, second: 96 };
  const follows = (r: AltarResponse) => { const c = s.altarCalls.find((x) => x.id === r.callId); return c ? !!c.steps.followup : r.family !== "giving"; };
  return s.altarResponses.filter((r) => r.consent && r.route && follows(r) && !["unreachable", "member", "serving"].includes(r.stage)).map((r) => ({ r, h: waitingHours(r, now) }))
    .filter((x) => x.h !== null && x.h >= e.first).map((x) => ({ r: x.r, level: (x.h! >= e.second ? 2 : 1) as 1 | 2, hours: Math.round(x.h!) }));
}

/** Reassign to the next free person in the call's pool (not the one who had it). */
export function reassign(s: SeedState, r: AltarResponse, byId: string, to?: string): AltarResponse {
  const call = s.altarCalls.find((c) => c.id === r.callId) ?? alwaysCall(s);
  const pool = poolOf(s, r.route === "pastor" ? call?.serious ?? NO_ONE : call?.followers ?? NO_ONE).filter((i) => i !== r.assigneeId);
  const next = to ?? pickFollower(s, pool, s.people.find((p) => p.id === r.personId), call?.share === "manual" ? "even" : call?.share ?? "even");
  if (!next) return r;
  return { ...r, assigneeId: next, reassigned: [...(r.reassigned ?? []), { at: new Date().toISOString(), from: r.assigneeId, to: next, byId }] };
}

const STAGE_ORDER: AltarStage[] = ["new", "contacted", "in_class", "completed", "baptised", "member", "serving"];
/** Where they really are: the response's stage, moved on by class enrolment, completion and their church stage. */
export function stageNow(s: SeedState, r: AltarResponse): AltarStage {
  if (r.stage === "unreachable") return r.stage;
  const p = s.people.find((x) => x.id === r.personId);
  const call = s.altarCalls.find((c) => c.id === r.callId);
  let st: AltarStage = r.stage;
  const up = (x: AltarStage) => { if (STAGE_ORDER.indexOf(x) > STAGE_ORDER.indexOf(st)) st = x; };
  const en = s.enrolments.filter((e) => e.personId === r.personId && e.enrolledAt >= r.at.slice(0, 10) && (!call?.settings.classId || e.programmeId === call.settings.classId));
  if (en.length) up("in_class");
  if (en.some((e) => e.status === "completed")) up("completed");
  if (p?.milestones?.baptism && p.milestones.baptism >= r.at.slice(0, 10)) up("baptised");
  if (p && !isVisitor(p.stage)) up(kindOf(p.stage) === "member" ? "member" : "serving");
  return st;
}
export const STAGE_LABEL: Record<AltarStage, string> = { new: "Responded", contacted: "Contacted", in_class: "In class", completed: "Finished the class", baptised: "Baptised", member: "Member", serving: "Serving", unreachable: "Can't be reached" };

/** The journey from the altar into the church family, for a set of responses. */
export function funnel(s: SeedState, list: AltarResponse[]) {
  const stages = list.map((r) => stageNow(s, r));
  const atLeast = (k: AltarStage) => stages.filter((x) => x !== "unreachable" && STAGE_ORDER.indexOf(x) >= STAGE_ORDER.indexOf(k)).length;
  return [
    { key: "responded", label: "Responded", n: list.length },
    { key: "contacted48", label: "Contacted within 48 hours", n: list.filter((r) => contactedWithin(r)).length },
    { key: "in_class", label: "Started the class", n: atLeast("in_class") },
    { key: "completed", label: "Finished the class", n: atLeast("completed") },
    { key: "baptised", label: "Baptised", n: atLeast("baptised") },
    { key: "member", label: "Became members", n: atLeast("member") },
    { key: "serving", label: "Serving", n: atLeast("serving") },
  ];
}
/** Counts for one call, for the pastor's summary and the service and event reports. */
export function callSummary(s: SeedState, call: AltarCall) {
  const list = s.altarResponses.filter((r) => r.callId === call.id);
  const by = (k: string) => list.filter((r) => r.choices.includes(k)).length;
  return {
    total: list.length, list,
    choices: call.calls.filter((c) => c.on).map((c) => ({ key: c.key, label: c.label, n: by(c.key) })),
    online: list.filter((r) => r.online).length,
    assigned: list.filter((r) => r.assigneeId).length,
    talk: list.filter((r) => r.talk || r.needsPastor).length,
    minors: list.filter((r) => r.minor).length,
  };
}
export const responsesForEvent = (s: SeedState, eventId: string) => { const ids = new Set(s.altarCalls.filter((c) => c.eventId === eventId).map((c) => c.id)); return s.altarResponses.filter((r) => ids.has(r.callId)); };
export const plainSummary = (s: SeedState, call: AltarCall) => {
  const x = callSummary(s, call);
  const parts = x.choices.filter((c) => c.n).map((c) => `${c.n} ${c.n === 1 ? shortChoice(c.key, c.label).replace(/^new believers$/, "new believer").replace(/s$/, "") : shortChoice(c.key, c.label)}`);
  return `${x.total} responded${parts.length ? `: ${parts.join(", ")}` : ""}. ${x.assigned === x.total ? "All assigned." : `${x.total - x.assigned} waiting to be assigned.`}${x.talk ? ` ${x.talk} asked for a pastor.` : ""}`;
};
const shortChoice = (k: string, l: string) => ({ salvation: "new believers", rededicate: "rededications", restoration: "restorations", holy_spirit: "for the Holy Spirit", healing: "for healing", deliverance: "for deliverance", prayer: "for prayer", money: "money pledges", materials: "material pledges", service: "service pledges" } as Record<string, string>)[k] ?? l.toLowerCase();

// ---------- Pledges ----------
export const paidOf = (p: Pledge) => p.payments.reduce((n, x) => n + (x.amount ?? 0), 0);
export function pledgeStatus(p: Pledge): Pledge["status"] {
  if (p.status === "released") return "released";
  if (p.kind !== "money") return p.payments.length ? "fulfilled" : "open";
  const paid = paidOf(p);
  return p.amount && paid >= p.amount ? "fulfilled" : paid > 0 ? "part" : "open";
}
export const PLEDGE_STATUS: Record<Pledge["status"], string> = { open: "Open", part: "Part-paid", fulfilled: "Fulfilled", released: "Released" };
/** Due within the next few days or overdue, and not yet fulfilled. */
export const pledgeDue = (p: Pledge, now = Date.now(), days = 3) => !!p.due && ["open", "part"].includes(pledgeStatus(p)) && Date.parse(p.due) - now <= days * DAY;
export const overdue = (p: Pledge, now = Date.now()) => !!p.due && ["open", "part"].includes(pledgeStatus(p)) && Date.parse(p.due) + DAY < now;
/** Pledges from giving responses that Finance hasn't recorded yet. */
export function pledgesToRecord(s: SeedState, byId: string, id: (p: string) => string): Pledge[] {
  return s.altarResponses.filter((r) => r.family === "giving" && r.consent && !s.pledges.some((p) => p.responseId === r.id)).map((r) => {
    const call = s.altarCalls.find((c) => c.id === r.callId);
    const kind = (["money", "materials", "service"].find((k) => r.choices.includes(k)) ?? "money") as Pledge["kind"];
    const amount = Number(String(r.answers.amount ?? "").replace(/[^\d.]/g, "")) || undefined;
    return { id: id("pl"), personId: r.personId, responseId: r.id, callId: r.callId, at: r.at, byId, kind, purpose: String(r.answers.purpose || call?.settings.purpose || call?.title || "Pledge"),
      amount: kind === "money" ? amount : undefined, description: kind !== "money" ? String(r.answers.what ?? r.answers.amount ?? "") || undefined : undefined,
      due: String(r.answers.due ?? "") || undefined, plan: (["once", "weekly", "monthly"].includes(String(r.answers.plan)) ? r.answers.plan : "once") as Pledge["plan"], payments: [], status: "open" as const };
  });
}
export const pledgeTotals = (list: Pledge[]) => {
  const money = list.filter((p) => p.kind === "money" && p.status !== "released");
  return { pledged: money.reduce((n, p) => n + (p.amount ?? 0), 0), paid: money.reduce((n, p) => n + paidOf(p), 0), count: list.length, fulfilled: list.filter((p) => pledgeStatus(p) === "fulfilled").length, overdue: list.filter((p) => overdue(p)).length };
};

/** Who sees what on the altar call page. */
export const altarTabs = (s: SeedState, a: Who & { canFinance?: boolean }) => ({
  run: runsAltar(a), take: takesAltarCalls(s, a), capture: capturesResponses(s, a),
  pledges: a.isPastoral || !!a.canFinance || a.can("finance.review"),
  mine: s.altarResponses.some((r) => r.assigneeId === a.personId || r.disciplerId === a.personId),
  discipler: (s.church.profile?.altar?.disciplers ?? []).some((d) => d.personId === a.personId),
});
export const nameOfPerson = (s: SeedState, id?: string) => fullName(s.people.find((p) => p.id === id));
export const headOf = (s: SeedState, groupId: string, id: string) => isHeadOf(s, groupId, id);
