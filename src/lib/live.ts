/**
 * Live data: loads one church from Supabase into the same shape the app uses,
 * and saves changes back. Screens never talk to the database directly; they
 * change state through the store, and syncState writes the difference.
 */
import { supabase } from "./supabase";
import { namesFromGoogle, type MemberStatus } from "./event-join";
import { DEFAULT_PROFILE, emptyCollections } from "./seed-more";
import type { SeedState } from "./seed";
import type { InboxItem } from "./types";
import type { AltarFamily, AltarTemplate, CardOccasion } from "./types";
import type { Activity, CareNote, Church, Contact, FollowCase, Group, Household, Person, Placement, Role, RoleAssignment, WelfareRequest, CounselRequest } from "./types";
import { keyOf, type ListKey } from "./store";
import type { InviteFace, InviteFeed } from "./invites";
import type { ConnectSuggestion, DirEntry, DirScope } from "./directory";
import type { Board, ChallengeCard } from "./invite-challenge";

/**
 * New collections are stored whole in a `data` column, with a few plain columns
 * beside it that the database's privacy rules check.
 */
const JSON_TABLES: { key: ListKey; table: string; cols: (x: Record<string, unknown>) => Row }[] = [
  { key: "meetings", table: "meetings", cols: (x) => ({ kind: x.kind, date: x.date }) },
  { key: "headcounts", table: "headcounts", cols: (x) => ({ meeting_id: x.meetingId }) },
  { key: "attendance", table: "attendance_records", cols: (x) => ({ meeting_id: x.meetingId, person_id: x.personId }) },
  { key: "away", table: "absences", cols: (x) => ({ person_id: x.personId }) },
  { key: "welfare", table: "welfare_requests", cols: (x) => ({
    person_id: x.personId, raised_by: x.raisedById, assignee_id: x.assigneeId ?? null, dept_group_id: x.deptGroupId ?? null,
    stage: x.stage, private: !!x.private, route: x.route, involve_welfare: !!x.involveWelfare }) },
  { key: "programmes", table: "programmes", cols: () => ({}) },
  { key: "sessions", table: "class_sessions", cols: (x) => ({ programme_id: x.programmeId }) },
  { key: "enrolments", table: "enrolments", cols: (x) => ({ person_id: x.personId, programme_id: x.programmeId }) },
  { key: "events", table: "events", cols: (x) => ({ slug: x.slug, status: x.status, created_by: x.createdById }) },
  { key: "registrations", table: "registrations", cols: (x) => ({ event_id: x.eventId, person_id: x.personId ?? null }) },
  { key: "counts", table: "service_counts", cols: (x) => ({ by_id: x.byId }) },
  { key: "lodgements", table: "lodgements", cols: (x) => ({ by_id: x.byId }) },
  { key: "transfers", table: "transfers", cols: (x) => ({ by_id: x.byId }) },
  { key: "templates", table: "message_templates", cols: (x) => ({ owner_id: x.ownerId ?? null }) },
  { key: "announcements", table: "announcements", cols: (x) => ({ by_id: x.byId }) },
  { key: "wishes", table: "wishes", cols: (x) => ({ person_id: x.personId }) },
  // Round 16: the Inbox. Names and times are set by the database; only "read" changes once sent.
  { key: "inbox", table: "inbox", cols: (x) => ({ person_id: x.personId, from_id: x.fromId ?? null, message_id: x.messageId ?? null, read_at: x.readAt ?? null }) },
  { key: "invites", table: "invites", cols: (x) => ({ person_id: x.personId, used_at: x.usedAt ?? null }) },
  { key: "appFeedback", table: "app_feedback", cols: (x) => ({ by_id: x.byId }) },
  { key: "prayers", table: "prayer_requests", cols: (x) => ({ person_id: x.personId }) },
  { key: "downloads", table: "download_log", cols: (x) => ({ by_id: x.byId }) },
  { key: "outreaches", table: "outreaches", cols: (x) => ({ by_id: x.createdById }) },
  { key: "funds", table: "fund_requests", cols: (x) => ({ by_id: x.byId, group_id: x.groupId ?? null, stage: x.stage }) },
  { key: "counsel", table: "counsel_requests", cols: (x) => ({ person_id: x.personId, handler_id: x.handlerId ?? null, status: x.status }) },
  { key: "churchInvites", table: "church_invites", cols: (x) => ({ by_id: x.byId, audience: x.audience }) },
  { key: "challenges", table: "challenges", cols: (x) => ({ by_id: x.createdById, participant_ids: x.participantIds }) },
  { key: "outreachContacts", table: "outreach_contacts", cols: (x) => ({ by_id: x.byId, assignee_id: x.assigneeId ?? null, phone: x.phone }) },
  { key: "circles", table: "circles", cols: (x) => ({ kind: x.kind, by_id: x.createdById }) },
  { key: "circleMembers", table: "circle_members", cols: (x) => ({ circle_id: x.circleId, person_id: x.personId, role: x.role, status: x.status }) },
  { key: "circleLinks", table: "circle_links", cols: (x) => ({ circle_id: x.circleId }) },
  { key: "equipment", table: "equipment", cols: (x) => ({ group_id: x.groupId, status: x.status, by_id: x.byId }) },
  { key: "eventChallenges", table: "event_challenges", cols: (x) => ({ event_id: x.eventId, status: x.status, by_id: x.createdById }) },
  { key: "eventNotes", table: "event_notes", cols: (x) => ({ event_id: x.eventId, by_id: x.byId }) },
  { key: "rsvps", table: "meeting_rsvps", cols: (x) => ({ person_id: x.personId, kind: x.kind, ref_id: x.refId }) },
  // Round 13
  { key: "budgetTasks", table: "budget_tasks", cols: (x) => ({ group_id: x.groupId, by_id: x.byId, to_id: x.toId, status: x.status }) },
  { key: "issues", table: "equipment_issues", cols: (x) => ({ item_id: x.itemId, group_id: x.groupId, by_id: x.byId, status: x.status }) },
  { key: "stockTakes", table: "stock_takes", cols: (x) => ({ group_id: x.groupId, status: x.status }) },
  { key: "loans", table: "equipment_loans", cols: (x) => ({ group_id: x.groupId, to_group_id: x.toGroupId ?? null, by_id: x.byId, status: x.status, kind: x.kind }) },
  { key: "testimonies", table: "testimonies", cols: (x) => ({ person_id: x.personId, by_id: x.byId, status: x.status }) },
  { key: "relationships", table: "relationships", cols: (x) => ({ a_id: x.a, b_id: x.b, kind: x.kind, status: x.status, by_id: x.byId }) },
  { key: "childSafety", table: "child_safety", cols: () => ({}) },
  { key: "childCustody", table: "child_custody", cols: (x) => ({ by_id: x.byId }) },
  { key: "childCheckins", table: "child_checkins", cols: (x) => ({ child_id: x.childId, date: x.date }) },
  // Round 15
  { key: "altarCalls", table: "altar_calls", cols: (x) => ({ by_id: x.byId, status: x.status }) },
  { key: "altarResponses", table: "altar_responses", cols: (x) => ({ call_id: x.callId, person_id: x.personId, family: x.family, by_id: x.byId ?? null, assignee_id: x.assigneeId ?? null, discipler_id: x.disciplerId ?? null, stage: x.stage }) },
  { key: "pledges", table: "pledges", cols: (x) => ({ person_id: x.personId, status: x.status }) },
  { key: "cardPhotos", table: "card_photos", cols: (x) => ({ person_key: x.key, by_id: x.byId }) },
  { key: "cardRequests", table: "card_requests", cols: (x) => ({ person_key: x.key, token: x.token, status: x.status }) },
  { key: "cards", table: "celebration_cards", cols: (x) => ({ person_key: x.key, status: x.status }) },
  { key: "cardPrefs", table: "card_prefs", cols: () => ({}) },
];

