-- Phase A: admin tools. Every function checks the admin role itself and writes to the audit log.

-- Listings: pause, remove, re-publish or re-price any listing.
create or replace function public.admin_update_listing(p_listing_id uuid, p_status public.listing_status default null,
  p_price numeric default null, p_reason text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare
  admin_id uuid := private.require_admin();
  l public.listings;
begin
  select * into l from public.listings where id = p_listing_id for update;
  if l.id is null then
    raise exception 'listing not found' using errcode = 'check_violation', hint = 'listing_unavailable';
  end if;
  if p_status is not null and p_status not in ('active', 'paused', 'removed') then
    raise exception 'invalid status' using errcode = 'check_violation', hint = 'invalid_decision';
  end if;
  if p_price is not null and (p_price <= 0 or p_price > 100000) then
    raise exception 'invalid price' using errcode = 'check_violation', hint = 'invalid_decision';
  end if;
  update public.listings set status = coalesce(p_status, status), price_usdt = coalesce(round(p_price, 2), price_usdt)
  where id = l.id;
  insert into public.notifications (user_id, kind, payload)
  select s.owner_id, 'listing_moderated', jsonb_build_object('listing_id', l.id, 'title', l.title, 'status', p_status,
         'price', p_price, 'reason', left(p_reason, 300))
  from public.stores s where s.id = l.store_id;
  perform private.audit('listing.moderate', 'listing', l.id::text,
    jsonb_build_object('by', admin_id, 'status', p_status, 'price', p_price, 'old_price', l.price_usdt, 'reason', p_reason));
end;
$$;

-- Payment methods: fees, minimums and on/off switches.
create or replace function public.admin_set_payment_method(p_key text, p_topup_fee_percent numeric, p_topup_min numeric,
  p_withdraw_fee_percent numeric, p_withdraw_fee_fixed numeric, p_withdraw_min numeric,
  p_topup_enabled boolean, p_withdraw_enabled boolean, p_is_active boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare
  admin_id uuid := private.require_admin();
begin
  if p_topup_fee_percent not between 0 and 20 or p_withdraw_fee_percent not between 0 and 20
     or p_withdraw_fee_fixed not between 0 and 50 or p_topup_min < 1 or p_withdraw_min < 20 then
    raise exception 'invalid values' using errcode = 'check_violation', hint = 'invalid_decision';
  end if;
  update public.payment_methods set topup_fee_percent = p_topup_fee_percent, topup_min = p_topup_min,
    withdraw_fee_percent = p_withdraw_fee_percent, withdraw_fee_fixed = p_withdraw_fee_fixed, withdraw_min = p_withdraw_min,
    topup_enabled = p_topup_enabled, withdraw_enabled = p_withdraw_enabled, is_active = p_is_active
  where key = p_key;
  if not found then
    raise exception 'method not found' using errcode = 'check_violation', hint = 'method_unavailable';
  end if;
  perform private.audit('payment_method.set', 'payment_method', p_key, jsonb_build_object('by', admin_id));
end;
$$;

revoke all on function public.admin_update_listing(uuid, public.listing_status, numeric, text),
  public.admin_set_payment_method(text, numeric, numeric, numeric, numeric, numeric, boolean, boolean, boolean) from public, anon;
grant execute on function public.admin_update_listing(uuid, public.listing_status, numeric, text),
  public.admin_set_payment_method(text, numeric, numeric, numeric, numeric, numeric, boolean, boolean, boolean) to authenticated;

-- Admins reviewing a dispute need to open the delivery proof and chat photos.
drop policy if exists "chat media read" on storage.objects;
create policy "chat media read" on storage.objects for select to authenticated
using (
  bucket_id = 'chat-media' and (
    (select private.is_admin())
    or ((storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and private.is_conversation_member(((storage.foldername(name))[2])::uuid))
  )
);
