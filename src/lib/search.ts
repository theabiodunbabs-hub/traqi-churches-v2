/**
 * Round 19: smart search. One box finds anything and does anything: actions, records, people, answers,
 * how-to steps and settings, in the church's own words, with typos and Nigerian phrasing. No AI, no network:
 * a word list and some scoring, run on the phone.
 */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { TermKey } from "./types";
import { lev } from "./ask";
import { daysToBirthday } from "./format";
import { canCreateEvents, eventState } from "./domain";

export type Ctx = {
  s: SeedState; a: Access; meId: string;
  /** Pages this person sees in the menu (base paths). Actions follow the menu's rules. */
  pages: Set<string>;
  canAdd: boolean;
  terms: Record<TermKey, string>;
  now?: Date;
  /** How often this person opened each action (kept on their phone). */
  usage?: Record<string, number>;
};

export type Action = {
  key: string; area: string; label: string;
  /** Words and phrases people use for it. */
  words: string[];
  /** Full requests to suggest while typing. */
  say: string[];
  page: string; href: string;
  show?: (c: Ctx) => boolean;
  howto: string[];
  /** Said to someone who searches for it but can't do it. */
  cant?: string;
  /** Opens something in place instead of a page. */
  run?: "add-first-timer";
  /** A small lift when two actions match equally (doing beats viewing a list). */
  lift?: number;
};

// ---------------------------------------------------------------- Words
/** Phrases that are one idea, joined before matching. */
const PHRASES: [RegExp, string][] = [
  [/\b(?:first|frist|fisrt|firts|fist)[\s-]*timers?/g, "firsttimer"], [/new[\s-]*comers?/g, "firsttimer"], [/new\s+(?:person|people|face|faces|friend|friends)/g, "firsttimer"],
  [/follow[\s-]*ups?/g, "followup"], [/check\s+(?:people|them|him|her|members|guests)\s+in/g, "checkin"], [/check[\s-]*in(?:s|g)?/g, "checkin"], [/sign[\s-]*in/g, "checkin"], [/gate[\s-]*pass(?:es)?/g, "gatepass"],
  [/altar[\s-]*calls?/g, "altarcall"], [/gave\s+(?:their|his|her|my)\s+li(?:fe|ves)(?:\s+to\s+christ)?/g, "altarcall"], [/born\s+again/g, "altarcall"],
  [/head[\s-]*count/g, "attendance"], [/how\s+many\s+came/g, "attendance"], [/praise\s+reports?/g, "testimony"],
  [/home\s+screen/g, "install"], [/(?:sender\s+name|email\s+(?:sender|address|settings))/g, "emailsender"], [/who\s+can/g, "permission"], [/service\s+times?/g, "servicetime"],
  [/who\s+(?:never|no|don't|dont|didn't|didnt)\s+come/g, "drifting"], [/stopped\s+coming/g, "drifting"],
];

/** Every word in a group means the same thing; the first is how Traqi files it. */
const SYNONYMS: string[][] = [
  ["firsttimer", "visitor", "visitors", "guest", "guests", "newcomer", "newcomers", "firsttimers", "new"],
  ["followup", "follow", "call", "calls", "reach", "contact", "visit"],
  ["outreach", "outreaches", "evangelism", "evangelise", "evangelize", "crusade", "street", "soulwinning", "soul", "souls"],
  ["altarcall", "salvation", "convert", "converts", "saved"],
  ["drifting", "quiet", "absent", "absentee", "absentees", "missing", "backslid", "backsliding", "drift", "away"],
  ["prayer", "pray", "prayers", "intercession", "intercede"],
  ["welfare", "help", "support", "assistance", "benevolence", "need"],
  ["counselling", "counseling", "counsel", "counsellor", "counselor", "advice", "talk"],
  ["testimony", "testimonies", "testify", "testified"],
  ["celebration", "celebrations", "celebrate", "birthday", "birthdays", "anniversary", "anniversaries", "wedding", "card", "cards"],
  ["photo", "picture", "pic", "pics", "image", "photos", "pictures"],
  ["attendance", "attend", "turnout", "count", "headcount", "rollcall", "register"],
  ["checkin", "scan", "door", "ticket", "tickets", "usher", "ushers"],
  ["children", "child", "kids", "kid", "pickup", "nursery", "teens"],
  ["offering", "offerings", "tithe", "tithes", "collection", "giving", "give", "money", "seed", "finance", "income"],
  ["event", "events", "programme", "programmes", "program", "programs", "conference", "retreat", "crusades", "concert"],
  ["registration", "registrations", "registered", "attendees", "signups"],
  ["challenge", "challenges", "ladder", "leaderboard", "competition", "invite_challenge"],
  ["department", "departments", "unit", "units", "group", "groups", "ministry", "team", "teams", "choir", "ushering", "media", "protocol", "sanctuary"],
  ["class", "classes", "course", "courses", "school", "foundation", "training", "discipleship", "enrol", "enroll"],
  ["budget", "budgets", "fund", "funds", "imprest", "requisition", "expense", "expenses", "retire", "refund"],
  ["equipment", "item", "items", "stock", "inventory", "borrow", "loan", "chairs", "instrument", "instruments"],
  ["gatepass", "exit"],
  ["message", "messages", "announce", "announcement", "announcements", "broadcast", "sms", "text", "email", "whatsapp", "send", "notify", "inform", "blast"],
  ["inbox", "replies", "chat", "chats", "reply"],
  ["template", "templates"],
  ["logo", "colour", "color", "colours", "colors", "brand", "branding", "address", "servicetime", "profile", "name"],
  ["role", "roles", "access", "permission", "permissions", "admin", "rights"],
  ["emailsender"],
  ["branch", "branches", "region", "regions", "parish", "parishes", "zone", "zones"],
  ["activity", "history", "log", "changed", "audit"],
  ["invite", "invitation", "invitations", "join", "onboard", "bring"],
  ["install", "app", "download"],
  ["member", "members", "membership", "people", "person", "everyone", "everybody", "congregation"],
  ["worker", "workers", "volunteer", "volunteers", "serving"],
  ["add", "create", "new", "record", "start", "make", "register", "open", "raise", "log", "enter", "capture", "put"],
  ["mine", "my", "me", "i"],
];
const CANON = new Map<string, string>();
for (const g of SYNONYMS) for (const w of g) if (!CANON.has(w)) CANON.set(w, g[0]);

