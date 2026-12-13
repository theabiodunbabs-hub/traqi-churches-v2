# Round 18: the outreach form follows the conversation

## 1. Update the database (once, after round 17)

Supabase › **SQL Editor** › new query › paste everything from `traqi-database-round-18.sql` › **Run**. It's safe to run again.

It changes how a person met at an outreach is saved:
- Met again at the same outreach: their answers merge and act. A second "Coming" now registers them and gives a ticket.
- Prayer: the prayer point also goes to the Prayer page, marked with the outreach, for the people who already see prayer requests.
- "Already met?": the form checks the phone number as it's typed.

## 2. Vercel

Nothing to change.

## 3. Check it

1. Open an outreach link, **Add someone**: the form opens on First name.
2. Fill in name and phone, tap **Coming**, **Prayer** and **Gave their life to Christ**, add a prayer point, tick consent, save.
3. **Add someone** again with the same phone: a note says you already met them.
4. **Prayer** page: the request shows "Met at … outreach". The outreach **Report** lists them under New believers.
