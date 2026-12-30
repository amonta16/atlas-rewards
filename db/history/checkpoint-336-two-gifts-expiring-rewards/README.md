# CP-336: two gifts to choose from, rewards that expire

Two clinic settings, both off until a clinic uses them.

- **Two gifts.** An automated offer (birthday, St. Patrick's, Christmas…) can hold two gifts. The patient scratches one card, sees both and keeps one. Claiming one closes the other.
- **Rewards that expire.** A reward can close N days after a patient unlocks it, and can be tied to a treatment so the app shows the reduced price.

## Order

1. Run `01_two_gifts_expiring_rewards.sql` in the Supabase SQL editor. It is safe with the app that is live today, and safe to run twice.
2. Merge the pull request, so the new screens go live.

Undo: put the previous app version back, then run `00_rollback_before_cp336.sql`. It restores the replaced functions exactly as they were live on 2026-12-30.

## How it works

**Gifts.** `customer_saved_offers` keeps one row per patient and offer. That row now holds both gifts (`gift_choices`) and the pick (`chosen_gift`), so two claimed gifts are not possible. `claim_gift_choice` locks the patient's membership first: a double tap or a second phone waits, then gets the pick already made. The two gifts are copied to the patient when they are sent, so later edits don't change them. The first gift is also kept in the old columns; an app opened before the update shows that one and claims that one.

**Rewards.** `reward_unlocks` holds one window per patient and expiring reward.

| Question | Answer |
| --- | --- |
| When does it unlock? | When the patient's points reach the cost |
| When does it close? | At the end of the Nth day in the clinic's time zone |
| What happens to the points? | Nothing. They are never taken |
| Can it unlock again? | Yes, the next time the patient earns points and still has enough |
| Clinic switches expiry on | Patients who already have the points get the full N days from then |
| Clinic changes N | Dates patients have already seen don't move |
| Voucher already redeemed | Keeps its 30 days, as before |

**Also changed**

- Patients can no longer write to `customer_saved_offers` directly. The old policy let a patient edit their own gift's dates; every app goes through functions.
- Performance now counts dated occasions (Valentine's, Christmas) too. Before, it only found birthday, welcome and other per-patient offers. It starts with offers sent after this runs.

## Tests

`npm test` in `apps/medspa` runs the SQL against an in-memory Postgres built from the live definitions (`tests/fixtures/live-baseline.sql`), including single gifts and plain rewards compared before and after.
