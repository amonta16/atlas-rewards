-- =====================================================================
-- CP-291 — Security lockdown (audit of 2026-12-09)
-- =====================================================================
-- Run once in the Supabase SQL editor, then deploy the security-fixes
-- branch. Everything is in one transaction: it all applies or none of it.
--
--   1. Payment / maintenance functions: server only.
--      apply_membership_event, set_booking_payment,
--      process_member_date_offers and debug_atlas_base_url could be
--      called by anyone with the public anon key. The app only calls
--      them with the service role (and pg_cron runs as postgres), so
--      nothing in the app changes.
--
--   2. enroll_member: a signed-in user may only enroll themselves.
--      Logged-out callers are refused.
--
--   3. Webhook secrets move out of `businesses`.
--      businesses.webhook_secret was readable by logged-out visitors
--      for every active business (policy biz_select_public). The
--      secrets now live in business_webhook_secrets, which only the
--      service role can read. Staff read theirs through
--      get_webhook_secret(). Every business gets a FRESH secret, because
--      the old ones were public. No business had ever received an
--      inbound webhook, so nothing external breaks.
-- =====================================================================

begin;

-- ── 1. Server-only functions ─────────────────────────────────────────
revoke execute on function public.apply_membership_event(
  text, text, text, uuid, uuid, text, text, text, text, text, integer, integer,
  timestamptz, timestamptz, boolean, text, integer, text, text, text
) from public, anon, authenticated;
revoke execute on function public.set_booking_payment(uuid, text, text, text, integer)
  from public, anon, authenticated;
revoke execute on function public.process_member_date_offers()
  from public, anon, authenticated;
revoke execute on function public.debug_atlas_base_url()
  from public, anon, authenticated;

grant execute on function public.apply_membership_event(
  text, text, text, uuid, uuid, text, text, text, text, text, integer, integer,
  timestamptz, timestamptz, boolean, text, integer, text, text, text
) to service_role;
grant execute on function public.set_booking_payment(uuid, text, text, text, integer) to service_role;
grant execute on function public.process_member_date_offers() to service_role;
grant execute on function public.debug_atlas_base_url() to service_role;

-- ── 2. enroll_member: self only ──────────────────────────────────────
create or replace function public.enroll_member(p_user_id uuid, p_business_id uuid)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_membership_id  uuid;
  v_ref_code       text;
  v_existing_code  text;
  v_bonus          integer;
begin
  -- CP-291: a signed-in caller may only enroll themselves; logged-out
  -- API callers are refused. Service role and in-database callers
  -- (no JWT) are unaffected.
  if auth.uid() is not null then
    if p_user_id is distinct from auth.uid() then
      raise exception 'permission denied: you can only enroll yourself' using errcode = '42501';
    end if;
  elsif coalesce(auth.role(), '') in ('anon', 'authenticated') then
    raise exception 'permission denied: sign in first' using errcode = '42501';
  end if;

  -- Existing row?
  select id, referral_code
    into v_membership_id, v_existing_code
    from public.business_memberships
   where user_id = p_user_id
     and business_id = p_business_id;

  if v_membership_id is not null then
    -- CP-25: backfill missing referral_code on an existing row so the
    -- client's polling loop can finally observe a code.
    if v_existing_code is null then
      loop
        v_ref_code := upper(substring(
          regexp_replace(md5(random()::text || clock_timestamp()::text), '[^A-F0-9]', '', 'g')
          from 1 for 6));
        exit when length(v_ref_code) = 6
             and not exists (select 1 from public.business_memberships where referral_code = v_ref_code);
      end loop;

      update public.business_memberships
         set referral_code = v_ref_code, updated_at = now()
       where id = v_membership_id;
    end if;
    return v_membership_id;
  end if;

  -- Brand-new enrollment.
  loop
    v_ref_code := upper(substring(
      regexp_replace(md5(random()::text || clock_timestamp()::text), '[^A-F0-9]', '', 'g')
      from 1 for 6));
    exit when length(v_ref_code) = 6
         and not exists (select 1 from public.business_memberships where referral_code = v_ref_code);
  end loop;

  insert into public.business_memberships (user_id, business_id, referral_code)
       values (p_user_id, p_business_id, v_ref_code)
    returning id into v_membership_id;

  -- First-visit bonus from the business's point_rules
  select coalesce((point_rules->>'first_visit_bonus')::int, 0)
    into v_bonus from public.businesses where id = p_business_id;

  if v_bonus > 0 then
    begin
      perform public.award_points(
        v_membership_id, v_bonus, 'first_visit_bonus',
        null, 'first_visit_' || v_membership_id::text, 'Welcome bonus'
      );
    exception when others then
      -- Never let a bonus failure block enrollment — the membership
      -- row + referral_code matter more than the welcome points.
      null;
    end;
  end if;

  return v_membership_id;