/** Words that carry no meaning for matching (Nigerian English and Pidgin included). */
const FILLER = new Set(["how", "do", "does", "can", "could", "i", "we", "you", "the", "a", "an", "to", "of", "for", "in", "on", "at", "and", "is", "are", "it", "this", "that",
  "please", "pls", "plz", "abeg", "wan", "go", "dey", "am", "una", "na", "make", "where", "what", "wetin", "want", "would", "like", "need", "should", "some", "someone", "somebody",
  "with", "from", "about", "there", "here", "now", "today", "which", "who", "me", "my", "our", "your",
  // Verbs that don't change which action it is ("change the logo" = the logo)
  "change", "edit", "update", "set", "modify", "fix", "see", "view", "show", "find", "check", "get"]);
const HOWTO = /^(?:how\s+(?:do|can|to|i\s+go|i\s+fit|una\s+dey|go\s+i|does|should)|where\s+(?:do|can|is|are))\b/;
/** Reads as a question with a number or a list for an answer ("how many came", "who missed"). */
export const QUESTION = /^(?:how\s+(?:many|much)|who|what|when|which|did|is|are|was|were)\b/;

export const clean = (q: string) => q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** A search as Traqi reads it: its meaning words (filed by synonym) and whether it asks how. */
export function read(q: string) {
  let t = clean(q);
  const howto = HOWTO.test(t), question = QUESTION.test(t);
  for (const [re, w] of PHRASES) t = t.replace(re, w);
  const raw = t.split(" ").filter(Boolean);
  // Keep "my" ("my follow-ups") and "add"/"new" as meaning, drop the rest of the filler
  const words = raw.filter((w) => !FILLER.has(w) || w === "my" || w === "me");
  // A slip in a known word ("intercesion", "anouncement") is read as that word
  return { howto, question, raw, words, canon: words.map((w) => CANON.get(w) ?? fixWord(w) ?? w) };
}
const tokens = (text: string) => read(text).canon;
const KNOWN = [...CANON.keys()].filter((w) => w.length >= 5);
const fixCache = new Map<string, string | undefined>();
function fixWord(w: string) {
  if (w.length < 5 || /\d/.test(w)) return undefined;
  // Still being typed ("couns" on its way to "counselling"): not a slip
  if (KNOWN.some((k) => k.startsWith(w))) return undefined;
  if (fixCache.has(w)) return fixCache.get(w);
  let best: string | undefined, d = 9;
  for (const k of KNOWN) { if (Math.abs(k.length - w.length) > 2) continue; const x = lev(w, k); if (x < d && x <= (w.length >= 8 ? 2 : 1)) { d = x; best = k; } }
  const out = best ? CANON.get(best) : undefined;
  fixCache.set(w, out);
  return out;
}

