# Round 14: People, Connect, Professional Niche and smarter search

## 1. Update the database (once, after round 13)

Supabase › **SQL Editor** › paste everything from `traqi-database-round-14.sql` › **Run**. It's safe to run again.

**If People shows "Could not find the function public.people_directory"**, this step hasn't been run on that database yet (or was run before the latest copy). Run the file again: it ends by telling Supabase to reload its list of functions.

**Run it right before the new code goes live.** It:
- adds `circles` (Connect groups and Professional Niches), `circle_members` and `circle_links` (WhatsApp links, seen only by people who joined and the group's managers);
- adds the guards: joining a niche is immediate, joining a Connect group waits for its lead, one Connect group per person, nobody makes themselves a lead;
- adds `people_directory` (who sees whom, with the phone rules and search), `connect_suggestions` (people who need a Connect group, by area) and `set_circle_settings` (the names, switching the niche on, Niche Leads).

Nothing in it touches departments or roles: joining a Connect group or a niche never makes anyone a worker.

To refresh the Graceville demo: run `traqi-remove-demo-church.sql`, then `traqi-demo-church.sql` (it now includes Ogba Connect, Lekki Connect and three niches).

## 2. What's new

- **People in the sidebar for everyone**, with **Everyone**, **Connect** and **Niche** beneath it. Each opens its tab.
- **Who sees whom**: members see the pastors and key people (a number only when that person switches on *Show my number*); workers see their department with numbers; heads and leaders can widen to Leaders and the Entire Church. Children are never listed.
- **Search for everyone** by name, title, department, Connect group, niche role or skill, in the search bar, the People page and counselling referrals.
- **Connect**: the church names it (Cell, Cluster, Home Fellowship and others), leads accept requests with the reason, members see each other's numbers, the WhatsApp link shows after joining. From a member's address Traqi recommends a group and tells the member, the admin and the lead.
- **Professional Niche**: switched on by a pastor or the admin, renameable, ready-made fields, several niches each with a role.
- **Connect Lead** and **Niche Lead** are ready-made roles under Add role.
- **Group links**: the church's official groups at the top of People (the pastorate or the admin adds them with Edit); Connect groups, niches and departments each have an About and group links. Choose WhatsApp, Telegram or Other (name it, e.g. Instagram); each shows with its logo, and only people in that group or department see its links.

## 3. Test it (Graceville demo, password as before)

1. Sign in as a **worker** who is in Ogba Connect: People shows in the sidebar. The People tab lists the pastors, the admin and the Ogba Connect lead (a pastor's number shows only if they switched on *Show my number*). *Your Department* is folded below; open it to see the department's leaders, then tap *Open Your Department*.
2. In the search bar, search "nurse", "lead pastor" and "ogba connect": each finds people, without numbers you shouldn't see.
3. Open **Connect** as a member with no group: the recommended group shows. Ask to join with a reason.
4. Sign in as the **Ogba Connect lead** (Worker sign-in): the request shows on Home and in Connect, with the reason. Accept it; the member now sees the group's numbers and WhatsApp link.
5. Sign in as a **head** (Choir): Your Department, Leaders and Entire Church switch; numbers show.
6. Sign in as the **Lead Pastor** or **Admin**: rename Connect (for example to Cell), switch the niche on or off, add a field, choose Niche Leads.
7. As any member, open **Niche**, join Healthcare as "Nurse", then search "nurse".
8. As the **Admin** or a **pastor**, open People: tap **Edit** on the official groups, add a Telegram link and an Instagram link (Other, named Instagram), save; a member sees them at the top of People.
9. As a **head**, open People › Your Department › **Edit**: write the About and add the department's WhatsApp group. A member of that department sees it; someone outside doesn't.
10. As the **Ogba Connect lead**, open the group › Edit details: add a Telegram link. A member who joined sees both buttons; someone who only asked doesn't.
