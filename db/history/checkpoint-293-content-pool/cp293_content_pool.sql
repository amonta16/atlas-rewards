-- CP-293 · Creative engine, step 1: the shared content pool (UNDER CONSTRUCTION).
--
-- Staff upload photos and videos from the desk (and later the Atlas Team app)
-- into a PRIVATE bucket, one folder per business: content-pool/<business_id>/<file>.
-- Each upload gets a content_assets row. Managers post shot requests
-- ("3 vertical clips of the HydraFacial tip") that staff fill.
--
-- Nothing here is public or patient-facing. The desk only shows the Content tab
-- to Atlas admins (and slugs listed in CONTENT_POOL_SLUGS), so applying this
-- changes nothing for clients.
--
-- Safety:
--   * anon gets nothing. Staff of the business (staffs_business) read; they can
--     only write rows for their own business, as themselves.
--   * Analysis columns (status, quality, analysis, use_count…) are written by the
--     service role / render worker only: authenticated gets column-level grants.
--   * Uploads tagged people = 'patient' are 'held' on insert: the AI worker must
--     never read them until patient consent + vendor BAAs exist.
--
-- Idempotent: safe to run twice.

begin;

-- ── Bucket ───────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'content-pool', 'content-pool', false,
  524288000, -- 500 MB a file (phone 4K clips); the project upload limit also applies
  array['image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime','video/webm']
)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- The business that owns a pool object: the first folder of its path, or null.
create or replace function public.content_pool_business(p_name text)
returns uuid
language plpgsql immutable
set search_path = public
as $$
declare v text := split_part(p_name, '/', 1);
begin
  if v ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return v::uuid; end if;
  return null;
end $$;

-- Manager (or Atlas admin) of a business.
create or replace function public.manages_business(b_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.business_users
     where user_id = auth.uid() and business_id = b_id and role in ('business_manager', 'agency_admin')
  ) or public.is_agency_admin();
$$;
revoke all on function public.manages_business(uuid) from public, anon;
grant execute on function public.manages_business(uuid) to authenticated, service_role;

drop policy if exists content_pool_staff_read on storage.objects;
drop policy if exists content_pool_staff_insert on storage.objects;
drop policy if exists content_pool_staff_delete on storage.objects;
create policy content_pool_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'content-pool' and public.staffs_business(public.content_pool_business(name)));
create policy content_pool_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'content-pool' and public.staffs_business(public.content_pool_business(name)));
-- Delete: the uploader, or a manager (storage.objects.owner is the uploader's id).
create policy content_pool_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'content-pool' and public.staffs_business(public.content_pool_business(name))
         and (owner = auth.uid() or public.manages_business(public.content_pool_business(name))));

-- ── Shot requests ─────────────────────────────────────────────────────────────
create table if not exists public.content_requests (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  title       text not null check (char_length(title) between 3 and 140),
  detail      text check (detail is null or char_length(detail) <= 600),
  kind        text not null default 'video' check (kind in ('photo', 'video', 'any')),
  wanted      int  not null default 3 check (wanted between 1 and 20),
  treatment_id text,
  due_on      date,
  points      int  not null default 0 check (points between 0 and 10000), -- team points, awarded later
  status      text not null default 'open' check (status in ('open', 'closed')),
  created_at  timestamptz not null default now()
);
create index if not exists content_requests_business_idx on public.content_requests (business_id, status, created_at desc);

alter table public.content_requests enable row level security;
drop policy if exists content_requests_staff_read on public.content_requests;
drop policy if exists content_requests_manager_write on public.content_requests;
create policy content_requests_staff_read on public.content_requests for select to authenticated
  using (public.staffs_business(business_id));
create policy content_requests_manager_write on public.content_requests for all to authenticated
  using (public.manages_business(business_id))
  with check (public.manages_business(business_id));
revoke all on public.content_requests from anon;
grant select, insert, update, delete on public.content_requests to authenticated;

