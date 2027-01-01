-- CP-343 · Ask is on in every med spa app.
--
-- CP-342 kept it off until Atlas switched each clinic on. Now it is on as soon as a clinic has a photo, a
-- phone number and a menu, for today's clinics and every new one. ask_clinics only remembers a choice: a
-- clinic's manager or Atlas can pause it in the App Builder or Admin → Ask Tab, and turn it back on.
--   ask_take      the $25 a month AI limit also counts for clinics nobody has switched by hand
--   patient_send  a clinic with no team logins yet: Atlas admins get the alert, so no message goes unseen
-- Functions only; no table or row is changed. Safe to run twice. Needs CP-342.

begin;

create or replace function public.ask_is_on(p_business_id uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce(
    (select enabled from public.ask_clinics where business_id = p_business_id),
    (select cardinality(public.ask_missing(id)) = 0 from public.businesses where id = p_business_id and layout_preset = 'medspa'),
    false);
$$;

create or replace function public.ask_state(p_business_id uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.ask_staff(p_business_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select jsonb_build_object( -- 'approved' stays for app versions still open from before this change
    'enabled', public.ask_is_on(p_business_id), 'approved', true, 'admin', public.is_agency_admin(),
    'missing', to_jsonb(public.ask_missing(p_business_id))));
end $$;

create or replace function public.ask_set(p_business_id uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_admin boolean := public.is_agency_admin(); v_missing text[];
begin
  if not (v_admin or exists (select 1 from public.business_users
           where user_id = auth.uid() and business_id = p_business_id and role = 'business_manager')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.businesses where id = p_business_id and layout_preset = 'medspa') then raise exception 'not a med spa'; end if;
  if p_on then
    v_missing := public.ask_missing(p_business_id);
    if cardinality(v_missing) > 0 then raise exception 'Ask still needs: %', array_to_string(v_missing, ', '); end if;
  end if;
  insert into public.ask_clinics as a (business_id, enabled, approved_at, updated_by)
  values (p_business_id, p_on, case when p_on and v_admin then now() end, auth.uid())
  on conflict (business_id) do update set enabled = excluded.enabled, approved_at = coalesce(a.approved_at, excluded.approved_at),
    updated_at = now(), updated_by = excluded.updated_by;
  return public.ask_state(p_business_id);
end $$;

create or replace function public.ask_take(p_business_id uuid) returns text
language plpgsql security definer set search_path to 'public' as $$
declare v_user uuid := auth.uid(); v_n integer; v_today date := (now() at time zone 'utc')::date;
begin
  if v_user is null or not exists (select 1 from public.business_memberships where user_id = v_user and business_id = p_business_id) then return 'signin'; end if;
  if not public.ask_is_on(p_business_id) then return 'off'; end if;
  if not exists (select 1 from public.ask_consents where user_id = v_user and business_id = p_business_id) then return 'consent'; end if;
  if coalesce((select cents from public.ask_usage where business_id = p_business_id and month = date_trunc('month', now() at time zone 'utc')::date), 0)
     >= coalesce((select monthly_cap_cents from public.ask_clinics where business_id = p_business_id), 2500) then return 'budget'; end if;
  insert into public.ask_daily as d (user_id, business_id, day, n) values (v_user, p_business_id, v_today, 1)
  on conflict (user_id, business_id, day) do update set n = d.n + 1 where d.n < 30
  returning n into v_n;
  return case when v_n is null then 'daily' else 'ok' end;
end $$;

create or replace function public.patient_send(p_business_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v_user uuid := auth.uid(); v_body text := btrim(coalesce(p_body, '')); v_id uuid; v_slug text; t public.patient_threads%rowtype;
begin
  if v_user is null or not exists (select 1 from public.business_memberships where user_id = v_user and business_id = p_business_id) then
    raise exception 'Please sign in first.' using errcode = '42501';
  end if;
  if not public.ask_is_on(p_business_id) then raise exception 'Messages are off right now. Please call the clinic.'; end if;
  if char_length(v_body) < 1 then raise exception 'Write a message first.'; end if;
  if char_length(v_body) > 2000 then raise exception 'That message is too long. Keep it under 2,000 characters.'; end if;
  if (select count(*) from public.patient_messages where business_id = p_business_id and user_id = v_user and not from_team
        and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'That''s a lot of messages at once. Please call the clinic if it''s urgent.';
  end if;
  insert into public.patient_threads (business_id, user_id) values (p_business_id, v_user) on conflict do nothing;
  select * into t from public.patient_threads where business_id = p_business_id and user_id = v_user for update;
  insert into public.patient_messages (business_id, user_id, from_team, author_id, body)
  values (p_business_id, v_user, false, v_user, v_body) returning id into v_id;
  update public.patient_threads set last_at = clock_timestamp(), last_body = left(v_body, 160), last_from_team = false,
         waiting_since = coalesce(waiting_since, clock_timestamp()), patient_read_at = clock_timestamp()
   where business_id = p_business_id and user_id = v_user;

  if t.team_alerted_at is null or t.team_alerted_at < now() - interval '10 minutes' or t.team_read_at > t.team_alerted_at then
    begin
      select slug::text into v_slug from public.businesses where id = p_business_id;
      insert into public.notifications (user_id, business_id, kind, title, body, link_path, source, idempotency_key)
      select distinct on (bu.user_id) bu.user_id, p_business_id, 'patient_message', 'New patient message',
             'A patient is waiting for a reply.', '/' || v_slug || '/desk?view=messages', 'ask', 'patient_message:' || v_id || ':' || bu.user_id
        from public.business_users bu
       where bu.user_id <> v_user and (
             (bu.business_id = p_business_id and bu.role in ('business_manager', 'business_staff'))
          or (bu.role = 'agency_admin' and not exists (select 1 from public.business_users s where s.business_id = p_business_id and s.role in ('business_manager', 'business_staff'))))
      on conflict (idempotency_key) where idempotency_key is not null do nothing;
      update public.patient_threads set team_alerted_at = now() where business_id = p_business_id and user_id = v_user;
    exception when others then raise warning 'patient message % alert failed: %', v_id, sqlerrm;
    end;
  end if;
  return v_id;
end $$;

create or replace function public.ask_admin_overview() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare v_month date := date_trunc('month', now() at time zone 'utc')::date;
begin
  if not public.is_agency_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(r order by r ->> 'name') from (
    select jsonb_build_object(
      'id', b.id, 'slug', b.slug::text, 'name', b.name, 'demo', coalesce(b.is_demo, false),
      'enabled', public.ask_is_on(b.id), 'approved_at', a.approved_at, 'paused', a.enabled is false, 'missing', to_jsonb(public.ask_missing(b.id)),
      'questions', coalesce(u.calls, 0), 'cents', round(coalesce(u.cents, 0), 1), 'cap_cents', coalesce(a.monthly_cap_cents, 2500),
      'agreed', (select count(*) from public.ask_consents c where c.business_id = b.id),
      'conversations', (select count(*) from public.patient_threads t where t.business_id = b.id),
      'waiting', (select count(*) from public.patient_threads t where t.business_id = b.id and t.waiting_since is not null),
      'staff', (select count(distinct s.user_id) from public.business_users s where s.business_id = b.id and s.role in ('business_manager', 'business_staff')),
      'oldest_waiting', (select min(t.waiting_since) from public.patient_threads t where t.business_id = b.id)) as r
      from public.businesses b
      left join public.ask_clinics a on a.business_id = b.id
      left join public.ask_usage u on u.business_id = b.id and u.month = v_month
     where b.layout_preset = 'medspa' and coalesce(b.status, '') <> 'archived') q), '[]'::jsonb);
end $$;

commit;
