import type { ChatLink } from "./chat-links";
export type { ChatLink } from "./chat-links";

/** How someone's picture is framed on their invite: a circle, or a square with soft corners. */
export type InviteFrame = "circle" | "square";
/** A stage key from the church's own journey, e.g. "first_timer", "member", "certified". */
export type Stage = string;

export type Person = {
  id: string;
  firstName: string;
  lastName: string;
  gender: "M" | "F";
  phone: string;
  whatsapp?: string;
  email?: string;
  birthday?: string; // YYYY-MM-DD
  location?: string;
  occupation?: string;
  stage: Stage;
  householdId?: string;
  /** Round 13: their place in the household. */
  householdRole?: HouseholdRole;
  isChild?: boolean;
  firstVisit: string; // YYYY-MM-DD
  lastSeen?: string; // YYYY-MM-DD
  missedInARow: number;
  /** True when we actually record this person's attendance (workers, and anyone who checks in). */
  tracked?: boolean;
  heardFrom?: string;
  consent?: { at: string; via: "welcome-form" | "update-link" | "staff" | "import" };
  photo?: string;
  inactive?: { reason: "moved" | "other church" | "deceased" | "other"; note?: string; at: string };
  isLeader?: boolean; // marked a leader by the pastorate (welfare routing)
  anniversary?: string; // wedding anniversary YYYY-MM-DD
  feedback?: Feedback[];
  /** Their own choices: announcements off, nudge email time. */
  prefs?: { noAnnouncements?: boolean; noNudgeEmail?: boolean; noReportEmails?: boolean; noEmails?: boolean;
    /** How their picture is framed when they share an invite with it (whether it's shown is chosen per event: invite_faces). */
    inviteFrame?: InviteFrame;
    /** Key people (pastors, admin, Membership and Follow-up heads): show their own number to members, workers and leaders. Off unless switched on. */
    showNumber?: boolean;
    /** Found by their skills in search. On unless switched off. */
    inSkillSearch?: boolean;
    /** Round 16: the name their emails go out under, e.g. "Pastor Tunde Bello" (the address stays the church's). */
    emailName?: string };
  /** What they're good at, for the skills search (round 14). */
  skills?: string[];
  /** Answers to the church's extra fields, by field id. */
  custom?: Record<string, string>;
  /** People who joined through Traqi search are "not yet confirmed" until the admin confirms them. */
  joinedVia?: "search" | "invite" | "welcome" | "staff" | "import";
  /** Set when someone stops being a department head, so the admin can keep or change their Leader stage. */
  formerHead?: { groupId: string; at: string };
  /** The church didn't confirm this person yet: they keep member access and see "Your membership status needs one more step". */
  notConfirmed?: { at: string; byId?: string };
  /** Removed from their last department or unit: still a worker; the admin decides. */
  leftAll?: { groupId: string; at: string };
  /** Removed (e.g. a test or double entry): hidden everywhere, kept 30 days so it can be undone. */
  removed?: { reason: string; note?: string; byId?: string; at: string };
  confirmedAt?: string;
  /** An existing record with the same phone, for the admin to merge. Never shown to the person. */
  possibleMatchId?: string;
  /** Follow-up members can mark themselves away so nobody new is assigned to them. */
  unavailable?: boolean;
  /** A worker serving before finishing the class, or a new worker being observed. */
  probation?: { until: string; startedAt: string; groupId?: string; reason?: "new_worker" | "no_class"; notes?: { byId: string; text: string; at: string }[] };
  /** Finished the class for this stage; a leader still needs to confirm. */
  awaitingStage?: string;
  /** Branch this person belongs to, for churches with branches. */
  branchId?: string;
  /** Their invite name, for links like traqi.church/heirs/rise-2026/tunde. Given by the database with their first login; never changes. */
  inviteCode?: string;
  /** Round 13: a family member who isn't part of the church (e.g. a spouse), kept so Family Life can see the whole family. */
  outsider?: boolean;
  /** Round 13: a child's school class or year, e.g. "Primary 4". */
  school?: string;
  /** Round 13: dedication, salvation and baptism dates (YYYY-MM-DD). */
  milestones?: { dedication?: string; salvation?: string; baptism?: string };
};
export type HouseholdRole = "head" | "spouse" | "child" | "dependant" | "other";

export type Church = {
  id?: string;
  /** Given by the Traqi owner after checking the church is real. */
  verified?: boolean;
  name: string; slug: string; currency: string; country: string; timeZone: string;
  attendanceGoal?: number; trialEndsAt: string; template: "pentecostal" | "blank";
  profile?: ChurchProfile;
};

export type Placement = { id: string; personId: string; groupId: string; note?: string; status: "open" | "accepted" | "declined"; at: string; reply?: string; decidedById?: string; decidedAt?: string };

export type PendingContact = { personId: string; method: "call" | "whatsapp"; at: string };

export type Household = { id: string; name: string; address?: string };

/** A department's regular meeting or one-off programme, shown on its members' Home. */
export type DeptMeeting = { id: string; title: string; kind: "regular" | "programme"; weekday?: number; every?: "week" | "fortnight" | "month"; date?: string; time: string; venue?: string; link?: string;
  /** Physical or virtual (or both). Older meetings: worked out from the venue and link. */
  mode?: Mode; notes?: string;
  /** When it was set up or last changed, so members are told again. */
  updatedAt?: string; byId?: string };
/** A member's answer to "Will you be there?" for one meeting (one date of a regular meeting). */
export type Rsvp = { id: string; personId: string; kind: "dept" | "committee"; refId: string; meetingId: string; date: string; answer: "yes" | "no"; note?: string; at: string };
export type Group = {
  id: string;
  name: string;
  kind: "department" | "unit";
  parentId?: string;
  supervisorId?: string; // another department supervising this one
  purpose: string;
  leaderIds: string[];
  memberIds: string[];
  overseerId?: string; // pastor
  tags?: GroupTag[];
  /** The department's own WhatsApp group (the first WhatsApp link in `links`, kept for older screens). */
  whatsapp?: string;
  /** Round 14: the department's group links (WhatsApp, Telegram or other), for its members. Edited by the head or the admin. */
  links?: ChatLink[];
  /** Assistants the head appoints, each with a title and what they may do. */
  assistants?: Assistant[];
  /** What this church calls the head, e.g. "Head Usher" or "Choir Coordinator". Always counted as the head. */
  headTitle?: string;
  /** Optional: only people at this stage (or later) can join. */
  requiresStage?: string;
  meetings?: DeptMeeting[];
  /** Optional: only people who finished this class can join. */
  requiresClassId?: string;
  /** Follow-up only: assignment settings. */
  /** Follow-up team settings. The team is chosen by the follow-up head; nobody is assigned automatically. */
  followup?: { auto: boolean; limit: number; sameGender: boolean; team?: string[] };
  branchId?: string;
};

export type AssistantPerm = "people.edit" | "people.manage" | "rollcall" | "message" | "followup.assign" | "followup.reports" | "headcount" | "checkin";
export type Assistant = { personId: string; title: string; perms: AssistantPerm[] };