end;
$function$;

revoke execute on function public.enroll_member(uuid, uuid) from public, anon;
grant execute on function public.enroll_member(uuid, uuid) to authenticated, service_role;

-- ── 3. Webhook secrets in their own locked table ─────────────────────
create table if not exists public.business_webhook_secrets (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  secret      text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  updated_at  timestamptz not null default now()
);
alter table public.business_webhook_secrets enable row level security;
-- No policies on purpose: only the service role (which skips RLS) reads it.
revoke all on public.business_webhook_secrets from public, anon, authenticated;
grant all on public.business_webhook_secrets to service_role;

-- Fresh secret for every business (the old ones were publicly readable).
insert into public.business_webhook_secrets (business_id)
select id from public.businesses
on conflict (business_id) do update
  set secret = encode(extensions.gen_random_bytes(32), 'hex'), updated_at = now();

-- New businesses get a secret automatically.
create or replace function public._biz_webhook_secret_on_insert()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
begin
  insert into public.business_webhook_secrets (business_id) values (new.id)
  on conflict (business_id) do nothing;
  return new;
end;
$function$;
revoke execute on function public._biz_webhook_secret_on_insert() from public, anon, authenticated;

drop trigger if exists trg_biz_webhook_secret on public.businesses;
create trigger trg_biz_webhook_secret
  after insert on public.businesses
  for each row execute function public._biz_webhook_secret_on_insert();

-- Staff read their own business's secret.
create or replace function public.get_webhook_secret(p_business_id uuid)
 returns text
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare v_secret text;
begin
  if not public.staffs_business(p_business_id) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  select secret into v_secret from public.business_webhook_secrets where business_id = p_business_id;
  return v_secret;
end;
$function$;
revoke execute on function public.get_webhook_secret(uuid) from public, anon;
grant execute on function public.get_webhook_secret(uuid) to authenticated, service_role;

-- Rotating writes to the new table.
create or replace function public.regenerate_webhook_secret(p_business_id uuid)
 returns text
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare v_secret text;
begin
  if not public.staffs_business(p_business_id) then raise exception 'permission denied'; end if;
  v_secret := encode(gen_random_bytes(32), 'hex');
  insert into public.business_webhook_secrets (business_id, secret, updated_at)
       values (p_business_id, v_secret, now())
  on conflict (business_id) do update set secret = excluded.secret, updated_at = now();
  return v_secret;
end;
$function$;
revoke execute on function public.regenerate_webhook_secret(uuid) from public, anon;
grant execute on function public.regenerate_webhook_secret(uuid) to authenticated, service_role;

-- The exposed column goes away.
alter table public.businesses drop column webhook_secret;

commit;

-- ── Check (should return 0 rows) ─────────────────────────────────────
-- select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public'
--    and proname in ('apply_membership_event','set_booking_payment',
--                    'process_member_date_offers','debug_atlas_base_url','enroll_member')
--    and has_function_privilege('anon', p.oid, 'EXECUTE');
