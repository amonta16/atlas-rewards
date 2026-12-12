-- CP-294 · Atlas Team hub: client onboarding checklist + one group chat per clinic.
--
-- The hub lives in the Atlas Team app (/team). Atlas staff (agency_admin / agency_va) see every
-- client clinic; a clinic's manager and front desk see their own clinic's chat and launch checklist.
--
--   hub_clients   which businesses are Atlas clients being onboarded / looked after (added by
--                 Atlas, or automatically when an agency billing subscription starts)
--   hub_steps     checklist steps Atlas ticked by hand (the rest tick themselves from live data)
--   hub_messages  the clinic's group chat with Atlas; kind 'note' = Atlas-only internal note
--   hub_reads     last time each person read a clinic's chat (unread badges)
--
-- Every write goes through SECURITY DEFINER functions below; the tables themselves only expose
-- SELECT on hub_messages (RLS-filtered) so Supabase Realtime can deliver new messages.
-- Safe to re-run.

begin;

-- ── tables ──────────────────────────────────────────────────────────────────────────────────
create table if not exists public.hub_clients (
  business_id   uuid primary key references public.businesses(id) on delete cascade,
  added_at      timestamptz not null default now(),
  added_by      uuid references auth.users(id) on delete set null,
  lead_user_id  uuid references auth.users(id) on delete set null,
  kickoff_at    timestamptz,
  archived_at   timestamptz
);

create table if not exists public.hub_steps (
  business_id uuid not null references public.hub_clients(business_id) on delete cascade,
  step        text not null check (step in ('paid','welcome','kickoff','signed_in','treatments','booking','rewards','gifts','payouts','review','first_patient','day7','day30')),
  done_at     timestamptz not null default now(),
  done_by     uuid references auth.users(id) on delete set null,
  primary key (business_id, step)
);

create table if not exists public.hub_messages (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  author_id   uuid references auth.users(id) on delete set null,
  kind        text not null default 'chat' check (kind in ('chat','note')),
  body        text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at  timestamptz not null default now()
);
create index if not exists hub_messages_business_created on public.hub_messages (business_id, created_at desc);

create table if not exists public.hub_reads (
  business_id  uuid not null references public.businesses(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

alter table public.hub_clients  enable row level security;
alter table public.hub_steps    enable row level security;
alter table public.hub_messages enable row level security;
alter table public.hub_reads    enable row level security;

revoke all on public.hub_clients, public.hub_steps, public.hub_messages, public.hub_reads from anon, authenticated;
grant select on public.hub_messages to authenticated;

drop policy if exists hub_messages_read on public.hub_messages;
create policy hub_messages_read on public.hub_messages for select to authenticated
  using (public.staffs_business(business_id) and (kind = 'chat' or public.is_agency_staff()));

-- Realtime: new messages reach open chats (RLS above decides who receives them).
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'hub_messages') then
    alter publication supabase_realtime add table public.hub_messages;
  end if;
end $$;

-- ── helpers ─────────────────────────────────────────────────────────────────────────────────
-- Is this user Atlas (agency admin or VA)?
create or replace function public.hub_user_is_atlas(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.business_users where user_id = p_user and role in ('agency_admin','agency_va'));
$$;

create or replace function public.hub_user_name(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(p.full_name), ''), split_part(u.email::text, '@', 1), 'Someone')
    from auth.users u left join public.profiles p on p.id = u.id where u.id = p_user;
$$;

