-- CP-320 · A phone number follows the person to the account they already had.
--
-- Someone with an older Google/Apple/email account types their phone on the first screen. The
-- texted code opens a new, empty account; on "Almost done" they sign in to their older one.
-- Before: the number stayed on the empty account, so every phone sign-in landed there again.
-- Now:    the number moves to the older account and the empty one is removed, in one transaction.
--
-- Two steps, so both accounts are proven by the person signed in to each:
--   start_phone_move()        called while signed in to the new phone account → one-time token
--   finish_phone_move(token)  called while signed in to the older account     → moves the number
--
-- Anything unusual → nothing changes and sign-in carries on as before. It refuses when the phone
-- account holds anything of the person's own, when the older account already has a number, and for
-- staff/admin accounts (a texted code must never open one of those).
-- Safe to run twice.

create table if not exists public.phone_moves (
  from_user   uuid primary key references auth.users(id) on delete cascade,
  token_hash  bytea not null unique,
  created_at  timestamptz not null default now()
);
alter table public.phone_moves enable row level security;   -- no policies: only the functions below
revoke all on public.phone_moves from public, anon, authenticated;

-- True only for a phone-only account with nothing of the person's own on it. What sign-up itself
-- creates is allowed (membership, its welcome bonus and gift, notices, this device's push link).
-- Every other table that points at an account or a membership is looked up from the catalog and
-- must have no rows, so tables added later are covered without touching this function.
create or replace function public._is_empty_phone_account(p_user uuid)
returns boolean language plpgsql stable security definer set search_path to '' as $$
declare
  v_members uuid[];
  r record;
  v_hit boolean;
begin
  if not exists (
    select 1 from auth.users u
     where u.id = p_user and coalesce(u.phone, '') <> '' and u.phone_confirmed_at is not null
       and coalesce(u.email, '') = ''   -- (Supabase gives texted-code sign-ups a random password: not a sign of use)
  ) then return false; end if;
  if exists (select 1 from auth.identities i where i.user_id = p_user and i.provider <> 'phone') then return false; end if;
  if exists (select 1 from public.profiles p where p.id = p_user
              and (coalesce(trim(p.full_name), '') <> '' or coalesce(p.email::text, '') <> '' or p.birthday is not null)) then return false; end if;

  -- Joined, but never visited, paid, or chose a plan.
  if exists (select 1 from public.business_memberships m where m.user_id = p_user
              and (coalesce(m.visit_count, 0) > 0 or m.last_visit_at is not null
                   or coalesce(m.membership_payment_status, 'unpaid') <> 'unpaid'
                   or m.membership_paid_at is not null or m.membership_pending_plan is not null)) then return false; end if;
  select coalesce(array_agg(m.id), '{}') into v_members from public.business_memberships m where m.user_id = p_user;

  if exists (select 1 from public.points_ledger l where l.membership_id = any (v_members)
              and l.rule_type is distinct from 'first_visit_bonus') then return false; end if;
  if exists (select 1 from public.customer_events e where e.membership_id = any (v_members)
              and e.type is distinct from 'member.enrolled' and e.type is distinct from 'reward.unlocked'
              and e.type is distinct from 'reward.near') then return false; end if;
  -- The welcome gift is saved with the membership; one they saved or used themselves counts as theirs.
  if exists (select 1 from public.customer_saved_offers o join public.business_memberships m on m.id = o.membership_id
              where m.user_id = p_user
                and (o.fulfilled_at is not null or o.saved_at is null or o.saved_at > m.joined_at + interval '1 minute')) then return false; end if;

  for r in
    with links as (
      -- real links to an account, a profile or a membership
      select c.conrelid as rel, a.attname::text as col,
             c.confrelid = 'public.business_memberships'::regclass as to_member
        from pg_catalog.pg_constraint c
        join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
       where c.contype = 'f'
         and c.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass, 'public.business_memberships'::regclass)
      union
      -- columns that hold one without a declared link (medspa_shop_orders.user_id, ...)
      select a.attrelid, a.attname::text, a.attname::text ~ 'membership_id$'
        from pg_catalog.pg_attribute a
       where a.attnum > 0 and not a.attisdropped and a.atttypid = 'uuid'::regtype
         and a.attname::text ~ '(user_id|membership_id|created_by|updated_by)$'
    )
    select l.rel, l.col, l.to_member
      from links l
      join pg_catalog.pg_class k on k.oid = l.rel and k.relkind in ('r', 'p')
      join pg_catalog.pg_namespace n on n.oid = k.relnamespace and n.nspname = 'public'
     where k.relname not in (
       'profiles', 'business_memberships', 'points_ledger', 'customer_events', 'customer_saved_offers', -- checked above
       'phone_moves', 'push_subscriptions', 'notifications', 'notification_queue', 'automation_queue',
       'workflow_runs', 'email_outbox', 'points_expiry_reminders', 'weekly_spin_reminders')              -- sent by the system
  loop
    execute format('select exists (select 1 from %s where %I = any ($1))', r.rel::regclass, r.col)
      into v_hit using case when r.to_member then v_members else array[p_user] end;
    if v_hit then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function public._is_empty_phone_account(uuid) from public, anon, authenticated;

