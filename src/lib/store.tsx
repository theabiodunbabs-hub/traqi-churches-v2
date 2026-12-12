"use client";

import { clearCache, readCache, writeCache } from "./cache";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LIVE, newId, supabase } from "./supabase";
import { addFamilyLive, childEmergencyLive, gatePassLive, inviteChildLive, uploadVoiceLive, voiceUrlLive, type GateInfo } from "./live";
import { EMPTY, answerInvite as answerInviteLive, connectSuggestions, setCircleSettings as setCircleSettingsLive, myFaces, myInviteAsks, readRegistrations, setMyFace, shareMyFace, setInviter, createChurchV2, joinChurchLive, loadChurch, mergeJoiner as mergeJoinerLive, rowJson, snapshotOf, syncState, type Snapshot } from "./live";
import { atLeast, firstOfKind, firstStageKey, journeyStages, kindOf, stageView, type Journey } from "./journey";
import { confirmStage, onClassDone, onEnrolled, onPlaced, onReturned } from "./journey-engine";
import type { DeptDraft } from "./setup";
import { fullName } from "./format";
import { seed, DEFAULT_ROLES, type SeedState } from "./seed";
import { accessFor, type Access } from "./access";
import { autoPick } from "./metrics";
import { DEFAULT_PROFILE, emptyCollections } from "./seed-more";
import { DEFAULT_TEMPLATES } from "./templates";
import { answerDemo, faceKey, setInviterDemo } from "./invites";
import { inviteCodeFor } from "./invite-code";
import type { ChildSafety, Household, HouseholdRole } from "./types";
import type { AssistantPerm, Branch, CareNote, Church, ChurchProfile, Contact, Enrolment, FollowStage, Group, PendingContact, PermissionKey, Person, RoleAssignment } from "./types";

/**
 * Demo data layer. Every action here maps to a Supabase call once the
 * database is connected; the shapes match supabase/migrations.
 */
const DATA_KEY = "traqi-demo-v14";
const USER_KEY = "traqi-demo-user";

export type NewPerson = Pick<Person, "firstName" | "lastName" | "gender" | "phone"> & Partial<Person>;
export type ImportRow = NewPerson & { groupName?: string;
  /** From the title column: head or assistant of that department (e.g. "Head Usher", "Asst. Choir Lead"). */ position?: "head" | "assistant"; title?: string };

/** "error": signed in, but the church couldn't be loaded and there is no saved copy (usually no network). */
export type AuthStatus = "loading" | "signed-out" | "no-church" | "ready" | "error";

type Store = {
  ready: boolean;
  mode: "demo" | "live";
  authStatus: AuthStatus;
  authEmail?: string;
  saving: boolean;
  syncError: string | null;
  signInEmail: (email: string, password: string) => Promise<string | null>;
  signUpEmail: (email: string, password: string) => Promise<string | null>;
  signInGoogle: (returnTo: string) => Promise<string | null>;
  reload: () => void;
  state: SeedState;
  /** Entries removed in the last 30 days (with the reason), so they can be restored. */
  removedPeople: Person[];
  /** Remove an entry (e.g. a test or double entry); the reason is kept. */
  removePerson: (id: string, reason: string, note?: string) => void;
  restorePerson: (id: string) => void;
  me: Person | null;
  access: Access | null;
  signIn: (id: string) => void;
  signOut: () => void;
  resetDemo: () => void;
  person: (id?: string) => Person | undefined;
  findByPhone: (phone: string) => Person | undefined;
  addFirstTimer: (p: NewPerson) => string;
  assignCase: (caseId: string, assigneeId: string) => void;
  /** Others asked to help follow up the same person. */
  toggleHelper: (caseId: string, personId: string) => void;
  moveCase: (caseId: string, stage: FollowStage) => void;
  logContact: (caseId: string, c: Omit<Contact, "at" | "byId">) => void;
  startContact: (personId: string, method: PendingContact["method"]) => void;
  finishContact: (outcome: string | null, reached?: boolean) => void;
  updatePerson: (id: string, patch: Partial<Person>, by?: "self") => void;
  addNote: (n: Omit<CareNote, "id" | "at" | "authorId" | "sharedWith">) => void;
  shareNote: (noteId: string, withId: string) => void;
  togglePermission: (roleId: string, key: PermissionKey) => void;
  addRole: (name: string, description: string, permissions?: PermissionKey[], level?: number) => string;
  updateRole: (roleId: string, patch: { name?: string; description?: string }) => void;
  deleteRole: (roleId: string, moveTo?: string) => void;
  approveRoleChange: (personId: string, roleId: string, ok: boolean) => void;
  /** Move someone's open follow-ups to others on the team (or to one chosen person). */
  handOver: (fromId: string, toId?: string) => number;
  /** Confirm a stage someone finished the class for. */
  confirmStage: (personId: string) => void;
  /** Add or change a branch. New branches start with HQ's departments (copied, editable). */
  saveBranch: (b: Branch, copyDepartments?: boolean) => void;
  removeBranch: (branchId: string) => void;
  /** Move someone to another branch, with a note in the activity log. */
  transferBranch: (personId: string, branchId: string | undefined) => void;
  /** Save the church's journey; anyone in a removed stage moves to the nearest stage of the same kind. */
  saveJourney: (j: Journey) => void;
  /** End-of-probation decision. */
  decideProbation: (personId: string, decision: "confirm" | "extend" | "remove") => void;
  startProbation: (personId: string, groupId?: string) => void;
  addProbationNote: (personId: string, text: string) => void;
  addToGroup: (groupId: string, personId: string) => void;
  /** Take someone out of a department (and its units). Returns a function that puts them back. */
  removeFromGroup: (groupId: string, personId: string) => () => void;
  updateGroup: (groupId: string, patch: Partial<Group>) => void;
  addUnit: (parentId: string, name: string, purpose: string) => void;
  assignRole: (personId: string, roleId: string, scope: RoleAssignment["scope"], until?: string) => void;
  removeAssignment: (personId: string, roleId: string) => void;
  requestPlacement: (groupId: string, note?: string) => void;
  resolvePlacement: (id: string, accept: boolean, reply?: string) => void;
  importPeople: (rows: ImportRow[], fileName: string) => { added: number; updated: number };
  createChurch: (c: { church: Omit<Church, "trialEndsAt" | "template"> & { profile: ChurchProfile }; me: NewPerson; role: "lead" | "pastor" | "admin"; departments: DeptDraft[] }) => Promise<void>;
  /** Join a church found in search: instant member access, "not yet confirmed" until the admin confirms. */
  /** Joins a church as a member; returns their person id. */
  joinChurch: (j: { church: string; branch?: string; firstName: string; lastName: string; gender: "M" | "F"; phone: string; birthday?: string; email?: string }) => Promise<string | undefined>;
  /** The admin confirms people who joined from search. */
  confirmPeople: (ids: string[]) => void;
  /** The admin merges a new joiner into the record the church already had. */
  mergeJoiner: (newId: string, keepId: string) => Promise<void>;
  /** Save (add or replace) one item in a collection, with an optional activity-log line. */
  put: <K extends ListKey>(key: K, item: SeedState[K][number], log?: string) => void;
  /** Save several items at once. */
  putMany: <K extends ListKey>(key: K, items: SeedState[K][number][], log?: string) => void;
  drop: <K extends ListKey>(key: K, id: string, log?: string) => void;
  /** Take in items the database already saved (e.g. a check-in done by a server function): shown here, never written back. */
  absorb: <K extends ListKey>(key: K, items: SeedState[K][number][]) => void;
  /** "You invited Ada Obi. Yes or No?": only the person asked, once. */
  answerInvite: (regId: string, yes: boolean) => Promise<void>;
  /** The committee and editors correct who invited someone (undefined: nobody). */
  correctInviter: (regId: string, person?: { id: string; name: string }) => Promise<void>;
  /** What the church calls its Connect groups, whether niches are on, and the Niche Leads. */
  /** connect and niche: names and switches; official: the church's group links (pastorate or admin). */
  setCircleSettings: (kind: "connect" | "niche" | "official", patch: Record<string, unknown>) => Promise<void>;
  /** I've shared my invite for this event: my picture is on for it, unless I've already chosen. Nothing without a picture. */
  shareFace: (e: { id: string; slug: string }) => void;
  /** Switch my picture on or off for one event's invite. */
  setFace: (e: { id: string; slug: string }, on: boolean) => Promise<void>;
  /** Live: take in an event's registrations as the database has them now. */
  refreshRegistrations: (eventId: string) => Promise<void>;
  updateChurch: (patch: Partial<Church>, profile?: Partial<NonNullable<Church["profile"]>>, log?: string) => void;
  newId: (prefix: string) => string;
  // ---------- Round 13 ----------
  /** A member adds a child (into their home) or a spouse (matched by phone; an adult with an account confirms). */
  addFamily: (p: FamilyInput) => Promise<{ personId: string; status: "confirmed" | "pending" }>;
  /** Staff: put people in a household with their roles. */
  setHousehold: (h: Household, members: { personId: string; role: HouseholdRole }[]) => void;
  /** Emergency access to a child's medical notes: logged, and the parents are told. */
  childEmergency: (childId: string, reason: string) => Promise<Partial<ChildSafety>>;
  /** A parent gives a teen their own login. Returns the invite token. */
  inviteChild: (childId: string) => Promise<string>;
  /** The gate team checks (and logs) a gate pass. */
  gatePass: (token: string, dir?: "out" | "in") => Promise<GateInfo>;
  /** Voice notes: upload (returns where it's kept) and play. */
  uploadVoice: (blob: Blob, ext: string) => Promise<string>;
  voiceUrl: (path: string) => Promise<string>;
};
export type FamilyInput = { kind: "child" | "spouse"; firstName: string; lastName: string; gender: "M" | "F"; birthday?: string; school?: string; phone?: string };