// ---------------------------------------------------------------- Actions
export function actionsFor(c: Ctx): Action[] {
  const t = c.terms, a = c.a, s = c.s;
  const staff = !a.isMemberOnly;
  return [
    { key: "add-first-timer", area: "People", label: `Add a ${t.firstTimer.toLowerCase()}`, run: "add-first-timer", page: "*", href: "/first-timers", show: (x) => x.canAdd, lift: 0.05,
      words: [t.firstTimer, t.firstTimers, "add firsttimer", "new visitor", "guest", "newcomer", "new person", "new face", "visitor came"],
      say: [`add ${t.firstTimer.toLowerCase()}`, `add a ${t.firstTimer.toLowerCase()}`, "add a visitor", "add a newcomer"],
      howto: [`Tap + (Add ${t.firstTimer.toLowerCase()}) at the bottom of the screen.`, "Type their name and phone number.", `Save: they go to ${t.followUp.toLowerCase()} straight away.`],
      cant: `Ask your ${t.followUp.toLowerCase()} head or the church admin to add them.` },
    { key: "first-timers", area: t.followUp, label: t.firstTimers, page: "/first-timers", href: "/first-timers",
      words: [t.firstTimers, "firsttimer list", "visitors list", "assign followup", "assign", "give to", "hand over", "new people"],
      say: [`${t.firstTimers.toLowerCase()} this month`, "assign follow-up"],
      howto: [`Open ${t.firstTimers}.`, "Tap a person.", "Tap Assign and choose who will follow them up."] },
    { key: "my-followups", area: t.followUp, label: `My ${t.followUp.toLowerCase()}s`, page: "/first-timers", href: "/first-timers?mine=1",
      show: (x) => x.s.cases.some((k) => k.assigneeId === x.meId || k.helperIds?.includes(x.meId)) || x.s.outreachContacts.some((k) => k.assigneeId === x.meId),
      words: ["my followup", "my people", "who should i call", "my calls", "people to call", "assigned to me"],
      say: [`my ${t.followUp.toLowerCase()}s`, "who should I call"],
      howto: [`Open ${t.firstTimers}.`, "Your people are at the top, oldest first.", "Tap Call or WhatsApp, then say how it went."] },
    { key: "new-outreach", area: t.followUp, label: "Start an outreach", page: "/outreach", href: "/outreach?new=1", show: () => staff,
      words: ["outreach", "new outreach", "start outreach", "evangelism", "street outreach", "going out", "crusade", "soul winning"],
      say: ["start an outreach", "new outreach"],
      howto: ["Open Outreach and tap New outreach.", "Pick the event (if any), the date and the areas.", "Share the link or QR with the team."],
      cant: "Ask your follow-up head or a pastor to start one." },
    { key: "outreach-link", area: t.followUp, label: "Outreach link and QR", page: "/outreach", href: "/outreach", show: () => staff && s.outreaches.length > 0,
      words: ["outreach link", "team link", "outreach qr", "outreach code", "qr code", "share outreach"],
      say: ["outreach link"],
      howto: ["Open Outreach.", "Tap Link on the outreach.", "Copy it, send it to the team on WhatsApp, or show the QR."] },
    { key: "altar", area: t.followUp, label: "Altar calls", page: "/altar", href: "/altar",
      words: ["altarcall", "altar", "gave their life", "salvation", "new convert", "born again", "new believers"],
      say: ["altar calls", "new believers"],
      howto: ["Open Altar calls.", "Tap Take altar call during the service.", "Each person gets someone to disciple them."] },
    { key: "drifting", area: t.followUp, label: "Drifting away", page: "/drift", href: "/drift",
      words: ["drifting", "quiet members", "absent", "missing", "stopped coming", "who never come", "absentees", "backsliding"],
      say: ["who has gone quiet", "drifting away"],
      howto: ["Open Drifting away.", "People who missed several Sundays are listed, most at risk first.", "Tap one to call, WhatsApp or assign them."] },
    { key: "prayer", area: "Care", label: "Ask for prayer", page: "/prayer", href: "/prayer?new=1",
      words: ["prayer request", "pray for me", "pray", "prayer", "i wan pray", "intercession"],
      say: ["prayer request", "pray for someone"],
      howto: ["Open Prayer and tap Prayer request.", "Write what to pray for. You can hide your name.", "The prayer team prays and taps Prayed."] },
    { key: "welfare", area: "Care", label: `Ask for ${t.welfare.toLowerCase()}`, page: "/welfare", href: "/welfare?new=1",
      words: [t.welfare, "welfare", "help", "support", "need help", "assistance", "financial help", "food", "rent", "hospital bill"],
      say: [`ask for ${t.welfare.toLowerCase()}`, "I need help"],
      howto: [`Open ${t.welfare} and tap Ask for support.`, "Say what you need. Tick private if only the pastor should see it.", "The welfare team replies here."] },
    { key: "counselling", area: "Care", label: "Book counselling", page: "/counselling", href: "/counselling?new=1",
      words: ["counselling", "counsel", "talk to pastor", "see pastor", "appointment", "marriage counselling"],
      say: ["book counselling", "talk to a pastor"],
      howto: ["Open Counselling and tap Book a counselling session.", "Say what it's about and when suits you.", "You'll get a time once it's booked."] },
    { key: "testimony", area: "Care", label: "Share a testimony", page: "/testimonies", href: "/testimonies?new=1",
      words: ["testimony", "testify", "praise report", "share testimony", "god did it"],
      say: ["share a testimony"],
      howto: ["Open Testimonies and tap Share a testimony.", "Write what God did, and add a photo if you like.", "The pastor may pick it for a Sunday."] },
    { key: "celebrations", area: "Care", label: "Celebrations", page: "/celebrations", href: "/celebrations",
      words: ["celebrations", "birthday", "birthdays", "anniversary", "wedding anniversary", "birthday card", "celebrate", "card"],
      say: ["birthdays this week", "birthday cards"],
      howto: ["Open Celebrations.", "Today and This week show who is celebrating.", "Cards go out by themselves at 09:00 unless you hold them."] },
    { key: "celebration-photo", area: "Care", label: "Ask for a celebration photo", page: "/celebrations", href: "/celebrations?tab=week", show: () => staff,
      words: ["birthday photo", "celebration photo", "picture for card", "ask for photo", "upload photo", "card photo"],
      say: ["ask for a birthday photo"],
      howto: ["Open Celebrations, This week.", "Tap Ask next to the person: they get a link to upload a photo.", "Or tap Upload to add one yourself."] },
    { key: "record-attendance", area: "Services", label: "Record attendance", page: "/attendance", href: "/attendance",
      show: (x) => x.a.can("attendance.record") || x.a.can("headcount.record") || x.a.isPastoral,
      words: ["attendance", "record attendance", "headcount", "count", "how many came", "roll call", "take attendance", "turnout"],
      say: ["record attendance", "how many came last Sunday"],
      howto: ["Open Attendance.", "Tap Record and enter the headcount, or use Roll call.", "Save: the trend updates straight away."] },
    { key: "checkin", area: "Services", label: "Check people in", page: "/attendance", href: "/attendance?tab=checkin", show: (x) => x.a.can("checkin.code") && !x.a.isPastoral,
      words: ["checkin", "check in", "scan", "sign in", "door", "usher", "scan ticket", "scan qr"],
      say: ["check people in", "scan tickets"],
      howto: ["Open Attendance, Check people in.", "Scan their code, or search by name or phone.", "For an event, open the event and use its check-in desk."] },
    { key: "children", area: "Services", label: "Children's check-in", page: "/children", href: "/children",
      words: ["children", "kids", "children church", "pickup code", "pick up", "nursery", "children checkin"],
      say: ["children's check-in"],
      howto: ["Open Children's check-in.", "Find the child and check them in: the parent gets a pickup code.", "At pickup, enter the code to check them out."] },
    { key: "offering", area: "Services", label: "Record offering", page: "/finance", href: "/finance",
      words: ["offering", "tithe", "collection", "giving", "money", "count money", "seed", "record offering"],
      say: ["record offering", "giving this month"],
      howto: ["Open Offerings.", "Pick the service and enter the counted amounts.", "A second counter confirms them."] },
    { key: "new-event", area: "Ministry", label: "Create an event", page: "/events", href: "/events?new=1", show: (x) => canCreateEvents(x.a),
      words: ["create event", "new event", "event", "programme", "conference", "retreat", "crusade", "concert", "plan event"],
      say: ["create an event", "new event"],
      howto: ["Open Events and tap Create an event.", "Add the title, dates, venue and registration questions.", "Publish it, then share its link or QR."],
      cant: "Ask a pastor or the events lead to create it." },
    { key: "events", area: "Ministry", label: "Events and registrations", page: "/events", href: "/events",
      words: ["events", "registrations", "who registered", "tickets", "attendees", "upcoming events", "registered"],
      say: ["upcoming events", "who registered"],
      howto: ["Open Events.", "Tap the event.", "Registrations lists everyone, with their tickets and who came."] },
    { key: "challenge", area: "Ministry", label: "Invite challenge", page: "/challenges", href: "/challenges",
      words: ["challenge", "ladder", "leaderboard", "invite challenge", "competition", "who invited most"],
      say: ["invite challenge"],
      howto: ["Open Challenge.", "See the ladder board and your own invites.", "Share your invite link to climb it."] },
    { key: "departments", area: "Ministry", label: t.departments, page: "/departments", href: "/departments",
      words: [t.departments, t.department, "department", "unit", "group", "choir", "ushering", "media", "team", "add to department", "workers"],
      say: [t.departments.toLowerCase(), `add someone to my ${t.department.toLowerCase()}`],
      howto: [`Open ${t.departments}.`, `Tap your ${t.department.toLowerCase()}.`, "Tap Add to bring someone in, or Message to reach them all."] },
    { key: "classes", area: "Ministry", label: "Classes", page: "/classes", href: "/classes",
      words: ["class", "classes", "foundation class", "school", "course", "training", "discipleship", "enrol", "believers class"],
      say: ["classes", "enrol someone in a class"],
      howto: ["Open Classes.", "Tap the class.", "Enrol people, take attendance and issue certificates there."] },
    { key: "budget", area: "Resources", label: "Request funds", page: "/budgets", href: "/budgets?new=1",
      words: ["budget", "request money", "fund request", "request funds", "imprest", "requisition", "expense", "refund", "retire"],
      say: ["request funds", "make a budget"],
      howto: ["Open Budgets and tap New.", "Say what it's for, the items and the amounts.", "It goes for approval; you'll see each step."] },
    { key: "equipment", area: "Resources", label: "Equipment", page: "/equipment", href: "/equipment",
      words: ["equipment", "borrow", "stock", "inventory", "chairs", "instrument", "item", "add equipment", "loan"],
      say: ["equipment", "borrow equipment"],
      howto: ["Open Equipment.", "Find the item, or tap Add a new item.", "Borrow, report a fault or take stock from there."] },
    { key: "gatepass", area: "Resources", label: "Gate pass", page: "/gate", href: "/gate",
      words: ["gatepass", "gate pass", "exit pass", "take item out", "security"],
      say: ["gate pass"],
      howto: ["Open Gate passes.", "Check the pass of anything leaving the church.", "Tap Let out once it matches."] },
    { key: "announce", area: "Messages", label: "Send a message", page: "/messages", href: "/messages?tab=announce",
      show: (x) => x.a.isPastoral || x.a.isLead || x.a.isAdmin || x.a.can("messages.bulk") || x.a.leads.size > 0,
      words: ["send message", "announcement", "announce", "broadcast", "email everyone", "sms", "send email", "message workers", "send am to everybody", "notify", "inform"],
      say: ["send a message", "message everyone", "message workers"],
      howto: ["Open Messages and tap New.", "Choose who it goes to and write it (email, app, WhatsApp).", "Send now or schedule it."] },
    { key: "inbox", area: "Messages", label: "Inbox", page: "/messages", href: "/messages?tab=inbox",
      words: ["inbox", "replies", "chats", "my messages", "messages"],
      say: ["inbox"],
      howto: ["Open Messages, Inbox.", "Replies to you and the church show here.", "Tap one to answer."] },
    { key: "templates", area: "Settings", label: "Message templates", page: "/settings/templates", href: "/settings/templates",
      words: ["template", "templates", "ready message", "whatsapp templates", "saved messages"],
      say: ["message templates"], howto: ["Open Settings, Message templates.", "Edit a template or add your own.", "They show when you WhatsApp someone."] },
    { key: "church-profile", area: "Settings", label: "Church profile", page: "/settings/church", href: "/settings/church",
      words: ["logo", "church logo", "colour", "church colour", "church name", "address", "service time", "servicetime", "profile", "branding"],
      say: ["change the church logo", "church colours"],
      howto: ["Open Settings, Church profile.", "Change the logo, colours, name, address or service times.", "Save: every page updates."],
      cant: "Ask the lead pastor or the church admin." },
    { key: "roles", area: "Settings", label: "Roles and access", page: "/settings/roles", href: "/settings/roles",
      words: ["role", "roles", "access", "permission", "make admin", "who can", "give access", "remove access"],
      say: ["roles and access"], howto: ["Open Settings, Roles.", "Pick a role, or create one.", "Add or remove people; new roles may wait for approval."],
      cant: "Ask a pastor or the church admin." },
    { key: "email-sender", area: "Settings", label: "Email sender", page: "/settings/email", href: "/settings/email",
      words: ["email address", "emailsender", "sender name", "church email", "email settings"],
      say: ["email sender"], howto: ["Open Settings, Email.", "Set the church's email address and your sending name.", "Choose what Traqi emails."] },
    { key: "branches", area: "Settings", label: "Branches", page: "/settings/branches", href: "/settings/branches",
      words: ["branch", "branches", "region", "parish", "zone", "add branch"],
      say: ["branches"], howto: ["Open Settings, Branches.", "Add branches and regions.", "Choose who leads each."] },
    { key: "activity", area: "Settings", label: "Activity log", page: "/activity", href: "/activity",
      words: ["activity", "who changed", "history", "log", "audit"],
      say: ["activity log"], howto: ["Open Settings, Activity log.", "Every change shows with who made it and when.", "Search or filter by person."] },
    { key: "invite", area: "Settings", label: "Invite the church", page: "/invitations", href: "/invitations",
      words: ["invite", "invitation", "join link", "add members", "bring people in", "onboard", "join traqi"],
      say: ["invite the church"], howto: ["Open Invitations.", "Create an invite link, or share the church's join link.", "New people ask to join; you confirm them."] },
  ];
}