-- May the caller open this clinic in the hub? Atlas: any business. Clinic: its manager / front desk.
create or replace function public.hub_can_open(p_business_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_agency_staff()
      or exists (select 1 from public.business_users
                  where user_id = auth.uid() and business_id = p_business_id
                    and role in ('business_manager','business_staff'));
$$;

-- ── the list: every clinic the caller can open, with live checklist signals ─────────────────
create or replace function public.hub_clinics()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_me    uuid := auth.uid();
  v_atlas boolean := public.is_agency_staff();
  v_rows  jsonb;
begin
  if v_me is null then raise exception 'not signed in' using errcode = '42501'; end if;

  with ids as (
    select hc.business_id as id from public.hub_clients hc where v_atlas and hc.archived_at is null
    union
    select bu.business_id from public.business_users bu
     where bu.user_id = v_me and bu.role in ('business_manager','business_staff')
  ),
  last_msg as (
    select distinct on (m.business_id) m.business_id, m.body, m.created_at, m.author_id, m.kind
      from public.hub_messages m join ids on ids.id = m.business_id
     where m.kind = 'chat' or v_atlas
     order by m.business_id, m.created_at desc
  )
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.last_at desc nulls last, x.name), '[]'::jsonb) into v_rows
  from (
    select
      b.id, b.slug::text as slug, b.name::text as name, coalesce(b.app_icon_url, b.logo_url) as icon_url,
      (hc.business_id is not null) as is_client,
      hc.added_at, hc.kickoff_at, hc.lead_user_id, public.hub_user_name(hc.lead_user_id) as lead_name,
      (select coalesce(jsonb_object_agg(s.step, s.done_at), '{}'::jsonb) from public.hub_steps s where s.business_id = b.id) as marks,
      jsonb_build_object(
        'paid', exists (select 1 from public.agency_billing_subscriptions s where s.business_id = b.id and s.status in ('active','trialing','past_due'))
             or exists (select 1 from public.agency_billing_payments p where p.business_id = b.id and p.status in ('paid','succeeded')),
        'welcome', exists (select 1 from public.hub_messages m where m.business_id = b.id and m.kind = 'chat' and public.hub_user_is_atlas(m.author_id)),
        'kickoff', hc.kickoff_at is not null,
        'signed_in', exists (select 1 from public.business_users u join auth.users au on au.id = u.user_id
                              where u.business_id = b.id and u.role in ('business_manager','business_staff') and au.last_sign_in_at is not null),
        'treatments', jsonb_typeof(b.medspa_config -> 'treatments') = 'array' and jsonb_array_length(b.medspa_config -> 'treatments') > 0,
        'booking', coalesce(b.medspa_config -> 'booking' ->> 'method', '') <> '' or coalesce(b.medspa_config -> 'booking' ->> 'default_url', '') <> '',
        'rewards', exists (select 1 from public.rewards r where r.business_id = b.id and r.is_active and r.archived_at is null),
        'gifts', exists (select 1 from public.business_automated_offers o where o.business_id = b.id and o.is_active),
        'payouts', exists (select 1 from public.business_payment_accounts a where a.business_id = b.id and a.disconnected_at is null and a.charges_enabled),
        'first_patient', exists (select 1 from public.business_memberships bm where bm.business_id = b.id and not coalesce(bm.is_demo, false))
      ) as signals,
      (select max(au.last_sign_in_at) from public.business_users u join auth.users au on au.id = u.user_id
        where u.business_id = b.id and u.role in ('business_manager','business_staff')) as staff_seen_at,
      (select count(*) from public.business_memberships bm where bm.business_id = b.id and not coalesce(bm.is_demo, false))::int as patients,
      (select count(*) from public.business_memberships bm where bm.business_id = b.id and not coalesce(bm.is_demo, false) and bm.joined_at >= now() - interval '30 days')::int as patients_30d,
      case when v_atlas then (select s.status from public.agency_billing_subscriptions s where s.business_id = b.id order by s.created_at desc limit 1) end as billing_status,
      lm.created_at as last_at, left(lm.body, 160) as last_body, lm.kind as last_kind,
      public.hub_user_is_atlas(lm.author_id) as last_from_atlas, public.hub_user_name(lm.author_id) as last_author,
      (select count(*) from public.hub_messages m
        where m.business_id = b.id and (m.kind = 'chat' or v_atlas) and m.author_id is distinct from v_me
          and m.created_at > coalesce((select r.last_read_at from public.hub_reads r where r.business_id = b.id and r.user_id = v_me), '-infinity'::timestamptz))::int as unread,
      (select u.role from public.business_users u where u.user_id = v_me and u.business_id = b.id and u.role in ('business_manager','business_staff') limit 1) as my_role
    from ids
    join public.businesses b on b.id = ids.id
    left join public.hub_clients hc on hc.business_id = b.id
    left join last_msg lm on lm.business_id = b.id
  ) x;

  return jsonb_build_object('atlas', v_atlas, 'me', v_me, 'name', public.hub_user_name(v_me), 'clinics', v_rows);
end $$;

