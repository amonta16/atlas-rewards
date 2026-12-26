-- CP-330 · Atlas content studio, step 1: the brand kit, and what Atlas's AI costs each clinic.
--
--   atlas_brand  one row per clinic: stage, tone, look, color, words to avoid (lib/atlas-brand.ts cleans it).
--                Staff read it, managers change it.
--   atlas_usage  AI cost per clinic per month, in cents. Written by the server only; it carries the
--                $35 monthly stop. Clinics can't read it.
--
-- Additive and idempotent. Until it is applied, the desk uses the default kit and says saving isn't ready.

begin;

create table if not exists public.atlas_brand (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  kit         jsonb not null default '{}'::jsonb check (jsonb_typeof(kit) = 'object' and pg_column_size(kit) < 4000),
  updated_by  uuid references auth.users(id) on delete set null default auth.uid(),
  updated_at  timestamptz not null default now()
);
create or replace function public._atlas_brand_stamp() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
drop trigger if exists atlas_brand_stamp on public.atlas_brand;
create trigger atlas_brand_stamp before insert or update on public.atlas_brand for each row execute function public._atlas_brand_stamp();

alter table public.atlas_brand enable row level security;
drop policy if exists atlas_brand_staff_read on public.atlas_brand;
drop policy if exists atlas_brand_manager_insert on public.atlas_brand;
drop policy if exists atlas_brand_manager_update on public.atlas_brand;
create policy atlas_brand_staff_read on public.atlas_brand for select to authenticated using (public.staffs_business(business_id));
create policy atlas_brand_manager_insert on public.atlas_brand for insert to authenticated with check (public.manages_business(business_id));
create policy atlas_brand_manager_update on public.atlas_brand for update to authenticated using (public.manages_business(business_id)) with check (public.manages_business(business_id));
revoke all on public.atlas_brand from anon, authenticated;
grant select on public.atlas_brand to authenticated;
grant insert (business_id, kit), update (business_id, kit) on public.atlas_brand to authenticated;

create table if not exists public.atlas_usage (
  business_id uuid not null references public.businesses(id) on delete cascade,
  month       date not null,
  cents       numeric(10, 4) not null default 0 check (cents >= 0),
  calls       int not null default 0,
  primary key (business_id, month)
);
alter table public.atlas_usage enable row level security; -- no policies: server only
revoke all on public.atlas_usage from anon, authenticated;
grant select, insert, update on public.atlas_usage to service_role;

/** Adds one call's cost to this month (UTC) and returns the new total in cents. */
create or replace function public.atlas_usage_add(p_business_id uuid, p_cents numeric)
returns numeric language sql volatile set search_path = public as $$
  insert into public.atlas_usage as u (business_id, month, cents, calls)
  values (p_business_id, date_trunc('month', now() at time zone 'utc')::date, greatest(p_cents, 0), 1)
  on conflict (business_id, month) do update set cents = u.cents + excluded.cents, calls = u.calls + 1
  returning cents;
$$;
revoke all on function public.atlas_usage_add(uuid, numeric) from public, anon, authenticated;
grant execute on function public.atlas_usage_add(uuid, numeric) to service_role;

commit;

-- Check after applying (all false):
--   select has_table_privilege('anon','public.atlas_brand','select'), has_table_privilege('authenticated','public.atlas_usage','select'),
--          has_function_privilege('authenticated','public.atlas_usage_add(uuid,numeric)','execute');