export type GroupTag = "followup" | "membership" | "training" | "ushering" | "media" | "welfare" | "children" | "family" | "outreach";

export type PermissionKey =
  | "people.view"
  | "people.edit"
  | "people.contacts"
  | "care.view"
  | "followup.assign"
  | "followup.log"
  | "groups.manage"
  | "attendance.record"
  | "checkin.code"
  | "headcount.record"
  | "rollcall.leaders"
  | "finance.count"
  | "finance.review"
  | "finance.approve"
  | "finance.transfers"
  | "finance.view"
  | "classes.manage"
  | "events.manage"
  | "messages.bulk"
  | "roles.manage"
  | "sheets.connect"
  | "activity.view"
  | "billing.manage";

export type RoleKey = "lead" | "pastor" | "admin" | "dept" | "followup" | "care" | "usher" | "media" | "worker" | "member" | "finance" | "financelead" | "custom";

export type Role = {
  id: string;
  key: RoleKey;
  name: string;
  level: number;
  description: string;
  permissions: PermissionKey[];
  isDefault: boolean;
};

export type Scope = { type: "church" } | { type: "groups"; groupIds: string[] } | { type: "self" } | { type: "branch"; branchId: string } | { type: "region"; regionId: string };

export type RoleAssignment = {
  personId: string; roleId: string; scope: Scope;
  /** A temporary role ends on this date. */
  until?: string;
  /** Changes made by an admin wait for the pastor's approval. */
  pending?: { byId: string; at: string; action: "give" | "remove" };
  /** When the role took effect, so the person can be told what they can now do. */
  givenAt?: string;
};

export type FollowStage = "new" | "contacted" | "visited" | "returned" | "in_class" | "member" | "unreachable";

export type Contact = { at: string; byId: string; method: "call" | "whatsapp" | "visit"; outcome: string; reached?: boolean };

export type FollowCase = {
  /** Others the follow-up lead added to help with this person. */
  helperIds?: string[];
  id: string;
  personId: string;
  assigneeId?: string;
  stage: FollowStage;
  createdAt: string; // ISO
  contacts: Contact[];
};

export type CareNote = {
  id: string;
  personId: string;
  level: "care" | "confidential";
  body: string;
  authorId: string;
  at: string;
  sharedWith: string[];
};

export type Activity = { id: string; at: string; actorId: string; text: string };

export type ServiceWeek = { date: string; first: number; second: number; children: number; firstTimers: number };

// ---------- Added for v1 features (11 Nov 2026 design) ----------

export type Mode = "physical" | "virtual" | "hybrid";

/** A regular service in the church's weekly schedule, e.g. "1st service, Sundays 7:30 AM". */
export type ServiceSlot = { id: string; name: string; weekdays: number[]; start: string; end: string; kind: "sunday" | "midweek" | "prayer"; mode: Mode; checkin: boolean; link?: string };

/** One actual gathering on one date. */
export type Meeting = {
  id: string; name: string; kind: "sunday" | "midweek" | "prayer" | "special" | "class" | "event";
  date: string; start: string; end: string; // ISO date-times
  mode: Mode; venue?: string; link?: string;
  checkin: boolean; code?: string; slotId?: string; refId?: string; // class session or event id
  /** Roll calls taken for this service: by department or unit id, or "leaders" for the admin's list. */
  rollcalls?: Record<string, { byId: string; at: string; marks: Record<string, "present" | "late" | "absent" | "excused">; reasons?: Record<string, string> }>;
};

export type Headcount = { meetingId: string; men: number; women: number; children: number; firstTimers: number; online?: number; byId: string; at: string };

export type AttendanceMethod = "qr" | "link" | "usher" | "family" | "rollcall" | "online" | "recording" | "ticket" | "welcome";
export type Attendance = { id: string; meetingId: string; personId: string; method: AttendanceMethod; status?: "present" | "late" | "absent" | "excused"; at: string };

export type Away = { id: string; personId: string; from: string; to: string; note?: string };

export type Feedback = { enjoyed: string[]; comment?: string; wantsVisit?: boolean; prayer?: string; meetingId?: string; at: string };

export type WelfareStage = "dept" | "welfare" | "pastorate" | "lead" | "approved" | "declined" | "delivering" | "given" | "closed";
export type WelfareMinute = { byId: string; role: string; text: string; suggested?: string; amount?: number; at: string };
export type WelfareRequest = {
  id: string; personId: string; raisedById: string; kind: string; details: string; urgent: boolean; private: boolean;
  route: ("dept" | "welfare" | "pastorate" | "lead")[]; deptGroupId?: string; stage: WelfareStage;
  minutes: WelfareMinute[]; decision?: { byId: string; approved: boolean; amount?: number; support?: string; reason?: string; at: string };
  involveWelfare?: boolean; assigneeId?: string; givenNote?: string; givenAt?: string; createdAt: string;
};

/** Someone who signs a course's certificate. */
export type Signer = { name: string; title: string; personId?: string; signature?: string };
export type Programme = {
  id: string; name: string; description: string; modules: { id: string; title: string }[];
  run: "batch" | "rolling"; mode: Mode; venue?: string; link?: string; weekday: number; time: string; minutes: number;
  completeAfter: number; prerequisiteId?: string; recordingsCount: boolean; signatories: string[]; stageOnComplete?: Stage; startDate: string; color: number;
  /** What the church calls it and each part of it. Default: Course and Lesson. */
  words?: { course: string; part: string };
  signers?: Signer[];
  /** Who started it: the faculty of training (default) or family life. Edits by anyone else wait for them to approve. */
  owner?: "training" | "family";
  /** For couples' courses: two people enrol separately, and share one certificate. */
  couples?: boolean;
  /** An edit waiting for the owner's approval. */
  pendingEdit?: { byId: string; at: string; next: Omit<Programme, "pendingEdit">; finish?: "member" | "worker" | "growth" };
};
export type ClassSession = { id: string; programmeId: string; moduleId: string; date: string; start: string; venue?: string; link?: string; recording?: string; cancelled?: boolean; teacherId?: string };
export type Enrolment = { id: string; programmeId: string; personId: string; status: "active" | "completed"; enrolledAt: string; completedAt?: string; certNo?: string;
  /** In a couples' course, the person they're taking it with. */
  partnerId?: string };

export type QuestionType = "text" | "long" | "choice" | "multi" | "yesno" | "number" | "date" | "phone" | "email";
export type EventQuestion = { id: string; label: string; type: QuestionType; options?: string[]; /** Blank: compulsory, except T-shirt size, school or workplace and where they're coming from (see isRequired). */ required?: boolean; help?: string; /** Ask once per person when registering others too */ perPerson?: boolean;
  /** One-choice questions: tap buttons, or a dropdown list. Blank: a dropdown for T-shirt sizes, buttons otherwise. */
  display?: "buttons" | "dropdown" };

