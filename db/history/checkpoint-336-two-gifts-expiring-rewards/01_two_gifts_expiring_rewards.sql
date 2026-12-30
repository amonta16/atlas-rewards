-- CP-336 · Two gifts to choose from + rewards that expire.
--
-- Safe with the app that is live today: every new column is optional, no function changes its
-- arguments or its result columns, and with no clinic using the new settings every answer is the
-- same as before. Run this BEFORE the app code goes live. Safe to run twice.
-- Undo: 00_rollback_before_cp336.sql.

begin;

/* ═════════════ 1 · Two gifts, the patient keeps one ═════════════
   gift_choices = { "occasion": {slug, name, trigger}, "gifts": [a, b] }.
   One customer_saved_offers row holds both gifts and the pick, so claiming one closes the other.
   The first gift is also mirrored in the old columns, so older screens keep showing something true. */

alter table public.business_automated_offers add column if not exists gift_choices jsonb;

alter table public.offers add column if not exists gift_choices jsonb;
-- Dated occasions (Valentine's, Christmas) make a new offer each time; this ties it back to its setting.
alter table public.offers add column if not exists automation_config_id uuid
  references public.business_automated_offers(id) on delete set null;
alter table public.offers add column if not exists sent_count integer;
create index if not exists offers_automation_config_idx on public.offers (automation_config_id) where automation_config_id is not null;

alter table public.customer_saved_offers add column if not exists gift_choices jsonb;
alter table public.customer_saved_offers add column if not exists chosen_gift jsonb;
alter table public.customer_saved_offers add column if not exists chosen_at timestamptz;

-- Patients could edit their own gift rows directly (new date, unused again, other gift). Every app
-- goes through functions, so direct writes are closed; reading your own gifts is unchanged.
revoke insert, update, delete, truncate on public.customer_saved_offers from anon, authenticated;

-- Per-patient occasions reuse one offer row that the senders refresh: keep its two gifts in step.
create or replace function public._offer_copy_gift_choices()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.welcome_config_id is not null then
    select b.gift_choices into new.gift_choices from public.business_automated_offers b where b.id = new.welcome_config_id;
  end if;
  if new.discount_type = 'points_bonus' then new.gift_choices := null; end if;   -- points are credited on sending
  return new;
end $function$;
revoke all on function public._offer_copy_gift_choices() from public, anon, authenticated;
drop trigger if exists trg_offer_copy_gift_choices on public.offers;
create trigger trg_offer_copy_gift_choices before insert or update on public.offers
  for each row execute function public._offer_copy_gift_choices();

-- The patient keeps the two gifts they were shown, even if the clinic edits the offer later,
-- and a pick is final until the occasion is sent again (next year's birthday).
create or replace function public._saved_offer_gift_choices()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare v_per_patient boolean;
begin
  if tg_op = 'INSERT' or new.saved_at is distinct from old.saved_at then
    select o.gift_choices, o.welcome_config_id is not null into new.gift_choices, v_per_patient
      from public.offers o where o.id = new.offer_id;
    if tg_op = 'UPDATE' then new.chosen_gift := null; new.chosen_at := null; end if;
    -- An app opened before this update claims without picking. It showed the first gift, so that is the one.
    if new.gift_choices is not null and new.chosen_gift is null and not v_per_patient then
      new.chosen_gift := new.gift_choices->'gifts'->0;
    end if;
  else
    new.gift_choices := old.gift_choices;
    if old.chosen_gift is not null then
      new.chosen_gift := old.chosen_gift; new.chosen_at := old.chosen_at;
    elsif new.gift_choices is not null and new.chosen_gift is null and new.revealed_at is not null then
      new.chosen_gift := new.gift_choices->'gifts'->0;
    end if;
  end if;
  if new.chosen_gift is not null and new.chosen_at is null then new.chosen_at := now(); end if;
  return new;
end $function$;
revoke all on function public._saved_offer_gift_choices() from public, anon, authenticated;
drop trigger if exists trg_saved_offer_gift_choices on public.customer_saved_offers;
create trigger trg_saved_offer_gift_choices before insert or update on public.customer_saved_offers
  for each row execute function public._saved_offer_gift_choices();

-- Checks one gift from the App Builder and writes its label ("$50 off HydraFacial").
create or replace function public._clean_gift(p_gift jsonb, p_key text, p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare
  v_type text := p_gift->>'discount_type';
  v_name text := left(nullif(btrim(p_gift->>'name'), ''), 80);
  v_img text := nullif(btrim(p_gift->>'image_url'), '');
  v_val int; v_reward public.rewards%rowtype; v_label text;
begin
  if v_type = 'reward' then
    select * into v_reward from public.rewards
     where id = nullif(p_gift->>'gift_reward_id', '')::uuid and business_id = p_business_id and archived_at is null;
    if v_reward.id is null then raise exception 'Pick a reward for gift %.', p_key; end if;
    v_name := v_reward.name; v_label := v_reward.name; v_img := coalesce(v_img, v_reward.image_url);
  elsif v_type in ('percent', 'flat_cents') then
    v_val := (p_gift->>'discount_value')::int;
    if v_name is null then raise exception 'Pick a treatment for gift %.', p_key; end if;
    if coalesce(v_val, 0) <= 0 or (v_type = 'percent' and v_val > 100) then
      raise exception 'Check the discount for gift %.', p_key;
    end if;
    v_label := case
      when v_type = 'percent' and v_val = 100 then 'Free ' || v_name
      when v_type = 'percent' then v_val || '% off ' || v_name
      when v_val % 100 = 0 then '$' || (v_val / 100) || ' off ' || v_name
      else '$' || to_char(v_val / 100.0, 'FM999990.00') || ' off ' || v_name end;
  else
    raise exception 'Each of the two gifts needs a treatment discount or a reward.';
  end if;
  return jsonb_build_object('key', p_key, 'label', v_label, 'name', v_name, 'discount_type', v_type, 'discount_value', v_val,
    'treatment_id', case when v_type <> 'reward' then nullif(p_gift->>'treatment_id', '') end,
    'gift_reward_id', v_reward.id, 'image_url', v_img);
end $function$;
revoke all on function public._clean_gift(jsonb, text, uuid) from public, anon, authenticated;

-- Saves an automated offer with one gift (p_gifts null: exactly the old save) or two, in one go.
create or replace function public.medspa_save_automated_offer(
  p_id uuid, p_business_id uuid, p_template_id uuid, p_is_active boolean, p_custom_title text, p_custom_description text,
  p_custom_image_url text, p_discount_type text, p_discount_value integer, p_expires_after_days integer,
  p_voice_message_url text, p_gift_reward_id uuid, p_custom_trigger_config jsonb, p_gifts jsonb default null)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare v_id uuid; v_a jsonb; v_b jsonb; v_choices jsonb;
begin
  if not public.staffs_business(p_business_id) then raise exception 'permission denied' using errcode = '42501'; end if;
  if p_gifts is not null and jsonb_typeof(p_gifts) <> 'null' then
    if jsonb_typeof(p_gifts) <> 'array' or jsonb_array_length(p_gifts) <> 2 then raise exception 'Choose exactly two gifts.'; end if;
    v_a := public._clean_gift(p_gifts->0, 'a', p_business_id);
    v_b := public._clean_gift(p_gifts->1, 'b', p_business_id);
    select jsonb_build_object('occasion', jsonb_build_object('slug', t.slug, 'name', t.name, 'trigger', t.trigger_type),
                              'gifts', jsonb_build_array(v_a, v_b))
      into v_choices from public.automated_offer_templates t where t.id = p_template_id;
    if v_choices is null then raise exception 'occasion not found'; end if;
    p_discount_type := v_a->>'discount_type'; p_discount_value := (v_a->>'discount_value')::int;
    p_gift_reward_id := (v_a->>'gift_reward_id')::uuid;
  end if;
  v_id := public.upsert_business_automated_offer(p_id, p_business_id, p_template_id, p_is_active, p_custom_title, p_custom_description,
    p_custom_image_url, p_discount_type, p_discount_value, p_expires_after_days, p_voice_message_url, p_gift_reward_id, p_custom_trigger_config);
  if v_id is null then raise exception 'offer not found'; end if;
  update public.business_automated_offers set gift_choices = v_choices where id = v_id and business_id = p_business_id;
  return v_id;
end $function$;
revoke all on function public.medspa_save_automated_offer(uuid, uuid, uuid, boolean, text, text, text, text, integer, integer, text, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.medspa_save_automated_offer(uuid, uuid, uuid, boolean, text, text, text, text, integer, integer, text, uuid, jsonb, jsonb) to authenticated, service_role;

-- The patient picks. The membership row is locked, so a double tap or a second phone waits its turn
-- and then gets the pick that was already made ("already": true), never a second gift.
create or replace function public.claim_gift_choice(p_offer_id uuid, p_choice text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare o public.offers%rowtype; s public.customer_saved_offers%rowtype; v_member uuid; v_gift jsonb;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if p_choice is null or p_choice not in ('a', 'b') then raise exception 'pick one of the two gifts'; end if;
  select * into o from public.offers where id = p_offer_id;
  if o.id is null then raise exception 'offer not found'; end if;

  select id into v_member from public.business_memberships
   where user_id = auth.uid() and business_id = o.business_id for update;
  if v_member is null then raise exception 'no membership for this business'; end if;

  select * into s from public.customer_saved_offers where membership_id = v_member and offer_id = o.id for update;
  if s.chosen_gift is not null then
    return jsonb_build_object('saved_id', s.id, 'choice', s.chosen_gift->>'key', 'label', s.chosen_gift->>'label', 'already', true);
  end if;
  if not o.is_active then raise exception 'offer is no longer active'; end if;

  if s.id is not null then
    if public.saved_offer_expires_at(s, o.expires_at) <= now() then raise exception 'this gift has expired'; end if;
    v_gift := s.gift_choices->'gifts'->(case p_choice when 'a' then 0 else 1 end);
    if v_gift is null then raise exception 'this gift has no choice'; end if;
    update public.customer_saved_offers
       set chosen_gift = v_gift, chosen_at = now(), revealed_at = coalesce(revealed_at, now())
     where id = s.id returning * into s;
  else
    -- Birthday, welcome and other per-patient gifts must have been sent to this patient first.
    if o.welcome_config_id is not null then raise exception 'offer not found'; end if;
    if o.expires_at is not null and o.expires_at <= now() then raise exception 'this gift has expired'; end if;
    v_gift := o.gift_choices->'gifts'->(case p_choice when 'a' then 0 else 1 end);
    if v_gift is null then raise exception 'this gift has no choice'; end if;
    insert into public.customer_saved_offers (membership_id, offer_id, business_id, chosen_gift, chosen_at, revealed_at)
    values (v_member, o.id, o.business_id, v_gift, now(), now()) returning * into s;
  end if;
  return jsonb_build_object('saved_id', s.id, 'choice', s.chosen_gift->>'key', 'label', s.chosen_gift->>'label', 'already', false);
end $function$;
revoke all on function public.claim_gift_choice(uuid, text) from public, anon;
grant execute on function public.claim_gift_choice(uuid, text) to authenticated, service_role;

/* The functions below are the live ones, changed only where marked CP-336. */

CREATE OR REPLACE FUNCTION public.trigger_automated_offers()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_row record; v_cfg jsonb; v_window int; v_date date; v_diff int; v_count int := 0;
  v_expires_at timestamptz; v_offer uuid; v_sent int; v_title text; v_tz text; v_today date;
begin
  for v_row in
    select o.id as config_id, o.business_id, o.custom_title, o.custom_description,
           o.custom_image_url, o.discount_type, o.discount_value, o.gift_reward_id,
           o.expires_after_days, o.voice_message_url, o.last_triggered_at, o.custom_trigger_config, o.gift_choices,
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
       discount_type, discount_value, gift_reward_id, expires_at, is_active, is_featured, is_automated,
       gift_choices, automation_config_id)   -- CP-336
    values
      (v_row.business_id, v_title, v_row.custom_description,
       coalesce(v_row.custom_image_url, v_row.default_image_url), v_row.voice_message_url,
       coalesce(v_row.discount_type, 'none'), v_row.discount_value, v_row.gift_reward_id,
       v_expires_at, true, true, true, v_row.gift_choices, v_row.config_id)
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
    get diagnostics v_sent = row_count;
    update public.offers set sent_count = v_sent where id = v_offer;   -- CP-336: Performance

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
  select c.id, o.id, o.title, o.description, coalesce(c.chosen_gift->>'image_url', o.image_url),   -- CP-336: the gift they picked
         coalesce(c.chosen_gift->>'discount_type', o.discount_type, 'none')::text,
         case when c.chosen_gift is null then o.discount_value else (c.chosen_gift->>'discount_value')::int end,
         public.saved_offer_expires_at(c, o.expires_at) as expires_at,
         o.voice_message_url,
         c.redeem_code, c.fulfilled_at, c.saved_at,
         case when c.chosen_gift is null then o.gift_reward_id else (c.chosen_gift->>'gift_reward_id')::uuid end,
         coalesce(c.chosen_gift->>'label', r.name) as gift_reward_name
    from public.customer_saved_offers c
    join public.offers o               on o.id = c.offer_id
    join public.business_memberships m  on m.id = c.membership_id
    left join public.rewards r          on r.id = o.gift_reward_id
   where m.user_id = auth.uid()
     and c.business_id = p_business_id
     and c.fulfilled_at is null
     and (c.gift_choices is null or c.chosen_gift is not null)
     and public.saved_offer_expires_at(c, o.expires_at) > now()
     and coalesce(o.discount_type, 'none') <> 'points_bonus'
   order by c.saved_at desc;
$function$;

create or replace function public.resolve_saved_offer_by_code(p_code text, p_business_id uuid)
 returns table(saved_id uuid, membership_id uuid, full_name text, email text, offer_id uuid, title text, description text, image_url text, discount_type text, discount_value integer, expires_at timestamp with time zone, fulfilled_at timestamp with time zone, gift_reward_name text, gift_reward_description text, gift_reward_image_url text, gift_kind text, redeem_code text, saved_at timestamp with time zone, is_expired boolean)
 language sql stable security definer set search_path to 'public'
as $function$
  select c.id::uuid, c.membership_id::uuid, p.full_name::text, p.email::text,
         o.id::uuid, o.title::text, o.description::text, coalesce(c.chosen_gift->>'image_url', o.image_url)::text,   -- CP-336
         coalesce(c.chosen_gift->>'discount_type', o.discount_type)::text,
         (case when c.chosen_gift is null then o.discount_value else (c.chosen_gift->>'discount_value')::int end)::integer,
         public.saved_offer_expires_at(c, o.expires_at)::timestamptz,
         c.fulfilled_at::timestamptz,
         coalesce(c.chosen_gift->>'label', case when c.gift_choices is not null then 'Two gifts, not picked yet' end, rw.name)::text,
         rw.description::text, coalesce(c.chosen_gift->>'image_url', rw.image_url)::text,
         coalesce(t.trigger_type, 'gift')::text,
         c.redeem_code::text, c.saved_at::timestamptz,
         (public.saved_offer_expires_at(c, o.expires_at) <= now())
    from public.customer_saved_offers c
    join public.offers o               on o.id = c.offer_id
    join public.business_memberships m on m.id = c.membership_id
    left join public.profiles p        on p.id = m.user_id
    left join public.rewards rw        on rw.id = case when c.chosen_gift is null then o.gift_reward_id else (c.chosen_gift->>'gift_reward_id')::uuid end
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
declare v_biz uuid; v_exp timestamptz; v_mem uuid; v_trig text; v_open boolean;
begin
  select c.business_id, public.saved_offer_expires_at(c, o.expires_at), c.membership_id, t.trigger_type,
         c.gift_choices is not null and c.chosen_gift is null   -- CP-336
    into v_biz, v_exp, v_mem, v_trig, v_open
    from public.customer_saved_offers c
    join public.offers o on o.id = c.offer_id
    left join public.business_automated_offers bao on bao.id = o.welcome_config_id
    left join public.automated_offer_templates t on t.id = bao.template_id
   where c.id = p_saved_id;
  if v_biz is null then raise exception 'gift not found'; end if;
  if not public.staffs_business(v_biz) then raise exception 'permission denied'; end if;
  if v_exp <= now() then raise exception 'this gift has expired'; end if;
  if v_open then raise exception 'The patient picks one of their two gifts in the app first'; end if;
  if v_trig = 'signup' and not public._required_waiver_signed(v_mem) then
    raise exception 'This member needs to sign the waiver before the welcome gift can be used';
  end if;
  update public.customer_saved_offers
     set fulfilled_at = now(), fulfilled_by = auth.uid()
   where id = p_saved_id and fulfilled_at is null;
  return p_saved_id;
end;
$function$;

create or replace function public.medspa_offer_performance(p_business_id uuid, p_config_id uuid)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare
  v_offers uuid[];   -- CP-336: a dated occasion has one offer per year
  v_config jsonb;
  v_points boolean;
  v jsonb;
begin
  if public.current_app_role(p_business_id) not in ('agency_admin','business_manager') then
    raise exception 'not authorized for business %', p_business_id using errcode = '42501';
  end if;
  select array_agg(f.id), coalesce(bool_or(coalesce(f.discount_type, 'none') = 'points_bonus'), false)
    into v_offers, v_points
    from offers f join business_automated_offers b on b.id = coalesce(f.welcome_config_id, f.automation_config_id)
   where b.id = p_config_id and b.business_id = p_business_id;
  select b.gift_choices into v_config from business_automated_offers b where b.id = p_config_id and b.business_id = p_business_id;
  if v_offers is null then
    return jsonb_build_object('sent', 0, 'opened', 0, 'redeemed', 0, 'sales_cents', 0, 'sales_count', 0,
                              'points_bonus', false, 'last_sent_at', null, 'history', '[]'::jsonb, 'choices', '[]'::jsonb);
  end if;

  with g as (
    select s.id, s.membership_id, s.offer_id, s.saved_at, s.fulfilled_at, s.chosen_gift, m.user_id,
      -- a dated occasion has no reveal of its own: claiming it is the first thing we hear
      coalesce(s.revealed_at, case when f.welcome_config_id is null then s.saved_at end) as revealed_at,
      coalesce(nullif(btrim(p.full_name),''), nullif(btrim(au.raw_user_meta_data->>'full_name'),''),
               nullif(btrim(p.email),''), nullif(btrim(au.email),''), 'Guest') as who
    from customer_saved_offers s
    join offers f on f.id = s.offer_id
    join business_memberships m on m.id = s.membership_id
    left join profiles p on p.id = m.user_id
    left join auth.users au on au.id = m.user_id
    where s.offer_id = any(v_offers) and s.business_id = p_business_id
  ),
  buys as (
    select g.id as gift_id, o.item_name, o.amount_cents, coalesce(o.paid_at, o.created_at) as at, o.pay_method
    from g join medspa_shop_orders o
      on o.user_id = g.user_id and o.business_id = p_business_id and o.status in ('paid','fulfilled')
     and coalesce(o.paid_at, o.created_at) between g.revealed_at and g.revealed_at + interval '7 days'
    where g.revealed_at is not null
  ),
  hist as (
    select g.who, g.saved_at, g.revealed_at, g.fulfilled_at, g.chosen_gift->>'label' as gift,
      (select jsonb_agg(jsonb_build_object('item', b.item_name, 'amount_cents', b.amount_cents, 'at', b.at, 'pay_method', b.pay_method) order by b.at)
         from buys b where b.gift_id = g.id) as orders,
      greatest(g.saved_at, g.revealed_at, g.fulfilled_at) as last_at
    from g
    where g.revealed_at is not null or (g.fulfilled_at is not null and not v_points)
    order by greatest(g.saved_at, g.revealed_at, g.fulfilled_at) desc
    limit 25
  )
  select jsonb_build_object(
    'sent',         (select count(*) from g join offers f on f.id = g.offer_id where f.sent_count is null)
                    + coalesce((select sum(sent_count) from offers where id = any(v_offers)), 0),
    'opened',       (select count(*) from g where revealed_at is not null),
    'redeemed',     case when v_points then 0 else (select count(*) from g where fulfilled_at is not null) end,
    'sales_cents',  coalesce((select sum(amount_cents) from buys), 0),
    'sales_count',  (select count(*) from buys),
    'points_bonus', v_points,
    'last_sent_at', greatest((select max(g.saved_at) from g join offers f on f.id = g.offer_id where f.sent_count is null),
                             (select max(created_at) from offers where id = any(v_offers) and sent_count is not null)),
    'choices', coalesce((select jsonb_agg(jsonb_build_object('label', c.label, 'picked', c.picked, 'redeemed', c.redeemed) order by c.picked desc, c.label)
        from (select l.label, count(g.id) as picked, count(g.fulfilled_at) as redeemed
                from (select x->>'label' as label from jsonb_array_elements(v_config->'gifts') x
                      union select g.chosen_gift->>'label' from g where g.chosen_gift is not null) l
                left join g on g.chosen_gift->>'label' = l.label group by l.label) c), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object(
        'who', h.who, 'gift', h.gift, 'sent_at', h.saved_at, 'opened_at', h.revealed_at, 'redeemed_at', case when v_points then null else h.fulfilled_at end,
        'orders', coalesce(h.orders, '[]'::jsonb)) order by h.last_at desc) from hist h), '[]'::jsonb)
  ) into v;
  return v;
end;
$function$;

/* ═════════════ 2 · Rewards that expire ═════════════
   A reward with expires_after_days = N opens a window for a patient when their points reach it, and
   closes at the end of the Nth day in the clinic's time zone. Points are never taken when it closes.
   It opens again the next time the patient earns points and still has enough.
   Null (the default) = never expires, no window, nothing changes. */

alter table public.rewards add column if not exists expires_after_days integer;
alter table public.rewards add column if not exists treatment_id text;            -- medspa_config treatment, for the price shown
alter table public.rewards add column if not exists treatment_discount_type text;
alter table public.rewards add column if not exists treatment_discount_value integer;
alter table public.rewards drop constraint if exists rewards_expires_after_days_check;
alter table public.rewards add constraint rewards_expires_after_days_check check (expires_after_days between 1 and 365);
alter table public.rewards drop constraint if exists rewards_treatment_discount_check;
alter table public.rewards add constraint rewards_treatment_discount_check check (
  treatment_discount_type is null
  or (treatment_discount_type = 'percent' and treatment_discount_value between 1 and 100 and treatment_discount_value is not null)
  or (treatment_discount_type = 'flat_cents' and treatment_discount_value > 0 and treatment_discount_value is not null));

create table if not exists public.reward_unlocks (
  membership_id uuid not null references public.business_memberships(id) on delete cascade,
  reward_id     uuid not null references public.rewards(id) on delete cascade,
  business_id   uuid not null references public.businesses(id) on delete cascade,
  unlocked_at   timestamptz not null default now(),
  expires_at    timestamptz not null,
  primary key (membership_id, reward_id)
);
create index if not exists reward_unlocks_reward_idx on public.reward_unlocks (reward_id);
alter table public.reward_unlocks enable row level security;
revoke all on public.reward_unlocks from anon, authenticated;
grant select on public.reward_unlocks to authenticated;
grant all on public.reward_unlocks to service_role;
drop policy if exists reward_unlocks_read on public.reward_unlocks;
create policy reward_unlocks_read on public.reward_unlocks for select using (
  public.staffs_business(business_id)
  or exists (select 1 from public.business_memberships m where m.id = membership_id and m.user_id = auth.uid()));

-- Last second of the Nth day from today, on the clinic's clock (right across daylight saving too).
create or replace function public._reward_window_end(p_business_id uuid, p_days integer)
returns timestamptz language plpgsql stable security definer set search_path to 'public' as $function$
declare v_tz text := public.business_timezone(p_business_id);
begin
  return (((now() at time zone v_tz)::date + p_days + 1)::timestamp at time zone v_tz) - interval '1 second';
end $function$;
revoke all on function public._reward_window_end(uuid, integer) from public, anon, authenticated;

-- Points went up: open a window on every expiring reward they just reached, and reopen lapsed ones.
create or replace function public._reward_unlock_on_points()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare r record;
begin
  begin
    for r in select id, point_cost, expires_after_days from public.rewards
              where business_id = new.business_id and expires_after_days is not null
                and is_active and archived_at is null and point_cost <= new.points_balance
    loop
      insert into public.reward_unlocks as u (membership_id, reward_id, business_id, unlocked_at, expires_at)
      values (new.id, r.id, new.business_id, now(), public._reward_window_end(new.business_id, r.expires_after_days))
      on conflict (membership_id, reward_id) do update set unlocked_at = excluded.unlocked_at, expires_at = excluded.expires_at
        where r.point_cost > old.points_balance or u.expires_at <= now();
    end loop;
  exception when others then raise warning 'reward unlock failed: %', sqlerrm;   -- never block earning points
  end;
  return new;
end $function$;
revoke all on function public._reward_unlock_on_points() from public, anon, authenticated;
drop trigger if exists trg_reward_unlock_on_points on public.business_memberships;
create trigger trg_reward_unlock_on_points after update of points_balance on public.business_memberships
  for each row when (new.points_balance > old.points_balance) execute function public._reward_unlock_on_points();

-- The clinic switched expiry on, or the reward came back or got cheaper: patients who already have
-- the points get the full number of days from now. Changing N never moves a date a patient has seen.
create or replace function public._reward_expiry_changed()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare v_was boolean := false; v_old_cost int; v_end timestamptz;
begin
  if new.expires_after_days is null then
    delete from public.reward_unlocks where reward_id = new.id;
    return new;
  end if;
  if not new.is_active or new.archived_at is not null then return new; end if;
  if tg_op = 'UPDATE' then
    v_was := old.expires_after_days is not null and old.is_active and old.archived_at is null;
    v_old_cost := old.point_cost;
  end if;
  v_end := public._reward_window_end(new.business_id, new.expires_after_days);
  insert into public.reward_unlocks as u (membership_id, reward_id, business_id, unlocked_at, expires_at)
  select m.id, new.id, new.business_id, now(), v_end from public.business_memberships m
   where m.business_id = new.business_id and m.points_balance >= new.point_cost
     and (not v_was or v_old_cost > m.points_balance
          or not exists (select 1 from public.reward_unlocks x where x.membership_id = m.id and x.reward_id = new.id))
  on conflict (membership_id, reward_id) do update set unlocked_at = excluded.unlocked_at, expires_at = excluded.expires_at;
  return new;
end $function$;
revoke all on function public._reward_expiry_changed() from public, anon, authenticated;
drop trigger if exists trg_reward_expiry_changed on public.rewards;
create trigger trg_reward_expiry_changed after insert or update of expires_after_days, is_active, archived_at, point_cost on public.rewards
  for each row execute function public._reward_expiry_changed();

-- Used by both ways to redeem. No window on file (an imported balance) counts as unlocked just now.
create or replace function public._assert_reward_open(p_membership_id uuid, p_reward_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare v_days int; v_biz uuid; v_exp timestamptz;
begin
  select expires_after_days, business_id into v_days, v_biz from public.rewards where id = p_reward_id;
  if v_days is null then return; end if;
  select expires_at into v_exp from public.reward_unlocks where membership_id = p_membership_id and reward_id = p_reward_id;
  if v_exp is null then
    insert into public.reward_unlocks (membership_id, reward_id, business_id, expires_at)
    values (p_membership_id, p_reward_id, v_biz, public._reward_window_end(v_biz, v_days)) on conflict do nothing;
  elsif v_exp <= now() then
    raise exception 'this reward has expired; the points are still there';
  end if;
end $function$;
revoke all on function public._assert_reward_open(uuid, uuid) from public, anon, authenticated;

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

  perform public._assert_reward_open(v_membership.id, p_reward_id);   -- CP-336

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
  perform public._assert_reward_open(p_membership_id, p_reward_id);   -- CP-336

  insert into public.redemptions (membership_id, reward_id, business_id, point_cost, code, status, fulfilled_by, fulfilled_at)
  values (p_membership_id, p_reward_id, v_biz, v_cost, public.generate_redemption_code(v_biz), 'fulfilled', auth.uid(), now())
  returning id into v_red;

  select * into v_award from public.award_points(
    p_membership_id, -v_cost, 'redemption', v_red, 'redeem_' || v_red, 'Redeemed at the desk: ' || v_name);

  return query select v_red, v_award.new_balance;
end $$;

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
         coalesce(c.chosen_gift->>'label', case when c.gift_choices is not null then 'Two gifts, not picked yet' end, rw.name, o.title) as name,   -- CP-336
         'Gift'::text as category,
         case when rw.name is not null or c.gift_choices is not null then o.title else o.description end as description,
         coalesce(c.chosen_gift->>'image_url', rw.image_url, o.image_url) as image_url,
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
         r.point_cost,
         (m.points_balance >= r.point_cost and (r.expires_after_days is null or u.expires_at is null or u.expires_at > now())),   -- CP-336
         case when r.expires_after_days is not null and m.points_balance >= r.point_cost then u.expires_at end, null::text
    from public.rewards r join m on m.business_id = r.business_id
    left join public.reward_unlocks u on u.membership_id = m.id and u.reward_id = r.id
   where r.is_active and coalesce(r.show_in_store, true) and r.archived_at is null
     and public.staffs_business(m.business_id)
  ) x
   order by (x.kind in ('pending','gift')) desc, x.affordable desc, x.point_cost asc;
$function$;

notify pgrst, 'reload schema';

commit;
