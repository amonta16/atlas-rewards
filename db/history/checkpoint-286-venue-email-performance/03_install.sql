-- CP-286 · refresh Flippo's journeys from the new catalog — run AFTER the deploy (see README).
--   fe.winback        updated in place to the 30 / 45 / 90-day ladder; stays on if it was on
--   fe.reward_expiring updated (skips prizes the spin journey already reminds about); stays on
--   fe.weekly_spin    NEW, paused. Turning it on from the desk also turns on the free weekly spin from home.
--   fe.spin_won       NEW, paused.
-- Players already part-way through the old We miss you keep their version until it ends.

select public.wf_install_venue_suite('ffcd5f3e-5518-437d-bda8-bb2887dc4348');   -- Flippo's Arcade and Batting Cage

-- check: 12 rows; the two spin journeys paused
select system_key, status from public.workflows
 where business_id = 'ffcd5f3e-5518-437d-bda8-bb2887dc4348' and system_key like 'fe.%' order by system_key;