/** One day of an event, with its own times and optional sessions. */
export type EventDay = { date: string; start: string; end: string; title?: string; sessions?: EventSession[] };
export type EventSession = { id: string; start: string; end?: string; title: string; venueId?: string; personIds?: string[]; checkin?: boolean };
/** Speakers, music ministers, hosts, special guests, or the church's own labels. */
export type EventPerson = { id: string; name: string; label: string; photo?: string; bio?: string; from?: string };
export type EventVenue = { id: string; name: string; address?: string; directions?: string; mapUrl?: string; overflow?: boolean; note?: string };
export type EventTemplate = "flyer" | "bold" | "elegant";
export type RegType = "individual" | "group" | "online";
export type ChurchEvent = {
  id: string; slug: string; title: string;
  /** Kept for older events; the theme replaces it. */
  tagline: string;
  description: string; cover: number;
  start: string; end: string; days: string[]; mode: Mode; venue?: string; link?: string;
  speakers: { name: string; role: string }[]; schedule: { time: string; item: string }[];
  capacity?: number; closesAt?: string; groupReg: boolean; needsApproval: boolean; followup: boolean;
  questions: EventQuestion[]; status: "draft" | "pending" | "published"; createdById: string; approvedById?: string;
  coOrganisers: { groupId: string; status: "requested" | "approved" }[]; createdAt: string;
  /** False when people just come, with no registration. */
  registration?: boolean;
  /** The planning committee: picked by the admin or pastorate, led by a head and an assistant head. */
  committee?: Committee;
  // ---- Round 2 ----
  theme?: string;
  verse?: { text: string; ref: string };
  dayPlan?: EventDay[];
  flyer?: string;
  template?: EventTemplate;
  people?: EventPerson[];
  venues?: EventVenue[];
  regTypes?: RegType[];
  faq?: { q: string; a: string }[];
  gallery?: string[];
  partners?: { name: string; logo?: string }[];
  showPartners?: boolean;
  stay?: { name: string; note?: string; url?: string; phone?: string }[];
  give?: { label?: string; url?: string; bank?: string; account?: string; accountName?: string };
  contact?: { name?: string; phone?: string; whatsapp?: string; email?: string };
  sessionCheckin?: boolean;
  feedback?: { on: boolean; questions: EventQuestion[] };
  reminders?: { email: boolean; whatsapp: boolean; daysBefore: number[] };
  /** Branch hosting it, for churches with branches. */
  branchId?: string;
  // ---- Round 5: event management ----
  /** What the event is for, shown in the committee's brief. */
  goals?: string;
  objectives?: string[];
  targetBudget?: number;
  /** How many people the church hopes will register (a goal, not a limit: see capacity). */
  regTarget?: number;
  /** Start of every ticket ID, e.g. "CH26" gives CH26-00125. Made from the title and year when blank. */
  ticketPrefix?: string;
  /** Who follows up registrants, supports registration and checks people in on the day. */
  duties?: Partial<Record<EventDuty, DutyTeam>>;
  /** The Registration / Follow-up Lead, who manages the teams above. */
  regLeadId?: string;
  /** The lead may add helpers themselves. */
  regLeadAdds?: boolean;
  /** The shared check-in link. A new token replaces (revokes) the old one. */
  checkinLink?: { token: string; at: string; byId: string; revoked?: boolean };
  // ---- Round 8 ----
  /** The public page: headline media, colours and the optional sections. */
  page?: EventPage;
  /** "Need accommodation? Click here": shown on the form, after registering and on the ticket. */
  accommodationUrl?: string;
  /** Ticket categories, e.g. Delegate, Minister, VIP. None means one free ticket for everyone. */
  categories?: TicketCategory[];
  /** People check themselves in at the venue with a code: printed (valid during event hours) and/or on a screen (changes every minute). */
  venueCheckin?: { on: boolean; printed: boolean; screen: boolean; secret: string };
  /** The look chosen for the landscape invite (for screens); the page's look when empty. */
  landscapeLook?: EventLook;
  /** A published event's unpublished changes, kept until "Update page" is pressed. */
  draft?: { event: ChurchEvent; at: string };
};
export type TicketCategory = {
  id: string; name: string;
  /** The ticket colour; the page's button colour when empty. */
  color?: string;
  /** Most tickets in this category. Empty for no limit. */
  limit?: number;
  /** Private: only people with its own link can choose it. */
  private?: boolean;
  /** Its own link (private categories). */
  token?: string;
  /** Off: not offered yet (the organiser decides when it goes live). */
  live?: boolean;
  /** Extra questions for this category only. */
  questions?: EventQuestion[];
};
export type EventColors = { bg: string; section: string; button: string; icon: string;
  /** The ticket colour; the button colour when empty. Each ticket type can still have its own. */ ticket?: string };
/** The page's look: Cinematic (dark, full-screen), Editorial (light, magazine) or Bold (big type, colour blocks). Stored in `template`: flyer, elegant, bold. */
export type EventLook = "cinematic" | "editorial" | "bold";
export type EventPage = {
  /** picture: one photo behind the title (stored in `flyer`); flyer: a designed flyer beside the title. */
  media?: { kind: "flyer" | "picture" | "video" | "carousel"; video?: string; slides?: string[] };
  colors?: EventColors;
  /** The one colour the rest is made from (when not set by hand). */
  main?: string;
  /** The closing invitation near the bottom. */
  invite?: { title?: string; body?: string };
  host?: { name?: string; role?: string; letter: string; photos?: string[]; video?: string };
  /** Three cards: what people will experience. */
  experience?: { title: string; body: string }[];
  /** Real quotes with names. */
  testimonials?: { quote: string; name: string; role?: string }[];
  /** Join online: the steps; shows by itself when there's an online link. */
  online?: { steps?: string[] };
  /** Up to four sections of the organiser's own. */
  extras?: { id: string; title: string; body: string; image?: string; button?: { label: string; url: string } }[];
  /** "Know someone who should be here?" On unless switched off. */
  share?: boolean;
  /** When the uploaded media was removed (14 days after the event). */
  mediaCleared?: string;
};
export type EventDuty = "followup" | "registration" | "checkin";
/** A whole department (everyone in it, as it changes) and/or named people. */
export type DutyTeam = { groupIds: string[]; personIds: string[] };
export type CheckinVia = "qr" | "ticket" | "phone" | "email" | "name" | "walkin" | "self";
/** One check-in: the day, when, who did it and how. */
export type CheckinMark = { day: string; at: string; byId?: string; via?: CheckinVia; session?: string };
export type Registration = {
  id: string; eventId: string; personId?: string;
  /** First and last name, asked separately. `name` is both together, for tickets, the door and older records. */
  firstName?: string; lastName?: string;
  name: string;
  /** Their WhatsApp number. */ phone: string;
  /** A second number: their hotline or call number. */ altPhone?: string;
  email?: string; guests: number;
  days: string[]; answers: Record<string, string>; ticket: string; status: "confirmed" | "waitlist" | "pending"; checkins: string[]; at: string;
  /** Individual, group or online. */
  type?: RegType;
  /** When someone registers others, each person gets their own registration and ticket; this points to the one who registered them. */
  byRegId?: string;
  /** Sessions this person checked into. */
  sessions?: string[];
  feedback?: { answers: Record<string, string>; at: string };
  /** Who checked this person in, when and how. */
  checkinLog?: CheckinMark[];
  /** The ticket category chosen. */
  category?: string;
  /** Registered at the door on the day. */
  walkIn?: boolean;
  // ---- Round 10: who invited them (worked out by the database, never sent by the form) ----
  /** Registered since invites began, so the form asked who invited them. */
  inviteAsked?: boolean;
  invitedById?: string;
  /** link: came with their link · exact: typed their exact name · confirmed: they said Yes · manager: set by the committee or an editor. */
  invitedVia?: "link" | "exact" | "confirmed" | "manager";
  /** The inviter's name; before they're matched, the name that was typed. */
  invitedByName?: string;
  /** The closest match, asked "You invited Ada Obi. Yes or No?". Direct until they say Yes. */
  inviteAsk?: { personId: string; name: string; typed: string; status: "waiting" | "yes" | "no"; at: string; answeredAt?: string };
  // ---- Round 17: set by the database only ----
  /** How they registered. */ source?: "page" | "door" | "outreach" | "flyer";
  /** The outreach that brought them (recorded there, or from its flyer QR). */ outreachId?: string;
  contactId?: string; recordedById?: string; recordedByName?: string;
};