type Row = Record<string, unknown>;

/** One stored item as its database row. */
function jsonRow(key: ListKey, x: Record<string, unknown>, c: string): Row {
  const t = JSON_TABLES.find((j) => j.key === key)!;
  // Welfare minutes live in their own table so the person who asked can't read them.
  // What someone shares in counselling lives in its own table, readable only by them, the handler and the pastor.
  const data = key === "welfare" ? { ...x, minutes: [] } : key === "counsel" ? { ...x, description: "" } : x;
  return { id: keyOf(key, x), church_id: c, ...t.cols(x), data };
}
/** [table, id, row as the snapshot keeps it], so an item the database already holds isn't written again. */
export function rowJson(key: ListKey, x: Record<string, unknown>, c: string): [string, string, string] {
  const t = JSON_TABLES.find((j) => j.key === key);
  if (!t) throw new Error(`Not a stored list: ${key}`);
  return [t.table, keyOf(key, x), JSON.stringify(jsonRow(key, x, c))];
}
const db = () => { if (!supabase) throw new Error("Supabase is not configured"); return supabase; };
const nul = <T,>(v: T | undefined | "") => (v === undefined || v === "" ? null : v);
const isUuid = (s?: string) => !!s && /^[0-9a-f-]{36}$/i.test(s);

let currentChurch: string | null = null;

