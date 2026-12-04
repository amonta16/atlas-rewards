-- CP-284 · booking quiz events on /medspa/book/<slug>: opened the page, answered the 2 questions, gave their name.
-- Additive: widens the allowed event list only. Rollback: cp284_rollback.sql.
alter table public.preview_events drop constraint if exists preview_events_event_check;
alter table public.preview_events add constraint preview_events_event_check check (event = any (array[
  'build_started','app_rendered','brand_overridden','notif_previewed','gate_submitted',
  'portal_login','vsl_played','csv_imported','app_installed','book_clicked',
  'book_opened','book_answered','book_named'
]::text[]));
