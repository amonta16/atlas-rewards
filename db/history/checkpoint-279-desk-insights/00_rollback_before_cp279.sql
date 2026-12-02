-- CP-279 rollback: the function definitions as they were in production on 2026-12-02, before 01_desk_insights.sql ran.
-- Run this only to undo CP-279.

drop function if exists public.medspa_offer_performance(uuid, uuid);
delete from public.automated_offer_templates t
 where t.slug = 'mothers_day'
   and not exists (select 1 from public.business_automated_offers b where b.template_id = t.id);

CREATE OR REPLACE FUNCTION public._automated_offer_date(p_cfg jsonb, p_year integer)
 RETURNS date
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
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
  elsif (p_cfg->>'day') is not null then
    return make_date(p_year, v_month, (p_cfg->>'day')::int);
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.medspa_overview(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  feed as (
    (select m.created_at as at, 'signup'::text as kind,
        coalesce(nullif(btrim(p.full_name),''), nullif(btrim(au.raw_user_meta_data->>'full_name'),''),
                 nullif(btrim(p.email),''), nullif(btrim(au.email),''), 'Guest') as who,
        null::text as detail, null::bigint as amount_cents
      from business_memberships m
      left join profiles p on p.id = m.user_id
      left join auth.users au on au.id = m.user_id
      where m.business_id = p_business_id
      order by m.created_at desc limit 20)
    union all
    (select l.performed_at, 'treatment'::text,
        coalesce(nullif(btrim(p.full_name),''), nullif(btrim(au.raw_user_meta_data->>'full_name'),''),
                 nullif(btrim(p.email),''), nullif(btrim(au.email),''), 'Guest'),
        l.treatment_name, null::bigint
      from medspa_treatment_log l
      left join profiles p on p.id = l.user_id
      left join auth.users au on au.id = l.user_id
      where l.business_id = p_business_id
      order by l.performed_at desc limit 20)
    union all
    (select coalesce(o.paid_at, o.created_at), 'order'::text,
        coalesce(nullif(btrim(p.full_name),''), nullif(btrim(au.raw_user_meta_data->>'full_name'),''),
                 nullif(btrim(p.email),''), nullif(btrim(au.email),''), 'Guest'),
        o.item_name, o.amount_cents::bigint
      from medspa_shop_orders o
      left join profiles p on p.id = o.user_id
      left join auth.users au on au.id = o.user_id
      where o.business_id = p_business_id and o.status in ('paid','fulfilled')
      order by coalesce(o.paid_at, o.created_at) desc limit 20)
  )
  select jsonb_build_object(
    'patients',          (select count(*) from business_memberships where business_id = p_business_id),
    'members_paid',      (select count(*) from business_memberships where business_id = p_business_id and membership_payment_status = 'paid'),
    'visits_total',      (select count(*) from medspa_treatment_log where business_id = p_business_id),
    'visits_30d',        (select count(*) from medspa_treatment_log where business_id = p_business_id and performed_at > now() - interval '30 days'),
    'sales_cents_total', coalesce((select sum(amount_cents) from medspa_shop_orders where business_id = p_business_id and status in ('paid','fulfilled')), 0),
    'sales_cents_30d',   coalesce((select sum(amount_cents) from medspa_shop_orders where business_id = p_business_id and status in ('paid','fulfilled') and coalesce(paid_at, created_at) > now() - interval '30 days'), 0),
    'auto_offers_active',(select count(*) from business_automated_offers where business_id = p_business_id and is_active),
    'monthly', (
      select jsonb_agg(jsonb_build_object(
        'month', to_char(months.mo, 'YYYY-MM'),
        'visits', coalesce(vm.c, 0),
        'sales_cents', coalesce(sm.c, 0),
        'joins', coalesce(jm.c, 0)) order by months.mo)
      from months
      left join visits_m vm on vm.mo = months.mo
      left join sales_m  sm on sm.mo = months.mo
      left join joins_m  jm on jm.mo = months.mo
    ),
    'activity', coalesce((
      select jsonb_agg(jsonb_build_object(
        'at', f.at, 'kind', f.kind, 'who', f.who, 'detail', f.detail, 'amount_cents', f.amount_cents) order by f.at desc)
      from (select * from feed order by at desc limit 30) f
    ), '[]'::jsonb)
  ) into v;

  return v;
end;
$function$;
