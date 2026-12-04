-- Rollback CP-284: delete the booking quiz events, then restore the old event list.
delete from public.preview_events where event in ('book_opened','book_answered','book_named');
alter table public.preview_events drop constraint if exists preview_events_event_check;
alter table public.preview_events add constraint preview_events_event_check check (event = any (array[
  'build_started','app_rendered','brand_overridden','notif_previewed','gate_submitted',
  'portal_login','vsl_played','csv_imported','app_installed','book_clicked'
]::text[]));
