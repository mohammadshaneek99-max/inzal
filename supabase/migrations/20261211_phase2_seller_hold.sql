-- Phase 2 fixes for held seller earnings.
--
-- Problems fixed:
--  1. A dispute settled with a partial refund before completion left the order as 'refunded'
--     with the seller's share in 'pending'; the timer only released 'completed' orders, so the
--     money stayed stuck forever.
--  2. A refund after completion took from the seller's pooled 'pending' balance (possibly money
--     held for other orders) and then marked the order released, stranding whatever was left
--     of this order's own hold.
--  3. The timer recomputed the amount to release instead of using what was actually held, and a
--     single failing order aborted the whole run, stopping expiries, auto-confirms and releases
--     for everyone.
--
-- Fix: each order records exactly how much of the seller's share it put on hold (seller_hold).
-- Releases and post-completion refunds use that figure, and the timer isolates each order so
-- one failure is logged to the audit trail and the rest carry on.
--
-- Rollback: restore the previous bodies of private.settle_order, public.process_order_timers and
-- public.admin_resolve_dispute (migration history), then alter table public.orders drop column seller_hold.

alter table public.orders
  add column if not exists seller_hold numeric(14, 2) not null default 0 check (seller_hold >= 0);

comment on column public.orders.seller_hold is
  'Seller share of this order still held in the seller''s pending balance; released by process_order_timers.';

-- Existing orders still on hold: recover the held figure from the ledger.
update public.orders o set seller_hold = greatest(0, coalesce((
  select sum(l.amount) from public.wallet_ledger l
  where l.order_id = o.id and l.user_id = private.store_owner(o.store_id) and l.bucket = 'pending'), 0))
where o.released_at is null and o.release_at is not null;

create or replace function private.settle_order(o public.orders, p_amount numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  seller uuid := private.store_owner(o.store_id);
  cat public.categories;
  fee numeric(14, 2) := round(p_amount * o.commission_rate, 2);
  fund numeric(14, 2) := least(round(p_amount * 0.005, 2), round(p_amount * o.commission_rate, 2));
  grp uuid := gen_random_uuid();
  hold_days integer;
  warranty integer;
  in_protection boolean;
begin
  select * into cat from public.categories where id = o.category_id;
  hold_days := cat.protection_days;
  if (select tier from public.stores where id = o.store_id) = 'new' then
    hold_days := hold_days * 2;
  end if;
  if private.store_is_international(o.store_id) then
    select coalesce(l.warranty_days, cat.default_warranty_days, 0) into warranty
    from public.listings l where l.id = o.listing_id;
    hold_days := greatest(hold_days, 2 * greatest(coalesce(warranty, cat.default_warranty_days, 0), cat.protection_days));
  end if;
  in_protection := hold_days > 0;

  perform private.move(o.buyer_id, 'escrow', seller, case when in_protection then 'pending' else 'available' end,
                       p_amount - fee, 'order_release', grp, o.id);
  perform private.move(o.buyer_id, 'escrow', null, 'commission', fee - fund, 'commission', grp, o.id);
  perform private.move(o.buyer_id, 'escrow', null, 'protection_fund', fund, 'protection_fund', grp, o.id);

  update public.orders set
    status = case when o.refunded_amount > 0 then 'refunded'::public.order_status else 'completed' end,
    completed_at = now(),
    seller_hold = case when in_protection then greatest(p_amount - fee, 0) else 0 end,
    release_at = case when in_protection then now() + make_interval(days => hold_days) end,
    released_at = case when in_protection then null else now() end,
    dispute_until = now() + make_interval(days => cat.dispute_window_days),
    suspicious = exists (
      select 1 from private.user_devices b join private.user_devices s
        on (s.device_hash = b.device_hash or (s.ip_hash is not null and s.ip_hash = b.ip_hash))
      where b.user_id = o.buyer_id and s.user_id = seller
    )
  where id = o.id;

  insert into public.notifications (user_id, kind, payload)
  values (seller, 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'completed'));
end;
$$;

create or replace function public.process_order_timers()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  expired integer := 0;
  confirmed integer := 0;
  released integer := 0;
  failed integer := 0;