export type CountLine = { category: string; amount: number; currency: string };
export type ServiceCount = {
  id: string; meetingId: string; lines: CountLine[]; byId: string; witnessId?: string; at: string;
  correction?: { lines: CountLine[]; reason: string; byId: string; at: string; status: "pending" | "approved" | "declined" };
};
export type Lodgement = { id: string; countIds: string[]; amount: number; currency: string; method: "transfer" | "deposit" | "pos"; reference?: string; proof?: string; byId: string; date: string };
export type Transfer = { id: string; date: string; category: string; amount: number; reference?: string; byId: string;
  /** How it came in. Totals only: no giver names. */
  method?: "transfer" | "cheque" | "pos" | "online" | "other" };
/** A kind of offering the pastor defines. Ushers count only the ones marked for them; a project can have a target. */
export type OfferingType = { name: string; ushers: boolean; target?: number };

export type TemplateCategory = "welcome" | "returning" | "birthday" | "anniversary" | "absence" | "welfare" | "event_invite" | "event_reminder" | "class_reminder" | "thanks" | "general" | "announcement";
export type MessageChannel = "email" | "whatsapp" | "app";
/** channel: the one way it's meant for (round 16); none means any. */
export type MessageTemplate = { id: string; category: TemplateCategory; name: string; body: string; isDefault?: boolean; ownerId?: string; channel?: MessageChannel };
/** The email designs a message can go out in (round 16). */
export type EmailDesign = "bulletin" | "letter" | "event" | "note" | "celebration" | "plain";
/**
 * A message from the pastorate, the admin or a head (Messages, then Announcements). Round 16: it can go to chosen people
 * ("people", with ids) and to typed-in email addresses, by Email, In Traqi and WhatsApp, in an email design.
 */
export type Announcement = { id: string; title: string; body: string; audience: { type: "all" | "group" | "stage" | "programme" | "event" | "people"; id?: string; ids?: string[] };
  channels: MessageChannel[]; byId: string; at: string; scheduledFor?: string;
  /** Email addresses typed in by hand (people who may not be on Traqi). */
  emails?: string[];
  template?: EmailDesign; eventId?: string;
  /** What happened, as the server reported it. */
  results?: { app?: number; email?: number; held?: number; failed?: number; whatsapp?: number; scheduled?: boolean } };
/** One message in someone's Inbox (round 16). messageId: it came from a message sent to many. */
export type InboxItem = { id: string; personId: string; fromId?: string; fromName?: string; toName?: string; messageId?: string; title?: string; body: string; at: string; readAt?: string };
export type Wish = { personId: string; kind: "birthday" | "anniversary"; year: number; byId: string; at: string };
export type Invite = { token: string; personId: string; roleId?: string; byId: string; at: string; usedAt?: string };
/** A prayer request. Only the people the lead pastor chose can read it; it's never downloaded. */
/** An outreach or evangelism the church plans, with its own link for the team. */
/** Who else follows up the people met, besides the Follow-up department: all leaders, and/or whole departments. */
export type ExtraFollowers = { leaders?: boolean; groupIds?: string[] };
export type Outreach = {
  id: string; name: string; date: string; area?: string; createdById: string; at: string; extraFollowers?: ExtraFollowers;
  // ---- Round 17: an outreach for an event, with a public link anyone on the team opens ----
  /** The event people can register for. */ eventId?: string;
  /** Where the team goes; workers pick theirs. */ areas?: string[];
  /** The department that receives prayer requests (default: a group tagged prayer). */ prayerGroupId?: string;
  /** Four digits asked once on each phone; the QR carries it. */ code?: string;
  /** The link for an outreach with no event: traqi.church/heirs/outreach/<slug>. */ slug?: string;
  /** The lead switched the link off. */ paused?: boolean;
  /** People reached who weren't interested: counted, nothing kept. */ reached?: number;
};
/** What someone met at an outreach is open to (round 17). */
export type OpenTo = "coming" | "maybe" | "church" | "prayer" | "salvation";
/** What would help them come to the event. */
export type OutreachHelp = { reminders?: boolean; transport?: string; childcare?: boolean; other?: string };
/** A soul-winning challenge: people join, log who they meet, and see how everyone is doing. */
export type Challenge = {
  id: string; name: string; description?: string; start: string; end: string; target?: number; targetEach?: number;
  createdById: string; at: string; participantIds: string[]; extraFollowers?: ExtraFollowers;
};
/** An invite challenge on one event (round 11): who invites the most people. Separate from the soul-winning Challenge above. */
export type EventChallenge = {
  id: string; eventId: string; name: string; description?: string;
  /** Dates, both included: YYYY-MM-DD. */
  start: string; end: string;
  target?: number; prize?: string;
  /** Older setting: registrations with no inviter now always show as an unranked "Direct invite" line (round 17). */
  includeDirect?: boolean;
  /** Round 17: registrations recorded at an outreach count for the member who recorded them (otherwise an unranked outreach line). */
  outreachCounts?: boolean;
  /** Also count registrations from before it started. */
  includeEarlier?: boolean;
  status: "open" | "closed"; createdById: string; at: string;
};
/** Someone met during an outreach, or invited by anyone in the church. They agreed to be contacted. */
export type OutreachContact = {
  id: string; name: string; phone: string; area?: string; note?: string; outreachId?: string; challengeId?: string; byId: string; at: string;
  consent: true; assigneeId?: string; status: "new" | "reached";
  contacts?: { at: string; byId: string; outcome: string }[];
  // ---- Round 17 ----
  openTo?: OpenTo[]; firstName?: string; lastName?: string;
  /** Their WhatsApp number when it isn't `phone`. */ whatsapp?: string;
  email?: string; gender?: "M" | "F"; children?: number; help?: OutreachHelp; prayerPoint?: string;
  /** Who recorded them when it wasn't a member (`byId` is then empty). */ by?: { volunteerId: string; name: string; phone: string };
  /** Added with "Add someone with them": this is the first person's contact. */ withId?: string;
  eventId?: string; registrationId?: string; ticket?: string;
  /** Someone already in Traqi with this number. */ personId?: string;
  /** Only the person who registered them follows up (they came for the event only). */ followUp?: "registrar";
};
/**
 * What a committee member may do besides contribute. The head and assistant head may do all of it.
 * team: add people, give roles · meetings: schedule meetings · landing: edit the event page and form ·
 * budget: review budgets at committee level · checkin: set up the registration and check-in teams
 */