/** Videos and pictures for one event page (up to 15 MB), removed 14 days after the event. */
export async function uploadEventMediaLive(blob: Blob, eventId: string, ext: string) {
  if (!currentChurch) throw new Error("Sign in to your church first");
  const path = `${currentChurch}/event-${eventId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await db().storage.from("event-media").upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false });
  if (error) throw new Error(/exceed|size/i.test(error.message) ? "That file is over 15 MB. Try a shorter or smaller video." : error.message);
  return db().storage.from("event-media").getPublicUrl(path).data.publicUrl;
}
export type VenueFind = { status: "found" | "not-found" | "bad-code" | "closed" | "no-event"; name?: string };
export type VenueIn = { status: "in" | "already" | "not-confirmed" | "not-found" | "bad-code" | "closed" | "no-event"; name?: string; ticket?: string; ticketStatus?: "confirmed" | "waitlist" | "pending"; category?: string };
/** Check-in at the venue: who is this? (a partly hidden name) */
export async function venueFind(slug: string, event: string, code: string, who: string) {
  const { data, error } = await db().rpc("venue_checkin_find", { p_slug: slug, p_event: event, p_code: code, p_who: who });
  if (error) throw new Error(error.message);
  return data as VenueFind;
}
/** "Yes, that's me": checked in, with their ticket. */
export async function venueCheckin(slug: string, event: string, code: string, who: string) {
  const { data, error } = await db().rpc("venue_checkin", { p_slug: slug, p_event: event, p_code: code, p_who: who });
  if (error) throw new Error(error.message);
  return data as VenueIn;
}
/** The organiser's codes: the printed one and the one on screen right now. */
export async function venueCodes(eventId: string) {
  const { data, error } = await db().rpc("venue_codes", { p_event: eventId });
  if (error) throw new Error(error.message);
  return data as { printed: string; screen: string; open: boolean };
}

/** Store a file in the church's own folder of the media bucket; returns its public address. */
export async function uploadFileLive(blob: Blob, kind: string, ext = "webp") {
  if (!currentChurch) throw new Error("Sign in to your church first");
  const path = `${currentChurch}/${kind}/${crypto.randomUUID()}.${ext}`;
  const { error } = await db().storage.from("media").upload(path, blob, { contentType: blob.type || `image/${ext}`, cacheControl: "31536000", upsert: false });
  if (error) throw new Error(error.message);
  return db().storage.from("media").getPublicUrl(path).data.publicUrl;
}

export const EMPTY: SeedState = {
  church: { name: "", slug: "", currency: "NGN", country: "Nigeria", timeZone: "Africa/Lagos", trialEndsAt: new Date().toISOString(), template: "blank", profile: DEFAULT_PROFILE() },
  placements: [], pendingContact: null, people: [], households: [], groups: [], roles: [], assignments: [],
  cases: [], careNotes: [], weeks: [], activity: [], ...emptyCollections(),
};

// ---------- database rows -> app ----------
const person = (r: Row): Person => ({
  id: r.id as string, firstName: r.first_name as string, lastName: r.last_name as string, gender: r.gender as "M" | "F",
  phone: r.phone as string, whatsapp: (r.whatsapp as string) ?? undefined, email: (r.email as string) ?? undefined,
  birthday: (r.birthday as string) ?? undefined, location: (r.location as string) ?? undefined, occupation: (r.occupation as string) ?? undefined,
  stage: r.stage as Person["stage"], householdId: (r.household_id as string) ?? undefined, householdRole: (r.household_role as Person["householdRole"]) ?? undefined, isChild: !!r.is_child,
  firstVisit: (r.first_visit as string) ?? String(r.created_at).slice(0, 10), lastSeen: (r.last_seen as string) ?? undefined,
  missedInARow: (r.missed_in_a_row as number) ?? 0, tracked: !!r.tracked, heardFrom: (r.heard_from as string) ?? undefined,
  consent: r.consent_at ? { at: r.consent_at as string, via: r.consent_via as NonNullable<Person["consent"]>["via"] } : undefined,
  photo: (r.photo_url as string) ?? undefined, inactive: (r.inactive as Person["inactive"]) ?? undefined, isLeader: !!r.is_leader,
  anniversary: (r.anniversary as string) ?? undefined, feedback: (r.feedback as Person["feedback"]) ?? undefined, prefs: (r.prefs as Person["prefs"]) ?? undefined, custom: (r.custom as Person["custom"]) ?? undefined,
  confirmedAt: (r.confirmed_at as string) ?? undefined, joinedVia: (r.joined_via as Person["joinedVia"]) ?? undefined,
  branchId: (r.branch_id as string) ?? undefined, inviteCode: (r.invite_code as string) ?? undefined,
  ...((r.extra as Pick<Person, "possibleMatchId" | "unavailable" | "probation" | "awaitingStage" | "formerHead" | "notConfirmed" | "removed" | "leftAll" | "outsider" | "school" | "milestones" | "skills">) ?? {}),
});

// ---------- app -> database rows ----------
const personRow = (p: Person, c: string): Row => ({
  id: p.id, church_id: c, first_name: p.firstName, last_name: p.lastName, gender: p.gender, phone: p.phone,
  whatsapp: nul(p.whatsapp), email: nul(p.email), birthday: nul(p.birthday), location: nul(p.location), occupation: nul(p.occupation),
  stage: p.stage, household_id: nul(p.householdId), household_role: p.householdRole ?? null, is_child: !!p.isChild, first_visit: nul(p.firstVisit), last_seen: nul(p.lastSeen),
  missed_in_a_row: p.missedInARow ?? 0, tracked: !!p.tracked, heard_from: nul(p.heardFrom),
  consent_at: p.consent?.at ?? null, consent_via: p.consent?.via ?? null,
  photo_url: nul(p.photo), inactive: p.inactive ?? null, is_leader: !!p.isLeader, anniversary: nul(p.anniversary), feedback: p.feedback ?? [], prefs: p.prefs ?? {}, custom: p.custom ?? {},
  confirmed_at: p.confirmedAt ?? null, joined_via: p.joinedVia ?? null, branch_id: nul(p.branchId),
  extra: { possibleMatchId: p.possibleMatchId, unavailable: p.unavailable, probation: p.probation, awaitingStage: p.awaitingStage, formerHead: p.formerHead, notConfirmed: p.notConfirmed, removed: p.removed, leftAll: p.leftAll, outsider: p.outsider, school: p.school, milestones: p.milestones, skills: p.skills },
});
const groupRow = (g: Group, c: string): Row => ({
  id: g.id, church_id: c, name: g.name, kind: g.kind, purpose: nul(g.purpose), parent_id: nul(g.parentId),
  supervisor_id: nul(g.supervisorId), overseer_id: nul(g.overseerId), tags: g.tags ?? [], branch_id: nul(g.branchId),
  extra: { whatsapp: g.whatsapp, links: g.links ?? [], assistants: g.assistants ?? [], requiresStage: g.requiresStage, requiresClassId: g.requiresClassId, followup: g.followup, meetings: g.meetings ?? [], headTitle: g.headTitle },
});
const roleRow = (r: Role, c: string): Row => ({ id: r.id, church_id: c, key: r.key, name: r.name, description: nul(r.description), level: r.level, is_default: r.isDefault, permissions: r.permissions });
const assignmentRow = (a: RoleAssignment, c: string): Row => ({
  church_id: c, person_id: a.personId, role_id: a.roleId, scope_type: a.scope.type, scope_group_ids: a.scope.type === "groups" ? a.scope.groupIds : [],
  scope_ref: a.scope.type === "branch" ? a.scope.branchId : a.scope.type === "region" ? a.scope.regionId : null,
  until: a.until ?? null, pending: a.pending ?? null, given_at: a.givenAt ?? null,
});
const caseRow = (f: FollowCase, c: string): Row => ({ id: f.id, church_id: c, person_id: f.personId, assignee_id: nul(f.assigneeId), stage: f.stage, created_at: f.createdAt, helper_ids: f.helperIds?.length ? f.helperIds : null });
const noteRow = (n: CareNote, c: string): Row => ({ id: n.id, church_id: c, person_id: n.personId, level: n.level, body: n.body, author_id: n.authorId, shared_with: n.sharedWith, created_at: n.at });
const placementRow = (p: Placement, c: string): Row => ({ id: p.id, church_id: c, person_id: p.personId, group_id: p.groupId, note: nul(p.note), status: p.status, created_at: p.at,
  reply: nul(p.reply), decided_by: isUuid(p.decidedById) ? p.decidedById : null, decided_at: p.decidedAt ?? null });

/** Every table we sync, keyed so we can tell new rows from changed ones. */
export function tables(s: SeedState, c: string) {
  const members: Row[] = [];
  s.groups.forEach((g) => {
    new Set([...g.leaderIds, ...g.memberIds]).forEach((pid) => members.push({ group_id: g.id, person_id: pid, church_id: c, is_leader: g.leaderIds.includes(pid) }));
  });
  const contacts: Row[] = s.cases.flatMap((f) => f.contacts.map((x: Contact) => ({ case_id: f.id, church_id: c, by_id: x.byId, method: x.method, outcome: x.outcome, reached: x.reached ?? null, at: x.at })));
  return {
    people: new Map(s.people.map((p) => [p.id, personRow(p, c)])),
    groups: new Map(s.groups.map((g) => [g.id, groupRow(g, c)])),
    group_members: new Map(members.map((m) => [`${m.group_id}|${m.person_id}`, m])),
    roles: new Map(s.roles.map((r) => [r.id, roleRow(r, c)])),
    role_assignments: new Map(s.assignments.map((a) => [`${a.personId}|${a.roleId}`, assignmentRow(a, c)])),
    followup_cases: new Map(s.cases.map((f) => [f.id, caseRow(f, c)])),
    followup_contacts: new Map(contacts.map((x) => [`${x.case_id}|${x.at}`, x])),
    care_notes: new Map(s.careNotes.map((n) => [n.id, noteRow(n, c)])),
    placements: new Map(s.placements.map((p) => [p.id, placementRow(p, c)])),
    households: new Map(s.households.map((h) => [h.id, { id: h.id, church_id: c, name: h.name, address: h.address ?? null } as Row])),
    activity_log: new Map(s.activity.map((a) => [a.id, { church_id: c, actor_id: isUuid(a.actorId) ? a.actorId : null, action: a.text, at: a.at } as Row])),
    churches: new Map([[c, { id: c, name: s.church.name, attendance_goal: s.church.attendanceGoal ?? null, profile: s.church.profile ?? null } as Row]]),
    ...Object.fromEntries(JSON_TABLES.map(({ key, table }) => [table, new Map((s[key] as Record<string, unknown>[]).map((x) => [keyOf(key, x), jsonRow(key, x, c)]))])) as Record<string, Map<string, Row>>,
    counsel_private: new Map(s.counsel.filter((r) => r.description).map((r) => [r.id, { id: r.id, church_id: c, request_id: r.id, body: r.description } as Row])),
    welfare_minutes: new Map(s.welfare.flatMap((w: WelfareRequest) => w.minutes.map((m, i) => [`${w.id}|${i}`, { id: `${w.id}|${i}`, church_id: c, request_id: w.id, data: m } as Row]))),
  };
}
export type Snapshot = Record<string, Map<string, string>>;

export const snapshotOf = (s: SeedState, c: string): Snapshot =>
  Object.fromEntries(Object.entries(tables(s, c)).map(([k, m]) => [k, new Map([...m].map(([id, row]) => [id, JSON.stringify(row)]))])) as Snapshot;

// Insert order respects foreign keys.
const ORDER: string[] = ["churches", "households", "people", "groups", "group_members", "roles", "role_assignments", "followup_cases", "followup_contacts", "care_notes", "placements",
  ...JSON_TABLES.map((t) => t.table), "welfare_minutes", "counsel_private", "activity_log"];
const APPEND_ONLY = new Set<string>(["followup_contacts", "activity_log", "welfare_minutes", "counsel_private", "app_feedback"]);
/** Collections whose removed items are deleted in the database too. */
const DELETABLE = new Set<string>(["relationships", "group_members", "role_assignments", "absences", "registrations", "message_templates", "class_sessions", "headcounts", "attendance_records", "event_notes", "meeting_rsvps", "event_challenges", "circles", "circle_members", "circle_links"]);

/** Write what changed since the last snapshot. Returns the new snapshot, or the first error. */
export async function syncState(prev: Snapshot, next: SeedState, churchId: string): Promise<{ snapshot: Snapshot; error?: string }> {
  const now = tables(next, churchId) as Record<string, Map<string, Row>>;
  for (const t of ORDER) {
    const before = prev[t] ?? new Map<string, string>(), after = now[t] ?? new Map<string, Row>();
    const inserts: Row[] = [];
    for (const [k, row] of after) {
      const json = JSON.stringify(row);
      if (!before.has(k)) { inserts.push(row); continue; }
      if (before.get(k) === json || APPEND_ONLY.has(t)) continue;
      const q = db().from(t).update(row);
      const { error } =
        t === "group_members" ? await q.eq("group_id", row.group_id as string).eq("person_id", row.person_id as string)
        : t === "role_assignments" ? await q.eq("person_id", row.person_id as string).eq("role_id", row.role_id as string)
        : await q.eq("id", row.id as string).eq(t === "churches" ? "id" : "church_id", churchId);
      if (error) return { snapshot: prev, error: `${t}: ${error.message}` };
    }
    if (inserts.length && t !== "churches") {
      const { error } = await db().from(t).insert(inserts);
      if (error) return { snapshot: prev, error: `${t}: ${error.message}` };
    }
    if (DELETABLE.has(t)) {
      for (const k of before.keys()) {
        if (after.has(k)) continue;
        const [a, b] = k.split("|");
        const { error } = t === "group_members"
          ? await db().from(t).delete().eq("group_id", a).eq("person_id", b)
          : t === "role_assignments" ? await db().from(t).delete().eq("person_id", a).eq("role_id", b)
          : await db().from(t).delete().eq("id", k).eq("church_id", churchId);
        if (error) return { snapshot: prev, error: `${t}: ${error.message}` };
      }
    }
  }
  return { snapshot: snapshotOf(next, churchId) };
}

export type LoadResult =
  | { kind: "ready"; state: SeedState; meId: string; churchId: string; needsTemplates?: boolean }
  | { kind: "no-church"; email?: string };

/** Load the signed-in user's church. Links their account to their record by email first. */
export async function loadChurch(): Promise<LoadResult> {
  const sb = db();
  // The session is kept on the device, so this needs no trip to the server
  const { data: sess } = await sb.auth.getSession();
  const user = sess.session?.user;
  if (!user) return { kind: "no-church" };
  // One trip links the account by email and returns its churches (older databases: two trips)
  let mine: { id: string; church_id: string }[] | null = null;
  const started = await sb.rpc("start_session");
  if (!started.error) mine = (started.data as { person_id: string; church_id: string }[]).map((r) => ({ id: r.person_id, church_id: r.church_id }));
  else {
    await sb.rpc("claim_person");
    mine = (await sb.from("people").select("id, church_id").eq("user_id", user.id)).data as typeof mine;
  }
  if (!mine?.length) return { kind: "no-church", email: user.email ?? undefined };
  let pick = mine[0];
  try { const saved = localStorage.getItem("traqi-church"); pick = mine.find((m) => m.church_id === saved) ?? pick; } catch {}
  const c = pick.church_id as string;

  // The server sends at most 1,000 rows at a time, so read every list in pages
  const PAGE = 1000;
  type Q = ReturnType<ReturnType<typeof db>["from"]>;
  const pages = async (make: () => ReturnType<Q["select"]>) => {
    const out: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await make().range(from, from + PAGE - 1);
      if (error) return { data: out.length ? out : null, error };
      out.push(...((data ?? []) as Row[]));
      if (!data || data.length < PAGE) return { data: out, error: null };
    }
  };
  const all = (t: string) => pages(() => sb.from(t).select("*").eq("church_id", c));
  // Attendance: the last six months is enough for Home, trends and journeys; reports fetch older history when asked
  const since = new Date(Date.now() - 183 * 864e5).toISOString();
  const recent = (t: string) => pages(() => sb.from(t).select("*").eq("church_id", c).gte("updated_at", since));
  // Everything in one batch, side by side
  const results = await Promise.all([
    sb.from("churches").select("*").eq("id", c).single(),
    all("people"), all("households"), all("groups"), all("group_members"), all("roles"), all("role_assignments"),
    all("followup_cases"), all("followup_contacts"), all("care_notes"), all("placements"),
    sb.from("activity_log").select("*").eq("church_id", c).order("at", { ascending: false }).limit(300),
    ...JSON_TABLES.map((t) => (t.table === "attendance_records" ? recent(t.table) : all(t.table))), all("welfare_minutes"), all("counsel_private"),
  ]);
  const [ch, people, households, groups, members, roles, assigns, cases, contacts, notes, placements, activity] = results as unknown as { data: Row[] | Row | null; error: unknown }[];
  const extra = results.slice(12) as { data: Row[] | null }[];
  const json = Object.fromEntries(JSON_TABLES.map((t, i) => [t.key, ((extra[i].data ?? []) as Row[]).map((x) => x.data)]));
  // A church that has never saved templates starts with the ready-written set (saved on first sync).
  const needsTemplates = !(json.templates as unknown[]).length;
  if (needsTemplates) delete json.templates;
  const minutes = ((extra[JSON_TABLES.length].data ?? []) as Row[]);
  (json.welfare as WelfareRequest[] | undefined)?.forEach((w) => {
    w.minutes = minutes.filter((x) => x.request_id === w.id).sort((a, b) => String(a.id).localeCompare(String(b.id))).map((x) => x.data as WelfareRequest["minutes"][number]);
  });
  const bodies = new Map(((extra[JSON_TABLES.length + 1].data ?? []) as Row[]).map((x) => [x.request_id as string, x.body as string]));
  (json.counsel as CounselRequest[] | undefined)?.forEach((x) => { x.description = bodies.get(x.id) ?? ""; });
  if (ch.error || !ch.data) throw new Error((ch.error as { message?: string } | null)?.message ?? "Church not found");
  const r = ch.data as Row;

  const church: Church & { id: string } = {
    id: c, name: r.name as string, slug: r.slug as string, currency: r.currency as string, country: r.country as string,
    timeZone: r.time_zone as string, attendanceGoal: (r.attendance_goal as number) ?? undefined,
    trialEndsAt: r.trial_ends_at as string, template: (r.template as Church["template"]) ?? "pentecostal",
    profile: { ...DEFAULT_PROFILE(), ...((r.profile as Church["profile"]) ?? {}) }, verified: !!r.verified,
  };
  const m = (members.data ?? []) as Row[];
  const state: SeedState = {
    church,
    pendingContact: null,
    people: ((people.data ?? []) as Row[]).map(person),
    households: ((households.data ?? []) as Row[]).map((h): Household => ({ id: h.id as string, name: h.name as string, address: (h.address as string) ?? undefined })),
    groups: ((groups.data ?? []) as Row[]).map((g): Group => ({
      id: g.id as string, name: g.name as string, kind: g.kind as Group["kind"], purpose: (g.purpose as string) ?? "",
      parentId: (g.parent_id as string) ?? undefined, supervisorId: (g.supervisor_id as string) ?? undefined, overseerId: (g.overseer_id as string) ?? undefined,
      tags: (g.tags as Group["tags"]) ?? [], branchId: (g.branch_id as string) ?? undefined,
      ...((g.extra as Partial<Group>) ?? {}),
      leaderIds: m.filter((x) => x.group_id === g.id && x.is_leader).map((x) => x.person_id as string),
      memberIds: m.filter((x) => x.group_id === g.id).map((x) => x.person_id as string),
    })),
    roles: ((roles.data ?? []) as Row[]).map((x): Role => ({ id: x.id as string, key: x.key as Role["key"], name: x.name as string, description: (x.description as string) ?? "", level: x.level as number, isDefault: !!x.is_default, permissions: (x.permissions as Role["permissions"]) ?? [] })),
    assignments: ((assigns.data ?? []) as Row[]).map((a): RoleAssignment => ({
      personId: a.person_id as string, roleId: a.role_id as string,
      scope: a.scope_type === "groups" ? { type: "groups", groupIds: (a.scope_group_ids as string[]) ?? [] } : a.scope_type === "self" ? { type: "self" }
        : a.scope_type === "branch" ? { type: "branch", branchId: a.scope_ref as string } : a.scope_type === "region" ? { type: "region", regionId: a.scope_ref as string } : { type: "church" },
      until: (a.until as string) ?? undefined, pending: (a.pending as RoleAssignment["pending"]) ?? undefined, givenAt: (a.given_at as string) ?? undefined,
    })),
    cases: ((cases.data ?? []) as Row[]).map((f): FollowCase => ({
      id: f.id as string, personId: f.person_id as string, assigneeId: (f.assignee_id as string) ?? undefined, stage: f.stage as FollowCase["stage"], createdAt: f.created_at as string, helperIds: (f.helper_ids as string[] | null) ?? undefined,
      contacts: ((contacts.data ?? []) as Row[]).filter((x) => x.case_id === f.id).sort((a, b) => String(a.at).localeCompare(String(b.at)))
        .map((x): Contact => ({ at: x.at as string, byId: x.by_id as string, method: x.method as Contact["method"], outcome: x.outcome as string, reached: (x.reached as boolean) ?? undefined })),
    })),
    careNotes: ((notes.data ?? []) as Row[]).map((n): CareNote => ({ id: n.id as string, personId: n.person_id as string, level: n.level as CareNote["level"], body: n.body as string, authorId: n.author_id as string, at: n.created_at as string, sharedWith: (n.shared_with as string[]) ?? [] })),
    placements: ((placements.data ?? []) as Row[]).map((p): Placement => ({ id: p.id as string, personId: p.person_id as string, groupId: p.group_id as string, note: (p.note as string) ?? undefined, status: p.status as Placement["status"], at: p.created_at as string,
      reply: (p.reply as string) ?? undefined, decidedById: (p.decided_by as string) ?? undefined, decidedAt: (p.decided_at as string) ?? undefined })),
    weeks: [],
    ...emptyCollections(),
    ...(json as Partial<SeedState>),
    activity: ((activity.data ?? []) as Row[]).map((a): Activity => ({ id: `db${a.id}`, at: a.at as string, actorId: (a.actor_id as string) ?? "", text: a.action as string })),
  };
  if (needsTemplates) state.templates = [];
  currentChurch = c;
  return { kind: "ready", state, meId: pick.id as string, churchId: c, needsTemplates };
}

export async function createChurchLive(args: {
  name: string; slug: string; country: string; currency: string; timeZone: string; template: string; goal?: number;
  firstName: string; lastName: string; gender: string; phone: string; email?: string;
}) {
  const { data, error } = await db().rpc("create_church", {
    p_name: args.name, p_slug: args.slug, p_country: args.country, p_currency: args.currency, p_time_zone: args.timeZone,
    p_template: args.template, p_goal: args.goal ?? null, p_first: args.firstName, p_last: args.lastName, p_gender: args.gender,
    p_phone: args.phone, p_email: args.email ?? null,
  });
  if (error) throw new Error(error.message);
  try { localStorage.setItem("traqi-church", data as string); } catch {}
  return data as string;
}

export async function welcomeLive(slug: string, f: { firstName: string; lastName: string; gender: string; phone: string; location?: string; heardFrom?: string }) {
  const { data, error } = await db().rpc("welcome_first_timer", {
    p_slug: slug, p_first: f.firstName, p_last: f.lastName, p_gender: f.gender, p_phone: f.phone,
    p_location: f.location ?? null, p_heard: f.heardFrom ?? null, p_consent: true,
  });
  if (error) throw new Error(error.message);
  return data as "new" | "back";
}

export async function churchPublic(slug: string) {
  const { data } = await db().rpc("church_public", { p_slug: slug });
  return (data as { name: string; slug: string }[] | null)?.[0] ?? null;
}

// ---------- Public pages (no sign-in) ----------
export type PublicChurch = { name: string; slug: string; country?: string; profile: Partial<NonNullable<SeedState["church"]["profile"]>>; events: SeedState["events"] };
export async function churchPage(slug: string) {
  const { data } = await db().rpc("church_page", { p_slug: slug });
  return (data as PublicChurch | null) ?? null;
}
export async function checkinLive(slug: string, code: string, phone: string) {
  const { data, error } = await db().rpc("checkin_public", { p_slug: slug, p_code: code, p_phone: phone });
  if (error) throw new Error(error.message);
  return data as { status: "ok" | "already" | "not-found" | "bad-code" | "no-meeting" | "no-church"; meeting?: string };
}
/** "I'm a member" on the Sunday code: is this Google account in the church yet? */
export async function sundayMemberStatus(slug: string) {
  const { data: { session } } = await db().auth.getSession();
  if (!session) return { signedIn: false, member: false } as SundayStatus;
  const g = namesFromGoogle(session.user.user_metadata);
  const { data, error } = await db().rpc("sunday_member_status", { p_slug: slug });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Partial<SundayStatus>;
  return { signedIn: true, member: !!d.member, churchId: d.churchId, email: session.user.email ?? d.email, person: d.person, firstName: g.firstName, lastName: g.lastName } as SundayStatus;
}
export type SundayStatus = { signedIn: boolean; member: boolean; churchId?: string; email?: string; firstName?: string; lastName?: string; person?: { firstName: string; lastName: string } };
/** A signed-in member checks in to the service that's on. */
export async function checkinMember(slug: string, code: string, online: boolean) {
  const { data, error } = await db().rpc("checkin_member", { p_slug: slug, p_code: code, p_online: online });
  if (error) throw new Error(error.message);
  return data as { status: "ok" | "already" | "not-member" | "bad-code" | "no-meeting" | "no-church"; firstName?: string };
}
export async function welcomeV2(slug: string, f: { firstName?: string; lastName?: string; gender?: string; phone: string; location?: string; heardFrom?: string; consent?: boolean; feedback?: unknown }) {
  const { data, error } = await db().rpc("welcome_v2", {
    p_slug: slug, p_first: f.firstName ?? "", p_last: f.lastName ?? "", p_gender: f.gender ?? "", p_phone: f.phone,
    p_location: f.location ?? "", p_heard: f.heardFrom ?? "", p_consent: !!f.consent, p_feedback: f.feedback ?? null,
  });
  if (error) throw new Error(error.message);
  return data as { status: "new" | "back" | "updated" };
}
export async function eventPage(slug: string, event: string, cat?: string | null) {
  const { data } = await db().rpc("event_page", { p_slug: slug, p_event: event, p_cat: cat ?? null });
  return (data as { church: Omit<PublicChurch, "events">; event: SeedState["events"][number]; registered: number } | null) ?? null;
}
export async function registerEvent(slug: string, event: string, reg: Record<string, unknown>) {
  const { data, error } = await db().rpc("register_event", { p_slug: slug, p_event: event, p_reg: reg });
  if (error) throw new Error(error.message);
  return data as { status: "confirmed" | "waitlist" | "pending" | "already"; ticket: string; tickets?: { name: string; ticket: string; status: "confirmed" | "waitlist" | "pending" | "already" }[] };
}
/** Who signed in with Google on an event page: in the church already? registered already? (Round 7) */
export async function eventMemberStatus(slug: string, event: string): Promise<MemberStatus> {
  const { data: { session } } = await db().auth.getSession();
  if (!session) return { signedIn: false, member: false, tickets: [] };
  const g = namesFromGoogle(session.user.user_metadata);
  const { data, error } = await db().rpc("event_member_status", { p_slug: slug, p_event: event });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Partial<MemberStatus>;
  return { signedIn: true, email: session.user.email ?? d.email, firstName: g.firstName, lastName: g.lastName, member: !!d.member, churchId: d.churchId, person: d.person ?? undefined, tickets: d.tickets ?? [] };
}
/** Continue with Google from an event page: whoever was signed in on this phone is signed out first, and Google asks which account. */
export async function eventGoogle(returnPath: string) {
  await db().auth.signOut({ scope: "local" }).catch(() => {});
  const { error } = await db().auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}${returnPath}`, queryParams: { prompt: "select_account" } } });
  if (error) throw new Error(error.message);
}
/** A member registers: joins the church first if they're new, then gets their ticket. */
export async function registerEventMember(slug: string, event: string, reg: Record<string, unknown>) {
  const { data, error } = await db().rpc("register_event_member", { p_slug: slug, p_event: event, p_reg: reg });
  if (error) throw new Error(error.message);
  const r = data as { status: "confirmed" | "waitlist" | "pending" | "already"; ticket: string; tickets?: { name: string; ticket: string; status: "confirmed" | "waitlist" | "pending" | "already" }[]; churchId?: string; joined?: boolean };
  if (r.churchId) { try { localStorage.setItem("traqi-church", r.churchId); } catch {} }
  return r;
}
/** Whose invite link is this? Their name, and their picture if they share it; null for an unknown, removed or inactive owner. */
export async function eventInviteCard(slug: string, event: string, code: string) {
  const { data } = await db().rpc("event_invite_card", { p_slug: slug, p_event: event, p_code: code });
  return (data as InviteFace | null) ?? null;
}
/** The signed-in person's own invite name (and picture) in this church; null when nobody is signed in. */
export async function myInviteCard(slug: string, event: string) {
  const { data: { session } } = await db().auth.getSession();
  if (!session) return null;
  const { data } = await db().rpc("my_invite_card", { p_slug: slug, p_event: event });
  return (data as (InviteFace & { code: string }) | null) ?? null;
}
/** I've shared my invite for this event: my picture is on for it, unless I chose otherwise. */
export async function shareMyFace(slug: string, event: string) {
  const { data } = await db().rpc("share_my_face", { p_slug: slug, p_event: event });
  return data as boolean | null;
}
export async function setMyFace(slug: string, event: string, on: boolean) {
  const { error } = await db().rpc("set_my_face", { p_slug: slug, p_event: event, p_on: on });
  if (error) throw new Error(error.message);
}
/** My picture choices, by event. */
export async function myFaces(church: string) {
  const { data } = await db().rpc("my_faces", { c: church });
  return (data as Record<string, boolean> | null) ?? {};
}
/** "You invited Ada Obi. Yes or No?": waiting on me, and registrations just credited to me. */
export async function myInviteAsks(church: string): Promise<InviteFeed> {
  const { data } = await db().rpc("my_invite_asks", { c: church });
  return (data as InviteFeed | null) ?? { asks: [], credits: [] };
}
export async function answerInvite(church: string, regId: string, yes: boolean) {
  const { error } = await db().rpc("answer_invite", { p_church: church, p_reg: regId, p_yes: yes });
  if (error) throw new Error(error.message);
}
/** The committee and editors correct who invited someone (null: nobody). */
export async function setInviter(church: string, regId: string, personId: string | null) {
  const { error } = await db().rpc("set_inviter", { p_church: church, p_reg: regId, p_person: personId });
  if (error) throw new Error(error.message);
}
export async function invitePeople(church: string, eventId: string, q: string) {
  const { data, error } = await db().rpc("invite_people", { p_church: church, p_event: eventId, p_q: q });
  if (error) throw new Error(error.message);
  return (data as { id: string; name: string; dept?: string }[]) ?? [];
}
/** An event's registrations as the database has them now, to show without saving them back. */
export async function readRegistrations(church: string, eventId: string) {
  const out: SeedState["registrations"] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from("registrations").select("data").eq("church_id", church).eq("event_id", eventId).order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as { data: SeedState["registrations"][number] }[]).map((x) => x.data));
    if (!data || data.length < 1000) return out;
  }
}
/** A challenge's boards, ranked by the database. Names and departments only. */
export async function eventLeaderboard(church: string, challenge: string) {
  const { data, error } = await db().rpc("event_leaderboard", { p_church: church, p_challenge: challenge });
  if (error) throw new Error(error.message);
  return data as Board;
}
/** Home: my rank and count in each open challenge. */
export async function myChallenges(church: string) {
  const { data, error } = await db().rpc("my_challenges", { c: church });
  if (error) throw new Error(error.message);
  return (data as ChallengeCard[]) ?? [];
}
/** The People page's lists, worked out by the database for whoever is asking (names, titles, groups; numbers only when allowed). */
export async function peopleDirectory(church: string, scope: DirScope, q?: string, circle?: string) {
  const { data, error } = await db().rpc("people_directory", { c: church, p_scope: scope, p_q: q ?? null, p_circle: circle ?? null });
  if (error) throw new Error(error.message);
  return (data as DirEntry[]) ?? [];
}
/** People with an area and no Connect group: all of them for the admin, those a lead's areas suit for each lead. */
export async function connectSuggestions(church: string) {
  const { data } = await db().rpc("connect_suggestions", { c: church });
  return (data as ConnectSuggestion[]) ?? [];
}
export async function setCircleSettings(church: string, kind: "connect" | "niche" | "official", patch: Record<string, unknown>) {
  const { error } = await db().rpc("set_circle_settings", { c: church, p_kind: kind, p_patch: patch });
  if (error) throw new Error(error.message);
}
export async function eventFeedback(slug: string, event: string, ticket: string, answers: Record<string, string>) {
  const { error } = await db().rpc("event_feedback", { p_slug: slug, p_event: event, p_ticket: ticket, p_answers: answers });
  if (error) throw new Error(error.message);
}
export async function redeemInvite(token: string) {
  const { error } = await db().rpc("redeem_invite", { p_token: token });
  return error?.message ?? null;
}
export async function ownerStats() {
  const { data, error } = await db().rpc("owner_stats");
  if (error) throw new Error(error.message);
  return data as { churches: Record<string, string | number>[]; feedback: { church: string; text: string; screen: string; at: string }[] };
}
export async function isOwnerLive() {
  const { data } = await db().rpc("is_owner");
  return data === true;
}
/** The first-timer form: do we already have this number? (yes or no only) */
export async function welcomeKnown(slug: string, phone: string) {
  const { data, error } = await db().rpc("welcome_known", { p_slug: slug, p_phone: phone });
  if (error) throw new Error(error.message);
  return !!data;
}
export async function welcomeCustom(slug: string, phone: string, answers: Record<string, string>) {
  const { error } = await db().rpc("welcome_custom", { p_slug: slug, p_phone: phone, p_answers: answers });
  if (error) throw new Error(error.message);
}