begin
  -- Each order runs in its own sub-transaction: a failure is rolled back for that order only,
  -- written to the audit log, and the run continues with the next one.
  for o in select * from public.orders where status = 'paid' and accept_deadline < now() for update skip locked loop
    begin
      perform private.refund_open_order(o, 'cancelled');
      expired := expired + 1;
    exception when others then
      failed := failed + 1;
      perform private.audit('timer.error', 'order', o.id::text, jsonb_build_object('step', 'expire', 'error', sqlerrm));
    end;
  end loop;

  for o in select * from public.orders where status = 'delivered' and auto_complete_at < now() for update skip locked loop
    begin
      perform private.settle_order(o, o.total);
      confirmed := confirmed + 1;
    exception when others then
      failed := failed + 1;
      perform private.audit('timer.error', 'order', o.id::text, jsonb_build_object('step', 'auto_confirm', 'error', sqlerrm));
    end;
  end loop;

  for o in select * from public.orders
           where status in ('completed', 'refunded') and released_at is null and release_at < now()
           for update skip locked loop
    begin
      perform private.move(private.store_owner(o.store_id), 'pending', private.store_owner(o.store_id), 'available',
                           o.seller_hold, 'pending_release', gen_random_uuid(), o.id);
      update public.orders set released_at = now(), seller_hold = 0 where id = o.id;
      released := released + 1;
    exception when others then
      failed := failed + 1;
      perform private.audit('timer.error', 'order', o.id::text, jsonb_build_object('step', 'release', 'error', sqlerrm));
    end;
  end loop;

  return jsonb_build_object('expired', expired, 'auto_confirmed', confirmed, 'released', released, 'failed', failed);
end;
$$;

create or replace function public.admin_resolve_dispute(p_order_id uuid, p_refund numeric, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid := private.require_admin();
  o public.orders := private.lock_order(p_order_id);
  seller uuid := private.store_owner(o.store_id);
  refund numeric(14, 2) := round(coalesce(p_refund, 0), 2);
  remaining numeric(14, 2);
  take numeric(14, 2);
  grp uuid := gen_random_uuid();
  w public.wallets;
  bucket text;
begin
  if o.status <> 'disputed' then
    raise exception 'no open dispute' using errcode = 'check_violation', hint = 'order_state';
  end if;
  if refund < 0 or refund > o.total or char_length(coalesce(trim(p_note), '')) < 5 then
    raise exception 'invalid decision' using errcode = 'check_violation', hint = 'invalid_decision';
  end if;

  update public.orders set resolved_by = admin_id, resolution_note = trim(p_note), refunded_amount = refund
  where id = o.id;
  o.refunded_amount := refund;

  if o.completed_at is null then
    perform private.move(o.buyer_id, 'escrow', o.buyer_id, 'available', refund, 'order_refund', grp, o.id);
    if refund = o.total then
      update public.orders set status = 'refunded', cancelled_at = now() where id = o.id;
      perform private.restock(o);
    else
      perform private.settle_order(o, o.total - refund);
    end if;
  else
    remaining := refund;
    -- First this order's own held share, then the seller's available balance, then the bond,
    -- and finally the protection fund. Other orders' holds are never touched.
    take := least(remaining, o.seller_hold);
    if take > 0 then
      perform private.move(seller, 'pending', o.buyer_id, 'available', take, 'bond_claim', grp, o.id);
      update public.orders set seller_hold = seller_hold - take where id = o.id;
      remaining := remaining - take;
    end if;
    foreach bucket in array array['available', 'bond'] loop
      exit when remaining <= 0;
      select * into w from public.wallets where user_id = seller for update;
      take := least(remaining, case bucket when 'available' then w.available else w.bond end);
      perform private.move(seller, bucket, o.buyer_id, 'available', take, 'bond_claim', grp, o.id);
      remaining := remaining - coalesce(take, 0);
    end loop;
    if remaining > 0 then
      perform private.move(null, 'protection_fund', o.buyer_id, 'available', remaining, 'fund_payout', grp, o.id);
    end if;
    -- Whatever is left of this order's hold keeps its original release date.
    update public.orders set status = case when refund > 0 then 'refunded'::public.order_status else 'completed' end
    where id = o.id;
  end if;

  insert into public.notifications (user_id, kind, payload)
  values (o.buyer_id, 'dispute_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'refund', refund)),
         (seller, 'dispute_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'refund', refund));
  perform private.audit('dispute.resolve', 'order', o.id::text, jsonb_build_object('refund', refund));
end;
$$;