export type ListKey = "meetings" | "headcounts" | "attendance" | "away" | "welfare" | "programmes" | "sessions" | "enrolments" | "events" | "registrations"
  | "counts" | "lodgements" | "transfers" | "templates" | "announcements" | "wishes" | "inbox" | "invites" | "appFeedback" | "prayers" | "downloads"
  | "outreaches" | "outreachContacts" | "challenges" | "churchInvites" | "funds" | "counsel" | "eventNotes" | "rsvps" | "eventChallenges" | "equipment"
  | "budgetTasks" | "issues" | "stockTakes" | "loans" | "testimonies" | "relationships" | "childSafety" | "childCustody" | "childCheckins" | "circles" | "circleMembers" | "circleLinks"
  | "altarCalls" | "altarResponses" | "pledges" | "cardPhotos" | "cardRequests" | "cards" | "cardPrefs";

/** How items in each collection are identified. */
export const keyOf = (key: ListKey, item: Record<string, unknown>): string =>
  key === "headcounts" ? String(item.meetingId) : key === "wishes" ? `${item.personId}|${item.kind}|${item.year}|${item.byId}` : key === "invites" ? String(item.token) : String(item.id);

const Ctx = createContext<Store | null>(null);

const fresh = () => JSON.parse(JSON.stringify(seed)) as SeedState;
let uid = 1000;
const nid = (p: string) => (LIVE ? newId() : `${p}${++uid}${Math.floor(Math.random() * 1e4)}`);
const digits = (s: string) => s.replace(/\D/g, "").slice(-10);
const today = () => new Date().toISOString().slice(0, 10);
const nameOf = (s: SeedState, id?: string) => {
  const p = s.people.find((x) => x.id === id);
  return p ? `${p.firstName} ${p.lastName}` : "someone";
};

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SeedState>(() => (LIVE ? EMPTY : fresh()));
  const [meId, setMeId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatus>(LIVE ? "loading" : "ready");
  const [authEmail, setAuthEmail] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Live mode bookkeeping: what the database last confirmed, and a queue so saves never overlap.
  const snap = useRef<Snapshot | null>(null);
  const churchId = useRef<string | null>(null);
  const loaded = useRef<SeedState | null>(null);
  const latest = useRef(state);
  const queue = useRef<Promise<void>>(Promise.resolve());
  latest.current = state;

  // One load at a time: sign-in, the sign-in event and "reload" can all ask at once, and two loads
  // racing each other redraw the screen twice.
  const inflight = useRef<Promise<void> | null>(null);
  const showingCopy = useRef(false);
  const refresh = useCallback(() => {
    if (!inflight.current) inflight.current = loadOnce().finally(() => { inflight.current = null; });
    return inflight.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const loadOnce = async () => {
    if (!LIVE) return;
    // Show the copy kept on this device straight away (read-only until fresh data arrives)
    let userId: string | undefined;
    try {
      userId = (await supabase!.auth.getSession()).data.session?.user.id;
      if (userId && !churchId.current) {
        const c = await readCache<SeedState>(userId);
        // Only use the copy if it really contains this person, so the app never thinks "signed in, but who?"
        if (c && c.state.people?.some((p) => p.id === c.meId)) {
          const copy = { ...emptyCollections(), ...c.state }; // a copy from before an update may lack its newer lists
          loaded.current = copy; showingCopy.current = true;
          setState(copy); setMeId(c.meId); setAuthStatus("ready"); setReady(true);
        }
      }
    } catch { /* no copy on this device */ }
    try {
      const r = await loadChurch();
      if (r.kind === "ready") {
        snap.current = snapshotOf(r.state, r.churchId);
        churchId.current = r.churchId;
        loaded.current = r.state;
        let pending = null;
        try { pending = JSON.parse(localStorage.getItem("traqi-pending-contact") ?? "null"); } catch {}
        const next = { ...r.state, pendingContact: pending, templates: r.needsTemplates ? DEFAULT_TEMPLATES.map((t) => ({ ...t })) : r.state.templates };
        // Nothing has changed yet, so nothing needs saving (unless the default messages were just added)
        if (!r.needsTemplates) loaded.current = next;
        showingCopy.current = false;
        setState(next);
        setMeId(r.meId);
        setSyncError(null);
        setAuthStatus("ready");
        if (userId) void writeCache({ userId, churchId: r.churchId, meId: r.meId, at: Date.now(), state: r.state });
        // Invite questions for this person: read beside the church's data, never saved back
        void myInviteAsks(r.churchId).then((inviteFeed) => setState((s) => { const n = { ...s, inviteFeed }; if (s === loaded.current) loaded.current = n; return n; })).catch(() => {});
        void connectSuggestions(r.churchId).then((connectSuggestions) => setState((s) => { const n = { ...s, connectSuggestions }; if (s === loaded.current) loaded.current = n; return n; })).catch(() => {});
        void myFaces(r.churchId).then((f) => setState((s) => { const n = { ...s, inviteFaces: Object.fromEntries(Object.entries(f).map(([ev, on]) => [faceKey(r.meId, ev), on])) }; if (s === loaded.current) loaded.current = n; return n; })).catch(() => {});
      } else {
        const { data } = await supabase!.auth.getSession();
        setAuthEmail(r.email);
        setAuthStatus(data.session ? "no-church" : "signed-out");
      }
    } catch (e) {
      // A network blip shouldn't throw someone out: keep the copy on screen and say what happened
      const msg = e instanceof Error ? e.message : "Couldn't load your church.";
      if (showingCopy.current || churchId.current) setSyncError(`Couldn't refresh (${msg}). You're seeing your last saved copy; check your connection.`);
      else {
        setSyncError(msg);
        const { data } = await supabase!.auth.getSession().catch(() => ({ data: { session: null } }));
        setAuthStatus(data.session ? "error" : "signed-out");
      }
    }
    setReady(true);
  };

  useEffect(() => {
    if (LIVE) {
      const { data: sub } = supabase!.auth.onAuthStateChange((event, session) => {
        // Supabase asks that no other Supabase call runs inside this callback, so defer.
        if (event === "INITIAL_SESSION") setTimeout(() => (session ? refresh() : (setAuthStatus("signed-out"), setReady(true))), 0);
        if (event === "SIGNED_IN" && !churchId.current) setTimeout(refresh, 0);
        if (event === "SIGNED_OUT") {
          void clearCache();
          try { ["traqi-look", "traqi-look-style-light", "traqi-look-style-dark"].forEach((k) => localStorage.removeItem(k)); } catch { /* storage unavailable */ }
          snap.current = null; churchId.current = null; loaded.current = null;
          setState(EMPTY); setMeId(null); setAuthStatus("signed-out");
        }
      });
      return () => sub.subscription.unsubscribe();
    }
    try {
      const raw = localStorage.getItem(DATA_KEY);
      if (raw) setState({ ...emptyCollections(), ...JSON.parse(raw) });
      setMeId(localStorage.getItem(USER_KEY));
    } catch {}
    setReady(true);
  }, [refresh]);

  // Demo: keep data in this browser. Live: save what changed to Supabase.
  useEffect(() => {
    if (!ready) return;
    if (!LIVE) { try { localStorage.setItem(DATA_KEY, JSON.stringify(state)); } catch {} return; }
    try { localStorage.setItem("traqi-pending-contact", JSON.stringify(state.pendingContact)); } catch {}
    if (authStatus !== "ready" || state === loaded.current || !snap.current || !churchId.current) return;
    const t = setTimeout(() => {
      queue.current = queue.current.then(async () => {
        if (!snap.current || !churchId.current) return;
        setSaving(true);
        const r = await syncState(snap.current, latest.current, churchId.current);
        snap.current = r.snapshot;
        setSaving(false);
        setSyncError(r.error ? `Couldn't save a change (${r.error}). Check your connection and try again.` : null);
      });
    }, 400);
    return () => clearTimeout(t);
  }, [state, ready, authStatus]);

  const log = useCallback((s: SeedState, actorId: string, text: string): SeedState => ({
    ...s, activity: [{ id: nid("a"), at: new Date().toISOString(), actorId, text }, ...s.activity],
  }), []);

  const api = useMemo<Store>(() => {
    // Removed entries (test or double entries) are hidden everywhere; they stay in the data for 30 days so they can be restored
    const removedPeople = state.people.filter((p) => p.removed);
    const shown: SeedState = removedPeople.length ? { ...state, people: state.people.filter((p) => !p.removed), cases: state.cases.filter((c) => !removedPeople.some((p) => p.id === c.personId)) } : state;
    const me = shown.people.find((p) => p.id === meId) ?? null;
    const actor = meId ?? "system";

    /** Shared by staff entry, the public welcome form and import. */
    const withFirstTimer = (s: SeedState, p: NewPerson, id: string, by: string): SeedState => {
      const person: Person = { stage: firstStageKey(), firstVisit: today(), lastSeen: today(), missedInARow: 0, whatsapp: p.phone, tracked: true, ...p, id };
      const pick = autoPick({ ...s, people: [...s.people, person] }, person);
      const next = {
        ...s,
        people: [...s.people, person],
        cases: [...s.cases, { id: nid("f"), personId: id, assigneeId: pick?.id, stage: "new" as const, createdAt: new Date().toISOString(), contacts: [] }],
      };
      return log(next, by, pick ? `added first-timer ${p.firstName} ${p.lastName} and assigned them to ${nameOf(s, pick.id)}`
        : `added first-timer ${p.firstName} ${p.lastName}, waiting for someone to follow them up`);
    };

    const contactCase = (s: SeedState, personId: string) => s.cases.find((c) => c.personId === personId && !["member", "unreachable"].includes(c.stage));

    const absorb = <K extends ListKey>(key: K, items: SeedState[K][number][]) => {
      if (!items.length) return;
      if (LIVE && snap.current && churchId.current) for (const it of items) { const [t, id, json] = rowJson(key, it as Record<string, unknown>, churchId.current); snap.current[t]?.set(id, json); }
      setState((s) => {
        const ks = new Set(items.map((i) => keyOf(key, i as Record<string, unknown>)));
        return { ...s, [key]: [...(s[key] as Record<string, unknown>[]).filter((x) => !ks.has(keyOf(key, x))), ...items] } as SeedState;
      });
    };
    const refreshRegistrations = async (eventId: string) => {
      if (LIVE && churchId.current) absorb("registrations", await readRegistrations(churchId.current, eventId));
    };

    return {
      ready, state: shown, me, removedPeople, absorb, refreshRegistrations,
      setCircleSettings: async (kind, patch) => {
        if (LIVE) {
          await setCircleSettingsLive(churchId.current!, kind, patch);
          setState((s) => {
            const n = { ...s, church: { ...s.church, profile: { ...(s.church.profile ?? DEFAULT_PROFILE()), [kind]: { ...(s.church.profile?.[kind] ?? {}), ...patch } } } };
            // Saved by the database already: don't send it again
            if (snap.current && churchId.current) snap.current.churches = snapshotOf(n, churchId.current).churches;
            return n;
          });
          return;
        }
        setState((s) => log({ ...s, church: { ...s.church, profile: { ...(s.church.profile ?? DEFAULT_PROFILE()), [kind]: { ...(s.church.profile?.[kind] ?? {}), ...patch } } } }, actor, `${kind === "official" ? "changed the church's group links" : `changed the ${kind === "connect" ? "Connect" : "Professional Niche"} settings`}`));
      },
      shareFace: (e) => {
        if (!me?.photo || state.inviteFaces[faceKey(me.id, e.id)] !== undefined) return;
        const key = faceKey(me.id, e.id);
        const keep = () => setState((s) => ({ ...s, inviteFaces: { ...s.inviteFaces, [key]: true } }));
        if (!LIVE) { keep(); return; }
        void shareMyFace(state.church.slug, e.slug).then((on) => { if (on) keep(); }).catch(() => {});
      },
      setFace: async (e, on) => {
        if (!me) return;
        if (LIVE) await setMyFace(state.church.slug, e.slug, on);
        setState((s) => ({ ...s, inviteFaces: { ...s.inviteFaces, [faceKey(me.id, e.id)]: on } }));
      },
      answerInvite: async (regId, yes) => {
        if (LIVE) {
          await answerInviteLive(churchId.current!, regId, yes);
          const inviteFeed = await myInviteAsks(churchId.current!);
          setState((s) => ({ ...s, inviteFeed }));
          return;
        }
        const changed = answerDemo(state.registrations, regId, me!, yes);
        const ev = state.events.find((e) => e.id === changed[0]?.eventId)?.title ?? "an event";
        setState((s) => log({ ...s, registrations: s.registrations.map((r) => changed.find((c) => c.id === r.id) ?? r) }, actor, `said ${yes ? "Yes" : "No"} to inviting ${changed[0]?.name} for ${ev}`));
      },
      correctInviter: async (regId, p) => {
        const cur = state.registrations.find((r) => r.id === regId);
        if (!cur) return;
        if (LIVE) { await setInviter(churchId.current!, regId, p?.id ?? null); await refreshRegistrations(cur.eventId); return; }
        const person = p && state.people.find((x) => x.id === p.id);
        const next = setInviterDemo(cur, person);
        setState((s) => log({ ...s, registrations: s.registrations.map((r) => (r.id === regId ? next : r)) }, actor, p ? `set ${p.name} as the inviter of ${cur.name}` : `removed the inviter of ${cur.name}`));
      },
      removePerson: (id, reason, note) => setState((s) => log({ ...s, people: s.people.map((p) => (p.id === id ? { ...p, removed: { reason, note: note || undefined, byId: meId ?? undefined, at: new Date().toISOString() } } : p)) },
        actor, `removed ${nameOf(s, id)}: ${reason}${note ? ` (${note})` : ""}`)),
      restorePerson: (id) => setState((s) => log({ ...s, people: s.people.map((p) => (p.id === id ? { ...p, removed: undefined } : p)) }, actor, `restored ${nameOf(s, id)}`)),
      mode: LIVE ? "live" : "demo", authStatus, authEmail, saving, syncError,
      reload: () => { setSyncError(null); void refresh(); },
      signInEmail: async (email, password) => {
        const { error } = await supabase!.auth.signInWithPassword({ email, password });
        if (error) return error.message === "Invalid login credentials" ? "That email and password don't match." : error.message;
        await refresh();
        return null;
      },
      signUpEmail: async (email, password) => {
        const { data, error } = await supabase!.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/signup` } });
        if (error) return error.message;
        if (!data.session) return "CHECK_EMAIL";
        await refresh();
        return null;
      },
      signInGoogle: async (returnTo) => {
        const { error } = await supabase!.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}${returnTo}` } });
        return error ? error.message : null;
      },
      access: me ? accessFor(shown, me.id) : null,
      signIn: (id) => { setMeId(id); try { localStorage.setItem(USER_KEY, id); } catch {} },
      signOut: () => {
        if (LIVE) { void supabase!.auth.signOut(); return; }
        setMeId(null); try { localStorage.removeItem(USER_KEY); } catch {}
      },
      resetDemo: () => { setState(fresh()); },
      person: (id) => shown.people.find((p) => p.id === id),
      findByPhone: (phone) => shown.people.find((p) => digits(p.phone) === digits(phone) && digits(phone).length >= 10),

      addFirstTimer: (p) => {
        const id = nid("p");
        setState((s) => withFirstTimer(s, p, id, meId ?? id));
        return id;
      },
      assignCase: (caseId, assigneeId) => setState((s) => {
        const c = s.cases.find((x) => x.id === caseId);
        return log({ ...s, cases: s.cases.map((x) => (x.id === caseId ? { ...x, assigneeId } : x)) }, actor,
          `assigned ${nameOf(s, c?.personId)} to ${nameOf(s, assigneeId)} for follow-up`);
      }),
      toggleHelper: (caseId, pid) => setState((s) => {
        const c = s.cases.find((x) => x.id === caseId);
        if (!c) return s;
        const on = c.helperIds?.includes(pid);
        const helperIds = on ? c.helperIds!.filter((x) => x !== pid) : [...(c.helperIds ?? []), pid];
        return log({ ...s, cases: s.cases.map((x) => (x.id === caseId ? { ...x, helperIds } : x)) }, actor,
          on ? `stopped ${nameOf(s, pid)} helping with ${nameOf(s, c.personId)}` : `asked ${nameOf(s, pid)} to also follow up ${nameOf(s, c.personId)}`);
      }),
      moveCase: (caseId, stage) => setState((s) => {
        const c = s.cases.find((x) => x.id === caseId);
        let next: SeedState = { ...s, cases: s.cases.map((x) => (x.id === caseId ? { ...x, stage } : x)) };
        if (c && stage === "returned") next = onReturned(next, c.personId).state;
        if (c && stage === "member") { const m = firstOfKind("member"); if (m) next = { ...next, people: next.people.map((p) => (p.id === c.personId && !atLeast(p.stage, "member") ? { ...p, stage: m } : p)) }; }
        return log(next, actor, `moved ${nameOf(s, c?.personId)} to "${stage.replace("_", " ")}"`);
      }),
      logContact: (caseId, contact) => setState((s) => {
        const c = s.cases.find((x) => x.id === caseId);
        const cases = s.cases.map((x) => x.id === caseId
          ? { ...x, stage: x.stage === "new" && contact.reached !== false ? ("contacted" as const) : x.stage, contacts: [...x.contacts, { ...contact, at: new Date().toISOString(), byId: actor }] }
          : x);
        return log({ ...s, cases }, actor, `logged a ${contact.method === "whatsapp" ? "WhatsApp message" : contact.method} with ${nameOf(s, c?.personId)}: ${contact.outcome}`);
      }),

      // Call and WhatsApp open outside the app; when the person comes back we ask how it went.
      startContact: (personId, method) => setState((s) => ({ ...s, pendingContact: { personId, method, at: new Date().toISOString() } })),
      finishContact: (outcome, reached) => setState((s) => {
        const pc = s.pendingContact;
        if (!pc || outcome === null) return { ...s, pendingContact: null };
        const c = contactCase(s, pc.personId);
        const entry: Contact = { at: new Date().toISOString(), byId: actor, method: pc.method, outcome, reached };
        const cases = c ? s.cases.map((x) => x.id === c.id ? { ...x, stage: x.stage === "new" && reached ? ("contacted" as const) : x.stage, contacts: [...x.contacts, entry] } : x) : s.cases;
        return log({ ...s, cases, pendingContact: null }, actor, `${pc.method === "call" ? "called" : "sent a WhatsApp message to"} ${nameOf(s, pc.personId)}: ${outcome}`);
      }),

      updatePerson: (id, patch, by) => setState((s) => log({ ...s, people: s.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) }, by === "self" ? id : actor,
        by === "self" ? "updated their own details through the update link" : `updated ${nameOf(s, id)}'s profile`)),
      addNote: (n) => setState((s) => log({ ...s, careNotes: [{ ...n, id: nid("c"), at: new Date().toISOString(), authorId: actor, sharedWith: [] }, ...s.careNotes] }, actor,
        n.level === "confidential" ? "added a confidential note" : `added a care note for ${nameOf(s, n.personId)}`)),
      shareNote: (noteId, withId) => setState((s) => log({ ...s, careNotes: s.careNotes.map((n) => (n.id === noteId ? { ...n, sharedWith: [...new Set([...n.sharedWith, withId])] } : n)) }, actor,
        `shared a confidential note with ${nameOf(s, withId)}`)),
      togglePermission: (roleId, key) => setState((s) => {
        const role = s.roles.find((r) => r.id === roleId);
        const has = role?.permissions.includes(key);
        return log({ ...s, roles: s.roles.map((r) => (r.id === roleId ? { ...r, permissions: has ? r.permissions.filter((k) => k !== key) : [...r.permissions, key] } : r)) }, actor,
          `${has ? "removed" : "gave"} "${key}" ${has ? "from" : "to"} the ${role?.name} role`);
      }),
      addRole: (name, description, permissions = [], level = 4) => {
        const id = nid("r-");
        setState((s) => log({ ...s, roles: [...s.roles, { id, key: "custom", name, description, level, isDefault: false, permissions }] }, actor, `created the ${name} role`));
        return id;
      },
      updateRole: (roleId, patch) => setState((s) => {
        const r = s.roles.find((x) => x.id === roleId);
        return log({ ...s, roles: s.roles.map((x) => (x.id === roleId ? { ...x, ...patch } : x)) }, actor,
          patch.name && patch.name !== r?.name ? `renamed the ${r?.name} role to ${patch.name}` : `updated the ${r?.name} role`);
      }),
      deleteRole: (roleId, moveTo) => setState((s) => {
        const r = s.roles.find((x) => x.id === roleId);
        if (!r || r.isDefault) return s;
        const to = s.roles.find((x) => x.id === moveTo);
        const moved = s.assignments.filter((a) => a.roleId === roleId).map((a) => ({ ...a, roleId: to?.id ?? a.roleId }));
        const assignments = [...s.assignments.filter((a) => a.roleId !== roleId), ...(to ? moved.filter((m) => !s.assignments.some((a) => a.personId === m.personId && a.roleId === to.id)) : [])];
        return log({ ...s, roles: s.roles.filter((x) => x.id !== roleId), assignments }, actor,
          `deleted the ${r.name} role${to && moved.length ? ` and moved ${moved.length} ${moved.length === 1 ? "person" : "people"} to ${to.name}` : ""}`);
      }),
      saveBranch: (b, copy) => setState((s) => {
        const prof = s.church.profile ?? DEFAULT_PROFILE();
        const existing = (prof.branches ?? []).some((x) => x.id === b.id);
        const branches = existing ? prof.branches!.map((x) => (x.id === b.id ? b : x)) : [...(prof.branches ?? []), b];
        let groups = s.groups;
        if (!existing && copy) {
          const hq = s.groups.filter((g) => !g.branchId && (g.kind === "department" || g.kind === "unit"));
          const idMap = new Map(hq.map((g) => [g.id, nid("g-")]));
          groups = [...s.groups, ...hq.map((g) => ({ ...g, id: idMap.get(g.id)!, parentId: g.parentId ? idMap.get(g.parentId) ?? g.parentId : undefined,
            branchId: b.id, memberIds: [], leaderIds: [], assistants: [], overseerId: b.pastorId }))];
        }
        return log({ ...s, groups, church: { ...s.church, profile: { ...prof, branches } } }, actor, existing ? `updated the ${b.name} branch` : `opened the ${b.name} branch`);
      }),
      removeBranch: (branchId) => setState((s) => {
        const prof = s.church.profile ?? DEFAULT_PROFILE();
        const b = prof.branches?.find((x) => x.id === branchId);
        return log({ ...s, church: { ...s.church, profile: { ...prof, branches: (prof.branches ?? []).filter((x) => x.id !== branchId) } },
          people: s.people.map((p) => (p.branchId === branchId ? { ...p, branchId: undefined } : p)),
          groups: s.groups.filter((g) => g.branchId !== branchId) }, actor, `closed the ${b?.name} branch; its people now belong to headquarters`);
      }),
      transferBranch: (personId, branchId) => setState((s) => {
        const names = (id?: string) => (id ? s.church.profile?.branches?.find((b) => b.id === id)?.name : undefined) ?? "headquarters";
        const p = s.people.find((x) => x.id === personId);
        // Leaving a branch means leaving that branch's departments too
        const groups = s.groups.map((g) => (g.branchId && g.branchId !== branchId && (g.memberIds.includes(personId) || g.leaderIds.includes(personId))
          ? { ...g, memberIds: g.memberIds.filter((m) => m !== personId), leaderIds: g.leaderIds.filter((m) => m !== personId) } : g));
        return log({ ...s, groups, people: s.people.map((x) => (x.id === personId ? { ...x, branchId } : x)) }, actor, `moved ${nameOf(s, personId)} from ${names(p?.branchId)} to ${names(branchId)}`);
      }),
      saveJourney: (j) => setState((s) => {
        const keys = new Set(j.stages.map((x) => x.key));
        const oldKind = (k: string) => (s.church.profile?.journey?.stages ?? []).find((x) => x.key === k)?.kind ?? kindOf(k);
        const home = (k: string) => j.stages.find((x) => x.kind === oldKind(k))?.key ?? j.stages[0]?.key ?? k;
        const people = s.people.map((p) => (keys.has(p.stage) ? p : { ...p, stage: home(p.stage) }));
        return log({ ...s, people, church: { ...s.church, profile: { ...(s.church.profile ?? DEFAULT_PROFILE()), journey: j } } }, actor, "updated the church's journey");
      }),
      confirmStage: (personId) => setState((s) => {
        const p = s.people.find((x) => x.id === personId);
        const r = confirmStage(s, personId);
        return log(r.state, actor, `confirmed ${nameOf(s, personId)} as ${p?.awaitingStage ? stageView(p.awaitingStage).name : "next stage"}`);
      }),
      decideProbation: (personId, decision) => setState((s) => {
        const p = s.people.find((x) => x.id === personId);
        if (!p?.probation) return s;
        const months = s.church.profile?.journey?.probation?.months ?? 3;
        const until = new Date(); until.setMonth(until.getMonth() + Math.max(1, Math.round(months / 3)));
        let next: SeedState = s;
        if (decision === "confirm") next = { ...s, people: s.people.map((x) => (x.id === personId ? { ...x, probation: undefined } : x)) };
        if (decision === "extend") next = { ...s, people: s.people.map((x) => (x.id === personId ? { ...x, probation: { ...x.probation!, until: until.toISOString().slice(0, 10) } } : x)) };
        if (decision === "remove") {
          const gid = p.probation.groupId;
          next = { ...s, people: s.people.map((x) => (x.id === personId ? { ...x, probation: undefined } : x)),
            groups: gid ? s.groups.map((g) => (g.id === gid ? { ...g, memberIds: g.memberIds.filter((m) => m !== personId) } : g)) : s.groups };
        }
        return log(next, actor, decision === "confirm" ? `confirmed ${nameOf(s, personId)} after probation` : decision === "extend" ? `extended ${nameOf(s, personId)}'s probation` : `ended ${nameOf(s, personId)}'s time serving after probation`);
      }),
      startProbation: (personId, groupId) => setState((s) => {
        const months = s.church.profile?.journey?.probation?.months ?? 3;
        const until = new Date(); until.setMonth(until.getMonth() + months);
        return log({ ...s, people: s.people.map((x) => (x.id === personId ? { ...x, probation: { startedAt: new Date().toISOString(), until: until.toISOString().slice(0, 10), groupId, reason: "new_worker" as const } } : x)) }, actor, `put ${nameOf(s, personId)} on probation`);
      }),
      addProbationNote: (personId, text) => setState((s) => ({ ...s, people: s.people.map((x) => (x.id === personId && x.probation ? { ...x, probation: { ...x.probation, notes: [...(x.probation.notes ?? []), { byId: actor, text, at: new Date().toISOString() }] } } : x)) })),
      handOver: (fromId, toId) => {
        let moved = 0;
        setState((s) => {
          const open = s.cases.filter((c) => c.assigneeId === fromId && ["new", "contacted", "visited"].includes(c.stage));
          let next: SeedState = { ...s, people: s.people.map((p) => (p.id === fromId ? { ...p, unavailable: true } : p)) };
          for (const c of open) {
            const target = toId ?? autoPick(next, next.people.find((p) => p.id === c.personId)!)?.id;
            next = { ...next, cases: next.cases.map((x) => (x.id === c.id ? { ...x, assigneeId: target } : x)) };
          }
          moved = open.length;
          return log(next, actor, `handed over ${open.length} follow-up${open.length === 1 ? "" : "s"} from ${nameOf(s, fromId)}${toId ? ` to ${nameOf(s, toId)}` : ""}`);
        });
        return moved;
      },
      approveRoleChange: (personId, roleId, ok) => setState((s) => {
        const a = s.assignments.find((x) => x.personId === personId && x.roleId === roleId && x.pending);
        if (!a?.pending) return s;
        const role = s.roles.find((r) => r.id === roleId);
        const give = a.pending.action === "give";
        const keep = give ? ok : !ok;
        const assignments = keep ? s.assignments.map((x) => (x === a ? { ...x, pending: undefined, givenAt: give ? new Date().toISOString() : x.givenAt } : x)) : s.assignments.filter((x) => x !== a);
        return log({ ...s, assignments }, actor, `${ok ? "approved" : "turned down"} ${give ? "giving" : "removing"} the ${role?.name} role ${give ? "to" : "from"} ${nameOf(s, personId)}`);
      }),
      addToGroup: (groupId, personId) => setState((s) => {
        const g = s.groups.find((x) => x.id === groupId);
        const groups = s.groups.map((x) => (x.id === groupId ? { ...x, memberIds: [...new Set([...x.memberIds, personId])] } : x));
        const placed = g && !g.tags?.includes("family") ? onPlaced({ ...s, groups }, personId, groupId).state : { ...s, groups };
        return log(placed, actor, `added ${nameOf(s, personId)} to ${g?.name}`);
      }),
      updateGroup: (groupId, patch) => setState((s) => {
        const g = s.groups.find((x) => x.id === groupId);
        const groups = s.groups.map((x) => (x.id === groupId ? { ...x, ...patch, memberIds: [...new Set([...(patch.leaderIds ?? []), ...x.memberIds])] } : x));
        // Choosing a head gives them the Department leader role for this department, automatically.
        const dept = s.roles.find((r) => r.key === "dept");
        const deptId = g?.parentId ?? groupId;
        let assignments = s.assignments;
        if (dept && patch.leaderIds) {
          patch.leaderIds.filter((pid) => !g?.leaderIds.includes(pid)).forEach((pid) => {
            const cur = assignments.find((a) => a.personId === pid && a.roleId === dept.id);
            if (cur?.scope.type === "church") return;
            const ids = cur?.scope.type === "groups" ? [...new Set([...cur.scope.groupIds, deptId])] : [deptId];
            assignments = [...assignments.filter((a) => !(a.personId === pid && a.roleId === dept.id)), { personId: pid, roleId: dept.id, scope: { type: "groups", groupIds: ids } }];
          });
        }
        // Anyone made head of a department is a Leader; anyone who stops being one is flagged for the admin
        let people = s.people;
        if (g && g.kind === "department" && patch.leaderIds) {
          const added = patch.leaderIds.filter((pid) => !g.leaderIds.includes(pid));
          const gone = g.leaderIds.filter((pid) => !patch.leaderIds!.includes(pid));
          const leaderStage = firstOfKind("leader");
          people = people.map((p) => {
            if (added.includes(p.id)) return { ...p, isLeader: true, formerHead: undefined, ...(leaderStage && !atLeast(p.stage, "leader") ? { stage: leaderStage } : {}) };
            if (gone.includes(p.id) && !groups.some((x) => x.kind === "department" && x.leaderIds.includes(p.id))) return { ...p, formerHead: { groupId: g.id, at: new Date().toISOString() } };
            return p;
          });
        }
        // Anyone added to a department or unit is serving: a worker, however they were added
        let next: SeedState = { ...s, groups, assignments, people };
        if (g && !g.tags?.includes("family")) {
          const now = groups.find((x) => x.id === groupId)!;
          now.memberIds.filter((pid) => !g.memberIds.includes(pid)).forEach((pid) => { next = onPlaced(next, pid, groupId).state; });
        }
        return log(next, actor, `updated ${patch.name && patch.name !== g?.name ? `${g?.name}, now called ${patch.name}` : g?.name}`);
      }),
      removeFromGroup: (groupId, personId) => {
        const before = latest.current.groups.filter((x) => x.id === groupId || x.parentId === groupId).map((x) => ({ ...x }));
        setState((s) => {
          const g = s.groups.find((x) => x.id === groupId);
          const groups = s.groups.map((x) => (x.id === groupId || x.parentId === groupId
            ? { ...x, memberIds: x.memberIds.filter((id) => id !== personId), leaderIds: x.leaderIds.filter((id) => id !== personId) } : x));
          // Left every department and unit: they stay a worker, and the admin is told
          const serves = groups.some((x) => !x.tags?.includes("family") && x.memberIds.includes(personId));
          const people = serves ? s.people : s.people.map((p) => (p.id === personId && kindOf(p.stage) !== "visitor" && kindOf(p.stage) !== "member" ? { ...p, leftAll: { groupId, at: new Date().toISOString() } } : p));
          return log({ ...s, groups, people }, actor, `removed ${nameOf(s, personId)} from ${g?.name}`);
        });
        return () => setState((s) => {
          const g = s.groups.find((x) => x.id === groupId);
          const groups = s.groups.map((x) => before.find((b) => b.id === x.id) ?? x);
          return log({ ...s, groups }, actor, `put ${nameOf(s, personId)} back in ${g?.name}`);
        });
      },
      addUnit: (parentId, name, purpose) => setState((s) => {
        const parent = s.groups.find((x) => x.id === parentId);
        return log({ ...s, groups: [...s.groups, { id: nid("g-"), name, purpose, kind: "unit", parentId, leaderIds: [], memberIds: [] }] }, actor, `added the ${name} unit to ${parent?.name}`);
      }),
      assignRole: (personId, roleId, scope, until) => setState((s) => {
        const role = s.roles.find((r) => r.id === roleId);
        const rest = s.assignments.filter((a) => !(a.personId === personId && a.roleId === roleId));
        const where = scope.type === "groups" ? ` for ${scope.groupIds.map((g) => s.groups.find((x) => x.id === g)?.name).join(", ")}` : "";
        // Anyone other than a pastor proposes; the pastor approves from their notices.
        const pastor = me ? accessFor(s, me.id).isPastoral : true;
        const pending = pastor ? undefined : { byId: actor, at: new Date().toISOString(), action: "give" as const };
        return log({ ...s, assignments: [...rest, { personId, roleId, scope, until, pending, givenAt: pending ? undefined : new Date().toISOString() }] }, actor,
          `${pending ? "asked the pastor to approve making" : "made"} ${nameOf(s, personId)} ${role?.name}${where}${until ? ` until ${until}` : ""}`);
      }),
      removeAssignment: (personId, roleId) => setState((s) => {
        const role = s.roles.find((r) => r.id === roleId);
        const a = s.assignments.find((x) => x.personId === personId && x.roleId === roleId);
        const pastor = me ? accessFor(s, me.id).isPastoral : true;
        // Withdrawing your own pending request needs no approval
        if (!pastor && a && !(a.pending?.action === "give")) {
          return log({ ...s, assignments: s.assignments.map((x) => (x === a ? { ...x, pending: { byId: actor, at: new Date().toISOString(), action: "remove" as const } } : x)) }, actor,
            `asked the pastor to approve removing the ${role?.name} role from ${nameOf(s, personId)}`);
        }
        return log({ ...s, assignments: s.assignments.filter((a) => !(a.personId === personId && a.roleId === roleId)) }, actor,
          `removed the ${role?.name} role from ${nameOf(s, personId)}`);
      }),
      requestPlacement: (groupId, note) => setState((s) => {
        const g = s.groups.find((x) => x.id === groupId);
        return log({ ...s, placements: [...s.placements, { id: nid("pl"), personId: actor, groupId, note, status: "open", at: new Date().toISOString() }] }, actor, `asked to join ${g?.name}`);
      }),
      resolvePlacement: (id, accept, reply) => setState((s) => {
        const pl = s.placements.find((x) => x.id === id);
        if (!pl) return s;
        const g = s.groups.find((x) => x.id === pl.groupId);
        const groups = accept ? s.groups.map((x) => (x.id === pl.groupId ? { ...x, memberIds: [...new Set([...x.memberIds, pl.personId])] } : x)) : s.groups;
        const people = accept ? onPlaced({ ...s, groups }, pl.personId, pl.groupId).state.people : s.people;
        return log({ ...s, groups, people, placements: s.placements.map((x) => (x.id === id ? { ...x, status: accept ? "accepted" : "declined", reply: reply || undefined, decidedById: actor, decidedAt: new Date().toISOString() } : x)) }, actor,
          `${accept ? "placed" : "declined the request from"} ${nameOf(s, pl.personId)} ${accept ? "in" : "to join"} ${g?.name}`);
      }),
      importPeople: (rows, fileName) => {
        let added = 0, updated = 0;
        setState((s) => {
          const people = [...s.people];
          let groups = s.groups;
          for (const r of rows) {
            const { groupName, position, title, ...p } = r;
            const at = people.findIndex((x) => digits(x.phone) === digits(p.phone));
            let id: string;
            if (at >= 0) {
              id = people[at].id;
              const fill = Object.fromEntries(Object.entries(p).filter(([k, v]) => v && !people[at][k as keyof Person]));
              people[at] = { ...people[at], ...fill }; updated++;
            } else {
              id = nid("p");
              people.push({ stage: "member", firstVisit: today(), missedInARow: 0, consent: { at: new Date().toISOString(), via: "import" }, ...p, id }); added++;
            }
            if (groupName) {
              const g = groups.find((x) => x.name.toLowerCase() === groupName.toLowerCase());
              if (g) groups = groups.map((x) => (x.id !== g.id ? x : {
                ...x, memberIds: [...new Set([...x.memberIds, id])],
                leaderIds: position === "head" && x.kind === "department" ? [...new Set([...x.leaderIds, id])] : x.leaderIds,
                assistants: position === "assistant" && !(x.assistants ?? []).some((a) => a.personId === id) ? [...(x.assistants ?? []), { personId: id, title: title || `Assistant, ${x.name}`, perms: ["rollcall", "message"] as AssistantPerm[] }] : x.assistants,
              }));
              // Every department member is a worker; every head is a leader
              const pi = people.findIndex((x) => x.id === id);
              if (g && pi >= 0 && !g.tags?.includes("family")) {
                const want = position === "head" && g.kind === "department" ? "leader" : "worker";
                const to = firstOfKind(want);
                if (to && !atLeast(people[pi].stage, want)) people[pi] = { ...people[pi], stage: to };
                if (want === "leader") people[pi] = { ...people[pi], isLeader: true };
              }
            }
          }
          return log({ ...s, people, groups }, actor, `imported ${added} new and updated ${updated} people from "${fileName}"`);
        });
        return { added: rows.filter((r) => !state.people.some((x) => digits(x.phone) === digits(r.phone))).length, updated: rows.filter((r) => state.people.some((x) => digits(x.phone) === digits(r.phone))).length };
      },
      newId: (p) => nid(p),
      put: (key, item, text) => setState((s) => {
        const k = keyOf(key, item as Record<string, unknown>);
        const list = s[key] as Record<string, unknown>[];
        let next = { ...s, [key]: [...list.filter((x) => keyOf(key, x) !== k), item] } as SeedState;
        if (key === "enrolments") {
          // Starting or finishing a class can move someone along the journey
          const e = item as Enrolment;
          const before = s.enrolments.find((x) => x.id === e.id);
          if (!before) next = onEnrolled(next, e.personId, e.programmeId).state;
          if (e.status === "completed" && before?.status !== "completed") next = onClassDone(next, e.personId, e.programmeId).state;
        }
        return text ? log(next, actor, text) : next;
      }),
      putMany: (key, items, text) => setState((s) => {
        const ks = new Set(items.map((i) => keyOf(key, i as Record<string, unknown>)));
        const list = s[key] as Record<string, unknown>[];
        const next = { ...s, [key]: [...list.filter((x) => !ks.has(keyOf(key, x))), ...items] } as SeedState;
        return text ? log(next, actor, text) : next;
      }),
      drop: (key, id, text) => setState((s) => {
        const list = s[key] as Record<string, unknown>[];
        const next = { ...s, [key]: list.filter((x) => keyOf(key, x) !== id) } as SeedState;
        return text ? log(next, actor, text) : next;
      }),
      updateChurch: (patch, profile, text) => setState((s) => {
        const next = { ...s, church: { ...s.church, ...patch, profile: { ...(s.church.profile ?? DEFAULT_PROFILE()), ...(profile ?? {}) } } };
        return text ? log(next, actor, text) : next;
      }),
      createChurch: async ({ church, me: founder, role, departments }) => {
        if (LIVE) {
          await createChurchV2({
            name: church.name, slug: church.slug, country: church.country, currency: church.currency, timeZone: church.timeZone,
            goal: church.attendanceGoal ?? null, profile: church.profile, role, departments,
            me: { firstName: founder.firstName, lastName: founder.lastName, gender: founder.gender, phone: founder.phone, email: founder.email },
          });
          churchId.current = null;
          await refresh();
          return;
        }
        const id = nid("p");
        const roles = DEFAULT_ROLES.map((r) => ({ ...r }));
        const groups: Group[] = departments.flatMap((d, i) => {
          const gid = `g-${d.key || i}`;
          return [{ id: gid, name: d.name, kind: "department" as const, purpose: d.purpose, tags: d.tags, leaderIds: [], memberIds: [] },
            ...(d.units ?? []).map((u, j) => ({ id: `${gid}-u${j}`, name: u, kind: "unit" as const, parentId: gid, purpose: "", leaderIds: [], memberIds: [] }))];
        });
        const top = church.profile.journey?.stages.at(-1)?.key ?? "leader";
        const next: SeedState = {
          church: { ...church, template: "pentecostal", trialEndsAt: new Date(Date.now() + 60 * 864e5).toISOString(), profile: { ...DEFAULT_PROFILE(), ...church.profile } },
          placements: [], pendingContact: null,
          people: [{ ...founder, id, stage: top, firstVisit: today(), missedInARow: 0, tracked: true, isLeader: true, confirmedAt: new Date().toISOString(), joinedVia: "staff", consent: { at: new Date().toISOString(), via: "staff" } }],
          households: [], cases: [], careNotes: [], weeks: [], ...emptyCollections(),
          groups, roles,
          assignments: [
            { personId: id, roleId: roles.find((r) => r.key === "lead")!.id, scope: { type: "church" } },
            ...(role !== "lead" ? [{ personId: id, roleId: roles.find((r) => r.key === role)!.id, scope: { type: "church" } as const }] : []),
          ],
          activity: [{ id: nid("a"), at: new Date().toISOString(), actorId: id, text: `created ${church.name} on Traqi` }],
        };
        setState(next);
        setMeId(id);
        try { localStorage.setItem(USER_KEY, id); } catch {}
      },
      joinChurch: async (j) => {
        if (LIVE) {
          const pid = await joinChurchLive({ ...j });
          churchId.current = null;
          await refresh();
          return pid;
        }
        // Demo: join Heirs Church as a new member who isn't confirmed yet
        const id = nid("p");
        const match = state.people.find((p) => digits(p.phone).slice(-10) === digits(j.phone).slice(-10));
        const first = firstOfKind("member") ?? journeyStages()[0]?.key ?? "first_timer";
        setState((s) => log({ ...s, people: [...s.people, {
          id, firstName: j.firstName.trim(), lastName: j.lastName.trim(), gender: j.gender, phone: j.phone.trim(), whatsapp: j.phone.trim(), email: j.email?.trim() || undefined, birthday: j.birthday || undefined,
          stage: first, firstVisit: today(), missedInARow: 0, tracked: true, joinedVia: "search", branchId: j.branch, possibleMatchId: match?.id,
          consent: { at: new Date().toISOString(), via: "staff" },
          inviteCode: inviteCodeFor(j.firstName, j.lastName, new Set(s.people.map((p) => p.inviteCode).filter((x): x is string => !!x))),
        }] }, id, "joined from Traqi search"));
        setMeId(id);
        try { localStorage.setItem(USER_KEY, id); } catch {}
        return id;
      },
      // ---------- Round 13 ----------
      addFamily: async (f) => {
        if (LIVE) {
          const r = await addFamilyLive(churchId.current!, { ...f });
          await refresh();
          return r;
        }
        const me = state.people.find((p) => p.id === meId);
        if (!me) throw new Error("Sign in first");
        let hh = me.householdId;
        const id = nid("p");
        const at = new Date().toISOString();
        let status: "confirmed" | "pending" = "confirmed";
        setState((s) => {
          let next = s;
          if (!hh) { hh = nid("h"); next = { ...next, households: [...next.households, { id: hh, name: `${me.lastName} family` }], people: next.people.map((p) => (p.id === me.id ? { ...p, householdId: hh, householdRole: p.householdRole ?? "head" } : p)) }; }
          const rels = [...next.relationships];
          if (f.kind === "child") {
            next = { ...next, people: [...next.people, { id, firstName: f.firstName.trim(), lastName: f.lastName.trim(), gender: f.gender, phone: me.phone, birthday: f.birthday, school: f.school || undefined, stage: me.stage,
              householdId: hh, householdRole: "child", isChild: true, firstVisit: today(), missedInARow: 0, consent: { at, via: "staff" } }] };
            rels.push({ id: nid("rl"), a: me.id, b: id, kind: "parent", byId: me.id, at, status: "confirmed" });
            const sp = rels.find((r) => r.kind === "spouse" && r.status === "confirmed" && (r.a === me.id || r.b === me.id));
            if (sp) rels.push({ id: nid("rl"), a: sp.a === me.id ? sp.b : sp.a, b: id, kind: "parent", byId: me.id, at, status: "confirmed" });
            return log({ ...next, relationships: rels }, me.id, `added ${f.firstName.trim()} to their family`);
          }
          const match = f.phone ? next.people.find((p) => p.id !== me.id && !p.isChild && digits(p.phone) === digits(f.phone!)) : undefined;
          let pid = match?.id ?? id;
          if (!match) next = { ...next, people: [...next.people, { id, firstName: f.firstName.trim(), lastName: f.lastName.trim(), gender: f.gender, phone: f.phone ?? "", stage: "first_timer",
            householdId: hh, householdRole: "spouse", outsider: true, firstVisit: today(), missedInARow: 0, consent: { at, via: "staff" } }] };
          else { status = "pending"; pid = match.id; }
          rels.push({ id: nid("rl"), a: me.id, b: pid, kind: "spouse", byId: me.id, at, status });
          return log({ ...next, relationships: rels }, me.id, `added ${f.firstName.trim()} as their spouse`);
        });
        return { personId: id, status };
      },
      setHousehold: (h, members) => setState((s) => {
        const has = s.households.some((x) => x.id === h.id);
        const ids = new Set(members.map((m) => m.personId));
        return log({ ...s, households: has ? s.households.map((x) => (x.id === h.id ? h : x)) : [...s.households, h],
          people: s.people.map((p) => ids.has(p.id) ? { ...p, householdId: h.id, householdRole: members.find((m) => m.personId === p.id)!.role }
            : p.householdId === h.id ? { ...p, householdId: undefined, householdRole: undefined } : p) }, actor, `updated the ${h.name} household`);
      }),
      childEmergency: async (childId, reason) => {
        if (LIVE) { const d = await childEmergencyLive(churchId.current!, childId, reason); await refresh(); return d; }
        const cur = state.childSafety.find((x) => x.id === childId) ?? { id: childId, pickup: [] };
        const next: ChildSafety = { ...cur, views: [...(cur.views ?? []), { at: new Date().toISOString(), byId: actor, reason }] };
        setState((s) => log({ ...s, childSafety: [...s.childSafety.filter((x) => x.id !== childId), next] }, actor, `opened a child's medical notes in an emergency: ${reason}`));
        return cur;
      },
      inviteChild: async (childId) => {
        if (LIVE) return inviteChildLive(churchId.current!, childId);
        const token = nid("t");
        setState((s) => ({ ...s, invites: [...s.invites, { token, personId: childId, byId: actor, at: new Date().toISOString() }] }));
        return token;
      },
      gatePass: async (token, dir) => {
        if (LIVE) return gatePassLive(churchId.current!, token, dir);
        const l = state.loans.find((x) => x.gateToken === token);
        if (!l) return { status: "unknown" };
        if (dir) setState((s) => log({ ...s, loans: s.loans.map((x) => (x.id === l.id ? { ...x, scans: [...(x.scans ?? []), { at: new Date().toISOString(), byId: actor, dir }] } : x)) }, actor, `scanned a gate pass (${dir})`));
        return { status: l.status, items: l.items, borrower: l.borrower?.name, to: l.to, from: l.from, department: state.groups.find((g) => g.id === l.groupId)?.name };
      },
      uploadVoice: async (blob, ext) => {
        if (LIVE) return uploadVoiceLive(blob, ext);
        return await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error("Couldn't keep the voice note")); r.readAsDataURL(blob); });
      },
      voiceUrl: async (path) => (LIVE && !path.startsWith("data:") ? voiceUrlLive(path) : path),
      confirmPeople: (ids) => setState((s) => log({ ...s, people: s.people.map((p) => (ids.includes(p.id) ? { ...p, notConfirmed: undefined, confirmedAt: new Date().toISOString(), possibleMatchId: undefined } : p)) }, actor,
        `confirmed ${ids.length === 1 ? fullName(s.people.find((p) => p.id === ids[0])!) : `${ids.length} new people`}`)),
      mergeJoiner: async (newId, keepId) => {
        if (LIVE) {
          await mergeJoinerLive(churchId.current!, newId, keepId);
          churchId.current = null;
          await refresh();
          return;
        }
        setState((s) => {
          const joiner = s.people.find((p) => p.id === newId)!;
          return log({
            ...s,
            people: s.people.filter((p) => p.id !== newId).map((p) => (p.id === keepId ? { ...p, confirmedAt: new Date().toISOString(), possibleMatchId: undefined, joinedVia: joiner.joinedVia } : p)),
            attendance: s.attendance.map((a) => (a.personId === newId ? { ...a, personId: keepId } : a)),
            assignments: s.assignments.filter((a) => a.personId !== newId),
          }, actor, "merged a new joiner with their existing record");
        });
        if (meId === newId) setMeId(keepId);
      },
    };
  }, [state, meId, ready, log, authStatus, authEmail, saving, syncError, refresh]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
}
