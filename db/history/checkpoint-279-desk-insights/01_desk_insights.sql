-- CP-279: the features first drafted for the Atlas explainer video, made real.
--   1. medspa_overview: Google reviews + referrals (totals and monthly), offer redemptions in the Live Activity Feed
--   2. medspa_offer_performance: an automated offer's funnel (sent -> opened -> redeemed), sales after opening, history
--   3. Mother's Day automated offer (second Sunday of May)
-- Read-only for existing data; safe to re-run.

-- 1 ────────────────────────────────────────────────────────────────────────────
create or replace function public.medspa_overview(p_business_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v jsonb;
begin
  if public.current_app_role(p_business_id) not in ('agency_admin','business_manager') then
    raise exception 'not authorized for business %', p_business_id using errcode = '42501';
  end if;

  with months as (
    select generate_series(
      date_trunc('month', now()) - interval '11 months',
      date_trunc('month', now()),
      interval '1 month') as mo
  ),
  visits_m as (
    select date_trunc('month', performed_at) as mo, count(*)::int as c
    from medspa_treatment_log
    where business_id = p_business_id and performed_at > now() - interval '12 months'
    group by 1
  ),
  sales_m as (
    select date_trunc('month', coalesce(paid_at, created_at)) as mo, sum(amount_cents)::bigint as c
    from medspa_shop_orders
    where business_id = p_business_id and status in ('paid','fulfilled')
      and coalesce(paid_at, created_at) > now() - interval '12 months'
    group by 1
  ),
  joins_m as (
    select date_trunc('month', created_at) as mo, count(*)::int as c
    from business_memberships
    where business_id = p_business_id and created_at > now() - interval '12 months'
    group by 1
  ),
  -- Google reviews patients posted through the app and the desk verified
  reviews_m as (
    select date_trunc('month', coalesce(verified_at, submitted_at)) as mo, count(*)::int as c
    from reviews
    where business_id = p_business_id and platform = 'google' and status = 'verified'
      and coalesce(verified_at, submitted_at) > now() - interval '12 months'
    group by 1
  ),
  -- friends who joined through a patient's referral link
  referrals_m as (
    select date_trunc('month', coalesce(signed_up_at, created_at)) as mo, count(*)::int as c
    from referrals
    where business_id = p_business_id and (signed_up_at is not null or referee_membership_id is not null)
      and coalesce(signed_up_at, created_at) > now() - interval '12 months'
    group by 1
  ),
  feed as (
    (select m.created_at as at, 'signup'::text as kind,
        coalesce(nullif(btrim(p.full_name),''), nullif(btrim(au.raw_user_meta_data->>'full_name'),''),
                 nullif(btrim(p.email),''), nullif(btrim(au.email),''), 'Guest') as who,
        null::text as detail, null::bigint as amount_cents, null::text as offer
      from business_memberships m
      left join profiles p on p.id = m.user_id
      left join auth.users au on au.id = m.user_id
      where m.business_id = p_business_id
      order by m.created_at desc limit 20)
    union all
    (select l.performed_at, 'treatment'::text,
        coalesce(nullif(btrim(p.full_name),''), nullif(btrim(au.raw_user_meta_data->>'full_name'),''),
                 nullif(btrim(p.email),''), nullif(btrim(au.email),''), 'Guest'),
        l.treatment_name, null::bigint, null::text
      from medspa_treatment_log l
      left join profiles p on p.id = l.user_id
      left join auth.users au on au.id = l.user_id
      where l.business_id = p_business_id
      order by l.performed_at desc limit 20)
    union all
    (select coalesce(o.paid_at, o.created_at), 'order'::text,
        coalesce(nullif(btrim(p.full_name),''), nullif(btrim(au.raw_user_meta_data->>'full_name'),''),
                 nullif(btrim(p.email),''), nullif(btrim(au.email),''), 'Guest'),
        o.item_name, o.amount_cents::bigint, null::text
      from medspa_shop_orders o
      left join profiles p on p.id = o.user_id
      left join auth.users au on au.id = o.user_id
      where o.business_id = p_business_id and o.status in ('paid','fulfilled')
      order by coalesce(o.paid_at, o.created_at) desc limit 20)
    union all
    -- automated offers redeemed at the desk (points bonuses credit themselves, so they're left out)
    (select s.fulfilled_at, 'offer'::text,
        coalesce(nullif(btrim(p.full_name),''), nullif(btrim(au.raw_user_meta_data->>'full_name'),''),
                 nullif(btrim(p.email),''), nullif(btrim(au.email),''), 'Guest'),
        f.title, null::bigint, f.title
      from customer_saved_offers s
      join offers f on f.id = s.offer_id and f.is_automated
      join business_memberships m on m.id = s.membership_id
      left join profiles p on p.id = m.user_id
      left join auth.users au on au.id = m.user_id
      where s.business_id = p_business_id and s.fulfilled_at is not null
        and coalesce(f.discount_type, 'none') <> 'points_bonus'
      order by s.fulfilled_at desc limit 20)
  )
  select jsonb_build_object(
    'patients',          (select count(*) from business_memberships where business_id = p_business_id),
    'members_paid',      (select count(*) from business_memberships where business_id = p_business_id and membership_payment_status = 'paid'),
    'visits_total',      (select count(*) from medspa_treatment_log where business_id = p_business_id),
    'visits_30d',        (select count(*) from medspa_treatment_log where business_id = p_business_id and performed_at > now() - interval '30 days'),
    'sales_cents_total', coalesce((select sum(amount_cents) from medspa_shop_orders where business_id = p_business_id and status in ('paid','fulfilled')), 0),
    'sales_cents_30d',   coalesce((select sum(amount_cents) from medspa_shop_orders where business_id = p_business_id and status in ('paid','fulfilled') and coalesce(paid_at, created_at) > now() - interval '30 days'), 0),
    'auto_offers_active',(select count(*) from business_automated_offers where business_id = p_business_id and is_active),
    'google_reviews',    (select count(*) from reviews where business_id = p_business_id and platform = 'google' and status = 'verified'),
    'google_reviews_30d',(select count(*) from reviews where business_id = p_business_id and platform = 'google' and status = 'verified'
                            and coalesce(verified_at, submitted_at) > now() - interval '30 days'),
    'referrals_total',   (select count(*) from referrals where business_id = p_business_id and (signed_up_at is not null or referee_membership_id is not null)),
    'referrals_30d',     (select count(*) from referrals where business_id = p_business_id and (signed_up_at is not null or referee_membership_id is not null)
                            and coalesce(signed_up_at, created_at) > now() - interval '30 days'),
    'offers_redeemed_today', (select count(*) from customer_saved_offers s join offers f on f.id = s.offer_id and f.is_automated
                            where s.business_id = p_business_id and coalesce(f.discount_type, 'none') <> 'points_bonus'
                              and s.fulfilled_at >= date_trunc('day', now())),
    'monthly', (
      select jsonb_agg(jsonb_build_object(
        'month', to_char(months.mo, 'YYYY-MM'),
        'visits', coalesce(vm.c, 0),
        'sales_cents', coalesce(sm.c, 0),
        'joins', coalesce(jm.c, 0),
        'reviews', coalesce(rm.c, 0),
        'referrals', coalesce(fm.c, 0)) order by months.mo)
      from months
      left join visits_m    vm on vm.mo = months.mo
      left join sales_m     sm on sm.mo = months.mo
      left join joins_m     jm on jm.mo = months.mo
      left join reviews_m   rm on rm.mo = months.mo
      left join referrals_m fm on fm.mo = months.mo
    ),
    'activity', coalesce((
      select jsonb_agg(jsonb_build_object(
        'at', f.at, 'kind', f.kind, 'who', f.who, 'detail', f.detail, 'amount_cents', f.amount_cents, 'offer', f.offer) order by f.at desc)
      from (select * from feed order by at desc limit 30) f
    ), '[]'::jsonb)
  ) into v;

  return v;
end;
$function$;

-- 2 ────────────────────────────────────────────────────────────────────────────
-- One automated offer's results. A patient's gift is one customer_saved_offers row per (patient, offer); a re-send
-- reuses it, so "sent" counts patients reached. Sales = paid shop orders a patient made within 7 days after opening.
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

revoke all on function public.medspa_offer_performance(uuid, uuid) from public, anon;
grant execute on function public.medspa_offer_performance(uuid, uuid) to authenticated;

-- 3 ────────────────────────────────────────────────────────────────────────────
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

insert into public.automated_offer_templates (slug, name, emoji, description, trigger_type, trigger_config)
select 'mothers_day', 'Mother''s Day', '💐', 'A gift for Mother''s Day, sent a few days before.', 'date',
       '{"rule":"second_sunday","month":5,"window_days":5}'::jsonb
where not exists (select 1 from public.automated_offer_templates where slug = 'mothers_day');