// ---------- Joining and starting churches ----------
export type FoundChurch = { id: string; name: string; slug: string; city?: string; state?: string; address?: string; logo?: string; color?: string; verified: boolean; branches: { id: string; name: string; city?: string; address?: string }[] };
export async function findChurches(q: string): Promise<FoundChurch[]> {
  const { data, error } = await db().rpc("find_churches", { q });
  if (error) throw new Error(error.message);
  return (data as FoundChurch[]) ?? [];
}
export async function slugAvailable(s: string): Promise<{ ok: boolean; slug?: string; reason?: string; suggest?: string[] }> {
  const { data, error } = await db().rpc("slug_available", { s });
  if (error) throw new Error(error.message);
  return data as { ok: boolean; slug?: string; reason?: string; suggest?: string[] };
}
export async function createChurchV2(payload: Record<string, unknown>) {
  const { data, error } = await db().rpc("create_church_v2", { p: payload });
  if (error) throw new Error(error.message);
  try { localStorage.setItem("traqi-church", data as string); } catch {}
  return data as string;
}
export async function joinChurchLive(payload: { church: string; branch?: string; firstName: string; lastName: string; gender: string; phone: string; birthday?: string }) {
  const { data, error } = await db().rpc("join_church", { p: payload });
  if (error) throw new Error(error.message);
  try { localStorage.setItem("traqi-church", payload.church); } catch {}
  return data as string;
}
export async function mergeJoiner(church: string, newId: string, keepId: string) {
  const { error } = await db().rpc("merge_joiner", { p_church: church, p_new: newId, p_keep: keepId });
  if (error) throw new Error(error.message);
}
export async function myChurches(): Promise<{ id: string; name: string; slug: string; logo?: string; color?: string }[]> {
  const { data } = await db().rpc("my_churches");
  return (data as { id: string; name: string; slug: string; logo?: string; color?: string }[]) ?? [];
}
export async function setChurchVerified(church: string, verified: boolean) {
  const { error } = await db().rpc("set_church_verified", { p_church: church, p_verified: verified });
  if (error) throw new Error(error.message);
}
export const currentChurchId = () => currentChurch;

