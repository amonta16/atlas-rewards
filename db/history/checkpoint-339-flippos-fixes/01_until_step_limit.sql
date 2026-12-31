-- CP-339 · "Wait until" steps no longer hit the 500-step safety limit.
-- w.until re-checks every 15 minutes and each check added to steps_taken, so any wait
-- over ~5 days ended in 'step limit' (Flippo's 14-day comeback bonus, 14-day membership
-- promo, 7-day rebook). Now only entering the wait counts as a step.
do $patch$
declare d text; v_old text := $o$wake_at = now() + interval '15 minutes', steps_taken = steps_taken + 1 where id = r.id;$o$;
        v_new text := $n$wake_at = now() + interval '15 minutes', steps_taken = steps_taken + case when r.waiting_since is null then 1 else 0 end where id = r.id;$n$;
begin
  d := pg_get_functiondef('public.wf_advance_run(uuid,integer,boolean)'::regprocedure);
  if (length(d) - length(replace(d, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'CP-339: expected exactly one match in wf_advance_run';
  end if;
  execute replace(d, v_old, v_new);
end $patch$;
