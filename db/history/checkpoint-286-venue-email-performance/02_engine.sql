-- CP-286 · venue email performance + automatic win-back ladder + Spin & win journeys.
-- Run AFTER 01_catalog.sql. Safe before the deploy: new columns are nullable, new functions are only
-- read by the new desk, and the new journeys are installed PAUSED by 03_install.sql.
--
--   1. email_outbox: opened_at / clicked_at / open_count / click_count (filled by /api/email/o and /api/email/c)
--   2. wf_act_email: passes data.wheel (show the prize wheel in the email)
--   3. spin.ready (day 3 of the spin week, not spun yet) in wf_emit_venue_time_events()
--      spin.won (someone spun from home) from a trigger on mystery_reward_spins
--   4. venue_email_performance(business, key) and venue_email_summary(business): the desk's Performance panel
--   5. stale backlog: queued venue emails older than 48 h are marked skipped ('stale') so they can never
--      go out days late once the dispatcher runs

begin;

-- 1 ───────────────────────────────────────────────────────────────────────────
alter table public.email_outbox
  add column if not exists opened_at   timestamptz,
  add column if not exists clicked_at  timestamptz,
  add column if not exists open_count  integer not null default 0,
  add column if not exists click_count integer not null default 0;
create index if not exists email_outbox_run_idx on public.email_outbox (workflow_run_id);
create index if not exists email_outbox_biz_created_idx on public.email_outbox (business_id, created_at desc);

-- One open or click, counted atomically. Called by the venues app with the service role only
-- (/api/email/o/[id] and /api/email/c/[id], after checking the signed token). A click counts as an open too.
create or replace function public.email_track(p_id uuid, p_kind text)
returns void language sql security definer set search_path = public as $$
  update public.email_outbox set
    opened_at   = coalesce(opened_at, now()),
    open_count  = open_count + case when p_kind = 'open' then 1 else 0 end,
    clicked_at  = case when p_kind = 'click' then coalesce(clicked_at, now()) else clicked_at end,
    click_count = click_count + case when p_kind = 'click' then 1 else 0 end
  where id = p_id and status = 'sent';
$$;
revoke all on function public.email_track(uuid, text) from public, anon, authenticated;
grant execute on function public.email_track(uuid, text) to service_role;

