# Round 13: Resources, testimonies, children and family, drift and the weekly brief

## 1. Update the database (once, after round 12)

Supabase › **SQL Editor** › paste everything from `traqi-database-round-13.sql` › **Run**. It's safe to run again.

**Run it right before the new code goes live.** It:
- closes the **branch privacy gap**: branch pastors and regional overseers now see only their own branches' people in the database too; children are hidden from workers who aren't in Children's Church;
- tightens **households** (staff and the family itself) and adds the *dependant* household role;
- replaces `fund_guard` (heads edit and combine workers' budgets, labels, the committee approves each department into the event budget, returns go to the head, the pastor in charge with a Lead Pastor limit) and adds `budget_tasks`;
- adds `equipment_issues`, `stock_takes`, `equipment_loans` and `gate_pass`, and requires a condition and quantity on new equipment;
- adds `testimonies`, the private `voice` storage bucket (2 MB, audio only) and the public `testimony_public` form;
- adds `relationships`, `child_safety`, `child_custody`, `child_checkins`, `add_family_member`, `child_emergency` and `invite_my_child`;
- adds the weekly brief email (`email_brief`) for every pastor on Mondays.

## 2. What's new

- **Resources menu**: Budgets (was Fund requests) and Equipment, plus Gate passes for the gate team. Old `/funds` links still work.
- **Budgets**: workers see *Raise a budget* (programme or general, four simple states, changes asked line by line); heads edit, combine, label and ask workers to prepare budgets; committees approve each department, compile and send to Finance, Admin or both; the pastor in charge and the Lead Pastor limit; payouts per department; equipment lines; price memory, "we already have this", deadline warnings, money going out, allowances, quiet flags, plain summaries, last year's event budget.
- **Equipment**: condition labels everywhere, Log an issue, add several / track each one / add another like this, stock-taking (quarterly by default), borrowing inside and outside the church with gate passes.
- **Testimonies**: share from Home with a voice note (up to 3 minutes), scheduling to a service or a programme's day and session, confirm or suggest another date, reading scripts, A4 PDF, fruit; visitors at `/testify/{church}`.
- **Children and family**: My family on Home, the family tree on profiles, a child's record in layers (safety and custody), emergency access, Children's check-in with pickup codes, children on event registration, teen logins.
- **Drifting away** (`/drift`) and **Your week** (the weekly brief) on pastors' Home, and by email on Mondays.
- **Settings › Resources, testimonies and children**: stock-taking period, gate team, Lead Pastor limit for external loans, testimony labels and live slots per service, age groups and pickup codes, switch the drift warning off.

## 3. Test

- As a worker in Media: raise a general budget. As the Media head: send it back with a comment on a line, then accept it with an edit. As the worker: see "Accepted by your head" and what changed.
- Two workers raise budgets for the same programme; the head combines them; the committee approves it into the event budget and compiles it to Finance and Admin.
- Set a pastor in charge of finance and a Lead Pastor limit (Budgets › How it works); approve a budget above the limit as the pastor, then as the Lead Pastor.
- Log an issue as a worker; accept it as the head and see the item's label change.
- A member asks to borrow an item for an outside event; the head endorses; the admin approves; open the gate pass and scan it as someone in the gate team.
- Share a testimony with a voice note; as the admin, schedule it to a programme day the person registered for; as the person, confirm.
- Add a child from My family; open their record as a parent, the Children's Church head, a worker (nothing) and a pastor (emergency).
- Check a child in at Children's check-in and release them with the code.

## 4. Good to know

- Email sending stays off until `EMAIL_SENDING=on`, as before. The Monday brief is recorded in `email_log` like the other emails.
- The Graceville demo church loads on top of round 13 (tested). Its round 13 sample data (testimonies, family links) lives in the in-app demo only.
- Voice notes from visitors on the public form aren't supported (they write instead); members record in the app.