-- ── chat ────────────────────────────────────────────────────────────────────────────────────
create or replace function public.hub_thread(p_business_id uuid, p_limit int default 150)
returns table (id uuid, kind text, body text, created_at timestamptz, author_id uuid, author_name text, from_atlas boolean, mine boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_atlas boolean := public.is_agency_staff();
begin
  if not public.hub_can_open(p_business_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select t.* from (
      select m.id, m.kind, m.body, m.created_at, m.author_id, public.hub_user_name(m.author_id),
             public.hub_user_is_atlas(m.author_id), coalesce(m.author_id = auth.uid(), false)
        from public.hub_messages m
       where m.business_id = p_business_id and (m.kind = 'chat' or v_atlas)
       order by m.created_at desc
       limit least(greatest(coalesce(p_limit, 150), 1), 500)
    ) t order by t.created_at asc;
end $$;

create or replace function public.hub_send(p_business_id uuid, p_body text, p_kind text default 'chat')
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_body text := btrim(coalesce(p_body, ''));
begin
  if not public.hub_can_open(p_business_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_kind not in ('chat','note') then raise exception 'bad kind'; end if;
  if p_kind = 'note' and not public.is_agency_staff() then raise exception 'only Atlas can write notes' using errcode = '42501'; end if;
  if char_length(v_body) < 1 or char_length(v_body) > 4000 then raise exception 'message is empty or too long'; end if;
  insert into public.hub_messages (business_id, author_id, kind, body) values (p_business_id, auth.uid(), p_kind, v_body) returning hub_messages.id into v_id;
  insert into public.hub_reads (business_id, user_id, last_read_at) values (p_business_id, auth.uid(), now())
    on conflict (business_id, user_id) do update set last_read_at = excluded.last_read_at;
  return v_id;
end $$;

create or replace function public.hub_mark_read(p_business_id uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.hub_can_open(p_business_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.hub_reads (business_id, user_id, last_read_at) values (p_business_id, auth.uid(), now())
    on conflict (business_id, user_id) do update set last_read_at = excluded.last_read_at;
end $$;

-- ── Atlas-only: client list and checklist ───────────────────────────────────────────────────
create or replace function public.hub_add_client(p_business_id uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_agency_staff() then raise exception 'Atlas only' using errcode = '42501'; end if;
  insert into public.hub_clients (business_id, added_by, lead_user_id) values (p_business_id, auth.uid(), auth.uid())
    on conflict (business_id) do update set archived_at = null;
end $$;

create or replace function public.hub_archive_client(p_business_id uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_agency_staff() then raise exception 'Atlas only' using errcode = '42501'; end if;
  update public.hub_clients set archived_at = now() where business_id = p_business_id;
end $$;

create or replace function public.hub_addable()
returns table (id uuid, slug text, name text, icon_url text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_agency_staff() then raise exception 'Atlas only' using errcode = '42501'; end if;
  return query
    select b.id, b.slug::text, b.name::text, coalesce(b.app_icon_url, b.logo_url)
      from public.businesses b
     where b.medspa_config is not null and not coalesce(b.is_demo, false)
       and not exists (select 1 from public.hub_clients hc where hc.business_id = b.id and hc.archived_at is null)
     order by b.name limit 300;
end $$;

create or replace function public.hub_set_step(p_business_id uuid, p_step text, p_done boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_agency_staff() then raise exception 'Atlas only' using errcode = '42501'; end if;
  if not exists (select 1 from public.hub_clients where business_id = p_business_id) then raise exception 'not a hub client'; end if;
  if p_done then
    insert into public.hub_steps (business_id, step, done_by) values (p_business_id, p_step, auth.uid())
      on conflict (business_id, step) do nothing;
  else
    delete from public.hub_steps where business_id = p_business_id and step = p_step;
  end if;
end $$;

create or replace function public.hub_set_kickoff(p_business_id uuid, p_at timestamptz)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_agency_staff() then raise exception 'Atlas only' using errcode = '42501'; end if;
  update public.hub_clients set kickoff_at = p_at where business_id = p_business_id;
end $$;

create or replace function public.hub_set_lead(p_business_id uuid, p_user uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_agency_staff() then raise exception 'Atlas only' using errcode = '42501'; end if;
  if p_user is not null and not public.hub_user_is_atlas(p_user) then raise exception 'lead must be on the Atlas team'; end if;
  update public.hub_clients set lead_user_id = p_user where business_id = p_business_id;
end $$;

-- ── a clinic becomes a hub client the moment its Atlas subscription starts ──────────────────
create or replace function public._hub_client_on_subscription()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.business_id is not null and exists (select 1 from public.businesses b where b.id = new.business_id and b.medspa_config is not null) then
    insert into public.hub_clients (business_id) values (new.business_id) on conflict (business_id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists trg_hub_client_on_subscription on public.agency_billing_subscriptions;
create trigger trg_hub_client_on_subscription after insert on public.agency_billing_subscriptions
  for each row execute function public._hub_client_on_subscription();

-- ── grants ──────────────────────────────────────────────────────────────────────────────────
revoke all on function public.hub_user_is_atlas(uuid), public.hub_user_name(uuid), public.hub_can_open(uuid),
  public.hub_clinics(), public.hub_thread(uuid, int), public.hub_send(uuid, text, text), public.hub_mark_read(uuid),
  public.hub_add_client(uuid), public.hub_archive_client(uuid), public.hub_addable(), public.hub_set_step(uuid, text, boolean),
  public.hub_set_kickoff(uuid, timestamptz), public.hub_set_lead(uuid, uuid), public._hub_client_on_subscription() from public, anon;
grant execute on function public.hub_clinics(), public.hub_thread(uuid, int), public.hub_send(uuid, text, text), public.hub_mark_read(uuid),
  public.hub_add_client(uuid), public.hub_archive_client(uuid), public.hub_addable(), public.hub_set_step(uuid, text, boolean),
  public.hub_set_kickoff(uuid, timestamptz), public.hub_set_lead(uuid, uuid) to authenticated;
-- hub_can_open / hub_user_is_atlas / hub_user_name are used inside the functions above and the RLS policy; no direct grant.

commit;
