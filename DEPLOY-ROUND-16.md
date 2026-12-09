# Round 16: Messages (Email, In Traqi, WhatsApp) and the Inbox

## 1. Update the database (once, after round 15)

Supabase › **SQL Editor** › paste everything from `traqi-database-round-16.sql` › **Run**. It's safe to run again.

Run `traqi-database-round-15.sql` (altar calls and celebration cards) first if it hasn't been run yet.
If the earlier Messages SQL was already run under the old round 15 name, running round 16 again is still safe: nothing is duplicated.

It adds:
- Each church's own email address: `churches.email_handle`, `email_name` and `email_reply_to`, set from the church's slug to begin with.
- The `inbox` table: everyone's messages, with the rule of at most 30 direct messages an hour per person.
- Who may send and read messages (`sends_messages`, `heads_group`) and the per-message delivery report (`message_delivery`).
- Delivery tracking on `email_log`: `ref`, `resend_id`, `delivered_at`, `event_at`.

## 2. Vercel environment variables

| Name | Kind | Value |
|---|---|---|
| `RESEND_API_KEY` | Secret (Sensitive) | From Resend › API Keys |
| `EMAIL_SENDING` | Configuration | `on` to really send; anything else logs only |
| `EMAIL_DOMAIN` | Configuration | `traqi.church` (verified in Resend) |
| `EMAIL_DAILY_CAP` | Configuration | `100` on Resend's free plan; raise it after upgrading |
| `RESEND_WEBHOOK_SECRET` | Secret (Sensitive) | The `whsec_…` signing secret from the Resend webhook |

Secrets never go in the code or in chat, and never start with `NEXT_PUBLIC_`.

## 3. Resend webhook (delivery ticks)

Resend › **Webhooks** › Add endpoint: `https://traqi.church/api/email/webhook`, with the events *delivered*, *delivery delayed*, *bounced*, *complained* and *failed*. Copy its signing secret into `RESEND_WEBHOOK_SECRET`, then redeploy.

## 4. Check it

1. Settings › Email shows the church's address (e.g. *The Heirs Church <heirs@traqi.church>*) and your own sending name.
2. Messages › Announcements and emails: send yourself an email. It arrives from the church's address, and *Delivery* shows Delivered with the time.
3. As a member, People › Inbox: send a message to another member. They see it, with an unread badge.