// ---------------------------------------------------------------- Matching
const typoOk = (q: string, w: string) => q.length >= 5 && w.length >= 4 && lev(q, w) <= (q.length >= 8 ? 2 : 1);
/** How well one search word matches a set of words: 1 exact, 0.85 start of a word, 0.7 a slip. */
function wordScore(q: string, set: string[], last: boolean) {
  let best = 0;
  for (const w of set) {
    if (w === q) return 1;
    if ((last || q.length >= 3) && q.length >= 2 && w.startsWith(q)) best = Math.max(best, 0.85);
    else if (typoOk(q, w)) best = Math.max(best, 0.7);
  }
  return best;
}
/** Every search word matched beats some matched; the name counts most. */
function score(q: string[], name: string[], more: string[]) {
  if (!q.length) return 0;
  let sum = 0, hit = 0;
  q.forEach((w, i) => {
    const last = i === q.length - 1;
    const n = wordScore(w, name, last), m = wordScore(w, more, last) * 0.75;
    const v = Math.max(n * 1.25, m);
    if (v > 0) { hit++; sum += v; }
  });
  const cover = hit / q.length;
  if (cover < (q.length === 1 ? 1 : 0.5)) return 0;
  return (sum / q.length) * (cover === 1 ? 1.4 : cover);
}

