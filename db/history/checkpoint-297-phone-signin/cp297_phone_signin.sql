-- CP-297 · Patient phone sign-in works for people who already have an account
--
-- Bug (2026-12-12): turning on Supabase phone sign-in gave "Database error saving new user"
-- for any number already saved on a profile: handle_new_user() copies the phone into
-- profiles, and trg_unique_customer_phone raises PHONE_IN_USE.
--
-- 1. A new account never fails on that clash: the profile is made without the phone.
-- 2. Returning patients sign in to the account they already have: a profile's number is
--    copied to auth.users.phone when exactly one profile has it, no auth user has it yet,
--    and the account isn't staff (business_users). Supabase's phone sign-in then finds that
--    account, texts the code, and the patient lands on their own points. The code proves
--    they hold the number. Kept in step by a trigger on profiles.phone.

begin;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_name text := coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name');
begin
  begin
    insert into public.profiles (id, email, phone, full_name)
    values (new.id, new.email, nullif(new.phone, ''), v_name)
    on conflict (id) do nothing;
  exception when unique_violation then
    -- The number is on another profile (PHONE_IN_USE): still make the account.
    insert into public.profiles (id, email, phone, full_name)
    values (new.id, new.email, null, v_name)
    on conflict (id) do nothing;
  end;
  return new;
end $$;

create or replace function public.sync_auth_phone()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare n text := public.normalize_phone(new.phone);
begin
  if n is null or length(n) <> 10 or n !~ '^[2-9]' then return new; end if;
  update auth.users u set phone = '1' || n
   where u.id = new.id
     and coalesce(u.phone, '') = ''
     and not exists (select 1 from public.business_users bu where bu.user_id = new.id)
     and not exists (select 1 from auth.users o where o.phone = '1' || n)
     and not exists (select 1 from public.profiles p where p.id <> new.id and public.normalize_phone(p.phone) = n);
  return new;
end $$;
revoke all on function public.sync_auth_phone() from public, anon, authenticated;

drop trigger if exists trg_sync_auth_phone on public.profiles;
create trigger trg_sync_auth_phone after insert or update of phone on public.profiles
  for each row execute function public.sync_auth_phone();

-- Backfill: the same rule for everyone already signed up.
update auth.users u set phone = '1' || x.n
  from (
    select p.id, public.normalize_phone(p.phone) as n
      from public.profiles p
     where length(public.normalize_phone(p.phone)) = 10
       and public.normalize_phone(p.phone) ~ '^[2-9]'
       and not exists (select 1 from public.business_users bu where bu.user_id = p.id)
       and (select count(*) from public.profiles q where public.normalize_phone(q.phone) = public.normalize_phone(p.phone)) = 1
  ) x
 where u.id = x.id
   and coalesce(u.phone, '') = ''
   and not exists (select 1 from auth.users o where o.phone = '1' || x.n);

commit;