-- Signed in to the new phone account, code entered in the last 30 minutes → a token good for 15.
-- Null when there's nothing to move.
create or replace function public.start_phone_move()
returns text language plpgsql security definer set search_path to '' as $$
declare
  v_me uuid := auth.uid();
  v_token text;
begin
  if v_me is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  delete from public.phone_moves where created_at < now() - interval '15 minutes';
  if not exists (select 1 from auth.users u where u.id = v_me and u.last_sign_in_at > now() - interval '30 minutes')
     or not public._is_empty_phone_account(v_me) then return null; end if;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.phone_moves (from_user, token_hash, created_at) values (v_me, sha256(convert_to(v_token, 'UTF8')), now())
  on conflict (from_user) do update set token_hash = excluded.token_hash, created_at = excluded.created_at;
  return v_token;
end $$;

-- Signed in to the older account. Returns true when the number moved. All or nothing: any error
-- (the number is saved on a third account, a table that won't let go) undoes the whole move.
create or replace function public.finish_phone_move(p_token text)
returns boolean language plpgsql security definer set search_path to '' as $$
declare
  v_me uuid := auth.uid();
  v_from uuid;
  v_phone text;
begin
  if v_me is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  delete from public.phone_moves m
   where m.token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and m.created_at > now() - interval '15 minutes'
  returning m.from_user into v_from;
  if v_from is null or v_from = v_me then return false; end if;

  perform 1 from auth.users u where u.id in (v_from, v_me) order by u.id for update;
  select u.phone into v_phone from auth.users u where u.id = v_from;
  if not public._is_empty_phone_account(v_from) then return false; end if;

  if exists (select 1 from public.business_users b where b.user_id = v_me) then return false; end if;
  if not exists (select 1 from auth.users u where u.id = v_me and coalesce(u.phone, '') = '' and u.deleted_at is null) then return false; end if;
  if exists (select 1 from public.profiles p where p.id = v_me and coalesce(trim(p.phone), '') <> ''
              and public.normalize_phone(p.phone) is distinct from public.normalize_phone(v_phone)) then return false; end if;

  -- Same clean-up as delete_my_account(), for the empty account only.
  delete from public.push_subscriptions where user_id = v_from;
  delete from public.business_memberships where user_id = v_from;
  delete from public.profiles where id = v_from;
  delete from auth.users where id = v_from;

  update auth.users set phone = v_phone, phone_confirmed_at = now(), updated_at = now() where id = v_me;
  update public.profiles set phone = '+' || ltrim(v_phone, '+') where id = v_me;
  return true;
end $$;

revoke all on function public.start_phone_move() from public, anon;
revoke all on function public.finish_phone_move(text) from public, anon;
grant execute on function public.start_phone_move() to authenticated;
grant execute on function public.finish_phone_move(text) to authenticated;
