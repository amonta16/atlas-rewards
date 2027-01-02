-- Test baseline for CP-336: the tables the migration touches (only the columns that matter) and the
-- functions exactly as they were live on 2026-12-30. Tests only; never run this on a real database.
create role anon; create role authenticated; create role service_role;
create schema auth; create schema extensions;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema public, auth to anon, authenticated, service_role;

create table public.profiles (id uuid primary key, full_name text, email text);
create table public.businesses (id uuid primary key default gen_random_uuid(), name text, contact_info jsonb);
create table public.business_users (user_id uuid, business_id uuid, role text);
create table public.business_memberships (
  id uuid primary key default gen_random_uuid(), user_id uuid not null, business_id uuid not null references public.businesses(id),
  points_balance int not null default 0, lifetime_points_earned int not null default 0, visit_count int not null default 0,
  last_visit_at timestamptz, status text not null default 'active', is_demo boolean default false,
  updated_at timestamptz default now(), unique (user_id, business_id));
create table public.points_ledger (
  id uuid primary key default gen_random_uuid(), membership_id uuid, business_id uuid, delta int, rule_type text, reference_id uuid,
  idempotency_key text unique, balance_after int, notes text, created_by uuid, created_at timestamptz default now());
create table public.rewards (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id), name text not null,
  description text, reward_type text not null default 'discount', point_cost int not null, image_url text, terms text, inventory int,
  is_active boolean not null default true, sort_order int default 0, created_at timestamptz default now(), updated_at timestamptz default now(),
  category text, show_in_store boolean default true, images jsonb, archived_at timestamptz);
create table public.redemptions (
  id uuid primary key default gen_random_uuid(), membership_id uuid, reward_id uuid, business_id uuid, point_cost int, code text,
  status text, fulfilled_by uuid, fulfilled_at timestamptz, expires_at timestamptz, created_at timestamptz default now());
create table public.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid, business_id uuid, kind text, title text, body text, link_path text,
  source text, family text, created_at timestamptz default now());
create table public.automated_offer_templates (
  id uuid primary key default gen_random_uuid(), slug text unique, name text, emoji text, trigger_type text, trigger_config jsonb, default_image_url text);
create table public.business_automated_offers (
  id uuid primary key default gen_random_uuid(), business_id uuid not null, template_id uuid not null references public.automated_offer_templates(id),
  is_active boolean not null default false, custom_title text, custom_description text, custom_image_url text, discount_type text,
  discount_value int, expires_after_days int, voice_message_url text, gift_reward_id uuid, custom_trigger_config jsonb,
  last_triggered_at timestamptz, updated_at timestamptz default now(), unique (business_id, template_id));
create table public.offers (
  id uuid primary key default gen_random_uuid(), business_id uuid not null, title text, description text, image_url text,
  voice_message_url text, discount_type text check (discount_type in ('none','percent','flat_cents','points_bonus','reward')),
  discount_value int, gift_reward_id uuid, expires_at timestamptz, is_active boolean not null default true, is_featured boolean default false,
  is_automated boolean default false, welcome_config_id uuid, created_at timestamptz default now());
create unique index offers_welcome_config_uq on public.offers (welcome_config_id) where welcome_config_id is not null;
create table public.customer_saved_offers (
  id uuid primary key default gen_random_uuid(), membership_id uuid not null references public.business_memberships(id),
  offer_id uuid not null references public.offers(id), business_id uuid not null, saved_at timestamptz not null default now(),
  redeem_code text, fulfilled_at timestamptz, fulfilled_by uuid, revealed_at timestamptz, expires_at timestamptz, unique (membership_id, offer_id));
create table public.medspa_shop_orders (
  id uuid primary key default gen_random_uuid(), user_id uuid, business_id uuid, status text, item_name text, amount_cents int,
  pay_method text, paid_at timestamptz, created_at timestamptz default now());
alter table public.customer_saved_offers enable row level security;
create policy saved_offers_self on public.customer_saved_offers using (
  exists (select 1 from public.business_memberships m where m.id = membership_id and m.user_id = auth.uid()));
grant all on all tables in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

-- Simple stand-ins for helpers the tests do not examine.
create function public.staffs_business(p_business_id uuid) returns boolean language sql stable security definer as
  $$ select exists (select 1 from public.business_users where user_id = auth.uid() and business_id = p_business_id) $$;
create function public.current_app_role(p_business_id uuid) returns text language sql stable security definer as
  $$ select role from public.business_users where user_id = auth.uid() and business_id = p_business_id limit 1 $$;
create function public.recalc_tier(p_membership_id uuid) returns void language sql as $$ select $$;
create function public._required_waiver_signed(p_membership_id uuid) returns boolean language sql as $$ select true $$;
create function public.saved_offer_expires_at(p_saved public.customer_saved_offers, p_offer_expires timestamptz) returns timestamptz
  language sql immutable as $$ select coalesce(p_saved.expires_at, p_offer_expires, p_saved.saved_at + interval '30 days') $$;

