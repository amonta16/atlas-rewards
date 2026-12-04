-- CP-281 (applied 2026-12-03 by Claude): launch bonus 72 h → 30 days, previews 14 → 30 days.
-- Existing previews moved to the new rules: live 30 days from creation, bonus clock 30 days from first view.
update app_previews set expires_at = greatest(expires_at, created_at + interval '30 days') where source = 'auto';
update app_previews set bonus_deadline_at = bonus_deadline_at + interval '648 hours'
  where source = 'auto' and bonus_deadline_at is not null and bonus_claimed_at is null;
update app_previews set expires_at = bonus_deadline_at where source='auto' and bonus_deadline_at > expires_at and bonus_claimed_at is null;
