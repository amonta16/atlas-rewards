-- CP-339 · Resume the runs the step limit stopped (run after 01).
-- waiting_since was kept when they stopped, so the original 14-day window still applies:
-- runs inside it keep watching for a check-in, older ones take the 'not back' path of the
-- journey version they started on (the 13 past their window end there; no email is sent).
-- Skips anyone who already has a newer live run of the same journey.
update public.workflow_runs r
   set status = 'waiting', steps_taken = 10, attempt = 0, last_error = null, exited_at = null, exit_reason = null, wake_at = now()
 where r.status = 'error' and r.last_error = 'step limit' and r.waiting_since is not null
   and not exists (select 1 from public.workflow_runs x where x.workflow_id = r.workflow_id
                    and x.membership_id = r.membership_id and x.id <> r.id and x.status in ('running','waiting'));
