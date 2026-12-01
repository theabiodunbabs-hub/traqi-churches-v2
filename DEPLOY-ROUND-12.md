# Round 12: equipment, the head of department first, and the admin where there is no head

## 1. Update the database (once, after round 11)

Supabase › **SQL Editor** › paste everything from `traqi-database-round-12.sql` › **Run**. It's safe to run again.

**Run it right before the new code goes live.** From then on, a member's request for a department must start with its head. Someone still on the old page who sends one gets a message saying so; reloading the page fixes it.

It:
- adds the `equipment` table (retired, never deleted; every change logged);
- replaces `fund_event_guard` with `fund_guard`, which checks every fund request at every stage. Before this, the person who raised a request without an event could change its stage in the database;
- lets the admin stand in wherever a head is missing: equipment, department requests, event committees with no reviewer, joining a department, welfare minutes and assigning first-timers.

Routes 1 to 3 and requests already under way carry on as before.

## 2. What's new

- **Equipment:** Ministry › Equipment, and a tab on each department. Members' items and changes wait for the head; the head's are at once.
- **Budgets:** a request can refer to listed equipment (only approved items; they can't be edited there), with a copy kept on the request.
- **Head of department first:** every request a member raises for a department goes to its head, who sends it to church finance or to an event committee, sends it back or declines it. A head's own request skips that step.
- **Nobody moves on their own request**, at any stage, whatever their role. If nobody else is left, the next person in line does it.
- **No head?** The admin decides it or passes it to the right person. An admin's own goes to another admin, or the Lead Pastor.

## 3. Test

- As a member of a department: add an item; raise a budget for the department. As its head: approve both.
- Take the head off a test department and repeat: both reach the admin, with "Pass to someone".
- As finance: raise a request and check you can't move it on yourself.
