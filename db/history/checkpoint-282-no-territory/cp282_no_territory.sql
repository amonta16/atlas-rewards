-- CP-282 (applied 2026-12-03 by Claude): the one-med-spa-per-area offer is retired.
-- These two previews were marked "area taken" (Book swapped for a waitlist). Opened up.
update app_previews set area_open = true where area_open = false;  -- pv-mavie-med-spa-5j17i4, pv-riviere-med-spa-opaecm
-- Rollback:
-- update app_previews set area_open = false where slug in ('pv-mavie-med-spa-5j17i4', 'pv-riviere-med-spa-opaecm');
