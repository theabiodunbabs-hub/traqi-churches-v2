<div align="center">

# ⛪ Traqi for Churches
### System Requirements & Software Specification

**Follow every person from their first visit to leadership, and give every pastor a clear view of the people in their care.**

![Version](https://img.shields.io/badge/spec-v19.0-4F46E5) ![Stack](https://img.shields.io/badge/Next.js-15-black) ![React](https://img.shields.io/badge/React-19-61DAFB) ![DB](https://img.shields.io/badge/Supabase-Postgres-3ECF8E) ![Tests](https://img.shields.io/badge/tests-510%20passing-22C55E)

</div>

> [!IMPORTANT]
> **This document is kept up to date.** Every change to the system (code, database, demo data or deployment) must be reflected here in the same change, and logged in [§ 18 Change log](#18-change-log).
> Diagrams use [Mermaid](https://mermaid.js.org/). They render on GitHub and in VS Code (with the *Markdown Preview Mermaid Support* extension).

---

## 📑 Contents

| # | Section | # | Section |
|---|---|---|---|
| 1 | [Introduction](#1-introduction) | 10 | [Finance: offerings & fund requests](#10-finance-offerings--fund-requests) |
| 2 | [Stakeholders & personas](#2-stakeholders--personas) | 11 | [Pastoral care: welfare, counselling, prayer](#11-pastoral-care-welfare-counselling-prayer) |
| 3 | [System context](#3-system-context) | 12 | [Classes, courses & Family Life](#12-classes-courses--family-life) |
| 4 | [Architecture](#4-architecture) | 13 | [Messages, notifications & email](#13-messages-notifications--email) |
| 5 | [Roles, permissions & scopes](#5-roles-permissions--scopes) | 14 | [Public pages & links](#14-public-pages--links) |
| 6 | [People & the journey](#6-people--the-journey) | 15 | [Data model](#15-data-model) |
| 7 | [First-timers, follow-up & outreach](#7-first-timers-follow-up--outreach) | 16 | [Non-functional requirements](#16-non-functional-requirements) |
| 8 | [Attendance & check-in](#8-attendance--check-in) | 17 | [Deployment, configuration & testing](#17-deployment-configuration--testing) |
| 9 | [Events & event management](#9-events--event-management) | 18 | [Change log](#18-change-log) |

---

## 1. Introduction

### 1.1 Purpose
This document specifies **what Traqi does, for whom, and under what rules**. It is the single reference for product owners, developers, testers and church administrators.

### 1.2 Scope
Traqi is a multi-church, web-based **church management system** (SaaS) covering:

```mermaid
mindmap
  root((Traqi))
    People
      Directory & profiles
      Journey & probation
      Households & families
      Import / export
    Care
      Follow-up of first-timers
      Welfare
      Counselling
      Prayer
      Care notes
    Gatherings
      Services & attendance
      Check-in by QR or code
      Roll call & headcount
      Department meetings
    Growth
      Classes & certificates
      Family Life courses
      Outreach & challenges
    Events
      Landing pages & registration
      Committees & budgets
      Tickets & door check-in
      Briefing view
    Money
      Offering counts & lodging
      Transfers
      Fund requests & retirement
    Communication
      Birthdays & anniversaries
      Announcements
      WhatsApp templates
      Scheduled emails
    Platform
      Church sign-up & join
      Branches & regions
      Roles & approvals
      Owner view
```

### 1.3 Definitions

| Term | Meaning |
|---|---|
| **Church** | A tenant. All data belongs to exactly one church (`church_id`). |
| **Person** | Anyone the church knows: first-timer, member, worker, leader, child. May or may not have a sign-in. |
| **Journey** | The church's own ordered stages (e.g. First-timer → Member → Worker → Leader). |
| **Department / Unit** | A group. Units sit under a department. Tags (`followup`, `welfare`, `family`…) give a department system duties. |
| **Pastorate** | Lead pastor plus resident/associate pastors. |
| **Demo mode** | Runs on built-in sample data (Heirs Church) saved in the browser; no database. |
| **Live mode** | Runs on Supabase; row-level security enforces every rule. |
| **Lagos time** | All dates, schedules and quiet hours use `Africa/Lagos`. |

---

## 2. Stakeholders & personas

| Persona | Primary goals | Home screen shows |
|---|---|---|
| 👑 **Lead pastor** | See the whole church, decide approvals, care for leaders | Pastor board, who needs care, Ask Traqi, approvals |
| 🧭 **Resident / associate pastor** | Oversee assigned departments and areas | Their areas, overdue follow-ups, welfare/counsel to act on |
| 🗂️ **Admin** | Setup, records, events, roles, roll call of leaders | Setup tasks, joiners to confirm, pending changes |
| 🌱 **Follow-up head** | Receive and assign first-timers; outreach | Follow-up board, 48-hour clock, team load |
| 🎓 **Faculty of Training head** | Run classes and certificates | Courses, sessions, drop-off |
| 💍 **Family Life head** | Marriages, couples' & parenting courses, anniversaries, family events | Families at a glance, family courses, anniversaries, referred cases, committees |
| 🤝 **Welfare head** | Minute and deliver welfare | Welfare queue |
| 🎥 **Media head** | Check-in codes & screens, event pages | Today's service, check-in |
| 🧺 **Head usher** | Headcount and offering counts | Sunday mode |
| 💰 **Finance lead / team** | Income, lodging, fund requests | Requests to review/pay, balances |
| 🏢 **Branch pastor / regional overseer** | Their branch or region | Branch numbers, league table |
| 🙋 **Worker** | Serve, follow up people assigned | My tasks, duties, department meetings |
| 👤 **Member** | Own profile, household, classes, events, requests | Member portal |
| 🆕 **New joiner** | Joined via search, not yet confirmed | Limited portal until confirmed |
| 🛠️ **Traqi owner** | Platform health | Owner view: totals only |

### 2.1 Demo sign-ins

| In-app demo (Heirs Church) | Graceville demo database (`…@graceville.example`, password `Graceville@2026`) |
|---|---|
| Lead pastor · Resident pastor · **Family Life head** · Associate pastor · Admin · Follow-up lead · Department leader (Media) · Head usher · Welfare head · Faculty of Training head · Worker · Member | `lead.pastor` · `resident.pastor` · `associate.pastor` · `admin` · `followup` · `membership` · `media` · `usher` · `welfare` · **`family.life`** · `finance` · `worker` · `member` · `lekki.pastor` · `southwest.overseer` · `new.joiner` (16 sign-ins) |

---

## 3. System context

```mermaid
flowchart LR
  subgraph Users
    S[Church staff & leaders]
    M[Members & workers]
    G[Guests / first-timers<br/>no account]
    O[Traqi owner]
  end
  subgraph Traqi["Traqi web app (Next.js on Vercel)"]
    APP[App screens<br/>/today /people /events …]
    PUB["Public pages<br/>/c · /welcome · /checkin · /church/event · /door"]
    API[API routes<br/>/api/cron/* /api/email/test]
  end
  subgraph Supabase
    AUTH[Auth<br/>Google · email+password]
    DB[(Postgres<br/>RLS + RPCs)]
    ST[Storage<br/>photos, flyers, receipts]
  end
  RS[Resend<br/>email]
  VC[Vercel Cron]
  WA[WhatsApp<br/>deep links]

  S & M --> APP
  G --> PUB
  O --> APP
  APP <--> AUTH
  APP <--> DB
  APP <--> ST
  PUB -->|security-definer RPCs| DB
  VC -->|07:00 & 20:00 Lagos| API
  API --> DB
  API --> RS
  APP -.->|wa.me links| WA
```

---

## 4. Architecture

### 4.1 Technology stack

| Layer | Choice |
|---|---|
| Framework | **Next.js 15** (App Router), **React 19**, **TypeScript 5.9** |
| Styling | **Tailwind CSS v4**; fonts Bricolage Grotesque (headings), Figtree (text), Fraunces, Archivo |
| Icons | lucide-react |
| Data | **Supabase** (Postgres, Auth, Storage) via `@supabase/supabase-js` |
| Files | `exceljs`, `xlsx` (import/export), `jspdf` (tickets, certificates), `qrcode` (QR), `jsqr` (QR scanning fallback for iPhone) |
| Motion | `lenis` (landing page smooth scroll) |
| Tests | Vitest |
| Hosting | Vercel (or Netlify) + Vercel Cron |

### 4.2 Layered design

```mermaid
flowchart TB
  subgraph UI["src/app + src/components (screens)"]
    P1[Pages] --> C1[Components<br/>shell, ui, committee, checkin-desk…]
  end
  subgraph Domain["src/lib (pure rules, unit-tested)"]
    ACC[access.ts<br/>who may do what]
    DOM[domain.ts<br/>notifications, welfare, events]
    EM[event-mgmt.ts<br/>committee rights, tickets, briefing]
    FU[funds.ts<br/>fund routes & actions]
    JR[journey.ts / journey-engine.ts]
    MET[metrics.ts · ask.ts]
  end
  subgraph State["State"]
    STORE[store.tsx<br/>put · putMany · drop · absorb]
    SEED[seed.ts / seed-more.ts<br/>demo data]
    LIVE[live.ts<br/>load church · diff & write]
    CK[checkin.ts<br/>storeDesk / liveDesk]
  end
  DB[(Supabase)]
  LS[(localStorage<br/>traqi-demo-v8)]

  C1 --> ACC & DOM & EM & FU & JR
  C1 --> STORE
  STORE -->|demo| LS
  STORE -->|live| LIVE --> DB
  SEED --> STORE
  C1 --> CK --> DB
```

### 4.3 Saving (live mode)

```mermaid
sequenceDiagram
  autonumber
  participant UI as Screen
  participant S as Store
  participant L as live.ts
  participant DB as Supabase (RLS)
  UI->>S: put("events", event)
  S->>S: update state immediately (optimistic)
  S->>L: changed lists
  L->>L: diff against last snapshot (rowJson)
  L->>DB: upsert only changed rows<br/>{id, church_id, plain columns, data jsonb}
  DB-->>L: ok / RLS refusal
  L-->>S: on error: keep last copy + show message
```

**Requirements**
- **ARC-1** Each collection is stored as `data jsonb` plus a few plain columns used by security rules and filters.
- **ARC-2** Only rows that changed are written. Rows the database just sent are not written back.
- **ARC-3** The database, not the app, is the final authority: every table has row-level security.
- **ARC-4** Sensitive parts live in separate tables: welfare minutes (`welfare_minutes`) and counselling details (`counsel_private`), so the person who asked can't read staff notes.
- **ARC-5** A dropped connection keeps the last saved copy on screen with a message. It never signs the user out.
- **ARC-6** The service worker caches whole pages for offline use only, never the app's own files (the fix for the flickering).

---

## 5. Roles, permissions & scopes

### 5.1 Default roles

| Level | Role | Key permissions |
|---|---|---|
| 1 | **Lead pastor** | *Everything*, plus sensitive abilities and approvals |
| 2 | **Pastorate** | people view/edit/contacts, care.view, follow-up, groups, attendance, classes, events, bulk messages |
| 3 | **Admin** | people, follow-up, groups, attendance, leaders' roll call, classes, events, messages, roles, sheets, activity, billing |
| 4 | Department leader | people view/edit/contacts, groups, attendance, messages |
| 4 | Follow-up lead | follow-up assign/log, contacts, check-in code |
| 4 | Care leader | care.view |
| 4 | Head usher | finance.count, headcount.record |
| 4 | Media head | checkin.code |
| 4 | Finance lead | finance view/transfers/review/approve |
| 5 | Finance team | finance view/transfers/review |
| 5 | Worker | followup.log |
| 6 | Member | none (own profile only) |

Custom and **ready-made roles** can be added. **Sensitive** permissions (`care.view`, `finance.*`…) can only be changed by the lead pastor.

### 5.2 Scopes

```mermaid
flowchart LR
  A[Role assignment] --> SC{Scope}
  SC --> CH[church: everyone]
  SC --> GR[groups: chosen departments/units]
  SC --> BR[branch]
  SC --> RG[region: all its branches]
  SC --> SF[self]
```

### 5.3 Role-change approval

```mermaid
stateDiagram-v2
  [*] --> Pending: Admin gives/removes a role
  [*] --> Active: Lead pastor / pastor gives a role
  Pending --> Active: Pastor approves
  Pending --> [*]: Pastor declines
  Active --> Ended: "until" date passes (temporary role)
  Active --> [*]: Removed
  Active --> Active: person told "what you can now do"
```

**Requirements**
- **ROL-1** A role can be given to several people at once. Temporary roles have an end date.
- **ROL-2** Admin changes wait for pastor approval (`role_change_guard`). Only the lead pastor changes sensitive abilities (`role_perm_guard`).
- **ROL-3** Department heads can appoint **assistants** with a title and chosen abilities (`people.edit`, `rollcall`, `message`, `followup.assign`, `headcount`, `checkin`…).
- **ROL-4** Derived abilities come from department tags, not roles: leading the `family` department makes someone **Family Life head** (`leadsFamilyLife`). The same applies to training, welfare, follow-up and membership.
- **ROL-5** Branch pastors and regional overseers see only their own branches, in the app and in the database (round 13: `has_perm_wide`, `my_branches`, the "see people" rule).

---

## 6. People & the journey

### 6.1 Journey (configurable per church)

```mermaid
flowchart LR
  FT([First-timer<br/>visitor]) -->|returned| RT([Returning])
  RT -->|enrolled in class| IC([In class])
  IC -->|class finished ± leader confirms| MB([Member])
  MB -->|joins department| WK([Worker])
  WK -->|probation passed| LD([Leader])
  classDef s1 fill:#EEF2FF,stroke:#6366F1;
  classDef s6 fill:#3730A3,color:#fff;
  class FT s1
  class LD s6
```

- Presets: `class_first`, `members_certified`, `class_to_serve`. Each stage has a kind (visitor, member, worker or leader) and a **rule**: `added`, `returned`, `enrolled`, `class`, `class_confirm` or `manual`.
- **Probation** (optional): it lasts a number of months, can apply to every new worker, and holds back head, assistant or count duties until the person is confirmed.
- The **journey ramp** colours (six indigo shades) are used on avatars, chips and the journey track.

### 6.2 Functional requirements

| ID | Requirement |
|---|---|
| PPL-1 | Directory with search and journey-stage filters. What each person sees follows their role and scope. |
| PPL-2 | A profile shows the journey track, details, missing fields, departments, timeline, care notes and households. |
| PPL-3 | **Care notes**: `care` level for care leaders; `confidential` for the lead pastor only, shareable with named people. |
| PPL-4 | The church adds its own **custom fields** (text, date, choice, yes/no, number), which can be shown on the welcome form. |
| PPL-5 | **Import** from Excel or CSV: column matching, preview, duplicate check by phone number. |
| PPL-6 | **Downloads** (Excel/CSV) are logged. They never include care, welfare or prayer data, hide phone numbers where needed and block spreadsheet formulas. |
| PPL-7 | **Joiners** who find the church in search are "not yet confirmed" until the admin confirms or merges them. Limited after 90 days. |
| PPL-12 | **Birthday: day and month only.** Joining a church (`/join`) and updating details (`/update`) require a birthday, chosen from a day-and-month calendar (`BirthdayPicker`) with no year. Staff may add a year (e.g. for children). A birthday without a year is saved as `1904-MM-DD` (1904 is a leap year, so 29 February works) and is always shown as day and month (`birthdayLabel`, `dayMonth`). Birthday reminders, emails and downloads only ever use the day and month. |
| PPL-8 | **Households** link family members. A marital status (custom `marital`) and anniversary drive Family Life views. |
| PPL-9 | **Inactive** reasons: moved, other church, deceased, other. |
| PPL-10 | **Invite links** (`/invite/[token]`) connect any sign-in to an existing person (`redeem_invite`). |
| PPL-11 | **Activity log**: every change, in Lagos time, append-only. |

### 6.3 People, Connect and Professional Niche (round 14)

**People** shows in the sidebar for everyone, with **Everyone**, **Connect** (the church's own name for it) and **Niche** beneath it. Each opens a tab of one page (`/people?tab=people|connect|dept|niche`): **People**, **Your Connect**, **Your Department** and **Your Niche** (always shown, even before the church sets up a niche), each with a one-line description. Everyone opens on the tab most useful to them: a pastor on People, a worker on their department, a member on Connect. Every list puts **the pastorate first** (Lead Pastor, then pastors), **then the admin, then heads of department**, then Connect and niche leads and assistants, workers and members; names are A to Z within each. This includes the full People table for pastors and the admin.

| ID | Requirement |
|---|---|
| PPL-13 | **Who sees whom.** On the People tab (no heading text), members and workers see only who they need: the **pastorate, the admin and the key heads of department** (Membership and Follow-up), their **Connect group's lead** (once they join one), and, folded away, the **leaders of their own department** with a button to Your Department. There is no church-wide search box on that tab. Key people are pastors, the admin, Membership and Follow-up heads; a key person's number shows only when they switch on *Show my number* (off by default). Workers see their **department** with numbers (a unit counts as its department). **Heads and leaders** can widen to **Leaders** and **Entire Church**, with names and numbers, but never open there. Children are never listed. Pastors and the admin keep the full table. |
| PPL-14 | **Search for everyone** by name, title ("Associate Pastor"), department, Connect group, niche role and skill. Numbers only appear where the rules above allow. People can switch off *Show me in skills search*. The same search works in the search bar, the People page and counselling referrals. |
| PPL-15 | **Connect** (default name "Connect"; suggestions Cell, Cluster, Home Fellowship, House Fellowship, Life Group, Small Group, or Other), renamed by the admin, a pastor or anyone who may create groups. A group has a name, description, meeting details, areas it covers, leads and a WhatsApp link. One Connect group per person. Joining asks the lead, with a reason; members of a group see each other's numbers. |
| PPL-16 | **Address match.** From a member's area, Traqi recommends the Connect group covering it, else a nearby one, and tells the member ("Based on your address, join Ogba Connect"), the admin and the group's lead. The admin is also told about people with no group nearby. |
| PPL-17 | **Professional Niche** (4th tab, renameable by its creator or the Niche Leads; switched on by a pastor or the admin), with ready-made fields (Healthcare, Technology, Banking & Finance, Law and others). Several niches per person, each with its own role ("Nurse", "Developer"). Joining needs no approval. Members see names, roles and skills, not numbers. |
| PPL-18 | **Leaders edit their group** (details and WhatsApp link). The WhatsApp link is shown only to people who joined. *Connect Lead* and *Niche Lead* are ready-made roles. |
| PPL-21 | **Group links** (WhatsApp, Telegram or Other, each shown with its logo and colour; the platform is recognised from the link, and an Other link needs a name such as Instagram). **The church's official groups** sit at the top of People for everyone in the church (people not yet confirmed only if the church allows it), set by the pastorate or the admin (`set_circle_settings` kind `official`, kept in `profile.official.links`); the first WhatsApp one is Home's Church WhatsApp button. **Connect groups and niches** carry an About and several links, shown only to people who joined (`circle_links`). **Departments** carry an About and links, edited by the head or the admin, shown on the department page and People › Your Department to its people (`groups.extra.links`). The older single WhatsApp fields keep the first WhatsApp link. |
| PPL-20 | **In a department or not** comes from the groups list, never from the directory list, so a slow or failed list never says "You're not in a department yet". |
| PPL-19 | **Never departments.** Connect groups and niches live in their own tables (`circles`, `circle_members`, `circle_links`), so joining one never makes anyone a worker or a head. |

---

## 7. First-timers, follow-up & outreach

```mermaid
flowchart TB
  W[/Welcome form or staff add/] --> NEW[new]
  NEW -->|auto-assign: lightest load,<br/>same area first, optional same gender| ASG[assigned to follow-up member]
  ASG --> CON[contacted] --> VIS[visited] --> RET[returned] --> CLS[in_class] --> MEM[member]
  ASG --> UNR[unreachable]
  ASG -.->|"> 48 h, rises a level a day"| ESC1[Follow-up lead] -.-> ESC2[Overseeing pastor] -.-> ESC3[Lead pastor]
```

| ID | Requirement |
|---|---|
| FUP-1 | A follow-up board with drag between stages, a 48-hour clock, one-tap call and WhatsApp. |
| FUP-2 | After a Call or WhatsApp tap, the app asks "How did it go?" when the person returns, and logs the answer. |
| FUP-3 | Auto-assignment (`auto_assign_case`, `best_follower`) respects the team the head chose, a load limit, members marked *unavailable* and optional same-gender matching. |
| FUP-4 | The follow-up lead may add **helpers** to a case. |
| FUP-5 | **Outreach**: a named outreach with its own team link. People met are recorded with consent and assigned. |
| FUP-6 | **Challenges**: soul-winning challenges with targets (total and per person) and a league. |
| FUP-7 | **Extra followers**: all leaders and/or whole departments can share follow-up of people met. |

---

## 8. Attendance & check-in

```mermaid
flowchart LR
  SLOT[Service slots<br/>weekly schedule] --> MT[Meeting<br/>one date]
  MT --> HC[Headcount<br/>men/women/children/first-timers/online]
  MT --> QR[Self check-in<br/>/checkin/church + code]
  MT --> US[Usher / family check-in]
  MT --> RC[Roll call<br/>by department or leaders]
  QR & US & RC --> ATT[(attendance_records)]
```

| ID | Requirement |
|---|---|
| ATT-1 | **Sunday mode** headcount by the head usher. Other services take a headcount too. |
| ATT-2 | The public check-in link is **permanent per church**. It needs the service code, is open from 30 minutes before the service until it ends, remembers the phone, and offers "Not you?" and "Add another person". |
| ATT-3 | The projector screen `/display/checkin` shows the QR, the link, the code and a live count. |
| ATT-4 | **Roll call** by department heads, with the admin's leaders' list (and named delegates). Marks: present, late, absent, excused. |
| ATT-5 | "Gone quiet" counts only people whose attendance is tracked. *Away* periods are excluded. |
| ATT-6 | Trends compare with the average of the 4 previous Sundays and with the church's goal. |
| ATT-7 | **Department meetings**: regular (weekly, fortnightly or monthly) or one-off programmes; in person, online or hybrid; members are told again when a meeting changes; **RSVP** "I'll be there" or "Can't make it"; the head sees who's coming. |

---

## 9. Events & event management

### 9.1 Event lifecycle

```mermaid
stateDiagram-v2
  direction LR
  [*] --> draft: Created (events.manage, media head, lead)
  draft --> pending: Submitted
  pending --> published: Pastor approves<br/>(events_publish_guard)
  published --> live: start date
  live --> ended: end date
  ended --> feedback: optional feedback form
```

### 9.2 Creating an event
- **Brief**: title, theme, verse, goals, objectives, **target budget**, **registration target** (a goal; *capacity* is the limit).
- **Programme**: days with their own times, sessions, venues (with an overflow venue), speakers and guests with bios.
- **Landing page**: template (Flyer, Bold or Elegant), FAQ, gallery, where to stay, giving, partners, contacts, countdown, "Happening now".
- **Registration**: individual, group or online; configurable questions (text, choice, multi, yes/no, number, date, phone, email; per person); waitlist past capacity; optional approval.
- **The person registering** (always asked): **First name**, **Last name** (separate boxes, saved as `firstName` and `lastName`, with `name` holding both for tickets and the door), **Phone number (your WhatsApp number)** and **Email** are compulsory. **Alternative number (optional - your hotline or call number)** (`altPhone`) sits beneath the phone number and is truly optional: the form and the database accept it blank or in any form.
- **Which questions are compulsory** (`isRequired` in `src/lib/events.ts`): every question is compulsory **except T-shirt size, School or workplace, and Where are you coming from?**, which are optional by default. The organiser's **Required** switch overrides the default for any question. Feedback form questions follow only their own Required switch.

```text
┌──────────────────────── Register ────────────────────────┐
│  First name *              Last name *                    │
│  Phone number (your WhatsApp number) *                    │
│  Alternative number (optional - your hotline or call no.) │
│  Email *                                                  │
│  Gender *            Age range *         …every question *│
│  T-shirt size (optional)          [ Choose a size   ▾ ]   │
│  School or workplace (optional)                           │
│  Where are you coming from? (optional)                    │
└───────────────────────────────────────────────────────────┘
```

| ID | Requirement |
|---|---|
| REG-1 | First and last name are asked separately, and both are compulsory. Older registrations with one name are split for downloads (`splitName`). |
| REG-2 | The phone number is the WhatsApp number and is compulsory, with at least 10 digits. An optional alternative (hotline or call) number is asked beneath it, labelled "Alternative number (optional - your hotline or call number)". Nothing blocks the form if it is left blank. The door search finds people by either number. |
| REG-3 | Email is compulsory and must look like an email address. |
| REG-4 | T-shirt size, school or workplace and where someone is coming from are optional. Every other question is compulsory unless the organiser turns Required off. |
| REG-5 | The database (`register_event`, round 6) checks first name, last name, the alternative number and email from new pages, and still accepts older pages that send one name. |
| REG-6 | A door walk-in asks first name, last name, phone (WhatsApp) number, an optional alternative number and an optional email (to keep the door moving). |
| REG-7 | A dropdown question (e.g. T-shirt size) uses Traqi's own modern dropdown (`ChoiceMenu`), never the browser's default list. On desktop it opens as a menu under the field, and above it when there's no room below. On phones it slides up as a sheet with large rows. It uses the event's colours, works with the keyboard (arrows, Enter, Escape, type a letter) and screen readers (listbox), and respects reduced motion. |

- **How one-choice questions look** (`display`): *Buttons* or *Dropdown list*, set per question in the form builder ("Show as"). **T-shirt size** questions (T-shirt, tee, shirt or jersey) are a dropdown list ("Choose a size") by default, on the registration form, for every person registered and on the feedback form. Existing events need no change (`showsDropdown` in `src/lib/events.ts`).

```mermaid
flowchart LR
  Q[One-choice question] --> D{Organiser chose<br/>Show as?}
  D -->|Dropdown list| DD[▾ Dropdown list]
  D -->|Buttons| BT[Tap buttons]
  D -->|not set| S{Label mentions<br/>T-shirt / shirt / jersey?}
  S -->|yes| DD
  S -->|no| BT
```
- **Ticket prefix**: e.g. `CH26`, taken from the title and year when left blank.

### 9.2b Invite links (round 10)

Everyone with a login has one **invite name** (`people.invite_code`), unique in their church, for all its events: `traqi.church/heirs/rise-2026/tunde`. It's given by the database when the account is first linked, and never changes or is used again (`invite_codes` keeps every name ever given).

```mermaid
flowchart TB
  S[Registration submitted] --> L{Came with<br/>an invite link?}
  L -->|yes, not their own| CR[Credit: link]
  L -->|no| T{Typed a name?}
  T -->|blank| D[Direct]
  T -->|exactly one person| CE[Credit: exact, with a notice]
  T -->|one closest, score 0.5 or more| ASK["Ask them: You invited Ada Obi.<br/>Yes or No? Direct meanwhile"]
  T -->|a tie, nobody, or themselves| D
  ASK -->|Yes| CC[Credit: confirmed]
  ASK -->|No| D
```

| ID | Requirement |
|---|---|
| INV-1 | Invite name: the first name, then surname letters one at a time until free, then a number (`tunde`, `tundea`, `tundead`, … `tundeadebayo2`). No accents, spaces or punctuation; reserved words are skipped. Same rule in `src/lib/invite-code.ts`. |
| INV-2 | **Which link** (`src/lib/invite-link.ts`): signed in, anywhere (Home, event page, ticket, Register someone else): their own. The management **Share** tab, its images and QR code: the official link (`NEXT_PUBLIC_SITE_URL`, lower case, no name). Not signed in: the link they came with. |
| INV-3 | The inviter is the form's last field: locked with a link; otherwise plain typing (no search, no auto-complete, placeholder "Chucks Adeyemi"). Matching happens in the database after submitting (`invite_attrib`, `pg_trgm`). The form sends only a code or the typed text. |
| INV-4 | Names match without capitals, accents, punctuation or order. People with no login can be credited; a close match is asked at their first sign-in. |
| INV-5 | Your own link or name doesn't count for you. The first inviter stays. People registered together share it (except someone who is the inviter). |
| INV-6 | Stored on the registration: `inviteAsked`, `invitedById`, `invitedVia` (link, exact, confirmed, manager), `invitedByName`, `inviteAsk`. Saving a registration from the app can't change them (`registrations_invite_guard`). |
| INV-7 | `answer_invite`: only the person asked, once, logged. `set_inviter`: the committee and editors correct it, logged. No public name search. |
| INV-8 | The registrations list (with filters), downloads, the door, walk-ins and the briefing show who invited each person. |
| INV-9 | **Face card:** a member's picture on their invite page, the link preview (`[inviter]/opengraph-image`) and their share pictures. Private until they share that event's invite (copy, WhatsApp, picture); then on for that event only, if they have a picture. Someone guessing a link sees the picture only if its owner already made it public for that event. The picture a member uploads may be up to 10 MB (it's shrunk before saving). They can switch it off per event (`invite_faces`) and choose a circle or a rounded square (`prefs.inviteFrame`). Never on official images. |
| INV-10 | **Landscape invite** (Share tab, 1920 x 1080): the flyer whole on the left (else the first picture or slide, else the title, date and colours); on the right the official link on top, a very big QR code, and "Scan to register" beneath. Three themes to choose from: Cinematic, Editorial, Bold (`landscapeLook`). |
| INV-11 | Phone fields say "include country code" (+234 803 123 4567) and every typed field has a placeholder. Registrations keep numbers with the church's country code; matching stays on the last 10 digits (`intl_phone`, `phone_key`, `src/lib/phone.ts`). |
| INV-12 | Inside the app, live registrations go through the database functions too, so tickets and inviters are always worked out there. |

### 9.2c Invite challenges (round 11)

Separate from the soul-winning Challenge. Many per event (`event_challenges`), each with a name, dates, target, prize, `includeDirect` (default off), `includeEarlier` and status.

| ID | Requirement |
|---|---|
| CHL-1 | Create or edit: whoever can create or edit the event (`event_editor`: pastorate, admin, `events.manage`, Media head, creator, approved co-organisers, committee heads, landing right). Enforced by RLS. |
| CHL-2 | The whole church sees the boards: names and departments only (`event_leaderboard`). |
| CHL-3 | Confirmed registrations only. One registration counts in every challenge whose dates it falls in. Ties share a rank, earliest first. |
| CHL-4 | Most registered is live; Most checked in waits for the event to begin. Also: trend, departments, conversion, Excel. |
| CHL-5 | `includeDirect` is set only in the challenge editor and applied on the server. |
| CHL-6 | Direct analysis by kind (before invites began, left blank, not matched, said No, waiting, walk-in): totals for everyone, names and corrections for the committee and editors. |
| CHL-7 | Home: a card per open challenge with rank, count and the person's link (`my_challenges`). |

### 9.3 Committee

```mermaid
flowchart TB
  PA[Admin / Pastorate] -->|appoint| H[Head]
  PA -->|appoint| AH[Assistant head]
  H & AH -->|add members, give roles| CM[Members]
  H & AH -->|choose| FL[Finance Lead]
  CM -->|rights given| R1[team] & R2[meetings] & R3[landing] & R4[budget] & R5[checkin]
  H & AH --> MTG[Committee meetings<br/>in person / online · agenda · RSVP]
  CM --> NOTES[Thoughts · suggestions · concerns<br/>adopted / parked + reply]
  PA -->|instructions to heads| H
  H -->|messages to all| CM
```

| ID | Requirement |
|---|---|
| EVT-1 | Committee members see their event (even as a draft) and its registrations (`on_committee`). |
| EVT-2 | The head, the assistant head and members given a right may edit the event, its meetings, the page and the teams (`committee_can`). **Publishing still needs a pastor.** |
| EVT-3 | Everyone appointed gets a notice and a box on their Home (`cmt-` and `cmm-` notices). |
| EVT-4 | The **committee workspace** shows the brief with progress against targets, the next meeting, the event link, budgets, notes and members. |
| EVT-5 | The **briefing view** for the Pastorate shows registrations against target, budget, gender and location charts, and the next meeting. It can be presented full screen. |

### 9.4 Event budget workflow

```mermaid
flowchart LR
  D[Department or<br/>committee member<br/>raises request] --> C{Committee review<br/>head · assistant · Finance Lead}
  C -->|approve| F{Church finance<br/>review}
  C -->|return| D
  F -->|approve| LP{Lead Pastor<br/>final approval only}
  F -->|return| C
  LP -->|approve| PAY[Paid in parts]
  LP -->|return| C
  LP -->|decline| X[Declined]
  PAY --> RET[Retirement report<br/>receipts · returned money]
  RET --> CL[Closed]
```

The database enforces this order (`fund_guard`, round 12): event requests can't skip the committee, and only the Lead Pastor gives the final approval. A committee with no reviewer (besides whoever raised the request) goes to the admin, who decides or passes it on.

### 9.4b Members register through the event page (and join Traqi)

An event page is also a way into Traqi. Before "In person or online", registration offers two choices: **A member of {church}?** (Continue here) and **Invited** (Continue with the form).

```mermaid
flowchart TB
  R[Register] --> W{Are you a member<br/>of the church?}
  W -->|Invited| TY1[In person or online] --> G1[Form as before] --> T1[Tickets on the event page<br/>+ Register someone else]
  W -->|A member of the church| TY2[In person or online] --> GG[Continue with Google<br/>signs out whoever was signed in,<br/>asks which account]
  GG --> S{event_member_status}
  S -->|in the church, registered| H[Home<br/>with their ticket]
  S -->|in the church, not registered| F3[Form filled in from their record<br/>button: Register] --> J
  S -->|new to the church| F[Form filled in from Google<br/>first and last name editable · email locked<br/>Birthday day-month · I am]
  F --> J[register_event_member<br/>joins the church + registers]
  J --> H2[Home: ticket card open<br/>the first time]
  H -->|Register now| F2[Event page, form filled in<br/>from their record] --> J
  H2 -->|Register someone else| R
```

| ID | Requirement |
|---|---|
| MEM-1 | Registration starts with two choices, with no question above them: **A member of {church}?** ("Continue here") and **Invited** ("Continue with the form"). Invited guests keep the earlier flow (in person or online, then the form, then tickets on the page). |
| MEM-2 | *A member of {church}* shows **Continue with Google** with one line: "Continue registration with your Google account. This also creates an account for you if you don't have one." Whoever was signed in on that phone is signed out first and Google asks which account, so a shared phone can register someone else (not spelled out on the page). |
| MEM-3 | After either choice, the next step is always **In person** or **Online** (an option the event doesn't offer shows greyed out, "Not offered for this event"). Members then **Continue with Google**. Someone already in the church **and already registered** goes straight to Home, where the ticket is. Someone in the church **but not registered** continues to the form, filled in from their record, and the button says **Register**. On Home, an event they haven't registered for shows **Register now**, which asks in person or online, then opens the filled-in form. |
| MEM-4 | Someone new sees the form filled in from Google. First and last name are editable; the email is the Google email and is locked. After the email: **Birthday (day-month only)**, compulsory, and **I am** (male or female). The event's own Gender question is answered from "I am" and not asked twice. |
| MEM-5 | **Register and join {church}** registers them and joins them to the church as a member, "not yet confirmed" until the admin confirms them (`joined_via = search`, member role). Then they go to Home. |
| MEM-6 | On Home, every event is a collapsible card (`MyEvents`). The title opens the event. The arrow shows the tickets (QR, Image, PDF, Send) and **Register someone else** (back to the event page). A new ticket is open the first time it is seen, then collapsed (`traqi-ticket-seen:<id>` on the device). Staff homes show their own tickets the same way. |
| MEM-7 | A member already signed in who opens an event inside the app skips the question and Google: the form comes filled in and the ticket is theirs. |
| MEM-9 | The register panel scrolls on its own on wide screens, so a long form is never cut off below the fold (it used to stop at "Do you need accommodation?" on long live forms). |
| MEM-10 | Every **Copy** button (event link, reminder, account number, invite and check-in links) and every **Image/PDF** button (share pictures, tickets, certificates) uses one helper (`src/lib/share.ts`). Copy tries the clipboard, then the older copy command, then shows the text selected to copy by hand, and says **Copied** when done. Pictures use the phone's share sheet, then a download, then show the picture to press and hold to save (WhatsApp and Instagram's own browsers). The event page's share row now has labelled **Copy link** (the event link itself) and **Image** buttons. |
| MEM-8 | The demo offers pretend Google accounts: two people already in the church and two new people. |

### 9.5 Duty teams, tickets & door check-in

- **Teams** for follow-up, registration and check-in: whole departments (membership follows the department) and/or named people. A **Registration Lead** manages the teams and may add helpers.
- **Tickets**: `PREFIX-NNNNN` (e.g. `CH26-00125`), numbered in order per event. `next_event_ticket` hands them out under an advisory lock, and a unique-ticket trigger renumbers any duplicate.
- **Shared check-in link** `/door/[token]`: the staff member signs in to use it. *Make a new link* revokes the old one immediately.

```mermaid
sequenceDiagram
  autonumber
  participant Ph as Team phone (/door/token)
  participant DB as Postgres
  Ph->>DB: checkin_open(token)  → event, am I on the team?
  Ph->>DB: checkin_find(query)  → QR · ticket ID · phone · email · name
  DB-->>Ph: up to 8 matches (door_reg)
  Ph->>DB: checkin_mark(reg, day, via)
  DB->>DB: lock registration row (checkin_guard)
  alt already in today
    DB-->>Ph: "Already checked in by Ada at 9:14"
  else
    DB->>DB: append checkin_log {day, at, byId, via}
    DB-->>Ph: ✅ Welcome
  end
  Ph->>DB: checkin_walkin(name, phone) → new ticket
  Ph->>DB: checkin_stats() → in / registered / walk-ins
```

| ID | Requirement |
|---|---|
| CHK-1 | Many phones check people in at once, and no registration is let in twice on the same day. |
| CHK-2 | Each check-in records the day, time, who did it and how (`qr`, `ticket`, `phone`, `email`, `name`, `walkin`). |
| CHK-3 | QR scanning uses `BarcodeDetector`, falling back to `jsqr` (iPhone). The camera needs HTTPS. |
| CHK-4 | Duty members see their duties on Home (`duty-` notices). |

---

## 10. Finance: offerings & fund requests

### 10.1 Offerings

```mermaid
flowchart LR
  CNT[Usher counts by offering type<br/>optional witness · currencies] --> REV[Finance view]
  CNT -->|correction| COR{Lead pastor approves?}
  REV --> LOD[Lodging: transfer · deposit · POS<br/>proof · shortfall flag]
  TR[Transfers in: totals only,<br/>no giver names] --> REP[Reports & monthly trends]
  LOD --> REP
```

- Offering types are defined by the pastor; a project can have a target. Ushers count only the types marked for them.
- Income can be recorded per branch or at HQ.

### 10.2 Fund requests

**Head of department first (round 12).** A request a member raises for a department starts at `department`:

```mermaid
flowchart LR
  M[Member raises it<br/>for a department] --> H{Head of department<br/>the admin if none}
  HD[Head raises it] --> R
  H -->|send back| M
  H -->|decline| X[Declined]
  H -->|church finance| R[The church's route below]
  H -->|event committee| C[Committee → finance → Lead Pastor]
```

| ID | Requirement |
|---|---|
| FND-1 | Everyone in a department (heads, assistants, members, units) can raise a request for it; anyone who isn't its head goes to the head first. |
| FND-2 | Nobody moves on their own request at any stage. If nobody else is left at that stage, the next in line does it. |
| FND-3 | `fund_guard` checks every insert and update: the starting stage, each step and who takes it, what was asked for (changeable only after it's sent back, by whoever raised it), payments, the report, and the history (append only). |
| FND-4 | A request may refer to approved equipment (`equipmentIds`, `equipmentPurpose`) and keeps a copy of each item. |
| FND-5 | Whoever has handled a request can still see it. |
| FND-6 | `delegatedToId`: when the admin stands in for a missing head or reviewer, they can pass it to the right person. |

The church picks one of three **routes**:

| Route | Flow |
|---|---|
| 1 | Requester → **Pastor** → paid |
| 2 *(default)* | Requester → **Finance** review → **Pastorate** → paid |
| 3 | Requester → **Finance** approves and pays up to a limit; above the limit → Pastor |

- A request has line items (quantity × unit, department, receipt), a date or timeline it's needed by, and can be a refund of money already spent.
- It can be paid in parts, then **retired** with a spending report and any money returned, then closed.
- Finance can be limited to named **reviewers**, and balances can be hidden from the finance team. Budgets can be set per department.

---

### 10.3 Equipment (round 12)

`equipment` (church, department, status, who added it, data). Ministry › Equipment, and a tab on each department.

```mermaid
stateDiagram-v2
  [*] --> pending: member adds
  [*] --> approved: head adds
  pending --> approved: head approves
  pending --> returned: sent back
  returned --> pending: sent again
  pending --> rejected
  approved --> approved: member's change waits for the head, the head's is at once
  approved --> retired
  retired --> approved: listed again
```

| ID | Requirement |
|---|---|
| EQP-1 | Name, brief note, then "Add more details": model and serial number, size, condition, quantity, location, cost, warranty, photo, own rows. Placeholders follow the department's tag, then its name. |
| EQP-2 | A member's item or change waits for the head; the old version stays until then (`data.pending`). Enforced by `equipment_guard`. |
| EQP-3 | Retired, never deleted (no delete policy). Everything is in the activity log (`equipment_log`). |
| EQP-4 | Seen by the department (and its units), its heads, finance, the pastorate and the admin. |

### 10.5 Resources › Budgets (round 13)

Budgets moved from Services to a new **Resources** menu with Equipment. Workers see **Raise a budget**; anyone who reviews at some stage (heads and assistants, committee reviewers, finance, the admin, pastors, whoever stands in) sees **Budgets** (`reviewsBudgets`). Old `/funds` links redirect to `/budgets`.

```mermaid
flowchart LR
  W[Worker] -->|programme or general| H[Head of department]
  H -->|edit, combine, label| C{Programme?}
  C -->|yes| CM[Committee head and assistant]
  C -->|no| F[Finance]
  CM -->|approve each department, compile| F
  F -->|admin informed| P[Pastor in charge]
  P -->|above the limit| L[Lead Pastor]
  P --> PAID[Paid]
  L --> PAID
  CM -. send back .-> H
  F -. send back .-> H
  H -. changes asked .-> W
```

| ID | Requirement |
|---|---|
| BUD-1 | **Raise a budget** starts with *For a special programme* or *For general church operations*. A worker's budget goes to their head only. |
| BUD-2 | The worker sees four states only: *With your head*, *Your head asked for changes*, *Accepted by your head*, *Not accepted* (`workerState`). Nothing after the head, unless the head passes them the receipts. |
| BUD-3 | Changes asked: the head's minute, comments on lines and suggested figures the worker accepts one by one (`asks`). The head can also **edit and accept**; the worker sees what changed (`edits`). |
| BUD-4 | The head **combines** workers' budgets going the same way into one department budget (`combinedBy: "head"`, grouped by worker, identical items can be merged), labels it *Urgent* (reason needed), *Normal* or *Can wait*, and can **ask a worker to prepare one** (`budget_tasks`). |
| BUD-5 | Programme budgets go to the committee's head and assistant (and Finance Lead), who **approve each department's budget into the event budget**, send it back to its head, or reject it, then **compile** the approved ones and send them to **Finance, Admin or both**. Finance approves; the admin is informed unless they handle finance. Late needs go as a **supplementary** budget. |
| BUD-6 | Anything sent back by the committee, finance or a pastor returns to the **head**, never the worker (`fund_from_worker`). |
| BUD-7 | The **pastor in charge of finance** approves at the pastor's stage; above `leadLimit` the Lead Pastor gives the final approval (`pastorOk`). Event budgets stay with the Lead Pastor. |
| BUD-8 | Event money is paid to the committee in one sum or to each department its part (`finance.eventPayout`). |
| BUD-9 | **Equipment lines**: any line can be switched to equipment (Buy, Repair, Replace, Rent, Service) and linked to a listed item; Traqi suggests the link when a line matches one. After payment: add what was bought, retire what was replaced, track rentals, mark repairs. |
| BUD-10 | **Smart, without AI**: price memory with dates and *similar item* labels; "we already have this" with a reason to buy more; combining help; deadline realism from how long approvals usually take; stuck budgets; **money going out** (outflow only); optional allowances (monthly, quarterly or yearly, with carry-over; event budgets outside); quiet flags for finance and pastors (information only, *Checked, it's fine*); plain summaries; start from last year's event budget; planned against actual and cost per person. |
| BUD-11 | The spending report starts filled in from the approved budget; differences and the balance to return are worked out. |

### 10.6 Equipment, issues, stock-taking and borrowing (round 13)

| ID | Requirement |
|---|---|
| EQP-5 | **Condition is a label** shown everywhere: ✨ New, ✅ Good, 🟡 Fair, 🔧 Needs repair, 🛠️ Under repair, ⛔ Not working, ❓ Missing (colour and icon). New items need a name, a condition and a quantity (`equipment_condition_check`). |
| EQP-6 | Adding items: suggestions as you type, *Keep as one set* or *Track each one*, *Add another like this*, *Add several*, add from a paid budget, the last location remembered. After about two months as New, the head is asked "Still new?". |
| EQP-7 | **Log an issue**: item, condition now, description (and when/where last seen if missing), photo, a suggested solution and/or a budget. The head accepts (the label changes), sends back or rejects (`equipment_issues`). Duplicate, warranty and repair-history hints. |
| EQP-8 | **Stock-taking** every quarter by default (the admin changes it; a department can have its own), counted from the last one; a phone checklist (found, missing or moved; condition; quantity); the head confirms and the list updates; *last checked*; handover stock-takes (`stock_takes`). |
| EQP-9 | **Borrowing inside the church**: a worker asks, their head approves, the lending head approves; the admin is informed. **External** (leaves the church, or to a person): the owner's head endorses, the admin approves (the Lead Pastor too above `leadAbove`); guarantor for non-members; *ID seen* (no number stored); signature at handover; a **gate pass** with a QR code scanned by Security or a chosen team (`gate_pass`, every scan logged); bookings never clash; overdue reminders (`equipment_loans`). |

### 10.4 When there is no head (round 12)

`headFor` (`src/lib/heads.ts`) and `head_for` in the database: the unit's head, else its department's head, else the admins, else the Lead Pastor, else a pastor; never whoever raised it. Used for equipment, the department stage and committees with no reviewer. The same idea applies to joining a department (admin as well as pastors), welfare minutes (a department or the Welfare team with no head) and assigning first-timers (no follow-up head).

---

## 11. Pastoral care: welfare, counselling, prayer

### 11.1 Welfare routing

```mermaid
flowchart LR
  RQ[Request raised<br/>by self or leader] --> RT{Who is asking?}
  RT -->|worker| DH[Department head minutes]
  RT -->|member| WF[Welfare minutes]
  RT -->|leader / private| PS[Pastorate]
  DH --> WF --> PS --> LP{Lead pastor decides<br/>≤ approval limit?}
  LP -->|approved| DL[Delivering] --> GV[Given] --> CL[Closed]
  LP -->|declined| DC[Declined]
```

- Each minute records the role, the text, a suggested support and an amount. **Private** requests skip the department. There is a monthly summary.

### 11.2 Counselling
- Requests carry an urgency (urgent, soon or convenient), tags and a description. The description is stored in `counsel_private` and only the person, the handler and the pastor can read it.
- Status: new → forwarded → scheduled (in person, virtual or phone) → referred → done or cancelled.
- The pastor sets up **delegates** (manage, approve, reply, reassign) and can **refer** a case, for example a marriage case to the **Family Life head**.

### 11.3 Prayer
- Members send requests, which can be anonymous. They are seen by the lead pastor, pastors, Membership Ministry and anyone the lead pastor adds (`sees_prayers`). Readers tap "Prayed". Prayer requests are **never downloaded**.

---

### 11.4 Testimonies (round 13)

| ID | Requirement |
|---|---|
| TST-1 | Anyone shares from Home (also for a child or someone else): one-sentence summary, up to two labels, the story as words **or** a voice note (recorded in Traqi, mono about 24 kbps, up to 3 minutes; WhatsApp-style uploads up to 2 MB), what triggered it (a past programme, a Sunday's prophetic word, a pastor's words, an answered prayer, other), and one sharing choice: share it myself, read with my name, read without my name, or pastors only. |
| TST-2 | The admin and the pastorate see every testimony; members see their own (`testimonies`). Voice notes are private (`voice` bucket, signed links). |
| TST-3 | The admin or a pastor schedules it to a service, or to a programme's **day and session**, only on days the person registered to attend; not registered: the message carries the registration link. The limit of live sharers per service is the church's. |
| TST-4 | The person confirms, or says they can't and suggests another date; it goes back to whoever scheduled it. Reminders before the day; an alert when a slot isn't confirmed. |
| TST-5 | Reading scripts (names removed when anonymous, phone numbers always), an A4 PDF of the chosen testimonies sorted by date and label, *Celebrated / followed up*, updates. |
| TST-6 | Fruit: *Testimonies this month* in the leadership meeting, per programme in its report, by Sunday and by pastor. Visitors share at `/testify/{church}`, become first-timers and are invited to fill the membership form. |

## 12. Classes, courses & Family Life

```mermaid
flowchart LR
  PR[Programme<br/>batch or rolling · mode · modules] --> SS[Sessions<br/>teacher · recording]
  PR --> EN[Enrolments]
  SS -->|Join class button records attendance| ATT[(attendance)]
  EN -->|completeAfter reached| CERT[Certificate<br/>PDF · PNG · JPEG<br/>signers with signatures]
  CERT -->|stageOnComplete| JR[Journey stage]
```

| ID | Requirement |
|---|---|
| CLS-1 | Each church names its course and its parts (default: Course and Lesson). A course can require another first (prerequisite). |
| CLS-2 | Recorded sessions can count toward completion. The course page shows progress and drop-off. |
| CLS-3 | **Owner**: `training` (default) or `family`. Edits by anyone other than the owner wait for the owner's approval (`pendingEdit`). |
| CLS-4 | **Couples' courses**: both partners enrol separately (`partnerId`) and share one certificate. |

### 12.1 Family Life head: what they see

```mermaid
flowchart TB
  FLH((Family Life head)) --> FAG[Families at a glance<br/>singles · couples · children · others]
  FLH --> CRS[Marriage Preparation couples<br/>Parenting with Purpose]
  FLH --> ANN[Wedding anniversaries<br/>in Messages]
  FLH --> DIR[Whole church directory]
  FLH --> CSL[Referred marriage counselling cases]
  FLH --> CMT[Event committees they lead<br/>e.g. Couples' Dinner]
  FLH --> DMT[Department monthly meeting + RSVPs]
```

---

### 12.2 Children and family (round 13)

| ID | Requirement |
|---|---|
| FAM-1 | Households with roles (head, spouse, child, dependant, other) and family links (spouse, parent, guardian, sibling; `relationships`). A link to an adult with their own account waits for them to confirm. A spouse not in the church is a light record (`outsider`). |
| FAM-2 | **My family** on Home: members add children (into their home) and a spouse (`add_family_member`). The profile shows the **family tree** (grandparents, parents, spouse, siblings, children, grandchildren). Family Life counts real couples from spouse links and groups parents (toddlers, teens), single parents and widowed parents. |
| FAM-3 | A child's record: age, age group (Crèche 0–2, Toddlers/Beginners 3–5, Juniors 6–8, Pre-teens 9–12, Teens 13–17; the church renames them and can set each group's teachers' unit), school class, milestones; **safety** (allergies, medical notes, who may collect them; `child_safety`); **custody** notes (`child_custody`). |
| FAM-4 | Who sees what: parents everything about their own children; the Lead Pastor and the Children's Church head everything; whoever oversees Children's Church (its overseeing pastor, or the heads of the department that supervises it, often Family Life) the full view; the pastorate, admin and Family Life head basic and family; teachers of the age group allergies and pickups; the check-in team an allergy icon; everyone else nothing. Custody notes: the Lead Pastor, the Children's Church head, who wrote it, and whoever the Lead Pastor shares it with. |
| FAM-5 | **Emergency**: a pastor or the Family Life head opens a child's medical notes with a reason; it's logged and the parents are told (`child_emergency`). |
| FAM-6 | **Children's check-in** with pickup codes (stickers, the parent's phone, or both); brothers and sisters share a code; no match, no release; "Call parent to the door" (`child_checkins`). |
| FAM-7 | Events: register children with you (they use your number, with their age); children by age group and day on the event page. Teens (13–17) get their own login from a parent (`invite_my_child`); at 18 the admin makes them their own adult record. |

## 13. Messages, notifications & email

| ID | Requirement |
|---|---|
| MSG-1 | Birthdays and anniversaries list who already sent wishes ("already sent by"), so a person isn't greeted twice. |
| MSG-2 | Messages (Messages, then **Announcements and emails**; heads of department see it as *Announcements*) go to everyone, a department, a stage, a course, an event, **chosen people**, or **email addresses typed in by hand** (people not on Traqi), starting on *Chosen people or email addresses* so nothing goes to the whole church by default, by **Email**, **In Traqi** and **WhatsApp**, one or more at once. The pastorate, the admin and `messages.bulk` send to anyone; a head only to their own department (checked by the server and by the `announcements` rules). Email from Messages goes **at once, at any hour**; between 10:00 PM and 6:00 AM the sender may switch on *Hold the email until 7:00 AM* (quiet hours still apply to automatic emails: reminders, daily and monthly). A message is never sent twice (`email_log.ref`, `inbox.message_id`). Round 15. |
| MSG-2a | **Email**: sent by the server (`/api/messages/send`) through Resend's batch API from the church's own address, one personal copy each, in one of six designs: Bulletin (headings and lists), Pastor's letter (serif, signed with the sender's initials), Simple note (plain, with a coloured edge), Event invite (a Save the date card with date, time and place, and Register and Add to calendar buttons), Celebration (a bright *Let's celebrate!* card), and **Blank** (plain text only: no header, footer, colours or Traqi line). Every designed email has the **same fixed header**: the church's logo (only if it uploaded one; otherwise no picture at all), its name and address on white, beside a geometric panel of diagonal bands in its **primary and secondary colours**, over a two-colour bar. And the **same fixed footer** in the church's deep colour: logo (if any) and name, address, phone and email each with an icon, **social icons** (Instagram, YouTube, Facebook, X), an *Explore our church page* button in the secondary colour, rounded bands in the corner, and **Sent with Traqi** with the Traqi logo as its last line. The pictures (panel, bands, icons) are PNGs drawn in the church's colours by `/api/email/art/[kind]` (`src/lib/email/art.ts`), because most email apps don't show SVG. The **subject is not repeated** inside the email. **Everything between header and footer is the sender's**: picking a design fills the message box with a starting greeting (*Hello {first_name},*) and sign-off, which they change freely. The text is styled on one type scale (`src/lib/email/designs.ts`; sizes and line heights in pixels so every email app lines things up the same): the greeting is bold, `# Heading`, `## Heading` and short lines ending in `:` become headings, `- ` or `1.` lines become bullet or numbered lists with the marker centred on the first line, `Label: value` lines get a bold label, quoted lines and Bible references become a quote card, `**bold**` and `_italic_` work, links and emails become clickable, and the sign-off is set apart. **Placeholders** are filled however they are written (`{first_name}`, `{First Name}`, `{{first_name}}`, `{name}`; `{church_name}`), so none goes out unfilled. **The preview is the email that is sent**: both come from the same `messageEmail`, and the preview shows the first person who will get the email (a typed-in address that belongs to someone in the church gets their name, in the preview and in the email; an unknown address is greeted as *friend*). The email preview has **Desktop** and **Mobile** views, drawn at the real width and scaled to fit. **Emails it goes to**: with Email ticked, the composer lists every address the message will reach (name and email, once each, scrollable) and how many have no email address. Sending to **more than 10 email addresses asks once more**. Replies go to the church's Reply-To. |
| MSG-2b | **The church's email address** (Settings, then Email): `Name <handle@traqi.church>`, e.g. *The Heirs Church <heirs@traqi.church>*. Neither part has to match the registered name. Handles are unique across Traqi, 2 to 40 lowercase letters, numbers, dots or dashes; words like admin, support and hello are kept back. New churches start with their slug. Only the lead pastor or `roles.manage` changes it (`/api/email/sender`). Each sender may set **their own sending name** (`prefs.emailName`, e.g. *Pastor Tunde Bello*), which replaces the church's name in front of the address when they send. Reminders and leader emails always use the church's name. |
| MSG-2e | **Delivery** (each message in *Sent before*, then *Delivery*): every email with its latest state and time: *Not sent* (with the reason: sending off, daily limit, refused), *Sent, waiting for delivery* (✓, Resend accepted it), *Delivered* (✓✓, with the time the recipient's provider received it), *Delayed*, *Not delivered* (bounced, with the reason), *Delivered, marked as spam*. Resend reports these through a signed webhook (`/api/email/webhook`, `RESEND_WEBHOOK_SECRET`); `email_log` keeps `resend_id`, `delivered_at`, `event_at`. In Traqi shows who has the message and when they read it (`message_delivery`). Opens aren't tracked (tracking is off so emails don't look like spam). |
| MSG-2c | **WhatsApp** stays manual and free: after sending, a send list with one button per person opens WhatsApp to their number with the message written for them, plus *Copy for broadcast or group*. Automatic WhatsApp (Meta's Business Platform) is not built. |
| MSG-2d | **Saved texts**: message templates in the *Announcements and messages* category, each for any way or one (Email, In Traqi, WhatsApp). Pick one to start; *Save this text* keeps the current one (for the church with `messages.bulk`, otherwise as yours). |
| MSG-6 | **The Inbox** (`inbox` table): every person's messages, as conversations. The pastorate, the admin and heads find it as the **third tab of Messages** (Celebrations, Announcements and emails, Inbox, Your notifications); members and workers as the **last tab of People** (People, Connect, Department, Niche, Inbox). A message icon with the unread count sits beside the bell. **Any member can message any other adult in the church** on Traqi (found with the people search), and reply. **WhatsApp** shows only when the round 14 rules already give that viewer the person's number. The database sets the sender's name and the time, allows only *read* to change, keeps messages to the two people in them, and stops more than 30 messages an hour from one person. |
| MSG-3 | **WhatsApp templates** by category, with versions, church defaults and personal favourites. They are used on every WhatsApp tap. |
| MSG-4 | **In-app notices** are worked out from the data (`notificationsFor`), and seen keys are kept per device. Prefixes include `cmt-` (committee appointment), `cmm-` (committee meeting), `duty-` (event duty) and `dm-` (department meeting), plus new roles, approvals, joiners, welfare, counselling and fund requests. |
| MSG-5 | Each person sets their own notification choices: announcements, nudge emails, report emails, all email. |

### 13.1 Scheduled emails (Lagos time)

```mermaid
gantt
  dateFormat HH:mm
  axisFormat %H:%M
  title Daily email schedule
  section Quiet hours
  No sending           :crit, 00:00, 6h
  section Morning job
  Daily staff email · Monday summary · event reminders :07:00, 30m
  section Evening job
  Month-end report (last day only) :20:00, 30m
  section Quiet hours
  No sending           :crit, 22:00, 2h
```

- Emails carry **counts only**, never care notes, welfare details or prayer requests.
- Sending stops before the daily limit (`EMAIL_DAILY_CAP`, else 100 a day on Resend's free plan). While `EMAIL_SENDING` isn't `on`, every email is logged in `email_log` as *skipped*.
- Round 16: every email (daily, Monday, brief, month-end, event reminders, tests and messages) comes from the church's own address with Reply-To. The 7:00 AM job also sends messages held back by quiet hours.

---

### 13.2 Drifting away and the weekly pastor's brief (round 13)

- **Drift warning** (`drift.ts`): attendance against the person's own usual pattern, missed department meetings, a class with no progress in a month, unanswered calls; a recent testimony counts the other way; a recent welfare need raises care priority. Levels: *Watch*, *Drifting*, *Needs a call now*, each with plain reasons and the carer (department head, then overseeing pastor, then follow-up worker). Never children, people marked away, or people whose attendance isn't recorded. Families drifting together are shown together. Pastors see their scope; heads their own departments. `/drift`, Home cards.
- **Weekly brief** (`brief.ts`): three people to call, last Sunday in a line, new testimonies, one department to check on, what's waiting on them, what's coming up. On every pastor's Home, and by email on Mondays at 7:00 AM (`email_brief`, kind `brief`).

## 14. Public pages & links

| Path | Purpose | Data access |
|---|---|---|
| `/` | Marketing landing page (signed out); Home when signed in | none |
| `/signup` · `/start` · `/join` | Start a church; find and join one (smart search tolerates initials and typos) | `create_church`, `find_churches`, `join_church` |
| `/c/[church]` | Church page: welcome, services, map, contacts, socials, live stream, events | `church_page` |
| `/[church]/[event]` (`/e/…` still works) | Event landing page and step-by-step registration with a ticket per person | `event_page`, `register_event` |
| `/[church]/[event]/[inviter]` | Someone's invite link, with their picture if they share it. An unknown name shows the normal event page | `event_invite_card` (full name and shared picture only), `event_page` |
| `/[church]/[event]/here` | Check-in at the venue with a printed or screen code | `venue_checkin_find`, `venue_checkin` |
| `/[church]` | The church's page, a scroll presentation (`/c/[church]` points to it) | `church_page` |
| `/welcome` · `/display/welcome` | First-timer form with consent; projector QR | `welcome_first_timer` (write only) |
| `/update` | Members confirm their phone with a code, then fill in missing details | code-verified |
| `/checkin/[church]` · `/display/checkin` | Service check-in | `checkin_public` |
| `/door/[token]` | Event team check-in (sign-in required) | `checkin_*` RPCs |
| `/invite/[token]` | Link an account to a person | `redeem_invite` |

Reserved church addresses (`slug_reserved`) include system paths such as `door`.

---

## 15. Data model

### 15.1 Core entities

```mermaid
erDiagram
  CHURCHES ||--o{ PEOPLE : has
  CHURCHES ||--o{ GROUPS : has
  CHURCHES ||--o{ ROLES : defines
  PEOPLE ||--o{ ROLE_ASSIGNMENTS : holds
  ROLES ||--o{ ROLE_ASSIGNMENTS : grants
  GROUPS ||--o{ GROUP_MEMBERS : contains
  PEOPLE ||--o{ GROUP_MEMBERS : joins
  HOUSEHOLDS ||--o{ PEOPLE : groups
  PEOPLE ||--o{ CARE_NOTES : about
  PEOPLE ||--o{ FOLLOWUP_CASES : followed
  FOLLOWUP_CASES ||--o{ FOLLOWUP_CONTACTS : logs
  PEOPLE ||--o{ PLACEMENTS : "asks to join"
  MEETINGS ||--o{ ATTENDANCE_RECORDS : records
  MEETINGS ||--o{ HEADCOUNTS : counts
  MEETINGS ||--o{ SERVICE_COUNTS : offerings
  PROGRAMMES ||--o{ CLASS_SESSIONS : runs
  PROGRAMMES ||--o{ ENROLMENTS : enrols
  EVENTS ||--o{ REGISTRATIONS : receives
  EVENTS ||--o{ EVENT_NOTES : "committee notes"
  EVENTS ||--o{ EVENT_CHALLENGES : "invite challenges"
  PEOPLE ||--o{ INVITE_CODES : "invite name"
  PEOPLE ||--o{ REGISTRATIONS : invites
  GROUPS ||--o{ EQUIPMENT : owns
  EVENTS ||--o{ FUND_REQUESTS : budgets
  PEOPLE ||--o{ WELFARE_REQUESTS : needs
  WELFARE_REQUESTS ||--o{ WELFARE_MINUTES : minuted
  PEOPLE ||--o{ COUNSEL_REQUESTS : asks
  COUNSEL_REQUESTS ||--|| COUNSEL_PRIVATE : details
  PEOPLE ||--o{ PRAYER_REQUESTS : sends
  PEOPLE ||--o{ MEETING_RSVPS : answers
  OUTREACHES ||--o{ OUTREACH_CONTACTS : meets
  CHALLENGES ||--o{ OUTREACH_CONTACTS : counts
```

### 15.2 Tables

| Group | Tables |
|---|---|
| Tenancy & access | `churches`, `platform_owners`, `roles`, `role_assignments`, `invites` |
| People | `people`, `households`, `groups`, `group_members`, `placements`, `care_notes`, `activity_log`, `circles`, `circle_members`, `circle_links` (round 14) |
| Follow-up & outreach | `followup_cases`, `followup_contacts`, `outreaches`, `outreach_contacts`, `challenges` |
| Gatherings | `meetings`, `attendance_records`, `headcounts`, `absences`, `meeting_rsvps` |
| Classes | `programmes`, `class_sessions`, `enrolments` |
| Events | `events`, `registrations`, `event_notes`, `event_challenges`, `invite_codes` and `invite_faces` (server only) |
| Money | `service_counts`, `lodgements`, `transfers`, `fund_requests`, `equipment` |
| Care | `welfare_requests`, `welfare_minutes`, `counsel_requests`, `counsel_private`, `prayer_requests` |
| Communication | `message_templates`, `announcements`, `wishes`, `church_invites`, `email_log` (with `ref`), `inbox` (round 16) |
| Audit & feedback | `download_log`, `app_feedback` |

Committee, duty teams, check-in link and day plans live inside `events.data`. Each registration's check-in log lives inside `registrations.data`.

### 15.3 Key database functions

| Area | Functions |
|---|---|
| Identity | `my_person`, `my_churches`, `is_lead`, `is_pastor`, `is_owner`, `has_perm`, `is_church_member`, `leads_group`, `heads_tag`, `assistant_has` |
| Sign-up & joining | `create_church`, `slug_available`, `slug_reserved`, `find_churches`, `search_churches`, `join_church`, `merge_joiner`, `claim_person`, `redeem_invite` |
| Follow-up | `auto_assign_case`, `auto_assign_contact`, `best_follower`, `follow_team`, `sees_cases`, `outreach_staff`, `challenge_staff`, `join_challenge` |
| Care | `welfare_staff`, `is_welfare_head`, `counsel_pastor`, `counsel_helper`, `sees_prayers` |
| Events | `event_page`, `register_event`, `new_ticket`, `event_ticket_prefix`, `next_event_ticket`, `events_publish_guard`, `event_feedback`, `committee_picker`, `on_committee`, `committee_can`, `on_duty`, `event_checkin_staff`, `event_manager` |
| Check-in | `checkin_public`, `start_session`, `checkin_open`, `checkin_find`, `checkin_do`, `checkin_mark`, `checkin_walkin`, `checkin_stats`, `checkin_guard`, `door_reg` |
| Invites | `invite_code_for`, `event_inviter`, `event_invite_card`, `my_invite_code`, `my_invite_card`, `my_faces`, `share_my_face`, `set_my_face`, `invite_attrib`, `my_invite_asks`, `answer_invite`, `set_inviter`, `invite_people`, `event_editor`, `intl_phone`, `phone_key` |
| Invite challenges | `event_leaderboard`, `my_challenges`, `challenge_rows`, `challenge_regs`, `event_challenge_guard` |
| Standing in for a head | `head_for`, `acts_as_head`, `is_head_of`, `group_has_head`, `committee_for`, `acts_for_committee`, `church_role_people` |
| Finance & equipment | `finance_staff`, `fund_guard`, `fund_start`, `fund_finance`, `fund_pastors`, `equipment_guard`, `equipment_log` |
| People directory (round 14) | `people_directory`, `connect_suggestions`, `set_circle_settings`, `in_circle`, `leads_circle`, `runs_connect`, `runs_niches`, `manages_circle`, `circle_guard`, `circle_member_guard`, `dir_rank`, `is_key_person`, `shares_dept`, `shares_connect`, `heads_anything`, `sees_all_people` |
| Guards | `people_self_guard`, `role_change_guard`, `role_perm_guard` |
| Email & owner | `email_recipients`, `email_summary`, `email_event_reminders`, `lagos_today`, `owner_stats`, `set_church_verified` |
| Messages (round 16) | `sends_messages`, `heads_group`, `can_message`, `inbox_guard`, `set_email_handle`, `message_delivery` |

### 15.4 Migrations

| File | Adds |
|---|---|
| `0001_foundations` · `0002_review_fixes` | Churches, people, groups, roles, RLS foundations |
| `0003_signup_and_welcome` | Church sign-up, welcome form |
| `0004_v1_features` | Data tables: meetings, attendance, welfare, classes, events, finance, messages |
| `0005_storage_and_fields` | Storage buckets, custom fields |
| `0006_round2` · `0007_roles_journey` · `0008_prayer_and_downloads` · `0009_events_v2` · `0010_email` | Round 2 (bundled as `traqi-database-round-2.sql`) |
| `0011_people_and_teams` | Round 3: join decisions, roll call, outreach |
| `0012_round4` | Round 4: faster sign-in, service jobs, auto-assign, challenges, invitations, funds, counselling, finance roles |
| `0013_event_management` | Round 5: committees, tickets, check-in RPCs, budget guard, `event_notes`, `meeting_rsvps` (also `traqi-database-round-5.sql`) |
| `0015_event_member_join` | Round 7: `event_member_status` and `register_event_member` (also `traqi-database-round-7.sql`) |
| `0016_round8` | Round 8: members join as Member, one Sunday code, worker requests, event page media, ticket types, check-in at the venue, church page (also `traqi-database-round-8.sql`) |
| `0017_round9` | Round 9: members keep access, removed entries erased after 30 days, smarter first-timer form, 15 MB videos (also `traqi-database-round-9.sql`) |
| `0018_round10` | Round 10: invite names and links, who invited whom, face cards, phone numbers with country code (also `traqi-database-round-10.sql`) |
| `0019_round11` | Round 11: `event_challenges` and the boards (also `traqi-database-round-11.sql`) |
| `0020_round12` | Round 12: `equipment`, `fund_guard`, standing in for a missing head (also `traqi-database-round-12.sql`) |
| `0021_round13` | Round 13: branch privacy, households, budgets (`fund_guard` v2, `budget_tasks`), equipment issues, stock-takes, loans and gate passes, testimonies and voice notes, family links, child safety, custody and check-ins, the weekly brief email (also `traqi-database-round-13.sql`) |
| `0022_round14` | Round 14: Connect groups and Professional Niches (`circles`, `circle_members`, `circle_links`), the people directory with phone rules and search (also `traqi-database-round-14.sql`) |
| `0023_round15` | Round 15: altar calls (`altar_calls`, `altar_responses`, `pledges`, the public response form), celebration cards (`card_photos`, `card_requests` with no-login photo links, `celebration_cards`, `card_prefs`) (also `traqi-database-round-15.sql`) |
| `0024_round16` | Round 16 (Messages): each church's email address (`churches.email_handle`, `email_name`, `email_reply_to`), `email_log.ref`, delivery (`email_log.resend_id`, `delivered_at`, `event_at`, `message_delivery`), the `inbox`, and who may send and read messages (also `traqi-database-round-16.sql`) |
| `0025_round17` | Round 17 (Outreach link): `outreach_volunteers`, the outreach link functions (`outreach_lookup`, `outreach_open`, `outreach_join`, `outreach_capture`, `outreach_mine`), outreach and flyer tags on registrations, tickets and Maybe reminders by email, unranked outreach and Direct lines on the ladder board (`challenge_board_rows`) (also `traqi-database-round-17.sql`) |
| `0026_round18` | Round 18 (outreach form): `outreach_capture` acts on a second meeting (Coming registers, a new prayer point is kept) and sends prayer to `prayer_requests`; `outreach_seen` (already met?) (also `traqi-database-round-18.sql`) |
| `0014_event_form_names` | Round 6: `register_event` saves first and last name and the alternative number, and requires email (also `traqi-database-round-6.sql`) |

---

## 16. Non-functional requirements

| Category | ID | Requirement |
|---|---|---|
| 🔐 Security | NFR-S1 | Row-level security on every table. Public pages only reach security-definer functions that return what the page needs. |
| | NFR-S2 | The secret key exists only in server environment variables, never in the browser or the code. |
| | NFR-S3 | Confidential data (care notes, welfare minutes, counselling details, prayer) is kept apart, is never exported and is never emailed. |
| | NFR-S4 | Consent is recorded for people added by public forms and outreach. |
| | NFR-S5 | The activity log is append-only, and downloads are logged with who, what and how many rows. |
| ⚙️ Integrity | NFR-I1 | Tickets are unique per event and handed out under a lock. Check-ins lock the row, so nobody is let in twice. |
| | NFR-I2 | Approval order (roles, events, funds) is enforced by database triggers, not only by the app. |
| 📱 Usability | NFR-U1 | Mobile-first: bottom tabs, a floating "Add first-timer" button, touch-friendly roles screen, one-tap call and WhatsApp. |
| | NFR-U2 | The church uses its own words (e.g. "Guest" for first-timer), its own colours (with contrast checked) and its own heading style. |
| | NFR-U4 | Text always has strong contrast against what is directly behind it. Fixed or floating bars (like the homepage header) carry their own background instead of relying on the section under them. |
| NFR-U3 | Plain, friendly language. Dates in Lagos time. |
| ⚡ Performance | NFR-P1 | Sign-in loads the church in one trip. Saves write only what changed. |
| | NFR-P2 | The church's colours paint first, with no flash of the default theme. |
| 🌐 Availability | NFR-A1 | Offline page cache. A dropped connection keeps the last copy on screen. |
| 🧪 Quality | NFR-Q1 | `npm test` must pass (381 tests) and `tsc` must be clean before release. Every saved field must be a real database column (`tests/db-columns.json`). |
| 📈 Scale | NFR-X1 | Multi-tenant by `church_id`, with branches and regions for networks. Plans by member count (free in early access). |

---

## 17. Deployment, configuration & testing

### 17.1 Release pipeline

```mermaid
flowchart LR
  DEV[Local: npm run dev] --> T[npm test · tsc]
  T --> SQL[Run round SQL in<br/>Supabase SQL Editor]
  SQL --> GH[Push src · supabase · tests ·<br/>package.json + lock to GitHub]
  GH --> VC[Vercel builds & deploys]
  VC --> CHK[Check list in DEPLOY-ROUND-N.md]
```

Always run the database update **before** deploying code that needs it. Each round has a `DEPLOY-ROUND-N.md` guide.

### 17.2 Environment variables

| Name | Purpose | Needed for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project address | Live mode |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (safe to be public) | Live mode |
| `NEXT_PUBLIC_APP_URL` | Live address for links in emails | Email |
| `NEXT_PUBLIC_SITE_URL` | The live address (`https://traqi.church`): official event links, QR codes and share pictures | Events, landing page |
| `NEXT_PUBLIC_DEMO_URL` | Optional "Try the sample church" button | Landing page |
| `SUPABASE_SECRET_KEY` | Server-only secret key | Scheduled emails |
| `CRON_SECRET` | Authenticates Vercel Cron | Scheduled emails |
| `RESEND_API_KEY` · `EMAIL_FROM` · `EMAIL_SENDING` | Email provider, fallback sender for system emails, on/off switch | Sending email |
| `EMAIL_DOMAIN` | The verified sending domain (default `traqi.church`); churches send as `handle@EMAIL_DOMAIN` | Sending email |
| `EMAIL_DAILY_CAP` | Emails a day before Traqi holds the rest (default 100; e.g. 1600 on Resend Pro) | Sending email |
| `RESEND_WEBHOOK_SECRET` | Signing secret of the Resend webhook pointing at `/api/email/webhook` | Delivery ticks |

Without the two Supabase values the app runs in **demo mode**.

**On localhost** the values live in `.env.local` (never uploaded: `.gitignore`; `.env.example` lists every setting). With them, localhost signs in with **real accounts**: you type the email and password (your own, or a Graceville test login) or use Google; there is no people picker. The sign-in page shows a localhost-only note saying whether it is on real data or, if the key is missing, on demo data and how to switch (DEV-1).

### 17.3 Tests

| Suite | Covers |
|---|---|
| `tests/access.test.ts` | Care notes, welfare, branch pastors, assistants, approvals, end dates |
| `tests/domain.test.ts` | Journey, probation, auto-assignment, Ask Traqi spelling tolerance, downloads |
| `tests/round2.test.ts` · `tests/round4.test.ts` | Events, emails, Lagos scheduling, funds, counselling |
| `tests/events-mgmt.test.ts` | Committee rights, tickets, check-in lookup, briefing, RSVP, T-shirt dropdown, compulsory fields and names (19 tests) |
| `tests/event-join.test.ts` | Names from Google, the return link, answering Gender from "I am", a ticket open the first time only |
| `tests/birthday.test.ts` | Day-month birthdays, 29 February, years staff record, days to the next birthday |
| `tests/live.test.ts` + `db-columns.json` | Every saved field is a real database column |
| `tests/invites.test.ts` | Invite names, which link is copied for each role and place, matching (exact, close, swapped, tie, none), answers and corrections, phone numbers, placeholders, landscape themes |
| `tests/challenges-equipment.test.ts` | Boards and overlapping challenges, who runs them, equipment steps, fund stages, the admin standing in |
| `tests/sql/*.test.ts` | **The real migrations in an in-memory Postgres (PGlite):** backfill, names never reused, privacy rules per role, forged stages refused, each file run twice, round files equal to the migrations, the demo church loads |
| `tests/chat-links.test.ts` | Group links: recognising WhatsApp and Telegram, tidying links, names for Other, older single links |
| `tests/people-directory.test.ts` | Who sees whom and which numbers, rank order, search by title, department, group, niche and skill, address match and notices, Connect and niches never make workers, tab defaults |
| `tests/sql/round14.test.ts` | The round 14 tables and directory in Postgres: joining, one Connect at a time, WhatsApp links for joiners only, settings, scopes and phones, search, other churches |
| `tests/titles.test.ts` | Reading titles on import (Head Usher, Asst. Choir Lead) |
| `tests/setup.test.ts` · `tests/theme.test.ts` | Church setup, reserved slugs, colour contrast |
| `scripts/demo-church.test.ts` | Builds the Graceville demo SQL, the removal SQL and the logins JSON, and checks each persona's view |

**Rebuilding the demo:**
```bash
DEMO_OUT="$(pwd)/traqi-demo-church.sql" npx vitest run --config scripts/vitest.config.ts scripts/demo-church.test.ts
```
To load it: run `traqi-remove-demo-church.sql`, then `traqi-demo-church.sql`, after the latest round's SQL.

**Updating a Graceville demo that is already loaded, without removing it** (keeps every change made while testing):

| File | What it adds | How it finds people |
|---|---|---|
| `traqi-demo-add-family-life-login.sql` | Only the `family.life@graceville.example` sign-in, linked to the Family Life head | The Family Life department's leader (or Ronke Adeyemi by name) |
| `traqi-demo-add-family-life.sql` | Family Life content: marital statuses (only where blank), married couples' homes and anniversaries (only for people without a home), Marriage Preparation and Parenting with Purpose courses with classes, couples and attendance, a referred marriage case, the Couples' Dinner goals and committee (only what the event lacks), the Family Life team meeting and RSVPs | Name and phone, then name alone if unique; stops and changes nothing if anyone is missing |

Both are safe to run more than once and need rounds 5–7 first. The content file is built from the freshly built demo SQL with `node scripts/demo-family-life.mjs`.

### 17.4 Project layout

```
src/app            screens (Next.js App Router): (app)/ signed-in, public routes, api/cron
src/components     shell, UI kit, feature components
src/lib            types, rules (access, domain, funds, event-mgmt, journey), store, live sync, seed data, email
supabase/          database migrations 0001 → 0022
tests/ scripts/    unit tests, demo church builder
preview/           single-file click-through preview (npm run preview:build)
```

---

## 18. Change log

| Date | Version | Change |
|---|---|---|
| 2026-12-09 | 16.3 | **Email header and footer redesign, Blank design, preview equals sent.** One header for every designed email: the church's logo (only when uploaded; no initials or empty picture otherwise), name and address beside a geometric panel of diagonal bands in the church's primary and secondary colours. One footer: contacts with icons, social icons instead of words, an *Explore our church page* button, rounded corner bands, and *Sent with Traqi* with the Traqi logo inside the footer (the *You're getting this…* and *Choose which emails you get* lines are gone). The pictures come from `/api/email/art/[kind]` as PNGs so Gmail and others show them. New **Blank** design: the message as plain text, nothing else. Message text on one pixel-based type scale with proper headings and aligned bullets. Placeholders are filled however they're written. The preview now shows the first real recipient (typed-in addresses that belong to church members get their names, in the email too) and has Desktop and Mobile views. New messages start with *Chosen people or email addresses* instead of the whole church. No database change. Tests: 381 passing. |
| 2026-12-09 | 16.2 | **New email designs, and seeing who gets an email.** The five message designs were redesigned: one fixed header for all (a solid block in the church's theme colour with its logo, name and address) and one fixed footer (contacts, socials, *Sent with Traqi*); the subject is no longer repeated inside the email; the celebration keeps a bright *Let's celebrate!* card and the event invite a Save the date card with Add to calendar. Everything between header and footer is now editable: each design starts the message with a greeting and sign-off the sender can change (`designStarter` in `src/lib/email/templates.ts`), and the typed text is styled smartly (bold greeting, headings, lists, labels, Bible-verse quotes, links). In Messages the tab is now *Announcements and emails* for the pastorate and the admin; with Email ticked it lists every email address the message will go to, and sending to more than 10 asks to confirm. No database change. Tests: 378 passing (with round 15's altar calls and cards merged in). |
| 2026-12-09 | 16.1 | **Send at any hour, and delivery ticks.** Email from Messages now goes at once at any time of day; late at night the sender can choose to hold it until 7:00 AM. Each sent message has a *Delivery* view: every email shows Not sent (with the reason), Sent, Delivered with the time, Delayed, Not delivered (bounced) or Marked as spam, reported by Resend through a signed webhook (`/api/email/webhook`, new setting `RESEND_WEBHOOK_SECRET`); In Traqi shows who received it and who read it, and when. Re-run `traqi-database-round-15.sql`. |
| 2026-12-17 | 19.0 | **Round 19: smart search.** The search box finds anything and does anything, in people's own words: 37 actions (Add a first-timer, Send a message, Request funds, Church profile…), the church's events, outreaches, departments, classes and equipment, people, and the existing question answers. Synonyms, typos and Nigerian phrasing lead to the same result ("newcomer", "frist timer", "abeg I wan pray"). "How do I…" gets 2–3 steps and a Do it now button; someone who can't do a task is told who can. Only what the person's menu offers appears. Sunday mornings, event weeks, birthdays and overdue follow-ups lift what fits now; each person's most-used actions and last 5 searches are kept on their phone. While typing: the likeliest ending shows faintly, up to 5 full suggestions ("message choir" opens Messages with Choir picked), and slips are corrected. No AI, no network, no SQL. |
| 2026-12-13 | 18.0 | **Round 18: the outreach form follows the conversation.** Run `traqi-database-round-18.sql` in Supabase (after round 17). Add someone opens on First name: name, phone, WhatsApp first; then "What did they say?" (one or more); then only what those answers need (email for Coming or Maybe, children and help for Coming, prayer point for Prayer); area, gender, consent. As the phone is typed, Traqi says if someone on the team already met them. Each answer does its own job: Coming registers and sends the ticket, Prayer goes to the Prayer page ("Met at … outreach") for the people who see prayer requests, Gave their life to Christ gets new-believer follow-up and a New believers list in the report. One person calls them: Gave their life to Christ or Visiting the church first, then Prayer, then whoever registered them. Met again, the answers merge and act (a second Coming now registers them). Not interested stays a one-tap count on the main screen, outside the form. |
| 2026-12-13 | 17.1 | **One ticket everywhere.** The ticket picture is drawn by one piece of code in the browser and on the server, so the event page ticket, its Image/PDF, the ticket email and the WhatsApp preview all look the same, whether someone registered on the event page, at an outreach or from a flyer. Each ticket has its own private page (…/heirs/charisma26/ticket/CH26-00125?k=…) with Image, PDF and Send; the email shows the ticket picture and links to it, and the outreach WhatsApp message sends that link. No SQL. |
| 2026-12-12 | 17.0 | **Round 17: Outreach link.** Run `traqi-database-round-17.sql` in Supabase (after round 16). Each outreach gets a short link (e.g. traqi.church/heirs/charisma26/outreach) and a 4-digit code; anyone on the team, Traqi user or not, enters it once and adds each person met: Coming, Maybe, Visiting the church, Prayer, Gave their life to Christ, or Not interested (counted only). Coming registers them for the event straight away and emails the ticket (or a WhatsApp ticket button when there is no email), with children and what would help (reminders, transport with pick-up area, childcare). Phone and WhatsApp (same-number tick), consent, Add someone with them, duplicate check by phone, works offline, 40 entries per 10 minutes per phone. Follow-up goes to the follow-up team, the prayer team, or the person who registered them. A flyer QR tags self-registrations. The report shows counts by area and worker, needs, who came and a We missed you message. Outreach and Direct registrations show unranked on the ladder board and count for the worker only when the challenge says so. |
| 2026-12-09 | 16.0 | **Round 16: Messages: Email, In Traqi and WhatsApp, and an Inbox for everyone.** Run `traqi-database-round-16.sql` in Supabase (after round 15). Each church sends email from its own address, set in Settings, then Email (e.g. *The Heirs Church <heirs@traqi.church>*), and each sender can set their own sending name. In Messages, then Announcements, the pastorate and the admin send to chosen people, typed-in email addresses, a group or the whole church, by Email (five designs, sent through Resend), In Traqi and WhatsApp (a send list), with a preview for each and saved texts. Everyone has an Inbox: the third tab of Messages for leaders, the last tab of People for members and workers. Any member can message any other member on Traqi, and on WhatsApp when the number is already visible to them. Scheduled and leader emails also come from the church's address; quiet-hour messages go at 7:00 AM. New settings `EMAIL_DOMAIN` and `EMAIL_DAILY_CAP`. Run `traqi-database-round-15.sql`. |
| 2026-12-06 | 15.0 | **Round 15: altar calls and celebration cards.** Altar calls: Decision, Ministry and Giving templates (and the church's own), take one in three taps, screen QR with live count, usher quick add (offline), share link and an always-open link; next steps as switches (messages, follow-up within 48 hours, counselling, discipler, class, meeting, prayer team, baptism list, pledges, check-ins); followers picked by group with people unticked; even, matched or manual sharing within limits; routing to a member's own leader, to pastors for serious cases, to the children's team for under-18s; call list on Home, escalation after 48 hours and reassignment after 4 days; disciplers with a weekly guide; pledges with payments; the journey report, event briefing and weekly brief. Celebration cards: birthdays (adult, teen, child), anniversaries, salvation and baptism dates; eight designs with and without a photo in the church's colour and logo, 1080 × 1350; photo requests 7 days before with no-login links; review, hold or swap, otherwise out at 9:00; For Media lists only cards with public consent (a parent's for a child); Sunday slide. Migration 0023. |
| 2026-12-06 | 15.1 | **Card redesign and design choice.** All eight card designs redrawn (gold script and soft serif headings, adire pattern, polaroid, arched and haloed portraits, poster and jubilee layouts), each with and without a photo, in the church colour and logo; shorter default wishes. Everyone sees their real card before the day and picks a design per occasion (a parent for a child, either spouse for an anniversary), or lets the church choose. The media team sees every design on a Designs tab with a real member's card, chooses which designs the church offers, and can still change one card for the year. Switches in round 15 forms now show their words. No database change. |
| 2026-12-07 | 15.2 | **Card templates from the church's chosen flyers.** Nine templates reproduced from reference flyers (docs/card-inspiration): Big name, Spotlight, Giant Happy, Postage stamp, Gold frame and Script for birthdays; Photo panes, Big number and Wax seal for wedding anniversaries (Big number also for milestones). Without a photo every template shows the full name in lettering: never initials or an empty box. Cards carry the church logo, or the church name when there is no logo, and "Powered by Traqi". Colours follow the church colour, or a colour style the admin picks (eight presets or any colour) on the Designs tab. Choices saved under the first designs map to their nearest template. No database change. |
| 2026-12-07 | 15.3 | **Templates matched to the flyers, cut-out photos, placing the photo.** The nine templates redrawn to follow their flyers closely: the type (Luckiest Guy, Great Vibes, Mr Dafoe, Allura, Playfair Display, Bodoni Moda, Cinzel Decorative), textures (film grain, dot screen, satin folds, marbled waves, silk), ornaments (gold curls and stars, bows, wax seal, stamp edge, palm and lamp) and layouts. The person is cut out from their photo on the phone (MediaPipe selfie segmentation, Apache-2.0, served from /mediapipe; nothing is sent anywhere) and stands in front of the lettering in six templates; downloads wait for the cut-out. "Place photo" lets the person or the cards team drag, pinch or slide to zoom and move the photo for each design, and keep the background if they prefer; saved on the photo. Tapping a card opens it full width on a phone with Place photo, Design, Share and Download. No database change. |
| 2026-12-04 | 14.5 | **Team counts fixed.** Home's "Where you serve" showed "0 on the team" on the live site, because a worker can't read other people's records. The count now comes from the department's membership (the department and its units, leaders included), and teammates' names and faces come from the people directory. The department page's "people serving" is counted the same way. |
| 2026-12-04 | 14.4 | **Group links.** The church's official groups at the top of People (pastorate or admin); several group links with an About for Connect groups, niches and departments; WhatsApp, Telegram or Other with logos, recognised from the link. Demo data key `traqi-demo-v12`. Re-run `traqi-database-round-14.sql`. |
| 2026-12-04 | 14.3 | **Order: pastorate, admin, heads of department.** Heads of department now rank straight after the admin, ahead of Connect and niche leads (`dir_rank` and the app), and the full People table sorts the same way. The members' People tab drops its subtitle and shows the Membership and Follow-up heads after the admin. Re-run `traqi-database-round-14.sql`. |
| 2026-12-04 | 14.2 | **Localhost like live, and the tab icon.** On localhost, with the Supabase address and publishable key in `.env.local`, sign-in is the same as the live site (Continue with Google, email and password), with a link on the sign-in page to switch to the test data and back (kept in this browser as `traqi-local-demo`). The browser-tab icon now comes as ICO, PNG and SVG on every page, since Safari and sometimes Chrome showed no icon for the SVG alone. |
| 2026-12-04 | 14.1 | **People tab for members, trimmed.** No church-wide search box or "Find people by…" line; shows the pastors, the admin and the member's Connect lead, with their department's leaders in a fold that opens Your Department. Tabs named Your Connect, Your Department and Your Niche (always shown), each with a short description. Department membership now comes from the groups list (it wrongly said "not in a department" when the list failed). Round 14 SQL ends with a schema reload so the new functions are found at once. |
| 2026-12-04 | 14.0 | **Round 14: People, Connect, Professional Niche and smarter search.** People in the sidebar for everyone, with Everyone, Connect and Niche. Directory by rank with phone rules (key people choose to show their number; departments and Connect groups see each other's; heads widen to Leaders and Entire Church). Search by title, department, group, niche role and skill everywhere. Connect groups (renameable, one per person, join with a reason, address recommendations to the member, admin and lead, WhatsApp link for joiners). Professional Niche tab with ready-made fields and several niches each. Connect Lead and Niche Lead roles. Migration 0022. |
| 2026-12-03 | 13.0 | **Round 13: Resources, testimonies, children and family, drift and the weekly brief.** Resources menu (Budgets and Equipment). Budgets: worker and reviewer views, head edits and combines, budget tasks, priority labels, committee approves/compiles/sends to Finance, Admin or both, pastor in charge with a Lead Pastor limit, payouts per department, equipment lines, smart features without AI. Equipment: condition labels, issues, stock-taking, borrowing inside and outside the church with gate passes. Testimonies with voice notes, scheduling and confirmation, A4 PDF, fruit, public form. Children and family: households with roles, family links and tree, child safety and custody layers, emergency access, check-in with pickup codes, family registration, teen logins. Drift warning and weekly brief (Home and Monday email). Security: branch privacy in the database, households rule, children hidden from workers. Migration 0021. |
| 2026-11-30 | 12.0 | **Round 12: equipment and budgets.** Departments list what they own (members' items and changes wait for the head); budgets refer to listed items with a copy kept; every request a member raises for a department goes to its head first; nobody moves on their own request; the admin stands in or passes it on where a head or committee reviewer is missing (also joining a department, welfare minutes, first-timer assignment). `fund_guard` replaces `fund_event_guard` and checks every stage of every request. Migration 0020. |
| 2026-11-30 | 11.0 | **Round 11: invite challenges.** Many per event, two boards, trend, departments, conversion, direct invite analysis, Excel, Home cards. Boards are worked out in the database without contact details. Migration 0019. |
| 2026-11-30 | 10.0 | **Round 10: invite links.** One invite name per login, who invited each registration worked out in the database, "Yes or No?" for close names, corrections by the committee, the rule for which link is copied, face cards (a member's picture on their invite, with a switch and two frames), the landscape invite in three themes, phone numbers with country codes and placeholders on every typed field. Link previews now draw WebP flyers. The square share picture no longer overlaps its QR code. SQL tests on the real migrations. Migration 0018. |
| 2026-11-30 | 9.0 | **Round 9.** Members keep access from every channel; "Not confirmed" notice; remove an entry with a reason (restorable for 30 days); smarter first-timer form; department members are Workers and heads are Leaders, titles read on import; event pages in three looks (Cinematic, Editorial, Bold) with a colour engine, picture, flyer, carousel or 15 MB video; quick-start event editor. Migration 0017. |
| 2026-11-30 | 8.0 | **Round 8.** People who join are Members; Follow-up and Membership confirm joiners; one Sunday code (phone, email or Google); worker requests; full-screen registration with ticket types and private links; check-in at the venue (printed and screen codes); event media removed 14 days after; the church page at `traqi.church/{church}`. Migration 0016. |
| 2026-11-23 | 7.4 | **Demo add-ons for an existing Graceville demo.** `traqi-demo-add-family-life-login.sql` adds only the Family Life head's sign-in; `traqi-demo-add-family-life.sql` (built by `scripts/demo-family-life.mjs`) adds the Family Life demo content to a demo already in the database, matching people by name and phone and keeping anything edited while testing. No change to the app or schema. |
| 2026-11-23 | 7.4 | **Registration fixes and working share buttons.** Both choices ask in person or online first (members then continue with Google). A member already in the church but not registered gets the form, with a plain **Register** button; only people already registered go straight to Home. The register panel scrolls on its own so long forms are never cut off. Copy link (the event link) and Image now work everywhere, with fallbacks for in-app browsers and phones; tickets and certificates save the same way. |
| 2026-11-23 | 7.3 | **Simpler member choice on event registration.** No question above the choices: **A member of {church}** ("Continue here") and **Invited**. The Google step says only "Continue registration with your Google account. This also creates an account for you if you don't have one." |
| 2026-11-23 | 7.2 | **Localhost uses real sign-in.** `.env.local` (Supabase address filled in; paste the publishable key) switches localhost to live mode: type a real or test login, or use Google. A localhost-only note on the sign-in page says which data you are on. Added `.env.example` and a `.gitignore` so keys and build files are never uploaded. |
| 2026-11-23 | 7.1 | **Homepage header readable everywhere.** The landing page header is now a floating frosted bar with its own colours (dark text on light glass; light text on dark glass when the app is set to dark), so the logo, menu and Log in stay readable over any section. Bolder menu links, rounded hover states, and the scroll progress line along the bar. |
| 2026-11-23 | 7.0 | **Round 7: events bring members onto Traqi.** Registration first asks "Are you a member of {church}?". Members continue with Google: people already in the church go to Home; new people get the form filled in from Google (email locked, birthday day-month and "I am" added), and registering also joins them to the church. Home shows events as collapsible cards with the tickets (open the first time) and Register someone else. Migration `0015`. |
| 2026-11-23 | 6.2 | **Alternative number label and rule.** Now reads "Alternative number (optional - your hotline or call number)" on the registration form, and "(optional - hotline or call number)" at the door walk-in. It is truly optional: no check stops the form. |
| 2026-11-23 | 6.1 | **Birthday on joining is day-month only and compulsory.** On **Join a church** (`/join`) and **Update my details** (`/update`), the birthday is compulsory, labelled "Birthday (day-month only)", and picked from a calendar of day and month only, with no year. Staff can add an optional year (e.g. for children) on the profile edit. Birthdays without a year are kept as `1904-MM-DD` and shown as "14 March". **Event form:** the alternative number is now optional; the T-shirt size dropdown is a modern custom dropdown (a menu on desktop, a bottom sheet on phones); the door walk-in asks the alternative number, and the door search finds people by it. Round 6 SQL also updates `checkin_find` and `checkin_walkin`. |
| 2026-11-23 | 6.0 | **Round 6: event registration form.** First name and last name replace "Full name" (also at the door walk-in). The phone number is labelled "(your WhatsApp number)", with a new compulsory **Alternative number (your hotline or call number)** beneath it. Email is compulsory. Every question is compulsory except T-shirt size, school or workplace, and where someone is coming from. The Excel download gains First name, Last name, WhatsApp number and Alternative number columns. Migration `0014`. |
| 2026-11-23 | 5.2 | **T-shirt size as a dropdown list.** One-choice event questions can show as *Buttons* or a *Dropdown list* (form builder › "Show as"). T-shirt size questions default to a dropdown on the public registration form (each person registered) and the feedback form, including existing events. No database change. |
| 2026-11-23 | 5.1 | **sysreq.md created.** Added a **Family Life head** demo login (in-app persona and `family.life@graceville.example`), with demo data for marital statuses, couple households, Marriage Preparation and Parenting courses, a referred marriage case, the Couples' Dinner committee and a Family Life department meeting with RSVPs. |
| 2026-11 | 5.0 | **Round 5: Event management.** Goals and targets, committee workspace and rights, Finance Lead, committee → finance → Lead Pastor budgets, briefing view, duty teams, Registration Lead, numbered tickets, shared door link, QR, ticket, phone and email check-in, department meetings with RSVP. Migration `0013`. |
| 2026-11 | 4.x | Flicker fix (service worker, single load, theme paints first). New marketing landing page. |
| 2026-11 | 4.0 | **Round 4.** Faster sign-in, headcount, media and follow-up check-in, leaders' roll call, auto-assignment and helpers, challenges, church invitations, fund requests, counselling, finance roles. |
| 2026-11 | 3.0 | **Round 3.** Join decisions by heads, roll call, outreach, new-role notices, PDF tickets and certificates, offering types with targets. |
| 2026-11 | 2.0 | **Round 2.** Join and start churches, church look, journey and probation, roles with approval, assistants, pastor's home and Ask Traqi, prayer, new event pages, branches and regions, downloads, scheduled emails. |
| 2026-11 | 1.0 | **v1.** People and follow-up, attendance and check-in, welfare, classes, events, offerings, messages, owner view. |

<div align="center"><sub>Traqi for Churches · System Requirements Specification · keep this file current with every change</sub></div>