// ---------- Round 13 ----------
export async function addFamilyLive(church: string, p: Record<string, unknown>) {
  const { data, error } = await db().rpc("add_family_member", { p_church: church, p });
  if (error) throw new Error(error.message);
  return data as { personId: string; status: "confirmed" | "pending"; householdId: string };
}
export async function childEmergencyLive(church: string, child: string, reason: string) {
  const { data, error } = await db().rpc("child_emergency", { p_church: church, p_child: child, p_reason: reason });
  if (error) throw new Error(error.message);
  return data as { allergies?: string; medical?: string; pickup?: { name: string; phone?: string; relation?: string }[] };
}
export async function inviteChildLive(church: string, child: string) {
  const { data, error } = await db().rpc("invite_my_child", { p_church: church, p_child: child });
  if (error) throw new Error(error.message);
  return data as string;
}
export type GateInfo = { status: string; items?: { name: string; quantity: number }[]; borrower?: string; to?: string; from?: string; approvedBy?: string; department?: string };
export async function gatePassLive(church: string, token: string, dir?: "out" | "in") {
  const { data, error } = await db().rpc("gate_pass", { p_church: church, p_token: token, p_dir: dir ?? null });
  if (error) throw new Error(error.message);
  return data as GateInfo;
}
/** Voice notes go to the private "voice" bucket (up to 2 MB). Returns the stored path. */
export async function uploadVoiceLive(blob: Blob, ext: string) {
  if (!currentChurch) throw new Error("Sign in to your church first");
  const path = `${currentChurch}/testimony/${crypto.randomUUID()}.${ext}`;
  const { error } = await db().storage.from("voice").upload(path, blob, { contentType: blob.type || "audio/webm", upsert: false });
  if (error) throw new Error(/exceed|size/i.test(error.message) ? "That voice note is over 2 MB." : error.message);
  return path;
}
/** A short-lived link to play a voice note (only for people allowed to hear it). */
export async function voiceUrlLive(path: string) {
  const { data, error } = await db().storage.from("voice").createSignedUrl(path, 600);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}