const lagos = (d: Date) => {
  const f = new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "numeric", hourCycle: "h23", timeZone: "Africa/Lagos" }).formatToParts(d);
  return { day: f.find((p) => p.type === "weekday")?.value ?? "", hour: Number(f.find((p) => p.type === "hour")?.value ?? 0) };
};

/** What fits right now: Sunday services, an event week, birthdays, overdue follow-ups. */
export function moment(c: Ctx): Record<string, number> {
  const now = c.now ?? new Date();
  const { day, hour } = lagos(now);
  const out: Record<string, number> = {};
  if ((day === "Sun" && hour >= 6 && hour < 13) || ((day === "Wed" || day === "Thu") && hour >= 16 && hour < 21)) {
    for (const k of ["checkin", "record-attendance", "children", "offering"]) out[k] = 0.6;
  }
  const soon = c.s.events.filter((e) => e.status === "published" && Date.parse(e.start) - now.getTime() < 7 * 864e5 && Date.parse(e.end) + 864e5 > now.getTime());
  if (soon.length) { out.events = 0.5; out["outreach-link"] = 0.3; }
  if (c.a.visiblePeople().some((p) => { const d = daysToBirthday(p.birthday); return d !== null && d <= 6; })) out.celebrations = 0.3;
  if (c.s.cases.some((k) => (k.assigneeId === c.meId) && k.stage === "new")) out["my-followups"] = 0.5;
  return out;
}
const soonEvents = (c: Ctx) => {
  const now = (c.now ?? new Date()).getTime();
  return new Set(c.s.events.filter((e) => Date.parse(e.start) - now < 7 * 864e5 && Date.parse(e.end) + 864e5 > now).map((e) => e.id));
};