-- ── Assets ────────────────────────────────────────────────────────────────────
create table if not exists public.content_assets (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id) on delete cascade,
  uploaded_by  uuid references auth.users(id) on delete set null default auth.uid(),
  storage_path text not null unique,
  kind         text not null check (kind in ('photo', 'video')),
  mime         text,
  bytes        bigint check (bytes is null or bytes >= 0),
  width        int,
  height       int,
  duration_s   numeric(8, 2),
  -- Who's in it, asked at upload. 'patient' is held from the AI (see trigger).
  people       text not null default 'nobody' check (people in ('nobody', 'staff', 'patient')),
  promo_ok     boolean not null default true,
  treatment_id text,
  note         text check (note is null or char_length(note) <= 500),
  request_id   uuid references public.content_requests(id) on delete set null,
  -- Filled in by the render worker (service role), never by the browser.
  status       text not null default 'new' check (status in ('new', 'analysing', 'ready', 'held', 'failed')),
  quality      numeric(4, 3),
  analysis     jsonb,
  use_count    int not null default 0,
  last_used_at timestamptz,
  created_at   timestamptz not null default now(),
  constraint content_assets_path_in_business check (split_part(storage_path, '/', 1) = business_id::text)
);
create index if not exists content_assets_business_idx on public.content_assets (business_id, created_at desc);
create index if not exists content_assets_request_idx on public.content_assets (request_id) where request_id is not null;

-- Patient content is held; the uploader is always the signed-in user.
create or replace function public._content_assets_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.uploaded_by := auth.uid();
    new.status := 'new';
    new.analysis := null; new.quality := null; new.use_count := 0; new.last_used_at := null;
  end if;
  if new.people = 'patient' then new.status := 'held'; end if;
  if tg_op = 'UPDATE' and old.people = 'patient' and new.people <> 'patient' and new.status = 'held' then
    new.status := 'new'; -- retagged by staff: back into the queue
  end if;
  return new;
end $$;
drop trigger if exists content_assets_guard on public.content_assets;
create trigger content_assets_guard before insert or update on public.content_assets
  for each row execute function public._content_assets_guard();

alter table public.content_assets enable row level security;
drop policy if exists content_assets_staff_read on public.content_assets;
drop policy if exists content_assets_staff_insert on public.content_assets;
drop policy if exists content_assets_staff_update on public.content_assets;
drop policy if exists content_assets_owner_delete on public.content_assets;
create policy content_assets_staff_read on public.content_assets for select to authenticated
  using (public.staffs_business(business_id));
create policy content_assets_staff_insert on public.content_assets for insert to authenticated
  with check (public.staffs_business(business_id)
              and (request_id is null or exists (select 1 from public.content_requests r where r.id = request_id and r.business_id = content_assets.business_id)));
create policy content_assets_staff_update on public.content_assets for update to authenticated
  using (public.staffs_business(business_id))
  with check (public.staffs_business(business_id));
create policy content_assets_owner_delete on public.content_assets for delete to authenticated
  using (public.staffs_business(business_id) and (uploaded_by = auth.uid() or public.manages_business(business_id)));

revoke all on public.content_assets from anon, authenticated;
grant select, delete on public.content_assets to authenticated;
grant insert (business_id, storage_path, kind, mime, bytes, width, height, duration_s, people, promo_ok, treatment_id, note, request_id)
  on public.content_assets to authenticated;
grant update (people, promo_ok, treatment_id, note) on public.content_assets to authenticated;

-- ── Usable moments inside a video (worker writes, staff read) ────────────────
create table if not exists public.content_asset_moments (
  id           uuid primary key default gen_random_uuid(),
  asset_id     uuid not null references public.content_assets(id) on delete cascade,
  business_id  uuid not null references public.businesses(id) on delete cascade,
  start_s      numeric(8, 2) not null,
  end_s        numeric(8, 2) not null check (end_s > start_s),
  label        text,
  treatment_id text,
  score        numeric(4, 3),
  created_at   timestamptz not null default now()
);
create index if not exists content_asset_moments_asset_idx on public.content_asset_moments (asset_id);
alter table public.content_asset_moments enable row level security;
drop policy if exists content_asset_moments_staff_read on public.content_asset_moments;
create policy content_asset_moments_staff_read on public.content_asset_moments for select to authenticated
  using (public.staffs_business(business_id));
revoke all on public.content_asset_moments from anon, authenticated;
grant select on public.content_asset_moments to authenticated;

commit;

-- Check after applying:
--   select id, public, file_size_limit from storage.buckets where id = 'content-pool';
--   select has_table_privilege('anon', 'public.content_assets', 'select');            -- false
--   select has_column_privilege('authenticated', 'public.content_assets', 'status', 'update'); -- false
