# CP-286 · Email Performance, automatic win-back, Spin & win (Flippo's)

**Status: `01` and `02` APPLIED to production on 2026-12-04** (migrations `cp286_01_venue_catalog`, `cp286_02_venue_engine`; 26 stale emails marked, 3 recent ones still queued). `03` waits for the deploy. Before applying, a dry-run on production on 2026-12-04, inside a transaction that aborts at the end: everything compiled,
12 journeys installed (the 2 new ones paused), every graph passed `wf_validate`, open/click tracking counted
correctly, and `venue_email_performance` / `venue_email_summary` returned the right numbers as an Atlas admin.

Builds on CP-261 (`db/history/checkpoint-261-venue-email-sequences`). This catalog replaces CP-261's.

## What changes

**Performance (like the med spa offer Performance panel).** Desk → Campaigns → Automations: every journey shows sent ·
opened · came back for the last 30 days, and a **Performance** button opens:
- a funnel: emails delivered → opened → tapped a button → came back
- **spent in the next 7 days**: purchases rung up (`events.amount_cents`)
- an 8-week chart (sent vs came back), a per-email table, and a history of who got it and what they did

"Came back" = a check-in or purchase **2 hours to 7 days** after the email. The first 2 hours are left out because many
emails fire while the player is still at the counter (the purchase that unlocked a prize). Opens come from a tracking
pixel; Apple Mail pre-loads images, so opens run high (the panel says so). Clicks are counted through a signed redirect
(`/api/email/c/<id>`) that only ever goes to the URL in the email, on our own domains.

**We miss you is fully automatic.** A 3-step ladder replaces the single 45-day email: day 30 email; day 45 +1,000 points
if they check in within 14 days; day 90 last call, +1,500 points within 14 days, then tagged `lapsed`. Stops the moment
they're back. The manual "We miss you" sender on Insights (and the win-back template / lapsed audience in One-time blasts)
is gone for entertainment venues; Insights keeps a read-only Inactive list with an "Automatic win-back" button. Other
venue types keep the manual sender (they have no automatic win-back email).

**Spin & win (new).**
- **Spin from home** (`fe.weekly_spin`): on day 3 of the spin week, members who haven't used their free weekly spin get an
  email showing what's on the wheel (the venue's real prize slices) with a **Spin the wheel** button (`/app?spin=1`). At most
  one every 2 weeks. Needs the venue's free weekly spin on: Flippo's has it **off** today. Turning this journey on from the
  desk asks first, then turns the weekly spin on (which also starts its weekly "your spin is ready" push).
- **You won!** (`fe.spin_won`): right after a home spin. A prize: "You won 50% off! Show the code before Dec 7", and a
  reminder the next day if they haven't come in (wheel prizes expire after 3 days). Points: "+200 points added to your
  card". The two "you won" emails are transactional (don't count toward the 3-a-week limit).

**Stale guard.** The email dispatcher had never run in production, so 29 Flippo's emails were stuck as `queued` (oldest
Nov 24). `02` marks the ones older than 48 h as `skipped: stale`, and the dispatcher now drops any venue email older than
48 h, so nothing ever goes out days late.

## Files

| File | |
|---|---|
| `01_catalog.sql` | generated `wf_venue_catalog()`: 12 journeys |
| `02_engine.sql` | email_outbox open/click columns + `email_track()`; `wf_act_email` passes `data.wheel`; `spin.ready` in `wf_emit_venue_time_events()`; `spin.won` trigger on `mystery_reward_spins`; `venue_email_performance()` + `venue_email_summary()`; stale backlog marked |
| `03_install.sql` | refreshes Flippo's journeys: We miss you becomes the ladder (stays on), the 2 spin journeys arrive paused |
| `gen/venue_defs.py` | `PYTHONIOENCODING=utf-8 python gen/venue_defs.py` writes `01_catalog.sql` + `apps/venues/lib/automations/venue-suite-catalog.json` |

## Rollout order

1. Run `01`, then `02`. Safe before the deploy (new columns are optional, new functions are only read by the new desk).
2. Merge + deploy.
3. Run `03`.
4. Desk → Campaigns → Automations: preview the new emails, Send me a test, switch on Spin from home and You won! when ready.

## Known issue: the email sender isn't running in production

As of 2026-12-04, `/api/automations/email-dispatch` has never picked up a single email (no row was ever claimed), and no
scheduled job logged anything in the last hour; the outreach warm-up last sent on Dec 1. The cron entries are in
`apps/venues/vercel.json`, and `CRON_SECRET`, `RESEND_API_KEY` and `VENUE_EMAIL_SEND` are set. Check Vercel → atlas-rewards
→ Settings → Cron Jobs (enabled? jobs listed? last run?). From CP-286 the dispatcher stamps
`app_settings.email_dispatch_last_run` every run, and the desk shows "the sender isn't running yet" until it does.