-- 2 ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.wf_act_email(p_run workflow_runs, p_node jsonb, p_family text, p_test boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m record; v_key text; v_to text; c jsonb; x jsonb; v_subject text; v_id uuid; v_hero text; v_payload jsonb;
begin
  select m2.*, p.email::text as email into m from public.business_memberships m2 left join public.profiles p on p.id = m2.user_id where m2.id = p_run.membership_id;
  v_key := 'wf:' || p_run.id || ':' || (p_node->>'id');
  if exists (select 1 from public.email_outbox where idempotency_key = v_key) then return jsonb_build_object('result','skipped','detail',jsonb_build_object('reason','already_sent')); end if;
  v_to := nullif(btrim(coalesce(m.email, '')), '');
  if v_to is null or position('@' in v_to) = 0 then return jsonb_build_object('result','skipped','detail',jsonb_build_object('reason','no_email')); end if;
  if exists (select 1 from public.member_comm_prefs where membership_id = p_run.membership_id and email_opt_out_at is not null) then
    return jsonb_build_object('result','skipped','detail',jsonb_build_object('reason','opted_out'));
  end if;
  c := coalesce(p_node->'config', '{}'::jsonb);
  x := coalesce(c->'_ctx', '{}'::jsonb);
  v_subject := (case when p_test then '[TEST] ' else '' end) || public.wf_render(coalesce(nullif(c->>'subject',''), 'A note from {{business}}'), p_run.business_id, p_run.membership_id, x);
  v_hero := case c->>'hero' when 'item' then x->>'item_image' else null end;
  -- CP-249: the shared rewards layout, and which reward the email is about (from the entry event)
  select payload into v_payload from public.customer_events where id = p_run.entry_event_id;
  insert into public.email_outbox (business_id, membership_id, user_id, to_email, subject, preheader, heading, body, cta_label, cta_url, footnote, hero_url,
                                   workflow_run_id, node_id, idempotency_key, template, data)
  values (p_run.business_id, p_run.membership_id, m.user_id, v_to, v_subject,
          nullif(public.wf_render(c->>'preheader', p_run.business_id, p_run.membership_id, x), ''),
          nullif(public.wf_render(c->>'heading', p_run.business_id, p_run.membership_id, x), ''),
          public.wf_render(coalesce(c->>'body', ''), p_run.business_id, p_run.membership_id, x),
          nullif(public.wf_render(c->>'cta_label', p_run.business_id, p_run.membership_id, x), ''),
          nullif(public.wf_render(c->>'cta_path', p_run.business_id, p_run.membership_id, x), ''),
          nullif(public.wf_render(c->>'footnote', p_run.business_id, p_run.membership_id, x), ''),
          v_hero, p_run.id, p_node->>'id', v_key,
          -- CP-261: 'arcade' is the entertainment venue layout
          case when c->>'template' in ('rewards','arcade') then c->>'template' end,
          jsonb_strip_nulls(jsonb_build_object('reward_id', v_payload->>'reward_id', 'offer_name', coalesce(v_payload->>'offer_name', x->>'offer_name'),
                                               'gated', case when coalesce((c->>'gated')::boolean, false) then true end,
                                               'gate', nullif(c->>'gate', ''),
                                               'redeem', case when coalesce((c->>'cta_redeem')::boolean, false) then true end,
                                               -- CP-286: show the venue's prize wheel in the email
                                               'wheel', case when coalesce((c->>'wheel')::boolean, false) then true end)))
  on conflict (idempotency_key) do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object('result','skipped','detail',jsonb_build_object('reason','already_sent')); end if;
  return jsonb_build_object('result','ok','detail',jsonb_build_object('channel','email','subject',v_subject,'email_id',v_id));
end $function$;

-- 3 ───────────────────────────────────────────────────────────────────────────
-- Daily (cron atlas-wf-venue-time-events, 16:40 UTC). For entertainment venues whose automations are on:
--   birthday.soon  21 days before a member's birthday (CP-261)
--   spin.ready     on day 3 of the weekly-spin week, for members who haven't spun from home yet (CP-286;
--                  only when the venue's free weekly spin is on)
create or replace function public.wf_emit_venue_time_events()
returns integer language plpgsql security definer set search_path = public as $$
declare b record; r record; v_tz text; v_target date; v_n int := 0; v_ws timestamptz; v_listens text[];
begin
  if not public.wf_engine_on() then return 0; end if;
  for b in
    select s.business_id, coalesce(bz.weekly_spin_enabled, false) as spin_on from public.business_automation_settings s
      join public.businesses bz on bz.id = s.business_id
     where s.enabled and bz.layout_preset = 'entertainment' and not coalesce(bz.is_demo, false)
  loop
    select coalesce(array_agg(distinct ev), '{}') into v_listens
      from public.workflows w join public.workflow_versions v on v.id = w.current_version_id,
           jsonb_array_elements(v.graph->'nodes') n, jsonb_array_elements_text(coalesce(n->'config'->'events','[]'::jsonb)) ev
     where w.business_id = b.business_id and w.status in ('active','testing') and n->>'type' = 't.event'
       and ev in ('birthday.soon','spin.ready');
    continue when cardinality(v_listens) = 0;
    v_tz := public.business_timezone(b.business_id);

    if 'birthday.soon' = any(v_listens) then
      v_target := (now() at time zone v_tz)::date + 21;
      for r in
        select m.id from public.business_memberships m join public.profiles p on p.id = m.user_id
         where m.business_id = b.business_id and coalesce(m.is_demo, false) = false and m.status not in ('blocked','canceled')
           and p.birthday is not null and to_char(p.birthday, 'MMDD') = to_char(v_target, 'MMDD')
      loop
        perform public.wf_emit(b.business_id, r.id, 'birthday.soon', jsonb_build_object('birthday', v_target),
                               r.id::text || ':' || extract(year from v_target)::text);
        v_n := v_n + 1;
      end loop;
    end if;

    if 'spin.ready' = any(v_listens) and b.spin_on then
      v_ws := public.weekly_spin_week_start(b.business_id);
      if (now() at time zone v_tz)::date = (v_ws at time zone v_tz)::date + 2 then
        for r in
          select m.id from public.business_memberships m
           where m.business_id = b.business_id and coalesce(m.is_demo, false) = false and m.status not in ('blocked','canceled')
             and m.user_id is not null
             and not exists (select 1 from public.mystery_reward_spins s where s.membership_id = m.id and s.source = 'home' and s.awarded_at >= v_ws)
        loop
          perform public.wf_emit(b.business_id, r.id, 'spin.ready', jsonb_build_object('week_start', v_ws),
                                 r.id::text || ':' || (v_ws at time zone v_tz)::date::text);
          v_n := v_n + 1;
        end loop;
      end if;
    end if;
  end loop;
  return v_n;
end $$;
revoke all on function public.wf_emit_venue_time_events() from public, anon, authenticated;

create or replace function public._wf_ev_home_spin()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_pool record; v_due timestamptz;
begin
  begin
    if new.source is distinct from 'home' or new.membership_id is null then return new; end if;
    if not exists (select 1 from public.businesses b where b.id = new.business_id and b.layout_preset = 'entertainment') then return new; end if;
    select p.prize_name, p.kind, p.reward_id, p.points_amount, p.expires_days into v_pool from public.mystery_reward_pool p where p.id = new.prize_id;
    if v_pool.kind = 'reward' then v_due := public.prize_expires_at(new.business_id, v_pool.expires_days); end if;
    perform public.wf_emit(new.business_id, new.membership_id, 'spin.won',
      jsonb_strip_nulls(jsonb_build_object(
        'kind', coalesce(v_pool.kind, 'points'),
        'offer_name', coalesce(nullif(btrim(v_pool.prize_name), ''), 'bonus points'),
        'reward_id', v_pool.reward_id,
        'points_amount', v_pool.points_amount,
        'due_at', v_due)),
      new.id::text);
  exception when others then null; end;
  return new;
end $$;
drop trigger if exists trg_wf_ev_home_spin on public.mystery_reward_spins;
create trigger trg_wf_ev_home_spin after insert on public.mystery_reward_spins
  for each row execute function public._wf_ev_home_spin();

-- 4 ───────────────────────────────────────────────────────────────────────────
-- What one email journey did, for Desk → Campaigns → Automations → Performance.
--   sent       emails actually delivered to the email service (status 'sent')
--   opened     opened at least once (tracking pixel; Apple Mail pre-loads images, so this runs high)
--   clicked    tapped any link in the email
--   came_back  checked in or bought something 2 hours to 7 days after the email (the first 2 hours are left out:
--              many emails fire while the player is still at the counter, e.g. the purchase that unlocked a prize)
--   spent      purchases (events.amount_cents) in that same window
--   held       waiting or held (sending switched off / queued)
create or replace function public.venue_email_performance(p_business_id uuid, p_key text, p_days integer default 90)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb; v_graph jsonb;
begin
  perform public.wf_assert_suite_access(p_business_id);
  select v2.graph into v_graph from public.workflows w join public.workflow_versions v2 on v2.id = w.current_version_id
   where w.business_id = p_business_id and w.system_key = p_key;
  with o as (
    select o.* from public.email_outbox o
      join public.workflow_runs r on r.id = o.workflow_run_id
      join public.workflows w on w.id = r.workflow_id
     where o.business_id = p_business_id and w.system_key = p_key
       and o.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 90), 365)))
  ), s as (
    select o.*,
           least((select min(ce.created_at) from public.check_in_events ce
                   where ce.membership_id = o.membership_id and ce.created_at > o.sent_at + interval '2 hours' and ce.created_at <= o.sent_at + interval '7 days'),
                 (select min(e.created_at) from public.events e
                   where e.membership_id = o.membership_id and e.event_type = 'purchase' and e.created_at > o.sent_at + interval '2 hours' and e.created_at <= o.sent_at + interval '7 days')) as back_at,
           coalesce((select sum(e.amount_cents) from public.events e
                      where e.membership_id = o.membership_id and e.event_type = 'purchase' and e.created_at > o.sent_at + interval '2 hours' and e.created_at <= o.sent_at + interval '7 days'), 0)::bigint as spent
      from o where o.status = 'sent' and o.sent_at is not null
  ), wk as (
    select generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') as w
  )
  select jsonb_build_object(
    'sent',        (select count(*) from s),
    'opened',      (select count(*) from s where opened_at is not null or clicked_at is not null),
    'clicked',     (select count(*) from s where clicked_at is not null),
    'came_back',   (select count(*) from s where back_at is not null),
    'spent_cents', (select coalesce(sum(spent), 0) from s),
    'spenders',    (select count(*) from s where spent > 0),
    'held',        (select count(*) from o where o.status in ('queued','sending') or (o.status = 'skipped' and o.error = 'venue_email_off')),
    'last_sent_at',(select max(sent_at) from s),
    'weeks', (select coalesce(jsonb_agg(jsonb_build_object(
                 'week', to_char(wk.w, 'YYYY-MM-DD'),
                 'sent',      (select count(*) from s where date_trunc('week', s.sent_at) = wk.w),
                 'opened',    (select count(*) from s where date_trunc('week', s.sent_at) = wk.w and (s.opened_at is not null or s.clicked_at is not null)),
                 'clicked',   (select count(*) from s where date_trunc('week', s.sent_at) = wk.w and s.clicked_at is not null),
                 'came_back', (select count(*) from s where date_trunc('week', s.sent_at) = wk.w and s.back_at is not null)) order by wk.w), '[]'::jsonb) from wk),
    'emails', (select coalesce(jsonb_agg(x order by x->>'node_id'), '[]'::jsonb) from (
                 select jsonb_build_object('node_id', s.node_id,
                   'label', coalesce((select n->>'label' from jsonb_array_elements(coalesce(v_graph->'nodes','[]'::jsonb)) n where n->>'id' = s.node_id), s.node_id),
                   'sent', count(*), 'opened', count(*) filter (where s.opened_at is not null or s.clicked_at is not null),
                   'clicked', count(*) filter (where s.clicked_at is not null), 'came_back', count(*) filter (where s.back_at is not null)) x
                 from s group by s.node_id) q),
    'history', (select coalesce(jsonb_agg(h order by h->>'sent_at' desc), '[]'::jsonb) from (
                 select jsonb_build_object(
                   'who', coalesce(nullif(btrim(p.full_name), ''), split_part(s.to_email, '@', 1)),
                   'subject', s.subject, 'sent_at', s.sent_at, 'opened_at', coalesce(s.opened_at, s.clicked_at), 'clicked_at', s.clicked_at,
                   'back_at', s.back_at, 'spent_cents', s.spent) h
                 from s left join public.profiles p on p.id = s.user_id
                 order by s.sent_at desc limit 40) q)
  ) into v;
  return v;