export const visible = (c: Ctx, x: Action) => (x.page === "*" || c.pages.has(x.page)) && (x.show?.(c) ?? true);

export type Rec = { key: string; kind: "event" | "outreach" | "department" | "class" | "equipment"; label: string; sub: string; href: string; next?: { label: string; href: string }[] };

/** The church's own things this person may open. */
export function recordsFor(c: Ctx): Rec[] {
  const { s, a } = c, out: Rec[] = [];
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });
  if (c.pages.has("/events")) for (const e of s.events) {
    if (e.status !== "published" && !canCreateEvents(a)) continue;
    const st = eventState(e);
    out.push({ key: `e:${e.id}`, kind: "event", label: e.title, sub: `Event · ${day(e.start)}${e.venue ? ` · ${e.venue}` : ""}${st === "past" ? " · past" : ""}`, href: `/events/${e.id}`,
      next: [{ label: "Registrations", href: `/events/${e.id}?tab=people` }, ...(s.outreaches.some((o) => o.eventId === e.id) && c.pages.has("/outreach") ? [{ label: "Outreach", href: "/outreach" }] : [])] });
  }
  if (c.pages.has("/outreach") && !a.isMemberOnly) for (const o of s.outreaches) {
    out.push({ key: `o:${o.id}`, kind: "outreach", label: o.name, sub: `Outreach · ${day(o.date)}${o.areas?.length ? ` · ${o.areas.slice(0, 3).join(", ")}` : o.area ? ` · ${o.area}` : ""}`, href: `/outreach?link=${o.id}`,
      next: [{ label: "Link and QR", href: `/outreach?link=${o.id}` }] });
  }
  if (c.pages.has("/departments")) for (const g of s.groups) {
    if (g.tags?.includes("family")) continue;
    const lead = s.people.find((p) => g.leaderIds.includes(p.id));
    out.push({ key: `g:${g.id}`, kind: "department", label: g.name, sub: `${g.kind === "unit" ? "Unit" : c.terms.department}${lead ? ` · ${lead.firstName} ${lead.lastName}` : ""}`, href: `/departments/${g.id}`,
      next: (a.isPastoral || a.isLead || a.isAdmin || a.can("messages.bulk") || a.leads.has(g.id)) && c.pages.has("/messages") ? [{ label: "Message them", href: `/messages?group=${g.id}` }] : undefined });
  }
  if (c.pages.has("/classes")) for (const p of s.programmes) out.push({ key: `c:${p.id}`, kind: "class", label: p.name, sub: "Class", href: `/classes/${p.id}` });
  if (c.pages.has("/equipment")) for (const q of s.equipment.slice(0, 400)) out.push({ key: `q:${q.id}`, kind: "equipment", label: q.name, sub: `Equipment${q.location ? ` · ${q.location}` : ""}`, href: `/equipment?id=${q.id}` });
  return out;
}