export async function testimonyPublicLive(slug: string, p: Record<string, unknown>) {
  const { data, error } = await db().rpc("testimony_public", { p_slug: slug, p });
  if (error) throw new Error(error.message);
  return data as { ok: boolean; new: boolean };
}

/** Round 16: the signed-in person's Inbox, read again (new messages since the church was loaded). The database shows only their own. */
export async function inboxLive(church: string): Promise<InboxItem[]> {
  const { data, error } = await db().from("inbox").select("data, read_at").eq("church_id", church).order("updated_at", { ascending: false }).limit(1000);
  if (error) return [];
  return ((data ?? []) as Row[]).map((r) => ({ ...(r.data as InboxItem), readAt: (r.read_at as string) ?? undefined }));
}

// ---------- Round 15: altar calls and celebration cards ----------
export type AltarCallInfo = { found: boolean; church: string; logo?: string; color?: string; open?: boolean; count?: number;
  call: { title: string; theme?: string; family: AltarFamily; calls: AltarTemplate["calls"]; questions: AltarTemplate["questions"] } | null; templates?: AltarTemplate[] | null };
export async function altarCallPublicLive(slug: string, call: string) {
  const { data, error } = await db().rpc("altar_call_public", { p_slug: slug, p_call: call });
  if (error) throw new Error(error.message);
  return data as AltarCallInfo;
}
export async function altarRespondPublicLive(slug: string, call: string, p: Record<string, unknown>) {
  const { data, error } = await db().rpc("altar_respond_public", { p_slug: slug, p_call: call, p });
  if (error) throw new Error(error.message);
  return data as { ok: boolean; new: boolean };
}
export type CardRequestInfo = { found: boolean; church?: string; churchId?: string; logo?: string; color?: string; names?: string; occasion?: CardOccasion; date?: string; open?: boolean };
export async function cardRequestPublicLive(token: string) {
  const { data, error } = await db().rpc("card_request_public", { p_token: token });
  if (error) throw new Error(error.message);
  return data as CardRequestInfo;
}
/** A photo sent by link (no login): into the church's media folder under the request, then recorded. */
export async function cardPhotoByLinkLive(churchId: string, token: string, blob: Blob) {
  const path = `${churchId}/cardreq/${token}/${crypto.randomUUID()}.jpg`;
  const { error } = await db().storage.from("media").upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw new Error(error.message);
  const url = db().storage.from("media").getPublicUrl(path).data.publicUrl;
  const r = await db().rpc("card_photo_public", { p_token: token, p_url: url });
  if (r.error) throw new Error(r.error.message);
  return url;
}