export type CommitteePerm = "team" | "meetings" | "landing" | "budget" | "checkin";
export type CommitteeMember = { personId: string; role?: string; duties?: string; perms?: CommitteePerm[]; addedById?: string; addedAt?: string };
export type CommitteeMeeting = {
  id: string; date: string; time: string; mode: Mode; venue?: string; link?: string; agenda?: string;
  byId: string; at: string; updatedAt?: string; cancelled?: boolean;
};
/** A thought or suggestion a committee member documents. Kept in its own table so any member can add one. */
export type EventNote = { id: string; eventId: string; byId: string; at: string; kind: "thought" | "suggestion" | "concern"; text: string;
  status?: "open" | "adopted" | "parked"; reply?: { byId: string; at: string; text: string } };
export type Committee = {
  members: CommitteeMember[];
  headId?: string; assistantId?: string;
  /** The committee's Finance Lead: reviews budgets with the heads before they go to church finance. */
  financeLeadId?: string;
  meetings?: CommitteeMeeting[];
  approvedById?: string; approvedAt?: string;
  /** Instructions: the pastorate and admin write to the heads; the heads write to everyone. */
  messages: { id: string; byId: string; at: string; to: "heads" | "all"; text: string }[];
};
/** An invitation to the church: a wedding, naming, birthday, burial or other occasion. */
export type ChurchInvite = {
  id: string; byId: string; at: string;
  kind: "wedding" | "naming" | "birthday" | "burial" | "thanksgiving" | "other"; kindOther?: string;
  details: string; date: string; time: string; venue?: string; link?: string;
  audience: "pastorate" | "leaders" | "workforce" | "church";
  wants: ("officiate" | "attend" | "choir")[]; wantsOther?: string;
  announce: boolean; flyer?: string;
  status: "new" | "contacted" | "confirmed" | "declined"; handledById?: string; reply?: string;
};
/** One line of a fund request or spending report. */
export type FundLine = { id: string; item: string; qty: number; unit: number; groupId?: string; receipt?: string;
  /** Round 13: model, size or brand, so prices are compared like with like. */
  spec?: string;
  /** Round 13: this line is about equipment. */
  equip?: EquipLine;
  /** Round 13: who the line came from when a head combined workers' budgets. */
  fromId?: string };
export type EquipKind = "buy" | "repair" | "replace" | "rent" | "service";
/** An equipment line on a budget: what kind, the listed item it's about, and rental dates. */
export type EquipLine = { kind: EquipKind; itemId?: string; from?: string; to?: string; why?: string };
export type BudgetPriority = "urgent" | "normal" | "later";
export type FundStage = "department" | "committee" | "finance" | "pastor" | "approved" | "returned" | "declined" | "paid" | "closed";
/**
 * A fund request: a leader asks for money with a budget. It moves along the church's chosen route
 * (pastor; finance then pastorate; or finance can approve up to a limit), is paid in one or more parts,
 * then closed with a retirement / spending report.
 */
export type FundRequest = {
  id: string; byId: string; at: string; title: string; purpose: string;
  groupId?: string; eventId?: string; category: string;
  lines: FundLine[];
  /** When the money is needed: a date, or words like "Before the December retreat". */
  neededBy?: string; timeline?: string;
  /** Spent already (urgent), asking to be refunded. */
  refund?: boolean;
  stage: FundStage; returnedFrom?: FundStage;
  /** Event requests sent back by finance or the Lead Pastor go to the committee leadership first ("committee"), who may pass them on to the person who raised them. */
  returnedTo?: "committee" | "initiator";
  /** Event budgets: department requests gathered by the committee into one request. */
  parentId?: string; childIds?: string[];
  history: { at: string; byId: string; action: string; note?: string }[];
  payments: { id: string; at: string; byId: string; amount: number; note?: string }[];
  /** Round 12: listed equipment this budget is about, why, and a copy of each as it was. */
  equipmentIds?: string[];
  equipmentPurpose?: "repair" | "replace" | "service" | "parts" | "other";
  equipment?: { id: string; name: string; note?: string; model?: string; serial?: string; condition?: string; location?: string; quantity?: number }[];
  /** With no head (or no committee reviewer), the admin may pass it to the right person to decide. */
  delegatedToId?: string;
  report?: { at: string; lines: FundLine[]; returned?: number; note?: string; reviewedById?: string; reviewedAt?: string };
  /** Round 13: special programme or general church operations. */
  purposeKind?: "programme" | "general";
  /** Round 13: the head's or committee's label; urgent needs a reason. */
  priority?: BudgetPriority; urgentWhy?: string;
  /** Round 13: a head combined workers' budgets ("head"), or the committee compiled departments' ("committee"). */
  combinedBy?: "head" | "committee";
  /** Round 13: the committee approved this department budget into the event budget. */
  committeeOk?: boolean;
  /** Round 13: who the committee sent it to. Finance approves; the admin is kept informed. */
  sentToWho?: "finance" | "admin" | "both";
  /** Round 13: a later budget for the same event. */
  supplementOf?: string;
  /** Round 13: the pastor in charge of finance approved; above the limit the Lead Pastor approves too. */
  pastorOk?: { byId: string; at: string };
  /** Round 13: what the head changed before accepting, so the worker sees it. */
  edits?: { at: string; byId: string; before: FundLine[]; after: FundLine[]; note?: string }[];
  /** Round 13: notes and suggested figures on lines, when sent back for changes. */
  asks?: { at: string; byId: string; note?: string; lines: { lineId: string; note?: string; qty?: number; unit?: number }[] }[];
  /** Round 13: quiet flags finance or a pastor looked at and cleared. */
  flagsOk?: string[];
  /** Round 13: the budget task this answers. */
  taskId?: string;
  /** Round 13: the issue this budget is for. */
  issueId?: string;
  /** Round 13: quote photos, and who will sell or repair it. */
  quotes?: string[]; vendor?: string;
  /** Round 13: the head passed the spending report to someone (usually the worker who raised it). */
  reportById?: string;
  /** Round 13: where it was declined. */
  declinedAt?: FundStage;
};
/** Round 13: the head asks a worker to prepare a budget. */
export type BudgetTask = { id: string; groupId: string; byId: string; toId: string; at: string; title: string; brief?: string; due?: string; purposeKind?: "programme" | "general"; eventId?: string;
  status: "open" | "done" | "cancelled"; fundId?: string };