export type Found = { action: Action; score: number };
export type Results = {
  howto: boolean;
  question: boolean;
  actions: Found[];
  records: (Rec & { score: number })[];
  /** Asked how, for something this person can't do: who can. */
  cant?: { label: string; text: string };
};

/** Everything a search finds, best first. People and answers come from ask.ts as before. */
export function search(q: string, c: Ctx): Results {
  const r = read(q);
  const typedStart = clean(q);
  const all = actionsFor(c);
  const boost = moment(c);
  const habit = (k: string) => Math.min(0.3, (c.usage?.[k] ?? 0) * 0.05);
  const scored = all.map((x) => ({ action: x, score: score(r.canon, tokens(x.label), x.words.flatMap(tokens)) }))
    .filter((f) => f.score > 0);
  const can = scored.filter((f) => visible(c, f.action)).map((f) => ({ ...f, score: f.score + (f.action.lift ?? 0) + (boost[f.action.key] ?? 0) * 0.15 + habit(f.action.key)
      + (typedStart && f.action.say.some((y) => clean(y).startsWith(typedStart)) ? 0.4 : 0) }))
    .sort((x, y) => y.score - x.score || x.action.label.length - y.action.label.length);
  const blocked = scored.filter((f) => !visible(c, f.action) && f.action.cant).sort((x, y) => y.score - x.score)[0];
  const soon = soonEvents(c);
  const records = r.canon.length ? recordsFor(c).map((x) => {
    const sc = score(r.raw.filter((w) => !FILLER.has(w)), clean(x.label).split(" "), clean(x.sub).split(" "));
    return { ...x, score: sc ? sc + (x.kind === "event" && soon.has(x.key.slice(2)) ? 0.3 : 0) : 0 };
  }).filter((x) => x.score > 0).sort((x, y) => y.score - x.score).slice(0, 6) : [];
  return {
    howto: r.howto, question: r.question,
    actions: can.slice(0, 6),
    records,
    cant: blocked && (!can[0] || blocked.score > can[0].score + 0.2) ? { label: blocked.action.label, text: blocked.action.cant! } : undefined,
  };
}

// ---------------------------------------------------------------- Suggestions
export type Suggestion = { text: string; kind: "action" | "record" | "question" | "recent"; href?: string; run?: Action["run"]; key?: string };

