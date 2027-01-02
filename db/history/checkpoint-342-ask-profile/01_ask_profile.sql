-- CP-342 · Ask tab, saved treatments, and messages between a patient and the clinic.
--
--   medspa_saves      what a patient saved (Profile → Saved). Only that patient can read it.
--   ask_clinics       is the Ask tab on for a clinic? Off until Atlas turns it on the first time.
--   ask_consents      the patient agreed to the AI notice at this clinic.
--   ask_daily/usage   how many AI questions a patient asked today / what a clinic's AI cost this month.
--   patient_threads   one conversation per patient and clinic; patient_messages holds the messages.
--
-- AI questions and answers are never stored here. Every write goes through a function that checks who is
-- asking; the tables themselves refuse direct writes. Additive only: no existing table is changed.
-- Safe to run twice.

begin;

/* ── who may read a clinic's patient messages ─────────────────────────────── */
-- The clinic's own team and Atlas admins. Atlas VAs are left out on purpose.
create or replace function public.ask_staff(p_business_id uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.is_agency_admin()
      or exists (select 1 from public.business_users
                  where user_id = auth.uid() and business_id = p_business_id
                    and role in ('business_manager', 'business_staff'));
$$;

/* ── saved treatments and shop items ──────────────────────────────────────── */
create table if not exists public.medspa_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  item_key text not null check (item_key ~ '^[ti]:[A-Za-z0-9_.-]{1,80}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, business_id, item_key)
);
alter table public.medspa_saves enable row level security;
revoke all on public.medspa_saves from anon, authenticated;
grant select on public.medspa_saves to authenticated;
drop policy if exists medspa_saves_own on public.medspa_saves;
create policy medspa_saves_own on public.medspa_saves for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.medspa_set_saved(p_business_id uuid, p_item_key text, p_saved boolean) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if not p_saved then
    delete from public.medspa_saves where user_id = v_user and business_id = p_business_id and item_key = p_item_key;
    return false;
  end if;
  if not exists (select 1 from public.business_memberships where user_id = v_user and business_id = p_business_id) then
    raise exception 'not a patient here' using errcode = '42501';
  end if;
  if (select count(*) from public.medspa_saves where user_id = v_user and business_id = p_business_id) >= 100 then
    raise exception 'You can save up to 100 things. Remove one first.';
  end if;
  insert into public.medspa_saves (user_id, business_id, item_key) values (v_user, p_business_id, p_item_key) on conflict do nothing;
  return true;
end $$;

/* ── the Ask switch ───────────────────────────────────────────────────────── */
create table if not exists public.ask_clinics (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  enabled boolean not null default false,
  approved_at timestamptz,                         -- first switched on by Atlas; the clinic can pause and resume after that
  monthly_cap_cents integer not null default 2500, -- AI cost per calendar month, then patients get "message the team"
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.ask_clinics enable row level security;
revoke all on public.ask_clinics from anon, authenticated;

create or replace function public.ask_is_on(p_business_id uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select enabled from public.ask_clinics where business_id = p_business_id), false);
$$;

-- What a clinic still needs before Ask can be on: a photo to show, a phone number for anything urgent, a menu to answer from.
create or replace function public.ask_missing(p_business_id uuid) returns text[]
language sql stable security definer set search_path to 'public' as $$
  select array_remove(array[
    case when coalesce(nullif(btrim(b.medspa_config #>> '{ask,photo_url}'), ''), nullif(btrim(b.hero_image_url), '')) is null then 'photo' end,
    case when coalesce(nullif(btrim(b.contact_info ->> 'phone'), ''), nullif(btrim(b.medspa_config #>> '{booking,phone}'), '')) is null then 'phone' end,
    case when not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(b.medspa_config -> 'treatments') = 'array' then b.medspa_config -> 'treatments' else '[]'::jsonb end) t
       where (t ->> 'is_active') is distinct from 'false') then 'menu' end
  ], null) from public.businesses b where b.id = p_business_id;
$$;

create or replace function public.ask_state(p_business_id uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.ask_staff(p_business_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select jsonb_build_object(
    'enabled', coalesce(a.enabled, false), 'approved', a.approved_at is not null, 'admin', public.is_agency_admin(),
    'missing', to_jsonb(public.ask_missing(p_business_id)))
    from (select 1) x left join public.ask_clinics a on a.business_id = p_business_id);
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
    if not v_admin and not exists (select 1 from public.ask_clinics where business_id = p_business_id and approved_at is not null) then
      raise exception 'Atlas turns Ask on the first time. Message us and we''ll set it up with you.';
    end if;
    v_missing := public.ask_missing(p_business_id);
    if cardinality(v_missing) > 0 then raise exception 'Ask still needs: %', array_to_string(v_missing, ', '); end if;
  end if;
  insert into public.ask_clinics as a (business_id, enabled, approved_at, updated_by)
  values (p_business_id, p_on, case when p_on and v_admin then now() end, auth.uid())
  on conflict (business_id) do update set enabled = excluded.enabled, approved_at = coalesce(a.approved_at, excluded.approved_at),
    updated_at = now(), updated_by = excluded.updated_by;
  return public.ask_state(p_business_id);
end $$;

/* ── the AI notice, daily limit and monthly cost ──────────────────────────── */
create table if not exists public.ask_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  agreed_at timestamptz not null default now(),
  primary key (user_id, business_id)
);
create table if not exists public.ask_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  day date not null,
  n integer not null default 0,
  primary key (user_id, business_id, day)
);
create table if not exists public.ask_usage (
  business_id uuid not null references public.businesses(id) on delete cascade,
  month date not null,
  cents numeric not null default 0,
  calls integer not null default 0,
  primary key (business_id, month)
);
alter table public.ask_consents enable row level security;
alter table public.ask_daily enable row level security;
alter table public.ask_usage enable row level security;
revoke all on public.ask_consents, public.ask_daily, public.ask_usage from anon, authenticated;

create or replace function public.ask_agree(p_business_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.business_memberships where user_id = auth.uid() and business_id = p_business_id) then
    raise exception 'not a patient here' using errcode = '42501';
  end if;
  insert into public.ask_consents (user_id, business_id) values (auth.uid(), p_business_id) on conflict do nothing;
end $$;

-- Called once before every AI answer. 'ok' counts it; anything else means: don't ask the AI.
create or replace function public.ask_take(p_business_id uuid) returns text
language plpgsql security definer set search_path to 'public' as $$
declare v_user uuid := auth.uid(); v_n integer; v_today date := (now() at time zone 'utc')::date;
begin
  if v_user is null or not exists (select 1 from public.business_memberships where user_id = v_user and business_id = p_business_id) then return 'signin'; end if;
  if not public.ask_is_on(p_business_id) then return 'off'; end if;
  if not exists (select 1 from public.ask_consents where user_id = v_user and business_id = p_business_id) then return 'consent'; end if;
  if coalesce((select cents from public.ask_usage where business_id = p_business_id and month = date_trunc('month', now() at time zone 'utc')::date), 0)
     >= (select monthly_cap_cents from public.ask_clinics where business_id = p_business_id) then return 'budget'; end if;
  insert into public.ask_daily as d (user_id, business_id, day, n) values (v_user, p_business_id, v_today, 1)
  on conflict (user_id, business_id, day) do update set n = d.n + 1 where d.n < 30
  returning n into v_n;
  return case when v_n is null then 'daily' else 'ok' end;
end $$;

create or replace function public.ask_usage_add(p_business_id uuid, p_cents numeric) returns numeric
language sql security definer set search_path to 'public' as $$
  insert into public.ask_usage as u (business_id, month, cents, calls)
  values (p_business_id, date_trunc('month', now() at time zone 'utc')::date, greatest(p_cents, 0), 1)
  on conflict (business_id, month) do update set cents = u.cents + excluded.cents, calls = u.calls + 1
  returning cents;
$$;

/* ── messages ─────────────────────────────────────────────────────────────── */
create table if not exists public.patient_threads (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  last_body text not null default '',
  last_from_team boolean not null default false,
  waiting_since timestamptz,      -- the first patient message the team hasn't answered
  patient_read_at timestamptz,
  team_read_at timestamptz,
  team_alerted_at timestamptz,
  primary key (business_id, user_id)
);
create table if not exists public.patient_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  user_id uuid not null,          -- the patient whose conversation this is
  from_team boolean not null,
  author_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (business_id, user_id) references public.patient_threads(business_id, user_id) on delete cascade
);
create index if not exists patient_messages_thread on public.patient_messages (business_id, user_id, created_at desc);
create index if not exists patient_messages_author on public.patient_messages (author_id);
create index if not exists patient_threads_inbox on public.patient_threads (business_id, last_at desc);
create index if not exists patient_threads_user on public.patient_threads (user_id);
alter table public.patient_threads enable row level security;
alter table public.patient_messages enable row level security;
revoke all on public.patient_threads, public.patient_messages from anon, authenticated;
grant select on public.patient_messages to authenticated; -- live updates follow the rule below
drop policy if exists patient_messages_read on public.patient_messages;
create policy patient_messages_read on public.patient_messages for select to authenticated
  using (user_id = (select auth.uid()) or public.ask_staff(business_id));

-- What the Ask tab needs in one call: did this patient agree, and is a team reply waiting?
create or replace function public.ask_me(p_business_id uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'agreed', exists (select 1 from public.ask_consents where user_id = auth.uid() and business_id = p_business_id),
    'thread', exists (select 1 from public.patient_threads where user_id = auth.uid() and business_id = p_business_id),
    'unread', coalesce((select count(*) from public.patient_messages m join public.patient_threads t using (business_id, user_id)
                         where m.user_id = auth.uid() and m.business_id = p_business_id and m.from_team
                           and m.created_at > coalesce(t.patient_read_at, '-infinity')), 0));
$$;

-- The patient writes. The team hears about it once per burst (not per line); the alert never carries the text.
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
       where bu.business_id = p_business_id and bu.role in ('business_manager', 'business_staff') and bu.user_id <> v_user
      on conflict (idempotency_key) where idempotency_key is not null do nothing;
      update public.patient_threads set team_alerted_at = now() where business_id = p_business_id and user_id = v_user;
    exception when others then raise warning 'patient message % alert failed: %', v_id, sqlerrm;
    end;
  end if;
  return v_id;
end $$;

-- The team answers a conversation the patient started. The patient's alert says who replied, never what.
create or replace function public.patient_reply(p_business_id uuid, p_user_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v_body text := btrim(coalesce(p_body, '')); v_id uuid; v_quiet boolean; b record;
begin
  if not public.ask_staff(p_business_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if char_length(v_body) < 1 then raise exception 'Write a reply first.'; end if;
  if char_length(v_body) > 2000 then raise exception 'That reply is too long. Keep it under 2,000 characters.'; end if;
  perform 1 from public.patient_threads where business_id = p_business_id and user_id = p_user_id for update;
  if not found then raise exception 'conversation not found'; end if;
  -- A second line within two minutes that the patient hasn't opened yet doesn't ring their phone again.
  select exists (select 1 from public.patient_messages m join public.patient_threads t using (business_id, user_id)
                  where m.business_id = p_business_id and m.user_id = p_user_id and m.from_team
                    and m.created_at > now() - interval '2 minutes' and m.created_at > coalesce(t.patient_read_at, '-infinity')) into v_quiet;
  insert into public.patient_messages (business_id, user_id, from_team, author_id, body)
  values (p_business_id, p_user_id, true, auth.uid(), v_body) returning id into v_id;
  update public.patient_threads set last_at = clock_timestamp(), last_body = left(v_body, 160), last_from_team = true,
         waiting_since = null, team_read_at = clock_timestamp()
   where business_id = p_business_id and user_id = p_user_id;
  if not v_quiet then
    begin
      select slug::text as slug, name into b from public.businesses where id = p_business_id;
      insert into public.notifications (user_id, business_id, kind, title, body, link_path, source, idempotency_key)
      values (p_user_id, p_business_id, 'team_reply', b.name || ' replied', 'Tap to read your message.', '/' || b.slug || '/ask?team=1', 'ask', 'team_reply:' || v_id)
      on conflict (idempotency_key) where idempotency_key is not null do nothing;
    exception when others then raise warning 'team reply % alert failed: %', v_id, sqlerrm;
    end;
  end if;
  return v_id;
end $$;

create or replace function public.patient_chat(p_business_id uuid, p_limit integer default 200)
returns table (id uuid, from_team boolean, author_name text, body text, created_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  select * from (
    select m.id, m.from_team, case when m.from_team then nullif(btrim(p.full_name), '') end, m.body, m.created_at
      from public.patient_messages m left join public.profiles p on p.id = m.author_id
     where m.business_id = p_business_id and m.user_id = auth.uid()
     order by m.created_at desc limit least(greatest(coalesce(p_limit, 200), 1), 500)) t
  order by 5;
$$;

-- Read up to the newest message on screen, so one that lands a second later still counts as new.
create or replace function public.patient_mark_read(p_business_id uuid, p_seen timestamptz) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  update public.patient_threads set patient_read_at = greatest(coalesce(patient_read_at, '-infinity'), least(p_seen, clock_timestamp()))
   where business_id = p_business_id and user_id = auth.uid();
  update public.notifications set read_at = now()
   where user_id = auth.uid() and business_id = p_business_id and kind = 'team_reply' and read_at is null and created_at <= clock_timestamp();
end $$;

create or replace function public.patient_inbox(p_business_id uuid)
returns table (user_id uuid, membership_id uuid, full_name text, phone text, email text, points_balance integer, visit_count integer, joined_at timestamptz,
               last_at timestamptz, last_body text, last_from_team boolean, waiting_since timestamptz, unread boolean)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.ask_staff(p_business_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select t.user_id, m.id, nullif(btrim(p.full_name), ''), p.phone, p.email::text, coalesce(m.points_balance, 0), coalesce(m.visit_count, 0), m.joined_at,
           t.last_at, t.last_body, t.last_from_team, t.waiting_since,
           exists (select 1 from public.patient_messages x where x.business_id = t.business_id and x.user_id = t.user_id and not x.from_team
                     and x.created_at > coalesce(t.team_read_at, '-infinity'))
      from public.patient_threads t
      left join public.business_memberships m on m.business_id = t.business_id and m.user_id = t.user_id
      left join public.profiles p on p.id = t.user_id
     where t.business_id = p_business_id
     order by (t.waiting_since is null), t.last_at desc limit 300;
end $$;

create or replace function public.patient_thread_desk(p_business_id uuid, p_user_id uuid, p_limit integer default 300)
returns table (id uuid, from_team boolean, author_name text, mine boolean, body text, created_at timestamptz)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.ask_staff(p_business_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  return query select * from (
    select m.id, m.from_team, nullif(btrim(p.full_name), ''), coalesce(m.from_team and m.author_id = auth.uid(), false), m.body, m.created_at
      from public.patient_messages m left join public.profiles p on p.id = m.author_id
     where m.business_id = p_business_id and m.user_id = p_user_id
     order by m.created_at desc limit least(greatest(coalesce(p_limit, 300), 1), 500)) t order by 6;
end $$;

create or replace function public.patient_thread_read(p_business_id uuid, p_user_id uuid, p_seen timestamptz) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.ask_staff(p_business_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.patient_threads set team_read_at = greatest(coalesce(team_read_at, '-infinity'), least(p_seen, clock_timestamp()))
   where business_id = p_business_id and user_id = p_user_id;
end $$;

-- "No reply needed": clears the waiting mark without sending anything.
create or replace function public.patient_thread_done(p_business_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.ask_staff(p_business_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.patient_threads set waiting_since = null where business_id = p_business_id and user_id = p_user_id;
end $$;

-- The desk's badge: conversations waiting for an answer.
create or replace function public.patient_waiting(p_business_id uuid) returns integer
language sql stable security definer set search_path to 'public' as $$
  select case when public.ask_staff(p_business_id)
    then (select count(*)::int from public.patient_threads where business_id = p_business_id and waiting_since is not null) else 0 end;
$$;

/* ── Atlas admin → Patient Ask ────────────────────────────────────────────── */
-- Counts and dates only. What patients write is never returned here.
create or replace function public.ask_admin_overview() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare v_month date := date_trunc('month', now() at time zone 'utc')::date;
begin
  if not public.is_agency_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(r order by r ->> 'name') from (
    select jsonb_build_object(
      'id', b.id, 'slug', b.slug::text, 'name', b.name, 'demo', coalesce(b.is_demo, false),
      'enabled', coalesce(a.enabled, false), 'approved_at', a.approved_at, 'missing', to_jsonb(public.ask_missing(b.id)),
      'questions', coalesce(u.calls, 0), 'cents', round(coalesce(u.cents, 0), 1), 'cap_cents', coalesce(a.monthly_cap_cents, 2500),
      'agreed', (select count(*) from public.ask_consents c where c.business_id = b.id),
      'conversations', (select count(*) from public.patient_threads t where t.business_id = b.id),
      'waiting', (select count(*) from public.patient_threads t where t.business_id = b.id and t.waiting_since is not null),
      'oldest_waiting', (select min(t.waiting_since) from public.patient_threads t where t.business_id = b.id)) as r
      from public.businesses b
      left join public.ask_clinics a on a.business_id = b.id
      left join public.ask_usage u on u.business_id = b.id and u.month = v_month
     where b.layout_preset = 'medspa' and coalesce(b.status, '') <> 'archived') q), '[]'::jsonb);
end $$;

/* ── who may call what ────────────────────────────────────────────────────── */
do $$
declare f text;
begin
  foreach f in array array[
    'ask_staff(uuid)', 'medspa_set_saved(uuid,text,boolean)', 'ask_state(uuid)', 'ask_set(uuid,boolean)', 'ask_agree(uuid)', 'ask_me(uuid)', 'ask_take(uuid)',
    'patient_send(uuid,text)', 'patient_reply(uuid,uuid,text)', 'patient_chat(uuid,integer)', 'patient_mark_read(uuid,timestamptz)', 'patient_inbox(uuid)',
    'patient_thread_desk(uuid,uuid,integer)', 'patient_thread_read(uuid,uuid,timestamptz)', 'patient_thread_done(uuid,uuid)', 'patient_waiting(uuid)', 'ask_admin_overview()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  foreach f in array array['ask_missing(uuid)', 'ask_usage_add(uuid,numeric)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
revoke all on function public.ask_is_on(uuid) from public;
grant execute on function public.ask_is_on(uuid) to anon, authenticated, service_role;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'patient_messages') then
    alter publication supabase_realtime add table public.patient_messages;
  end if;
end $$;

commit;