/** What someone fills in about a piece of equipment. */
export type EquipmentFields = {
  name: string; note?: string; model?: string; serial?: string; size?: string; condition?: string; quantity?: number; location?: string; cost?: number; warranty?: string; photo?: string;
  /** Their own rows. */
  rows?: { label: string; value: string }[];
};
export type EquipmentStatus = "pending" | "returned" | "rejected" | "approved" | "retired";
export type Condition = "New" | "Good" | "Fair" | "Needs repair" | "Under repair" | "Not working" | "Missing";
/** A piece of equipment a department owns (round 12). Retired, never deleted. */
export type Equipment = EquipmentFields & {
  id: string; groupId: string; status: EquipmentStatus; byId: string; at: string;
  approvedById?: string; approvedAt?: string;
  /** A member's change, waiting for the head. The old version stays until it's confirmed. */
  pending?: { byId: string; at: string; next: EquipmentFields };
  /** With no head, the admin may pass it to the right person to decide. */
  delegatedToId?: string;
  history: { at: string; byId: string; action: string; note?: string }[];
  /** Round 13: one entry for a set (12 baskets), or each tracked on its own. */
  isSet?: boolean;
  /** Round 13: last stock-take that checked it. */
  checkedAt?: string;
  /** Round 13: rented in for a while, to go back on this date. */
  rented?: { from?: string; to: string; vendor?: string; fundId?: string };
  /** Round 13: the budget it was bought on. */
  fundId?: string;
};
/** Round 13: a worker reports a problem with an item; the head accepts, sends back or rejects. */
export type EquipmentIssue = {
  id: string; itemId: string; groupId: string; byId: string; at: string;
  condition: Condition; description: string; photo?: string; lastSeen?: string; solution?: string; fundId?: string;
  status: "pending" | "accepted" | "returned" | "rejected" | "fixed";
  history: { at: string; byId: string; action: string; note?: string }[];
};
/** Round 13: a periodic check that each item is there and working. */
export type StockTake = {
  id: string; groupId: string; byId: string; at: string; due?: string; assigneeIds: string[];
  status: "open" | "submitted" | "confirmed" | "cancelled";
  entries: StockEntry[];
  confirmedById?: string; confirmedAt?: string; handover?: boolean;
};
export type StockEntry = { itemId?: string; name?: string; found: "found" | "missing" | "moved"; condition?: Condition; quantity?: number; location?: string; note?: string; photo?: string; byId: string; at: string };
/** Round 13: borrowing. Inside the church (department to department) or external (leaves the church, or to a person). */
export type EquipmentLoan = {
  id: string; kind: "internal" | "external"; groupId: string; toGroupId?: string; byId: string; at: string;
  items: { itemId: string; name: string; quantity: number }[];
  purpose: string; where?: string; from: string; to: string; responsibleId?: string;
  borrower?: { name: string; phone: string; address?: string; organisation?: string; guarantorId?: string; idSeen?: { byId: string; at: string } };
  deposit?: number;
  status: "asked" | "requested" | "endorsed" | "approved" | "out" | "returned" | "declined" | "cancelled";
  handover?: { at: string; byId: string; condition: Condition; photo?: string; signature?: string };
  back?: { at: string; byId: string; condition: Condition; photo?: string; note?: string; issueId?: string };
  gateToken?: string;
  /** Above the church's limit, the Lead Pastor says yes too. */
  leadOk?: { byId: string; at: string };
  scans?: { at: string; byId: string; dir: "out" | "in" }[];
  history: { at: string; byId: string; action: string; note?: string }[];
};
/** Round 13: a testimony. Pastors and the admin see every one; members see their own. */
export type Testimony = {
  id: string; personId: string; byId: string; at: string;
  summary: string; labels: string[]; details?: string; voice?: string; voiceSeconds?: number;
  triggers: TestimonyTrigger[];
  happenedOn?: string;
  share: "myself" | "read_named" | "read_anon" | "private";
  publicOk?: boolean;
  /** Where and when it's shared: a Sunday service, or a day and session of a programme. */
  slot?: { kind: "service" | "event"; date: string; meetingName?: string; eventId?: string; sessionId?: string; byId: string; at: string };
  reply?: { status: "confirmed" | "cant"; at: string; note?: string; suggest?: string };
  status: "new" | "scheduled" | "shared" | "celebrated";
  sharedAt?: string; celebrated?: { byId: string; at: string };
  updates?: { at: string; text: string }[];
  script?: string;
  /** Came through the public form. */
  visitor?: boolean;
  history: { at: string; byId: string; action: string; note?: string }[];
};
export type TestimonyTrigger = { kind: "programme" | "prophetic" | "pastor" | "prayer" | "other"; eventId?: string; date?: string; pastorId?: string; where?: string; prayerId?: string; text?: string };
/** Round 13: a family link between two people. For "parent" and "guardian", a is the parent. */
export type Relationship = { id: string; a: string; b: string; kind: "spouse" | "parent" | "guardian" | "sibling"; byId: string; at: string; status: "pending" | "confirmed" };
/** Round 13: a child's safety details. Parents, the Children's Church head and the lead pastor; teachers of the child's age group. */
export type ChildSafety = { id: string; allergies?: string; medical?: string; pickup: { name: string; phone?: string; relation?: string }[]; views?: { at: string; byId: string; reason: string }[] };
/** Round 13: custody notes. The lead pastor, the Children's Church head, and anyone the lead pastor shares them with. */
export type ChildCustody = { id: string; note: string; byId: string; at: string; sharedWith: string[] };
/** Round 13: a child checked in to Children's Church, with the code that lets them go home. */
export type ChildCheckin = { id: string; childId: string; date: string; ageGroup?: string; code: string; byId: string; at: string; pickedAt?: string; pickedById?: string; pickedNote?: string };
/** A Connect group (cell, cluster) by area, or a Professional Niche by field of work (round 14). Never a department: joining one never makes someone a Worker. */
export type Circle = {
  id: string; kind: "connect" | "niche"; name: string; description?: string;
  /** e.g. "Wednesdays, 6 PM at the Adeyemis'". */ meeting?: string;
  /** Connect: the areas it covers, e.g. Obantoko, Asero. */ areas?: string[];
  /** Niche: suggested roles, e.g. Doctor, Nurse. */ roles?: string[];
  createdById: string; at: string;
};
export type CircleMember = {
  id: string; circleId: string; personId: string; role: "lead" | "assistant" | "member";
  /** Connect: waits for the lead. Niche: active at once. */ status: "pending" | "active";
  /** Why they chose a group other than the one recommended. */ reason?: string; recommendedId?: string;
  /** Their role in a niche, e.g. Nurse. */ nicheRole?: string;
  at: string; decidedById?: string;
};
/** A group's WhatsApp link: only for the people in it and those who run it. */
/** Only the group's members and those who run it can read these. `whatsapp` is the first WhatsApp link, kept for older screens. */
export type CircleLink = { id: string; circleId: string; whatsapp?: string; links?: ChatLink[] };
/** How fund requests flow. Set by the pastor or finance lead. */
export type FinanceSetup = {
  route: 1 | 2 | 3;
  /** Round 13: the pastor in charge of finance approves at the pastor's stage. */
  pastorId?: string;
  /** Round 13: above this amount the Lead Pastor approves too. */
  leadLimit?: number;
  /** Round 13: event budgets are paid to the committee in one sum, or to each department its part. */
  eventPayout?: "committee" | "departments";
  /** Route 3: finance approves and pays up to this amount. */
  limit?: number;
  /** Who in finance reviews requests. Empty: everyone with the review right. */
  reviewerIds?: string[];
  /** The pastor can hide balances from the finance team. */
  hideBalance?: boolean;
  categories?: string[];
  /** Optional allowances per department. Round 13: monthly too, and unspent money can carry over. */
  budgets?: { groupId: string; period: "month" | "quarter" | "year"; amount: number; carry?: boolean }[];
};
/** A counselling request. Only the handler and the pastor read what it says. */
export type CounselRequest = {
  id: string; personId: string; at: string;
  urgency: "urgent" | "soon" | "convenient"; timeline?: string;
  description: string; tags: string[];
  branchId?: string;
  status: "new" | "forwarded" | "scheduled" | "referred" | "done" | "cancelled";
  handlerId?: string;
  appt?: { date: string; time: string; mode: "in-person" | "virtual" | "phone"; venue?: string; link?: string };
  log: { at: string; byId: string; text: string }[];
};
export type CounselDelegate = { personId: string; title: string; perms: ("manage" | "approve" | "reply" | "reassign")[] };
export type CounselSetup = { step: number; done?: boolean; delegates: CounselDelegate[]; link?: string; venue?: string };
export type PrayerRequest = { id: string; personId?: string; body: string; at: string; anonymous?: boolean; answered?: string; prayed: { byId: string; at: string }[];
  /** Round 18: a prayer point from someone met at an outreach (they may not be on Traqi). */
  contactId?: string; from?: { outreachId: string; outreach: string; name: string; by?: string } };