/** Full requests that start the way the person is typing. */
export function suggest(q: string, c: Ctx, questions: string[], recent: string[] = []): { ghost: string; list: Suggestion[]; fixed?: string } {
  const typed = clean(q);
  if (typed.length < 2) return { ghost: "", list: [] };
  const acts = actionsFor(c).filter((x) => visible(c, x));
  const pool: Suggestion[] = [
    ...recent.map((t) => ({ text: t, kind: "recent" as const })),
    ...acts.flatMap((x) => x.say.map((t) => ({ text: t, kind: "action" as const, href: x.href, run: x.run, key: x.key }))),
    ...questions.map((t) => ({ text: t, kind: "question" as const })),
  ];
  // "message …" offers the church's groups; "registrations for …" its events
  const msg = acts.find((x) => x.key === "announce");
  if (msg) {
    pool.push({ text: "message everyone", kind: "action", href: "/messages?all=1", key: "announce" });
    for (const g of c.s.groups.filter((g) => !g.tags?.includes("family") && (c.a.isPastoral || c.a.isLead || c.a.isAdmin || c.a.can("messages.bulk") || c.a.leads.has(g.id))).slice(0, 40))
      pool.push({ text: `message ${g.name.toLowerCase()}`, kind: "action", href: `/messages?group=${g.id}`, key: "announce" });
  }
  if (c.pages.has("/events")) for (const e of c.s.events.filter((e) => ["upcoming", "live"].includes(eventState(e))).slice(0, 10)) {
    pool.push({ text: `registrations for ${e.title}`, kind: "record", href: `/events/${e.id}?tab=people` });
    pool.push({ text: e.title, kind: "record", href: `/events/${e.id}` });
  }
  const seen = new Set<string>();
  const uniq = (xs: Suggestion[]) => xs.filter((x) => { const k = clean(x.text); if (seen.has(k) || k === typed) return false; seen.add(k); return true; });
  const starts = pool.filter((x) => clean(x.text).startsWith(typed));
  const qw = typed.split(" ");
  const words = pool.filter((x) => { const w = clean(x.text).split(" "); return qw.every((p) => w.some((y) => y.startsWith(p))); });
  let list = uniq([...starts, ...words]).slice(0, 5);
  // A slip in the last word: suggest the word it most likely is
  let fixed: string | undefined;
  if (!list.length) {
    const vocab = [...new Set(pool.flatMap((x) => clean(x.text).split(" ")))];
    const lastW = qw.at(-1) ?? "";
    const near = vocab.filter((v) => typoOk(lastW, v) || (lastW.length >= 4 && v.length > lastW.length && typoOk(lastW, v.slice(0, lastW.length)))).sort((x, y) => lev(lastW, x) - lev(lastW, y))[0];
    if (near) {
      fixed = [...qw.slice(0, -1), near].join(" ");
      const fw = fixed.split(" ");
      list = uniq(pool.filter((x) => { const w = clean(x.text).split(" "); return fw.every((p) => w.some((y) => y.startsWith(p))); })).slice(0, 5);
    }
  }
  const first = starts.find((x) => clean(x.text) !== typed);
  const ghost = first && first.text.toLowerCase().startsWith(q.toLowerCase()) ? first.text.slice(q.length) : "";
  return { ghost, list, fixed };
}

/** Before typing: what this person most likely came for. */
export function startPoints(c: Ctx) {
  const acts = actionsFor(c).filter((x) => visible(c, x));
  const boost = moment(c);
  const now = acts.filter((x) => boost[x.key]).sort((x, y) => (boost[y.key] ?? 0) - (boost[x.key] ?? 0)).slice(0, 3);
  const usual = acts.filter((x) => (c.usage?.[x.key] ?? 0) > 0 && !now.includes(x)).sort((x, y) => (c.usage![y.key] ?? 0) - (c.usage![x.key] ?? 0)).slice(0, 4);
  const tryKeys = c.a.isMemberOnly ? ["prayer", "testimony", "counselling"] : c.a.isPastoral || c.a.isLead ? ["announce", "drifting", "new-event"] : ["add-first-timer", "my-followups", "budget"];
  const tries = tryKeys.map((k) => acts.find((x) => x.key === k)).filter((x): x is Action => !!x).map((x) => (x.key === "budget" ? "how do I request funds" : x.say[0]));
  return { now, usual, tries };
}

// ---------------------------------------------------------------- This person's habits (on their phone only)
const usageKey = (me: string) => `traqi-search-use:${me}`, recentKey = (me: string) => `traqi-search-recent:${me}`;
export function loadHabits(me: string): { usage: Record<string, number>; recent: string[] } {
  try { return { usage: JSON.parse(localStorage.getItem(usageKey(me)) ?? "{}"), recent: JSON.parse(localStorage.getItem(recentKey(me)) ?? "[]") }; }
  catch { return { usage: {}, recent: [] }; }
}
export function noteUse(me: string, actionKey?: string, searched?: string) {
  try {
    const h = loadHabits(me);
    if (actionKey) { h.usage[actionKey] = (h.usage[actionKey] ?? 0) + 1; localStorage.setItem(usageKey(me), JSON.stringify(h.usage)); }
    // Searches that look like a name or phone number aren't kept
    if (searched && searched.trim().length >= 3 && !/\d{4}/.test(searched)) {
      const t = searched.trim().toLowerCase();
      localStorage.setItem(recentKey(me), JSON.stringify([t, ...h.recent.filter((x) => x !== t)].slice(0, 5)));
    }
  } catch { /* storage unavailable */ }
}