end $$;
revoke all on function public.venue_email_performance(uuid, text, integer) from public, anon;
grant execute on function public.venue_email_performance(uuid, text, integer) to authenticated;

-- One row per journey for the desk list: last 30 days.
create or replace function public.venue_email_summary(p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.wf_assert_suite_access(p_business_id);
  select coalesce(jsonb_object_agg(k, x), '{}'::jsonb) into v from (
    select w.system_key k, jsonb_build_object(
      'sent',      count(*) filter (where o.status = 'sent'),
      'opened',    count(*) filter (where o.status = 'sent' and (o.opened_at is not null or o.clicked_at is not null)),
      'clicked',   count(*) filter (where o.status = 'sent' and o.clicked_at is not null),
      'came_back', count(*) filter (where o.status = 'sent' and (
                     exists (select 1 from public.check_in_events ce where ce.membership_id = o.membership_id and ce.created_at > o.sent_at + interval '2 hours' and ce.created_at <= o.sent_at + interval '7 days')
                     or exists (select 1 from public.events e where e.membership_id = o.membership_id and e.event_type = 'purchase' and e.created_at > o.sent_at + interval '2 hours' and e.created_at <= o.sent_at + interval '7 days'))),
      'held',      count(*) filter (where o.status in ('queued','sending') or (o.status = 'skipped' and o.error = 'venue_email_off'))) x
      from public.email_outbox o
      join public.workflow_runs r on r.id = o.workflow_run_id
      join public.workflows w on w.id = r.workflow_id
     where o.business_id = p_business_id and w.system_key is not null and o.created_at > now() - interval '30 days'
     group by w.system_key) q;
  return v;
end $$;
revoke all on function public.venue_email_summary(uuid) from public, anon;
grant execute on function public.venue_email_summary(uuid) to authenticated;

-- 5 ───────────────────────────────────────────────────────────────────────────
-- The email dispatcher never ran in production before CP-286, so venue emails piled up as 'queued'.
-- Anything older than 48 h is out of date ("Welcome" weeks after joining, prizes already spent): never send it.
update public.email_outbox set status = 'skipped', error = 'stale'
 where status = 'queued' and template = 'arcade' and created_at < now() - interval '48 hours';

commit;
