# CP-288 · Email previews match the real emails

**SQL APPLIED to production on 2026-12-05** (migrations `cp288_suite_row_wheel_flag`, `cp288_spin_won_label`).
Both patch one line inside an existing function, in place (the function's current text with the line added), so
nothing else in them changes.

| Migration | What |
|---|---|
| `cp288_suite_row_wheel_flag` | `wf_suite_row` now passes each email's `wheel` flag (next to `cta_redeem`). The desk preview and "Send me a test" read the journey from `wf_suite`, so before this the Spin from home email previewed with a photo instead of the prize wheel. Real sends were already right (they read the flag from the journey graph). |
| `cp288_spin_won_label` | `_wf_ev_home_spin`: a points win is named like the app's wheel ("50 points"), not the pool's internal name ("50 pts"), so "You won 50 points" matches what the player just saw. |

## Code (this branch)

* Spin emails (real send and test) take the wheel from `mystery_wheel_segments()`, the same list and labels as the app's wheel.
* "You won!" preview leads with the won prize's photo, like the real email.
* We miss you previews say 30 / 45 / 90 days on its three emails (all said 45).
* Test-email subjects drop the double space from a business name that ends in a space, like real sends.
