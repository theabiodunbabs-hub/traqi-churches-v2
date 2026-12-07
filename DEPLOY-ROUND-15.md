# Round 15: Altar calls and celebration cards

## 1. Update the database (once, after round 14)

Supabase › **SQL Editor** › paste everything from `traqi-database-round-15.sql` › **Run**. It's safe to run again.

It adds:
- `altar_calls`, `altar_responses` and `pledges`, with their privacy rules: pastors see every response; Decision responses are also seen by the admin and the follow-up heads; Ministry responses (healing details) only by pastors and whoever follows them up; pledges only by Finance, pastors and the person themselves. Ushers can add responses but can't reassign; only a pastor can release a pledge.
- `altar_call_public` and `altar_respond_public`: the public response form (screen QR code, share link and the church page's standing link). New phone numbers become first-timers. Up to 3 responses a day per phone.
- `card_photos`, `card_requests`, `celebration_cards` and `card_prefs` for celebration cards. Only the person (or a parent, for a child) can agree to public posting.
- `card_request_public`, `card_photo_public` and a storage rule so a photo request link uploads into the church's media folder **without logging in**, only while the request is open.

## 2. Card templates and photo cut-outs (15.1–15.3)

No extra SQL. The build copies MediaPipe's selfie segmentation from node_modules into `public/mediapipe/selfie` (`npm run build` runs `scripts/copy-mediapipe.mjs` first), so Vercel needs nothing extra. Photos are cut out in the member's own browser; nothing is sent to another service.

## 2b. What's new

**Altar calls** (Follow-up › Altar calls)
- **Take altar call** in three taps: pick Decision, Ministry, Giving or a saved template, then Start. *Adjust for today* (theme, extra questions, who follows up) is optional.
- **Show on screen** (big QR code and live count), **Usher mode** (quick add in under 20 seconds, works offline), and a **share link** for online viewers. A standing "Give your life to Christ" link is always open for the church page.
- **Next steps** are switches Traqi suggests per template: messages, follow-up call within 48 hours, counselling, discipler, class, new believers' meeting, prayer team, baptism list, pledge tracking, day 7/14/30 check-ins.
- **Who follows up**: tap a group to tick everyone, untick people, add anyone; shared evenly, matched (gender and area) or by hand, within each person's limit.
- **Smart routing**: members who rededicate go to their own leader; people who ask to speak to someone, whom an usher marks "needs a pastor", or who responded before go to the pastors chosen for serious cases; under-18s go to the children's team.
- **Call these people today** on Home for followers and disciplers, with one-tap Call, WhatsApp and outcomes. Reminders after 48 hours, reassign after 4 days.
- **Disciplers** with limits and a weekly guide; **Pledges** with payments and kind reminders; **Report** with the journey from the altar to membership. Altar calls also show in the event briefing and the pastor's weekly brief.
- Messages wait as one-tap WhatsApp messages until the Comms Center is connected.

**Celebration cards** (Care › Celebrations)
- Birthdays (adults, teens, children), wedding anniversaries, and optionally spiritual birthdays and baptism anniversaries.
- Eight designs (Elegant, Joyful, Floral, Modern bold, Scripture, Kids, Couple, Milestone), each with and without a photo, in the church's colour with its logo, 1080 × 1350 (Instagram portrait). Milestone ages and silver, ruby and golden anniversaries get special treatment.
- A week before, the person (a parent for a child, both spouses for an anniversary) and the admin are asked for a photo; **Ask** sends a link that works without logging in.
- Sending is a mix: review, swap the design, edit the message or hold a card; anything not held goes out at 9:00 (changeable, or approval-only per occasion).
- Cards go to the person (Home) and to **For Media**, which only lists cards with public consent. **Sunday slide** shows this week's celebrants.

## 3. Test it (Heirs demo)

1. As the **Lead Pastor**, open Follow-up › **Altar calls**. Tap **Take altar call**, pick *Give your life to Christ*, **Start**. Tap **Usher mode**, add someone with a new phone number. They appear in Responses, assigned.
2. Tap **Show on screen**: the QR code opens the form; respond as a visitor. Close the call; the summary shows.
3. Sign in as the **Worker**: Home shows *Call these people today*. Tap **Reached** on one.
4. Open **Responses** as the Lead Pastor: people nobody reached after 48 hours show; open one and give them to the next free person.
5. **Pledges**: the Building fund pledge is part-paid; record a payment.
6. Open Care › **Celebrations**: today's cards, a child's birthday and the Lead Pastor's silver anniversary this week. Tap **Design** to switch, **Photo** to add one, **Ask** to send a photo link, **Hold**, **Download**.
7. Settings › Church: change the church colour and reopen Celebrations: the cards follow it.