CREATE OR REPLACE FUNCTION public.my_unrevealed_welcome_gift(p_business_id uuid)
 RETURNS TABLE(saved_id uuid, offer_id uuid, title text, description text, image_url text, voice_message_url text, discount_type text, discount_value integer, gift_reward_name text, expires_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select cso.id, o.id,
         o.title, o.description, o.image_url, o.voice_message_url,
         o.discount_type, o.discount_value,
         rw.name,
         public.saved_offer_expires_at(cso, o.expires_at)
    from public.customer_saved_offers cso
    join public.business_memberships m on m.id = cso.membership_id
    join public.offers o               on o.id = cso.offer_id
    left join public.rewards rw        on rw.id = o.gift_reward_id
   where m.user_id = auth.uid()
     and cso.business_id = p_business_id
     and cso.revealed_at is null
     and o.welcome_config_id is not null
     and o.is_active
     and public.saved_offer_expires_at(cso, o.expires_at) > now()
   order by cso.saved_at desc
   limit 1;
$function$;

CREATE OR REPLACE FUNCTION public._mint_saved_offer_code()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_code text; v_try int := 0;
begin
  if new.redeem_code is not null then return new; end if;
  if new.fulfilled_at is not null then return new; end if;
  loop
    begin
      v_code := upper(substring(translate(encode(public.gen_random_bytes(10), 'base64'), '+/=OoIl01', '') from 1 for 7));
    exception when others then
      v_code := upper(substring(translate(md5(random()::text || clock_timestamp()::text), 'oOiIlL01', '') from 1 for 7));
    end;
    exit when length(v_code) = 7
      and not exists (select 1 from public.customer_saved_offers where business_id = new.business_id and redeem_code = v_code)
      and not exists (select 1 from public.redemptions where business_id = new.business_id and code = v_code);
    v_try := v_try + 1;
    if v_try > 10 then raise exception 'could not mint unique code'; end if;
  end loop;
  new.redeem_code := v_code;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public._saved_offer_set_expiry()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_cfg uuid; v_days int; v_trig text;
begin
  if tg_op = 'UPDATE' and new.saved_at is not distinct from old.saved_at then return new; end if;
  select o.welcome_config_id into v_cfg from public.offers o where o.id = new.offer_id;
  if v_cfg is null then return new; end if;
  select bao.expires_after_days, t.trigger_type into v_days, v_trig
    from public.business_automated_offers bao
    join public.automated_offer_templates t on t.id = bao.template_id
   where bao.id = v_cfg;
  new.expires_at := coalesce(new.saved_at, now())
                    + make_interval(days => coalesce(v_days, case when v_trig = 'signup' then 30 else 7 end));
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.save_offer(p_offer_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_business_id   uuid;
  v_membership_id uuid;
  v_saved_id      uuid;
  v_code          text;
  v_try           int := 0;
  v_is_active     boolean;
  v_expires_at    timestamptz;
  v_discount_type text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT business_id, is_active, expires_at, COALESCE(discount_type, 'none')
    INTO v_business_id, v_is_active, v_expires_at, v_discount_type
    FROM public.offers WHERE id = p_offer_id;

  IF v_business_id IS NULL THEN
    RAISE EXCEPTION 'offer not found';
  END IF;

  IF COALESCE(v_is_active, false) = false THEN
    RAISE EXCEPTION 'offer is no longer active';
  END IF;

  IF v_expires_at IS NOT NULL AND v_expires_at <= now() THEN
    RAISE EXCEPTION 'offer expired';
  END IF;

  IF v_discount_type = 'points_bonus' THEN
    RAISE EXCEPTION 'this gift is points-only — points were already added to your balance';
  END IF;

  SELECT id INTO v_membership_id
    FROM public.business_memberships
   WHERE user_id = auth.uid()
     AND business_id = v_business_id
   LIMIT 1;
  IF v_membership_id IS NULL THEN
    RAISE EXCEPTION 'no membership for this business — join first';
  END IF;

  LOOP
    -- Try pgcrypto first; fall through to md5(random()) on any error.
    BEGIN
      v_code := upper(substring(
        translate(encode(public.gen_random_bytes(10), 'base64'), '+/=OoIl01', '')
        from 1 for 7
      ));
    EXCEPTION WHEN OTHERS THEN
      v_code := upper(substring(
        translate(md5(random()::text || clock_timestamp()::text), 'oOiIlL01', '')
        from 1 for 7
      ));
    END;

    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.customer_saved_offers
       WHERE business_id = v_business_id AND redeem_code = v_code
    ) AND NOT EXISTS (
      SELECT 1 FROM public.redemptions
       WHERE business_id = v_business_id AND code = v_code
    );
    v_try := v_try + 1;
    IF v_try > 10 THEN RAISE EXCEPTION 'could not mint unique code, please try again'; END IF;
  END LOOP;

  INSERT INTO public.customer_saved_offers
    (membership_id, offer_id, business_id, redeem_code)
  VALUES (v_membership_id, p_offer_id, v_business_id, v_code)
  ON CONFLICT (membership_id, offer_id) DO UPDATE
    SET saved_at    = customer_saved_offers.saved_at,
        redeem_code = COALESCE(customer_saved_offers.redeem_code, EXCLUDED.redeem_code)
  RETURNING id INTO v_saved_id;

  RETURN v_saved_id;
END; $$;

CREATE OR REPLACE FUNCTION public.mark_welcome_gift_revealed(p_saved_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n int;
BEGIN
  UPDATE public.customer_saved_offers cso
     SET revealed_at = now()
    FROM public.business_memberships m
   WHERE cso.id = p_saved_id
     AND m.id = cso.membership_id
     AND m.user_id = auth.uid()      -- caller-owned rows only
     AND cso.revealed_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;
END; $$;

create function public.upsert_business_automated_offer(
  p_id                uuid,
  p_business_id       uuid,
  p_template_id       uuid,
  p_is_active         boolean,
  p_custom_title      text,
  p_custom_description text,
  p_custom_image_url  text,
  p_discount_type     text,
  p_discount_value    int,
  p_expires_after_days int,
  p_voice_message_url text default null,
  p_gift_reward_id    uuid default null,
  -- CP-123: per-business date for the Custom Occasion template
  -- ({month, day, window_days}); null keeps the template's own date.
  p_custom_trigger_config jsonb default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.staffs_business(p_business_id) then
    raise exception 'permission denied';
  end if;

  if p_id is null then
    insert into public.business_automated_offers (
      business_id, template_id, is_active,
      custom_title, custom_description, custom_image_url,
      discount_type, discount_value, expires_after_days,
      voice_message_url, gift_reward_id, custom_trigger_config
    )
    values (
      p_business_id, p_template_id, p_is_active,
      p_custom_title, p_custom_description, p_custom_image_url,
      p_discount_type, p_discount_value, p_expires_after_days,
      p_voice_message_url, p_gift_reward_id, p_custom_trigger_config
    )
    returning id into v_id;
  else
    update public.business_automated_offers
       set is_active          = p_is_active,
           custom_title        = p_custom_title,
           custom_description  = p_custom_description,
           custom_image_url    = p_custom_image_url,
           discount_type       = p_discount_type,
           discount_value      = p_discount_value,
           expires_after_days  = p_expires_after_days,
           voice_message_url   = p_voice_message_url,
           gift_reward_id      = p_gift_reward_id,
           custom_trigger_config = p_custom_trigger_config,
           updated_at          = now()
     where id = p_id and business_id = p_business_id
    returning id into v_id;
  end if;

  return v_id;
end; $$;

create or replace function public.award_points(
  p_membership_id  uuid,
  p_delta          integer,
  p_rule_type      text,
  p_reference_id   uuid default null,
  p_idempotency_key text default null,
  p_notes          text default null
)
returns table (ledger_id uuid, new_balance integer)
language plpgsql security definer set search_path = public as $$
declare
  v_business_id  uuid;
  v_new_balance  integer;
  v_ledger_id    uuid;
  v_existing_id  uuid;
  v_member_biz   uuid;
begin
  -- ── Auth gate (CP-44) — unchanged ─────────────────────────────────
  declare v_owner uuid;
  begin
    select business_id, user_id into v_member_biz, v_owner
      from public.business_memberships where id = p_membership_id;
    if v_member_biz is null then
      raise exception 'membership % not found', p_membership_id;
    end if;
    if not (
      public.staffs_business(v_member_biz)
      or (p_delta < 0 and v_owner = auth.uid())
    ) then
      raise exception 'permission denied: cannot award points here'
        using errcode = '42501';
    end if;
  end;

  -- Idempotency short-circuit — unchanged
  if p_idempotency_key is not null then
    select id into v_existing_id from public.points_ledger where idempotency_key = p_idempotency_key;
    if v_existing_id is not null then
      return query
        select l.id, m.points_balance
          from public.points_ledger l
          join public.business_memberships m on m.id = l.membership_id
         where l.id = v_existing_id;
      return;
    end if;
  end if;

  -- Lock the membership row to serialize concurrent awards — unchanged
  select business_id, points_balance + p_delta
    into v_business_id, v_new_balance
    from public.business_memberships
   where id = p_membership_id
   for update;

  if v_new_balance < 0 then
    raise exception 'insufficient points (would go to %)', v_new_balance;
  end if;

  -- CP-99: restore the CP-08 visit handling lost in the CP-44 rewrite.
  -- 'visit'/'purchase' rules refresh last_visit_at, flip dormant→active,
  -- and bump visit_count — but the COUNTER only bumps when the previous
  -- visit is more than 12h old (one visit per stop, either path).
  if p_rule_type in ('visit', 'purchase') then
    update public.business_memberships
       set points_balance = v_new_balance,
           lifetime_points_earned = lifetime_points_earned + greatest(p_delta, 0),
           visit_count = case
                           when last_visit_at is null
                             or last_visit_at + interval '12 hours' <= now()
                           then visit_count + 1
                           else visit_count
                         end,
           last_visit_at = now(),
           status = case when status = 'dormant' then 'active' else status end,
           updated_at = now()
     where id = p_membership_id;
  else
    update public.business_memberships
       set points_balance = v_new_balance,
           lifetime_points_earned = lifetime_points_earned + greatest(p_delta, 0),
           updated_at = now()
     where id = p_membership_id;
  end if;

  insert into public.points_ledger
    (membership_id, business_id, delta, rule_type, reference_id, idempotency_key, balance_after, notes, created_by)
  values
    (p_membership_id, v_business_id, p_delta, p_rule_type, p_reference_id, p_idempotency_key, v_new_balance, p_notes, auth.uid())
  returning id into v_ledger_id;

  perform public.recalc_tier(p_membership_id);

  return query select v_ledger_id, v_new_balance;
end; $$;

create or replace function public._grant_automated_offer(p_config_id uuid, p_membership_id uuid, p_kind text, p_title_fallback text, p_body_fallback text, p_idem text)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare o record; v_user uuid; v_master uuid; v_title text; v_expires timestamptz; v_points boolean; v_bal int; v_family text;
begin
  select bao.*, t.name as template_name, t.emoji as template_emoji, t.default_image_url, t.trigger_type as template_trigger
    into o from public.business_automated_offers bao join public.automated_offer_templates t on t.id = bao.template_id
   where bao.id = p_config_id;
  if o.id is null then return false; end if;
  select user_id into v_user from public.business_memberships where id = p_membership_id;
  if v_user is null then return false; end if;

  v_title   := coalesce(o.custom_title, o.template_emoji || ' ' || o.template_name);
  v_expires := now() + (coalesce(o.expires_after_days, 7) || ' days')::interval;
  v_points  := (o.discount_type = 'points_bonus' and coalesce(o.discount_value, 0) > 0);
  v_family  := case o.template_trigger when 'signup' then 'welcome' when 'inactivity' then 'winback'
                 when 'birthday' then 'birthday' when 'anniversary' then 'anniversary' else 'promo' end;

  select id into v_master from public.offers where welcome_config_id = o.id;
  if v_master is null then
    insert into public.offers (business_id, title, description, image_url, voice_message_url, expires_at,
                               is_active, is_featured, is_automated, welcome_config_id, discount_type, discount_value, gift_reward_id)
    values (o.business_id, v_title, o.custom_description, coalesce(o.custom_image_url, o.default_image_url),
            o.voice_message_url, v_expires, true, false, true, o.id,
            coalesce(o.discount_type, 'none'), o.discount_value, o.gift_reward_id)
    returning id into v_master;
  else
    update public.offers set title = v_title, description = o.custom_description,
           image_url = coalesce(o.custom_image_url, o.default_image_url), voice_message_url = o.voice_message_url,
           expires_at = v_expires, is_active = true, discount_type = coalesce(o.discount_type, 'none'),
           discount_value = o.discount_value, gift_reward_id = o.gift_reward_id
     where id = v_master;
  end if;

  if v_points and not exists (select 1 from public.points_ledger where idempotency_key = p_idem) then
    update public.business_memberships
       set points_balance = points_balance + o.discount_value,
           lifetime_points_earned = lifetime_points_earned + o.discount_value, updated_at = now()
     where id = p_membership_id returning points_balance into v_bal;
    insert into public.points_ledger (membership_id, business_id, delta, rule_type, reference_id, idempotency_key, balance_after, notes, created_by)
    values (p_membership_id, o.business_id, o.discount_value, 'automated_offer', o.id, p_idem, v_bal, v_title, v_user);
    begin perform public.recalc_tier(p_membership_id); exception when others then null; end;
  end if;

  insert into public.customer_saved_offers (membership_id, offer_id, business_id, fulfilled_at)
  values (p_membership_id, v_master, o.business_id, case when v_points then now() else null end)
  on conflict (membership_id, offer_id) do update
    set saved_at = now(), revealed_at = null,
        fulfilled_at = case when v_points then now() else null end,
        redeem_code = case when v_points then customer_saved_offers.redeem_code
                           else upper(substring(translate(md5(random()::text || clock_timestamp()::text), 'oOiIlL01', '') from 1 for 7)) end;

  begin
    insert into public.notifications (user_id, business_id, kind, title, body, link_path, source, family)
    values (v_user, o.business_id, p_kind,
            case when v_points then v_title || ' · +' || o.discount_value || ' pts' else coalesce(nullif(o.custom_title,''), p_title_fallback) end,
            coalesce(nullif(o.custom_description, ''), p_body_fallback), '/app', 'legacy', v_family);
  exception when others then null; end;
  return true;
end $function$;

create or replace function public.business_timezone(p_business_id uuid)
returns text
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(
    (select tz.name
       from public.businesses b
       join pg_timezone_names tz
         on tz.name = btrim(b.contact_info ->> 'timezone')
      where b.id = p_business_id
      limit 1),
    'America/Los_Angeles'
  );
$function$;

create or replace function public.generate_redemption_code(p_business_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  alphabet text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_code   text;
  v_taken  boolean;
  i int;
begin
  loop
    v_code := '';
    for i in 1..7 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    select exists (
      select 1 from public.redemptions where business_id = p_business_id and code = v_code
    ) into v_taken;
    exit when not v_taken;
  end loop;
  return v_code;
end; $$;

create or replace function public._automated_offer_date(p_cfg jsonb, p_year integer)
 returns date
 language plpgsql
 immutable
as $function$
declare v_month int; v_d date; v_rule text;
begin
  v_month := (p_cfg->>'month')::int;
  v_rule  := p_cfg->>'rule';
  if v_month is null then return null; end if;
  if v_rule = 'last_monday' then
    v_d := (make_date(p_year, v_month, 1) + interval '1 month - 1 day')::date;
    return v_d - ((extract(isodow from v_d)::int + 6) % 7);
  elsif v_rule = 'first_monday' then
    v_d := make_date(p_year, v_month, 1);
    return v_d + ((8 - extract(isodow from v_d)::int) % 7);
  elsif v_rule = 'second_sunday' then
    v_d := make_date(p_year, v_month, 1);
    return v_d + ((7 - extract(isodow from v_d)::int) % 7) + 7;
  elsif (p_cfg->>'day') is not null then
    return make_date(p_year, v_month, (p_cfg->>'day')::int);
  end if;
  return null;
end $function$;

create or replace function public.upsert_reward(
  p_id            uuid,
  p_business_id   uuid,
  p_name          text,
  p_description   text default null,
  p_reward_type   text default 'discount',
  p_point_cost    int  default 500,
  p_image_url     text default null,
  p_is_active     boolean default true,
  p_sort_order    int default 0,
  p_category      text default null,
  p_show_in_store boolean default true,  -- CP-87: false = prize-only (wheel/streak/offers)
  p_images        jsonb default null     -- CP-99: ADDITIONAL photos (cover excluded)
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.staffs_business(p_business_id) then raise exception 'permission denied'; end if;

  if p_id is null then
    insert into public.rewards
      (business_id, name, description, reward_type, point_cost,
       image_url, is_active, sort_order, category, show_in_store, images)
    values
      (p_business_id, p_name, p_description, p_reward_type, p_point_cost,
       p_image_url, p_is_active, p_sort_order, p_category,
       coalesce(p_show_in_store, true), p_images)
    returning id into v_id;
  else
    update public.rewards
       set name          = p_name,
           description   = p_description,
           reward_type   = p_reward_type,
           point_cost    = p_point_cost,
           image_url     = p_image_url,
           is_active     = p_is_active,
           sort_order    = p_sort_order,
           category      = p_category,
           show_in_store = coalesce(p_show_in_store, true),
           images        = p_images,
           updated_at    = now()
     where id = p_id and business_id = p_business_id
    returning id into v_id;
  end if;

  return v_id;
end; $$;

CREATE OR REPLACE FUNCTION public.trigger_automated_offers()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_row record; v_cfg jsonb; v_window int; v_date date; v_diff int; v_count int := 0;
  v_expires_at timestamptz; v_offer uuid; v_title text; v_tz text; v_today date;
begin
  for v_row in
    select o.id as config_id, o.business_id, o.custom_title, o.custom_description,
           o.custom_image_url, o.discount_type, o.discount_value, o.gift_reward_id,
           o.expires_after_days, o.voice_message_url, o.last_triggered_at, o.custom_trigger_config,
           t.slug, t.name, t.emoji, t.default_image_url, t.trigger_config
      from public.business_automated_offers o
      join public.automated_offer_templates t on t.id = o.template_id
     where o.is_active and t.trigger_type = 'date'
  loop
    v_tz    := public.business_timezone(v_row.business_id);
    v_today := (now() at time zone v_tz)::date;
    v_cfg := case when v_row.custom_trigger_config ? 'month' then v_row.custom_trigger_config else v_row.trigger_config end;
    v_date := public._automated_offer_date(v_cfg, extract(year from v_today)::int);
    continue when v_date is null;
    v_window := coalesce((v_cfg->>'window_days')::int, 0);
    v_diff := abs(v_today - v_date);
    continue when v_diff > v_window;
    continue when v_row.last_triggered_at is not null and v_row.last_triggered_at > now() - interval '30 days';

    v_title := coalesce(v_row.custom_title, v_row.emoji || ' ' || v_row.name);
    v_expires_at := now() + (coalesce(v_row.expires_after_days, 7) || ' days')::interval;

    insert into public.offers
      (business_id, title, description, image_url, voice_message_url,
       discount_type, discount_value, gift_reward_id, expires_at, is_active, is_featured, is_automated)
    values
      (v_row.business_id, v_title, v_row.custom_description,
       coalesce(v_row.custom_image_url, v_row.default_image_url), v_row.voice_message_url,
       coalesce(v_row.discount_type, 'none'), v_row.discount_value, v_row.gift_reward_id,
       v_expires_at, true, true, true)
    returning id into v_offer;

    update public.business_automated_offers set last_triggered_at = now() where id = v_row.config_id;

    insert into public.notifications (user_id, business_id, kind, title, body, link_path)
    select m.user_id, m.business_id, 'customer_offer', v_title,
           coalesce(nullif(v_row.custom_description, ''), 'A limited-time offer just went live — tap to see it.')
             || ' Ends ' || to_char(v_expires_at at time zone v_tz, 'Mon DD') || '.',
           '/app/offers'
      from public.business_memberships m
     where m.business_id = v_row.business_id
       and coalesce(m.is_demo, false) = false
       and m.status <> 'blocked';

    v_count := v_count + 1;
  end loop;
  return v_count;
end $function$;

CREATE OR REPLACE FUNCTION public.my_saved_offers(p_business_id uuid)
 RETURNS TABLE(saved_id uuid, offer_id uuid, title text, description text, image_url text, discount_type text, discount_value integer, expires_at timestamp with time zone, voice_message_url text, redeem_code text, fulfilled_at timestamp with time zone, saved_at timestamp with time zone, gift_reward_id uuid, gift_reward_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select c.id, o.id, o.title, o.description, o.image_url,
         coalesce(o.discount_type, 'none')::text, o.discount_value,
         public.saved_offer_expires_at(c, o.expires_at) as expires_at,
         o.voice_message_url,
         c.redeem_code, c.fulfilled_at, c.saved_at,
         o.gift_reward_id,
         r.name as gift_reward_name
    from public.customer_saved_offers c
    join public.offers o               on o.id = c.offer_id
    join public.business_memberships m  on m.id = c.membership_id
    left join public.rewards r          on r.id = o.gift_reward_id
   where m.user_id = auth.uid()
     and c.business_id = p_business_id
     and c.fulfilled_at is null
     and public.saved_offer_expires_at(c, o.expires_at) > now()
     and coalesce(o.discount_type, 'none') <> 'points_bonus'
   order by c.saved_at desc;
$function$;

create or replace function public.desk_member_store(p_membership_id uuid)
 returns table(kind text, id uuid, name text, category text, description text, image_url text, point_cost integer, affordable boolean, expires_at timestamp with time zone, code text)
 language sql stable security definer set search_path to 'public'
as $function$
  with m as (
    select bm.id, bm.business_id, bm.points_balance
      from public.business_memberships bm where bm.id = p_membership_id
  )
  select * from (
  select 'pending'::text as kind, d.id, coalesce(r.name, 'Reward') as name, r.category, r.description, r.image_url,
         0 as point_cost, true as affordable, d.expires_at, d.code
    from public.redemptions d join m on m.id = d.membership_id
    left join public.rewards r on r.id = d.reward_id
   where d.status = 'pending' and (d.expires_at is null or d.expires_at > now())
     and public.staffs_business(m.business_id)
  union all
  select 'gift'::text, c.id,
         coalesce(rw.name, o.title) as name,
         'Gift'::text as category,
         case when rw.name is not null then o.title else o.description end as description,
         coalesce(rw.image_url, o.image_url) as image_url,
         0, true, public.saved_offer_expires_at(c, o.expires_at), c.redeem_code
    from public.customer_saved_offers c join m on m.id = c.membership_id
    join public.offers o on o.id = c.offer_id
    left join public.rewards rw on rw.id = o.gift_reward_id
   where c.fulfilled_at is null
     and c.redeem_code is not null
     and o.is_active
     and public.saved_offer_expires_at(c, o.expires_at) > now()
     and public.staffs_business(m.business_id)
  union all
  select 'reward'::text, r.id, r.name, r.category, r.description, r.image_url,
         r.point_cost, (m.points_balance >= r.point_cost), null::timestamptz, null::text
    from public.rewards r join m on m.business_id = r.business_id
   where r.is_active and coalesce(r.show_in_store, true) and r.archived_at is null
     and public.staffs_business(m.business_id)
  ) x
   order by (x.kind in ('pending','gift')) desc, x.affordable desc, x.point_cost asc;
$function$;

create or replace function public.resolve_saved_offer_by_code(p_code text, p_business_id uuid)
 returns table(saved_id uuid, membership_id uuid, full_name text, email text, offer_id uuid, title text, description text, image_url text, discount_type text, discount_value integer, expires_at timestamp with time zone, fulfilled_at timestamp with time zone, gift_reward_name text, gift_reward_description text, gift_reward_image_url text, gift_kind text, redeem_code text, saved_at timestamp with time zone, is_expired boolean)
 language sql stable security definer set search_path to 'public'
as $function$
  select c.id::uuid, c.membership_id::uuid, p.full_name::text, p.email::text,
         o.id::uuid, o.title::text, o.description::text, o.image_url::text,
         o.discount_type::text, o.discount_value::integer,
         public.saved_offer_expires_at(c, o.expires_at)::timestamptz,
         c.fulfilled_at::timestamptz,
         rw.name::text, rw.description::text, rw.image_url::text,
         coalesce(t.trigger_type, 'gift')::text,
         c.redeem_code::text, c.saved_at::timestamptz,
         (public.saved_offer_expires_at(c, o.expires_at) <= now())
    from public.customer_saved_offers c
    join public.offers o               on o.id = c.offer_id
    join public.business_memberships m on m.id = c.membership_id
    left join public.profiles p        on p.id = m.user_id
    left join public.rewards rw        on rw.id = o.gift_reward_id
    left join public.business_automated_offers bao on bao.id = o.welcome_config_id
    left join public.automated_offer_templates t   on t.id = bao.template_id
   where c.business_id = p_business_id
     and c.redeem_code = upper(btrim(p_code))
     and exists (
       select 1 from public.business_users bu
        where bu.user_id = auth.uid()
          and (bu.business_id = p_business_id
               or (bu.business_id is null and bu.role in ('agency_admin','agency_va')))
     );
$function$;

create or replace function public.fulfill_saved_offer(p_saved_id uuid)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare v_biz uuid; v_exp timestamptz; v_mem uuid; v_trig text;
begin
  select c.business_id, public.saved_offer_expires_at(c, o.expires_at), c.membership_id, t.trigger_type
    into v_biz, v_exp, v_mem, v_trig
    from public.customer_saved_offers c
    join public.offers o on o.id = c.offer_id
    left join public.business_automated_offers bao on bao.id = o.welcome_config_id
    left join public.automated_offer_templates t on t.id = bao.template_id
   where c.id = p_saved_id;
  if v_biz is null then raise exception 'gift not found'; end if;
  if not public.staffs_business(v_biz) then raise exception 'permission denied'; end if;
  if v_exp <= now() then raise exception 'this gift has expired'; end if;
  if v_trig = 'signup' and not public._required_waiver_signed(v_mem) then
    raise exception 'This member needs to sign the waiver before the welcome gift can be used';
  end if;
  update public.customer_saved_offers
     set fulfilled_at = now(), fulfilled_by = auth.uid()
   where id = p_saved_id and fulfilled_at is null;
  return p_saved_id;
end;
$function$;

create or replace function public.redeem_reward(
  p_reward_id  uuid
)
returns table (redemption_id uuid, code text, new_balance integer)
language plpgsql security definer set search_path = public as $$
declare
  v_business_id  uuid;
  v_point_cost   integer;
  v_reward_name  text;
  v_membership   record;
  v_code         text;
  v_redemption   uuid;
  v_award_result record;
begin
  -- Look up the reward
  select business_id, point_cost, name
    into v_business_id, v_point_cost, v_reward_name
    from public.rewards
   where id = p_reward_id and is_active = true;

  if v_business_id is null then
    raise exception 'reward not found or not active';
  end if;

  -- Look up the caller's membership at this business
  select id, points_balance into v_membership
    from public.business_memberships
   where business_id = v_business_id and user_id = auth.uid()
   for update;

  if v_membership.id is null then
    raise exception 'you are not a member of this business';
  end if;

  if v_membership.points_balance < v_point_cost then
    raise exception 'not enough points (need %, have %)', v_point_cost, v_membership.points_balance;
  end if;

  -- Generate a unique code for this business
  v_code := public.generate_redemption_code(v_business_id);

  -- Create the redemption row first (so reference_id on the ledger points to it)
  insert into public.redemptions
    (membership_id, reward_id, business_id, point_cost, code, status, expires_at)
  values
    (v_membership.id, p_reward_id, v_business_id, v_point_cost, v_code, 'pending',
     now() + interval '30 days')
  returning id into v_redemption;

  -- Deduct points (negative delta) via the existing engine.
  -- This handles balance update, tier recalc, and ledger atomically.
  select * into v_award_result from public.award_points(
    v_membership.id,
    -v_point_cost,
    'redemption',
    v_redemption,
    'redeem_' || v_redemption,
    'Redeemed: ' || v_reward_name
  );

  return query select v_redemption, v_code, v_award_result.new_balance;
end; $$;

create or replace function public.desk_redeem_reward(p_membership_id uuid, p_reward_id uuid)
returns table (redemption_id uuid, new_balance int)
language plpgsql security definer set search_path = public as $$
declare
  v_biz uuid; v_cost int; v_name text; v_bal int; v_red uuid; v_award record;
begin
  select bm.business_id, bm.points_balance into v_biz, v_bal
    from public.business_memberships bm where bm.id = p_membership_id for update;
  if v_biz is null then raise exception 'member not found'; end if;
  if not public.staffs_business(v_biz) then raise exception 'permission denied'; end if;

  select r.point_cost, r.name into v_cost, v_name
    from public.rewards r
   where r.id = p_reward_id and r.business_id = v_biz and r.is_active and r.archived_at is null;
  if v_cost is null then raise exception 'reward not available'; end if;
  if v_bal < v_cost then raise exception 'not enough points (need %, have %)', v_cost, v_bal; end if;

  insert into public.redemptions (membership_id, reward_id, business_id, point_cost, code, status, fulfilled_by, fulfilled_at)
  values (p_membership_id, p_reward_id, v_biz, v_cost, public.generate_redemption_code(v_biz), 'fulfilled', auth.uid(), now())
  returning id into v_red;

  select * into v_award from public.award_points(
    p_membership_id, -v_cost, 'redemption', v_red, 'redeem_' || v_red, 'Redeemed at the desk: ' || v_name);

  return query select v_red, v_award.new_balance;
end $$;

create or replace function public.medspa_offer_performance(p_business_id uuid, p_config_id uuid)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare
  v_offer uuid;
  v_points boolean;
  v jsonb;
begin
  if public.current_app_role(p_business_id) not in ('agency_admin','business_manager') then
    raise exception 'not authorized for business %', p_business_id using errcode = '42501';
  end if;
  select f.id, coalesce(f.discount_type, 'none') = 'points_bonus' into v_offer, v_points
    from offers f join business_automated_offers b on b.id = f.welcome_config_id
   where b.id = p_config_id and b.business_id = p_business_id;
  if v_offer is null then
    return jsonb_build_object('sent', 0, 'opened', 0, 'redeemed', 0, 'sales_cents', 0, 'sales_count', 0,
                              'points_bonus', false, 'last_sent_at', null, 'history', '[]'::jsonb);
  end if;

  with g as (
    select s.*, m.user_id,
      coalesce(nullif(btrim(p.full_name),''), nullif(btrim(au.raw_user_meta_data->>'full_name'),''),
               nullif(btrim(p.email),''), nullif(btrim(au.email),''), 'Guest') as who
    from customer_saved_offers s
    join business_memberships m on m.id = s.membership_id
    left join profiles p on p.id = m.user_id
    left join auth.users au on au.id = m.user_id
    where s.offer_id = v_offer and s.business_id = p_business_id
  ),
  buys as (
    select g.membership_id, o.item_name, o.amount_cents, coalesce(o.paid_at, o.created_at) as at, o.pay_method
    from g join medspa_shop_orders o
      on o.user_id = g.user_id and o.business_id = p_business_id and o.status in ('paid','fulfilled')
     and coalesce(o.paid_at, o.created_at) between g.revealed_at and g.revealed_at + interval '7 days'
    where g.revealed_at is not null
  ),
  hist as (
    select g.who, g.saved_at, g.revealed_at, g.fulfilled_at,
      (select jsonb_agg(jsonb_build_object('item', b.item_name, 'amount_cents', b.amount_cents, 'at', b.at, 'pay_method', b.pay_method) order by b.at)
         from buys b where b.membership_id = g.membership_id) as orders,
      greatest(g.saved_at, g.revealed_at, g.fulfilled_at) as last_at
    from g
    where g.revealed_at is not null or (g.fulfilled_at is not null and not v_points)
    order by greatest(g.saved_at, g.revealed_at, g.fulfilled_at) desc
    limit 25
  )
  select jsonb_build_object(
    'sent',         (select count(*) from g),
    'opened',       (select count(*) from g where revealed_at is not null),
    'redeemed',     case when v_points then 0 else (select count(*) from g where fulfilled_at is not null) end,
    'sales_cents',  coalesce((select sum(amount_cents) from buys), 0),
    'sales_count',  (select count(*) from buys),
    'points_bonus', v_points,
    'last_sent_at', (select max(saved_at) from g),
    'history', coalesce((select jsonb_agg(jsonb_build_object(
        'who', h.who, 'sent_at', h.saved_at, 'opened_at', h.revealed_at, 'redeemed_at', case when v_points then null else h.fulfilled_at end,
        'orders', coalesce(h.orders, '[]'::jsonb)) order by h.last_at desc) from hist h), '[]'::jsonb)
  ) into v;
  return v;
end;
$function$;

create trigger trg_mint_saved_offer_code before insert on public.customer_saved_offers for each row execute function public._mint_saved_offer_code();
create trigger trg_saved_offer_expiry before insert or update of saved_at on public.customer_saved_offers for each row execute function public._saved_offer_set_expiry();