/** Every download is written down: who, what, when. */
export type DownloadLog = { id: string; byId: string; what: string; rows: number; at: string };
export type AppFeedback = { id: string; byId: string; screen: string; text: string; at: string };

export type ChurchProfile = {
  /** Bigger features stay hidden until the church switches them on. */
  features?: { branches?: boolean; assistants?: boolean };
  offeringTypes?: OfferingType[];
  /** People the admin named to take the leaders' roll call for them. */
  leadersRollcallBy?: string[];
  logo?: string; color?: string; email?: string; phone?: string; address?: string; welcome?: string;
  /** A few lines about the church, for its page (traqi.church/{church}). */
  about?: string;
  socials?: { instagram?: string; facebook?: string; youtube?: string; x?: string };
  liveStream?: string; services: ServiceSlot[]; approvalLimit: number; witness: boolean;
  categories: string[]; currencies: string[];
  /** Optional second colour; Traqi picks one when blank. */
  accent?: string;
  heading?: "modern" | "classic" | "bold";
  /** The church's own words for Traqi's terms, e.g. { firstTimer: "Guest" }. */
  terms?: Partial<Record<TermKey, string>>;
  /** Extra details the church records about people. */
  customFields?: CustomField[];
  /** How the church is set up. */
  level?: ChurchLevel;
  journey?: import("./journey").Journey;
  city?: string; state?: string;
  /** Written directions, e.g. "Opposite First Bank, white gate". */
  directions?: string;
  pin?: { lat: number; lng: number };
  buildingPhoto?: string;
  /** The church-wide WhatsApp community, and whether people not yet confirmed can see it. */
  whatsapp?: string; whatsappForUnconfirmed?: boolean;
  /** Round 14: the church's official group links, shown at the top of People. Set by the pastorate or the admin. */
  official?: { links?: ChatLink[] };
  resources?: Resource[];
  /** A sermon the admin pins for everyone; otherwise the latest from the YouTube channel. */
  pinnedMessage?: { title: string; url: string; thumb?: string };
  /** Where the church keeps its sermons: shown behind "Listen to messages". */
  sermonLinks?: { platform: string; url: string }[];
  finance?: FinanceSetup;
  counselling?: CounselSetup;
  /** People (besides pastors and Membership Ministry) who see prayer requests. */
  prayerViewers?: string[];
  /** For churches with branches: whether offerings are recorded per branch or at headquarters. */
  offeringsAt?: "branch" | "hq";
  regions?: { id: string; name: string; overseerId?: string }[];
  branches?: Branch[];
  /** Round 14: what the church calls its small groups (Connect, Cell, Cluster…). */
  connect?: { name?: string };
  /** Round 14: Professional Niche, switched on by the pastor, with the Niche Leads who run it. */
  niche?: { on?: boolean; name?: string; leadIds?: string[] };
  /** Round 13: stock-taking, the gate team and external loans. */
  equipment?: EquipmentSetup;
  /** Round 13: testimony labels and how many people share live per service. */
  testimonies?: { labels?: string[]; perService?: number };
  /** Round 13: Children's Church age groups and pickup codes. */
  children?: ChildrenSetup;
  /** Round 13: drift warning settings. */
  drift?: { off?: boolean };
  /** Round 15: altar call templates, disciplers and follow-up timing. */
  altar?: AltarSetup;
  /** Round 15: celebration cards. */
  cards?: CardSetup;
};
export type EquipmentSetup = {
  /** Months between stock-takes (default 3); a department can have its own. */
  stockEvery?: number; groupEvery?: Record<string, number>;
  /** The department that checks gate passes (e.g. Security), or a chosen team. */
  gateGroupId?: string; gateTeam?: string[];
  /** External loans above this value need the Lead Pastor too. */
  leadAbove?: number;
  /** Ask "Is it still new?" after this many days (default 60). */
  newDays?: number;
};
export type AgeGroup = { id: string; name: string; from: number; to: number; unitId?: string };
export type ChildrenSetup = { ageGroups?: AgeGroup[]; pickup?: "sticker" | "phone" | "both" };

export type ChurchLevel = "close" | "growing" | "branches" | "network";
export type Resource = { id: string; title: string; url: string; kind: "youtube" | "telegram" | "drive" | "podcast" | "website" | "instagram" | "facebook" | "other" };
export type Branch = { id: string; name: string; slug: string; regionId?: string; pastorId?: string; address?: string; directions?: string; city?: string; logo?: string; services?: ServiceSlot[] };

export type TermKey = "firstTimer" | "firstTimers" | "followUp" | "department" | "departments" | "welfare" | "worker" | "workers" | "member" | "members";
// (Connect and Professional Niche keep their own names in profile.connect.name and profile.niche.name.)
export type CustomField = { id: string; label: string; type: "text" | "date" | "choice" | "yesno" | "number"; options?: string[]; onWelcome?: boolean; hidden?: boolean };

