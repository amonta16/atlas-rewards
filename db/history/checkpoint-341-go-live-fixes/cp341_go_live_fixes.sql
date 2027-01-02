-- CP-341: account safety + shop order alerts. Safe to run twice.

-- 1. Unused by the apps since CP-46, but any signed-in manager could still call
--    it to reset the password of any account.
revoke execute on function public.admin_provision_account(text, text, text, uuid, text) from public, anon, authenticated;

-- 2. The front desk can reset a patient's password. Never one that belongs to
--    someone with a staff, manager or Atlas login; only an Atlas admin can.
create or replace function public.staff_can_manage_member(p_member_user_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.is_agency_admin()
      or (
        not exists (select 1 from public.business_users x where x.user_id = p_member_user_id)
        and exists (
          select 1 from public.business_memberships bm
            join public.business_users bu on bu.business_id = bm.business_id
           where bm.user_id = p_member_user_id
             and bu.user_id = auth.uid()
             and bu.role in ('business_manager', 'business_staff')
        )
      );
$$;

-- 3. Tell the clinic about a new Shop order (reserved, or paid by card).
--    No patient name or treatment: this shows on lock screens.
create or replace function public._notif_shop_order()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_slug text; v_paid boolean := new.status = 'paid';
begin
  if new.status not in ('reserved', 'paid') then return new; end if;
  if tg_op = 'UPDATE' and old.status in ('reserved', 'paid', 'fulfilled', 'refunded') then return new; end if;
  begin
    select slug into v_slug from public.businesses where id = new.business_id;
    insert into public.notifications (user_id, business_id, kind, title, body, link_path, source, idempotency_key)
    select distinct on (bu.user_id) bu.user_id, new.business_id, 'shop_order',
           case when v_paid then 'New paid shop order' else 'New shop order' end,
           '$' || to_char(new.amount_cents / 100.0, 'FM999,999,990.00') ||
             case when v_paid then ', paid in the app.' else ', to pay at the front desk.' end,
           '/' || v_slug || '/desk?view=orders', 'shop', 'shop_order:' || new.id || ':' || bu.user_id
      from public.business_users bu
     where bu.business_id = new.business_id and bu.role in ('business_manager', 'business_staff')
       and bu.user_id is distinct from new.user_id
    on conflict (idempotency_key) where idempotency_key is not null do nothing;
  exception when others then
    raise warning 'shop order % alert failed: %', new.id, sqlerrm;
  end;
  return new;
end $$;
revoke execute on function public._notif_shop_order() from public, anon, authenticated;
drop trigger if exists trg_notif_shop_order on public.medspa_shop_orders;
create trigger trg_notif_shop_order after insert or update of status on public.medspa_shop_orders
  for each row execute function public._notif_shop_order();
