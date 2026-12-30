-- CP-336 undo: the functions exactly as they were live on 2026-12-30, then the new parts removed.
-- Put the previous app version back first. Which of two gifts each patient picked is lost.
begin;

drop trigger if exists trg_reward_expiry_changed on public.rewards;
drop trigger if exists trg_reward_unlock_on_points on public.business_memberships;
drop trigger if exists trg_saved_offer_gift_choices on public.customer_saved_offers;
drop trigger if exists trg_offer_copy_gift_choices on public.offers;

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

drop function if exists public.claim_gift_choice(uuid, text);
drop function if exists public.medspa_save_automated_offer(uuid, uuid, uuid, boolean, text, text, text, text, integer, integer, text, uuid, jsonb, jsonb);
drop function if exists public._clean_gift(jsonb, text, uuid);
drop function if exists public._assert_reward_open(uuid, uuid);
drop function if exists public._reward_expiry_changed();
drop function if exists public._reward_unlock_on_points();
drop function if exists public._reward_window_end(uuid, integer);
drop function if exists public._saved_offer_gift_choices();
drop function if exists public._offer_copy_gift_choices();
drop table if exists public.reward_unlocks;
alter table public.rewards drop column if exists expires_after_days, drop column if exists treatment_id,
  drop column if exists treatment_discount_type, drop column if exists treatment_discount_value;
alter table public.customer_saved_offers drop column if exists gift_choices, drop column if exists chosen_gift, drop column if exists chosen_at;
alter table public.offers drop column if exists gift_choices, drop column if exists automation_config_id, drop column if exists sent_count;
alter table public.business_automated_offers drop column if exists gift_choices;
-- Direct writes to customer_saved_offers stay closed on purpose: no app uses them.

commit;