// ---------------- Round 15: altar calls ----------------
export type AltarFamily = "decision" | "ministry" | "giving" | "custom";
/** The next steps a pastor can switch on for an altar call. */
export type AltarStep = "message" | "followup" | "counselling" | "discipler" | "class" | "meeting" | "prayer" | "baptism" | "pledge" | "checkins";
/** Who follows up: whole groups (with people unticked), leaders or pastors, and people picked one by one. */
export type FollowerPick = { groupIds: string[]; leaders?: boolean; pastors?: boolean; include: string[]; exclude: string[] };
export type AltarStepSettings = {
  /** Hours within which the first call should happen (default 48). */
  within?: number;
  classId?: string;
  meeting?: { weekday: number; time: string; venue?: string; link?: string; weekly?: boolean };
  /** Pledges: what it is for, e.g. "Building fund". */
  purpose?: string;
};
export type AltarTemplate = {
  id: string; family: AltarFamily; name: string;
  /** The calls inside it that a respondent picks from, e.g. "I'm giving my life to Christ". */
  calls: { key: string; label: string; on: boolean }[];
  questions: EventQuestion[];
  steps: Partial<Record<AltarStep, boolean>>;
  settings: AltarStepSettings;
  followers: FollowerPick;
  /** Who takes people who ask to speak to someone, or whom an usher marks "needs a pastor". */
  serious: FollowerPick;
  share: "even" | "matched" | "manual";
  /** followup: the follow-up team and pastors; confidential: the prayer team and pastors; finance: Finance and pastors. */
  privacy: "followup" | "confidential" | "finance";
  builtIn?: boolean;
};
export type AltarSetup = {
  templates?: AltarTemplate[];
  disciplers?: { personId: string; limit: number; languages?: string[] }[];
  /** The weekly discipleship guide, one line a week. */
  guide?: string[];
  /** Most people one follower has open at once (default 5). */
  limit?: number;
  /** Hours before the first reminder and before reassigning (default 48 and 96). */
  escalate?: { first: number; second: number };
  /** Hours the share link stays open after the call closes (default 24). */
  linkHours?: number;
};
/** One altar call, taken at one service or event. */
export type AltarCall = Omit<AltarTemplate, "id" | "builtIn" | "name"> & {
  id: string; templateId: string; title: string; theme?: string; at: string; byId: string;
  meetingId?: string; eventId?: string; day?: string; preacherId?: string;
  status: "open" | "closed"; closedAt?: string; until?: string; showCount?: boolean;
};
export type AltarStage = "new" | "contacted" | "in_class" | "completed" | "baptised" | "member" | "serving" | "unreachable";
export type AltarOutcome = { at: string; byId: string; outcome: "reached" | "no_answer" | "needs_pastor" | "wrong_number" | "met" | "prayed"; note?: string };
export type AltarResponse = {
  id: string; callId: string; family: AltarFamily; personId: string; at: string;
  /** Which calls they picked, by key. */
  choices: string[];
  answers: Record<string, string | string[]>;
  via: "usher" | "screen" | "link" | "always";
  online?: boolean; byId?: string;
  /** "Would you like to speak to someone?" */
  talk?: boolean;
  /** An usher's flag. */
  needsPastor?: boolean;
  minor?: boolean;
  /** Responded before. */
  repeat?: boolean;
  /** Already a member or worker. */
  member?: boolean;
  route?: "followup" | "leader" | "pastor" | "children";
  assigneeId?: string;
  disciplerId?: string;
  stage: AltarStage;
  outcomes: AltarOutcome[];
  /** Step keys done, e.g. "message:welcome", "class", "meeting". */
  done: string[];
  consent: boolean;
  reassigned?: { at: string; from?: string; to: string; byId: string }[];
  /** Ministry: what they need (confidential). */
  details?: string;
};
export type PledgePayment = { id: string; at: string; amount?: number; note?: string; byId: string };
export type Pledge = {
  id: string; personId: string; responseId?: string; callId?: string; at: string; byId: string;
  kind: "money" | "materials" | "service"; purpose: string; amount?: number; description?: string;
  due?: string; plan: "once" | "weekly" | "monthly";
  payments: PledgePayment[];
  status: "open" | "part" | "fulfilled" | "released";
  releasedById?: string;
};

// ---------------- Round 15: celebration cards ----------------
export type CardOccasion = "birthday" | "child_birthday" | "teen_birthday" | "anniversary" | "salvation" | "baptism";
export type CardDesign = "namecard" | "spotlight" | "bigtype" | "stamp" | "goldframe" | "script" | "panes" | "numeral" | "seal";
/** Round 15's first eight designs, still found in saved choices; read through cards.ts normDesign. */
export type LegacyCardDesign = "elegant" | "joyful" | "floral" | "bold" | "scripture" | "kids" | "couple" | "milestone";
export type CardSetup = {
  on?: Partial<Record<CardOccasion, boolean>>;
  /** mix: the admin can review; anything not held goes at sendAt. auto: no review. approve: waits for approval. */
  mode?: Partial<Record<CardOccasion, "mix" | "auto" | "approve">>;
  /** "09:00" */
  sendAt?: string;
  /** e.g. "With love from Pastor Ade and the Heirs family" */
  signOff?: string;
  scripture?: boolean;
  /** The designs the church offers. Blank: all of them. */
  designs?: CardDesign[];
  /** The colour style for cards (a hex colour). Blank: the church's own colour. */
  colour?: string;
};
/** A photo for one occasion (kept apart from the profile picture). key: a person's id, or two ids "a|b" for a couple. */
/** How a photo sits in a card: zoom (1 = fill) and a nudge across and down, in % of the photo box. */
export type PhotoFit = { z: number; x: number; y: number };
export type CardPhoto = { id: string; key: string; occasion: CardOccasion; year: number; url: string; byId: string; at: string; via: "self" | "staff" | "link";
  /** Zoom and position for each design. */ fits?: Partial<Record<CardDesign, PhotoFit>>;
  /** Keep the photo's own background (don't cut the person out). */ plain?: boolean };
export type CardRequest = { id: string; token: string; key: string; occasion: CardOccasion; date: string; year: number; askedIds: string[]; status: "open" | "done"; at: string; byId?: string; photoId?: string };
/** A card's state for one year. Without one, a card goes out at the church's send time. */
export type CelebrationCard = { id: string; key: string; occasion: CardOccasion; year: number; date: string; design?: CardDesign; message?: string;
  status: "held" | "approved" | "shared"; byId?: string; at: string; sharedAt?: string };
/** Someone's (or a parent's, for a child) choices about cards. */
export type CardPrefs = { id: string; off?: boolean; publicOk?: boolean; showAge?: boolean;
  /** The design they picked for each occasion. Blank: the church chooses. */
  designs?: Partial<Record<CardOccasion, CardDesign>>; byId: string; at: string };
