# Round 11: invite challenges

## 1. Update the database (once, after round 10)

Supabase › **SQL Editor** › paste everything from `traqi-database-round-11.sql` › **Run**. It's safe to run again.

It adds the `event_challenges` table with its privacy rules, and the boards (`event_leaderboard`, `my_challenges`), which are worked out in the database so members see names and departments but never phone numbers, emails or other people's registrations.

## 2. What's new

- Event › **Invite challenge** (separate from the soul-winning Challenge). As many as you like on one event, each with its own name, dates, target and prize.
- **Create or edit:** the pastorate, the admin, event managers, the Media head, the event's creator, approved co-organisers, the committee's head and assistant, and anyone with the Event page right. The database enforces it.
- **Two boards, always shown:** Most registered (live) and Most checked in, which starts when the event begins. Ties share a rank.
- **Include direct invite** appears only in the challenge editor. Everyone sees the board as it was set.
- **Direct invite analysis:** totals for everyone; the names, and correcting a wrong one, for the committee and editors.
- Home shows a card for each open challenge: rank, count and Copy my link.

## 3. Test

Start two challenges with overlapping dates, register someone through an invite link, and check both boards count them. Sign in as an ordinary member and check there is no switch for direct invite, and no names behind the direct totals.
