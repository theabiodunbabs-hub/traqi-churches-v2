# Round 10: invite links, the form, face cards and the official landscape invite

## 1. Update the database (once, before the new code goes live)

1. Supabase › **SQL Editor** › **New query**.
2. Paste everything from `traqi-database-round-10.sql` and click **Run**. It's safe to run again, and the live site keeps working.

It:
- gives everyone who has a login an invite name (`people.invite_code`), in the order their accounts were made, and keeps every name ever given in `invite_codes`, so none is used twice;
- works out who invited each registration, in the database (`register_event`, `register_event_member`, `checkin_walkin`), and stops the app overwriting it;
- keeps new registrations' phone numbers with their country code (0803 123 4567 becomes +2348031234567), from the church's country.

It also checks `pg_trgm` is there (round 2 added it) and needs nothing new installed.

## 2. Check two settings (once)

- **Supabase › Authentication › URL Configuration › Redirect URLs** must allow everything under the site: `https://traqi.church/**` (and `https://*.vercel.app/**` for previews). Google sign-in returns to `traqi.church/heirs/rise-2026/tunde?member=1`, so a setting that only lists fixed pages would drop the invite name.
- **Vercel › Settings › Environment Variables:** `NEXT_PUBLIC_SITE_URL = https://traqi.church`. Official links and QR codes use it. (Without it they still use https://traqi.church.)

## 3. Deploy, then test

- Home › an event's arrow › **Your invite link**: copy, WhatsApp, Status picture.
- Open that link in a private window: the form's last field is locked, "Invited by: …". Register, and check Event › Registrations.
- Open the official link: the last field is "Who invited you?". Type an exact name (credited at once), a close one (that person is asked Yes or No on Home), and one nobody has (direct).
- **A member's picture:** Home › Your invite link › **My picture**. It's private until that person shares this event's invite; from then it's on for this event (if they have a picture), and they can switch it off. Pictures can be up to 10 MB. Choose a circle or a rounded square. It shows on the invite page, the WhatsApp preview and their share pictures. Send the link to yourself on WhatsApp to see the preview (WhatsApp keeps an old preview for a while; add `?1` to the link to see a fresh one).
- Event › **Share** › **Landscape invite**: choose Cinematic, Editorial or Bold, save, and scan the code from the saved picture.

## 4. Good to know

- A member's picture is private until they share an event's invite. Then anyone with that event's link can see it, until they switch it off for that event. Guessing someone's link never shows a picture they haven't made public.
- The invite name never changes, even if the person's name does. When an admin merges a new joiner into an older record, the name and everyone they invited move across.