// ---------------------------------------------------------------- Round 17: the outreach link (no login)
export type OutreachInfo = {
  needsCode?: boolean;
  outreach?: { id: string; name: string; date: string; areas: string[]; area?: string };
  church: { name: string; slug?: string; country?: string; logo?: string; color?: string };
  event?: { id?: string; slug?: string; title: string; start?: string; end?: string; venue?: string; open?: boolean };
};
/** True when the phone has no signal (the entry waits on the phone and sends later). */
export const offlineError = (e: unknown) => (typeof navigator !== "undefined" && !navigator.onLine) || /failed to fetch|fetch failed|network|load failed/i.test(String((e as Error)?.message ?? e));
export async function outreachOpenLive(church: string, event: string | null, slug: string | null, code: string | null) {
  const { data, error } = await db().rpc("outreach_open", { p_church: church, p_event: event, p_slug: slug, p_code: code });
  if (error) throw new Error(error.message);
  return data as OutreachInfo;
}
export async function outreachJoinLive(church: string, event: string | null, slug: string | null, code: string, who: { firstName?: string; lastName?: string; phone?: string; area?: string }) {
  const { data, error } = await db().rpc("outreach_join", { p_church: church, p_event: event, p_slug: slug, p_code: code, p_who: who });
  if (error) throw new Error(error.message);
  return data as { token: string; volunteerId: string; name: string; member: boolean };
}
export async function outreachCaptureLive(token: string, entry: Record<string, unknown>) {
  const { data, error } = await db().rpc("outreach_capture", { p_token: token, p_entry: entry });
  if (error) throw new Error(error.message);
  return data as { kind: "counted" } | { kind: "saved"; name: string; ticket?: string; status?: string; already?: boolean; again?: boolean; email?: string; phone: string; whatsapp: string };
}
export type MinePerson = { id: string; name: string; phone: string; whatsapp: string; openTo: string[]; ticket?: string; at: string; came?: boolean };
export async function outreachMineLive(token: string) {
  const { data, error } = await db().rpc("outreach_mine", { p_token: token });
  if (error) throw new Error(error.message);
  return data as { name: string; open: boolean; reached: number; people: MinePerson[] };
}
/** Round 18: has someone on the team already met this phone number at this outreach (or is it registered)? */
export type Seen = { firstName?: string; by?: string; mine?: boolean; at?: string; openTo?: string[]; registered?: boolean };
export async function outreachSeenLive(token: string, phone: string): Promise<Seen | null> {
  const { data, error } = await db().rpc("outreach_seen", { p_token: token, p_phone: phone });
  if (error) return null;
  return (data as Seen | null) ?? null;
}
/** Ask the server to email a new ticket (or a Maybe's event details). It sends once, only for something just made. */
export async function sendTicketEmail(x: { church: string; event: string; ticket: string } | { contact: string }) {
  await fetch("/api/tickets/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(x) }).catch(() => {});
}
/** A new ticket's own link (it opens the same ticket card as the event page), for the WhatsApp message. */
export async function ticketLinkLive(x: { church: string; event: string; ticket: string }): Promise<string | undefined> {
  try {
    const r = await fetch("/api/tickets/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...x, linkOnly: true }) });
    return ((await r.json()) as { link?: string }).link;
  } catch { return undefined; }
}
