-- Money safety, batch 1 (agreed by four outside reviews, 12/12).
-- 1) Seller earnings wait at least 3 days in every category (was 0 outside accounts).
-- 2) A refund the seller can no longer cover becomes a debt: no withdrawal, no purchase until repaid.
-- 3) Withdrawal checks the payment method switch at request time, needs identity verification for
--    every method, and is refused for a frozen account.
-- 4) A switched-off category cannot be published into, bought from, or read; admin gets a switch.
-- 5) A fraud report no longer freezes the whole account by itself; the admin decides the freeze.
-- 6) Money reserved for a dispute on an already-paid-out order cannot be spent elsewhere.
-- Rollback: restore the previous function bodies from 20261210174529 / 20261211210119, set
-- protection_days back to 0 where it was, drop private.user_debts, drop column account_holds.frozen.

update public.categories set protection_days = 3 where protection_days < 3;

create table if not exists private.user_debts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id),
  order_id uuid references public.orders(id),
  amount numeric(14, 2) not null check (amount > 0),
  paid numeric(14, 2) not null default 0 check (paid >= 0),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
alter table private.user_debts enable row level security;
alter table private.platform_accounts drop constraint platform_accounts_account_check;
alter table private.platform_accounts add constraint platform_accounts_account_check
  check (account = any (array['commission', 'protection_fund', 'external_in', 'external_out', 'seller_debt']));
alter table public.wallet_ledger drop constraint wallet_ledger_bucket_check;
alter table public.wallet_ledger add constraint wallet_ledger_bucket_check
  check (bucket = any (array['available', 'escrow', 'pending', 'bond', 'withdrawing', 'commission', 'protection_fund', 'external_in', 'external_out', 'seller_debt']));
insert into private.platform_accounts (account, balance)
select 'seller_debt', 0 where not exists (select 1 from private.platform_accounts where account = 'seller_debt');
create index if not exists user_debts_open_idx on private.user_debts (user_id) where settled_at is null;

create or replace function private.debt_of(p_user uuid) returns numeric
language sql stable security definer set search_path to '' as $$
  select coalesce(sum(amount - paid), 0) from private.user_debts where user_id = p_user and settled_at is null;
$$;

create or replace function private.collect_debt(p_user uuid) returns numeric
language plpgsql security definer set search_path to '' as $$
declare d private.user_debts; avail numeric(14, 2); take numeric(14, 2);
begin
  for d in select * from private.user_debts where user_id = p_user and settled_at is null order by id for update loop
    select available into avail from public.wallets where user_id = p_user for update;
    take := least(coalesce(avail, 0), d.amount - d.paid);
    exit when take <= 0;
    perform private.move(p_user, 'available', null, 'seller_debt', take, 'bond_claim', gen_random_uuid(), d.order_id);
    update private.user_debts set paid = paid + take,
      settled_at = case when paid + take >= amount then now() end where id = d.id;
  end loop;
  return private.debt_of(p_user);
end $$;

create or replace function private.dispute_reserve(p_user uuid) returns numeric
language sql stable security definer set search_path to '' as $$
  select coalesce(sum(greatest(o.total - o.seller_hold, 0)), 0)
  from public.orders o join public.stores s on s.id = o.store_id
  where s.owner_id = p_user and o.status = 'disputed' and o.completed_at is not null;
$$;

alter table private.account_holds add column if not exists frozen boolean not null default false;

create or replace function private.on_hold(p_user uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from private.account_holds h where h.user_id = p_user and h.released_at is null and h.frozen);
$$;

create or replace function public.report_fraud(p_order uuid, p_details text) returns void
language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  o public.orders;
  seller uuid;
  accused uuid;
begin
  if private.fraud_reports_blocked(uid) then
    raise exception 'fraud reports blocked' using errcode = 'check_violation', hint = 'fraud_report_blocked';
  end if;
  perform private.rate_limit('report_fraud', 5, interval '1 day');
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'no order' using errcode = 'no_data_found', hint = 'not_found'; end if;
  select owner_id into seller from public.stores where id = o.store_id;
  if uid <> o.buyer_id and uid <> seller then raise exception 'not party' using errcode = 'insufficient_privilege', hint = 'not_allowed'; end if;
  if o.status <> 'disputed' then raise exception 'dispute first' using errcode = 'check_violation', hint = 'fraud_needs_dispute'; end if;
  if o.fraud_reported_at is not null then raise exception 'already' using errcode = 'check_violation', hint = 'fraud_already_reported'; end if;
  if char_length(btrim(coalesce(p_details, ''))) < 10 then raise exception 'details' using errcode = 'check_violation', hint = 'fraud_details_required'; end if;
  accused := case when uid = o.buyer_id then seller else o.buyer_id end;
  update public.orders set fraud_reported_at = now(), fraud_reported_by = uid where id = o.id;
  insert into private.account_holds (user_id, order_id, reported_by, details) values (accused, o.id, uid, btrim(p_details));
  insert into public.notifications (user_id, kind, payload)
  values (accused, 'dispute_update', jsonb_build_object('order_id', o.id, 'order_number', o.number, 'fraud_reported', true));
  insert into public.notifications (user_id, kind, payload)
  select p.id, 'dispute_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'fraud_report')
  from public.profiles p where p.role = 'admin';
end $$;

create or replace function public.admin_set_fraud_freeze(p_order uuid, p_frozen boolean) returns void
language plpgsql security definer set search_path to '' as $$
declare h private.account_holds; num text;
begin
  perform private.require_admin();
  select * into h from private.account_holds where order_id = p_order and released_at is null for update;
  if h.id is null then raise exception 'no open report' using errcode = 'no_data_found', hint = 'not_found'; end if;
  update private.account_holds set frozen = coalesce(p_frozen, false) where id = h.id;
  select number into num from public.orders where id = p_order;
  insert into public.notifications (user_id, kind, payload)
  values (h.user_id, 'dispute_update', jsonb_build_object('order_id', p_order, 'order_number', num,
          'fraud_hold', coalesce(p_frozen, false), 'fraud_hold_lifted', not coalesce(p_frozen, false)));
  perform private.audit('fraud.freeze', 'order', p_order::text, jsonb_build_object('frozen', coalesce(p_frozen, false), 'user', h.user_id));
end $$;
revoke all on function public.admin_set_fraud_freeze(uuid, boolean) from public, anon;
grant execute on function public.admin_set_fraud_freeze(uuid, boolean) to authenticated;

create or replace function public.admin_fraud_freeze_state(p_order uuid) returns boolean
language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.require_admin();
  return coalesce((select frozen from private.account_holds where order_id = p_order and released_at is null), false);
end $$;
revoke all on function public.admin_fraud_freeze_state(uuid) from public, anon;
grant execute on function public.admin_fraud_freeze_state(uuid) to authenticated;

-- Categories: admin switch, and every path refuses a switched-off category.
drop function if exists public.admin_categories();
create function public.admin_categories()
returns table(slug text, name_ar text, commission_rate numeric, accept_minutes integer, deliver_minutes integer,
              auto_confirm_minutes integer, default_warranty_days integer, is_active boolean, protection_days integer)
language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.require_admin();
  return query select c.slug::text, c.name_ar::text, c.commission_rate, c.accept_minutes::int, c.deliver_minutes::int,
    c.auto_confirm_minutes::int, c.default_warranty_days::int, c.is_active, c.protection_days::int
  from public.categories c order by c.is_active desc, c.sort_order;
end $$;
revoke all on function public.admin_categories() from public, anon;
grant execute on function public.admin_categories() to authenticated;

create or replace function public.admin_set_category_active(p_slug text, p_active boolean) returns void
language plpgsql security definer set search_path to '' as $$
declare was boolean;
begin
  perform private.require_admin();
  select is_active into was from public.categories where slug = p_slug for update;
  if was is null then raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found'; end if;
  update public.categories set is_active = coalesce(p_active, false) where slug = p_slug;
  perform private.audit('category.active', 'category', p_slug, jsonb_build_object('before', was, 'after', coalesce(p_active, false)));
end $$;
revoke all on function public.admin_set_category_active(text, boolean) from public, anon;
grant execute on function public.admin_set_category_active(text, boolean) to authenticated;

drop policy if exists listings_read on public.listings;
create policy listings_read on public.listings for select using (
  ((status = 'active'::public.listing_status)
     and exists (select 1 from public.stores s where s.id = listings.store_id and s.status = 'active'::public.store_status)
     and exists (select 1 from public.categories c where c.id = listings.category_id and c.is_active))
  or (store_id = (select private.my_store_id()))
  or (select private.is_admin())
);

create or replace function private.before_listing_write() returns trigger
language plpgsql security definer set search_path to '' as $$
declare
  store_row public.stores;
  limits public.plan_limits;
  cat public.categories;
  active_count integer;
begin
  if tg_op = 'UPDATE' and new.store_id <> old.store_id then
    raise exception 'store_id is immutable' using errcode = 'check_violation';
  end if;

  if new.status <> 'active' then
    return new;
  end if;

  select * into store_row from public.stores where id = new.store_id;
  if store_row.status <> 'active' then
    raise exception 'store is not active' using errcode = 'insufficient_privilege';
  end if;

  select * into cat from public.categories where id = new.category_id;
  if (tg_op = 'INSERT' or old.status <> 'active' or new.category_id <> old.category_id)
     and not coalesce(cat.is_active, false) then
    raise exception 'category is closed' using errcode = 'check_violation', hint = 'category_closed';
  end if;

  select * into limits from public.plan_limits where tier = store_row.tier;
  if new.price_usdt > limits.max_listing_price_usdt then
    raise exception 'price exceeds the limit for this store level' using errcode = 'check_violation',
      hint = 'max_listing_price';
  end if;
  if store_row.country <> 'JO' and not store_row.id_verified and new.price_usdt > 300 then
    raise exception 'international stores are limited to $300 per listing' using errcode = 'check_violation',
      hint = 'international_price_cap';
  end if;

  if tg_op = 'INSERT' or old.status <> 'active' then
    select count(*) into active_count
    from public.listings where store_id = new.store_id and status = 'active' and id <> new.id;
    if active_count >= limits.max_active_listings then
      raise exception 'active listings limit reached' using errcode = 'check_violation',
        hint = 'max_active_listings';
    end if;

    if cat.kind = 'account' and not exists (select 1 from public.account_specs where listing_id = new.id) then
      raise exception 'account listings need specs before publishing' using errcode = 'check_violation',
        hint = 'account_specs_required';
    end if;

    new.published_at := coalesce(new.published_at, now());
  end if;

  return new;
end $$;

create or replace function private.create_order(p_uid uuid, p_listing_id uuid, p_quantity integer, p_player_uid text, p_scheduled_for timestamp with time zone, p_popularity_open boolean)
returns table(order_id uuid, order_number text, order_total numeric)
language plpgsql security definer set search_path to '' as $$
declare
  l public.listings;
  cat public.categories;
  st public.stores;
  qty integer := coalesce(p_quantity, 1);
  v_total numeric(14, 2);
  v_conv uuid;
  v_id uuid;
  v_number text := private.new_order_number();
  v_reserved numeric(14, 2);
begin
  select * into l from public.listings where id = p_listing_id for update;
  if l.id is null or l.status <> 'active' then
    raise exception 'listing unavailable' using errcode = 'check_violation', hint = 'listing_unavailable';
  end if;
  select * into st from public.stores where id = l.store_id;
  if st.status <> 'active' then
    raise exception 'store unavailable' using errcode = 'check_violation', hint = 'store_unavailable';
  end if;
  if st.owner_id = p_uid then
    raise exception 'cannot buy from your own store' using errcode = 'check_violation', hint = 'own_store';
  end if;
  select * into cat from public.categories where id = l.category_id;
  if not coalesce(cat.is_active, false) then
    raise exception 'category is closed' using errcode = 'check_violation', hint = 'category_closed';
  end if;

  if l.listing_type = 'single' then
    qty := 1;
  elsif qty < 1 or (l.stock is not null and qty > l.stock) then
    raise exception 'quantity unavailable' using errcode = 'check_violation', hint = 'out_of_stock';
  end if;

  if l.delivery_method in ('by_player_id', 'gift_friendship', 'in_match', 'clan_transfer')
     and (p_player_uid is null or p_player_uid !~ '^[0-9]{5,15}$') then
    raise exception 'player id required' using errcode = 'check_violation', hint = 'player_id_required';
  end if;
  if cat.kind = 'popularity' and not coalesce(p_popularity_open, false) then
    raise exception 'popularity must be open' using errcode = 'check_violation', hint = 'popularity_must_be_open';
  end if;
  if p_scheduled_for is not null and (not l.allows_scheduling or p_scheduled_for < now()
                                      or p_scheduled_for > now() + interval '7 days') then
    raise exception 'invalid schedule' using errcode = 'check_violation', hint = 'invalid_schedule';
  end if;

  v_total := round(l.price_usdt * qty, 2);

  -- Money that may still be owed cannot leave through a purchase either.
  if private.on_hold(p_uid) then
    raise exception 'account frozen' using errcode = 'insufficient_privilege', hint = 'account_on_hold';
  end if;
  if private.collect_debt(p_uid) > 0 then
    raise exception 'debt outstanding' using errcode = 'check_violation', hint = 'debt_outstanding';
  end if;
  v_reserved := private.dispute_reserve(p_uid);
  if v_reserved > 0 and coalesce((select available from public.wallets where user_id = p_uid for update), 0) - v_reserved < v_total then
    raise exception 'funds reserved for a dispute' using errcode = 'check_violation', hint = 'funds_reserved_dispute';
  end if;

  insert into public.conversations (buyer_id, store_id, listing_id)
  values (p_uid, st.id, l.id)
  on conflict (buyer_id, store_id, coalesce(listing_id, '00000000-0000-0000-0000-000000000000'::uuid))
  do update set listing_id = excluded.listing_id
  returning id into v_conv;

  insert into public.orders (number, buyer_id, store_id, listing_id, category_id, conversation_id, listing_snapshot,
                             quantity, unit_price, total, commission_rate, commission, delivery_method, player_uid,
                             scheduled_for, popularity_open_confirmed, accept_deadline)
  values (v_number, p_uid, st.id, l.id, l.category_id, v_conv,
          jsonb_build_object('title', l.title, 'price', l.price_usdt, 'attributes', l.attributes,
                             'store_name', st.name, 'category', cat.slug),
          qty, l.price_usdt, v_total, cat.commission_rate, round(v_total * cat.commission_rate, 2),
          l.delivery_method, p_player_uid, p_scheduled_for, coalesce(p_popularity_open, false),
          now() + make_interval(mins => cat.accept_minutes))
  returning id into v_id;

  perform private.move(p_uid, 'available', p_uid, 'escrow', v_total, 'order_hold', gen_random_uuid(), v_id);

  if l.listing_type = 'single' then
    update public.listings set status = 'sold' where id = l.id;
  elsif l.stock is not null then
    update public.listings set stock = stock - qty where id = l.id;
  end if;

  insert into public.notifications (user_id, kind, payload)
  values (st.owner_id, 'order_new', jsonb_build_object('order_id', v_id, 'number', v_number));

  if v_total >= 1000 then
    insert into public.notifications (user_id, kind, payload)
    select p.id, 'large_order', jsonb_build_object('order_id', v_id, 'number', v_number, 'total', v_total)
    from public.profiles p where p.role = 'admin';
  end if;

  return query select v_id, v_number, v_total;
end $$;

create or replace function public.request_withdrawal(p_amount numeric, p_idempotency_key uuid default null::uuid) returns text
language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  dest public.payout_destinations;
  pm public.payment_methods;
  q record;
  prev jsonb;
  is_merchant boolean;
  w_id uuid;
  ref text;
begin
  perform private.rate_limit('withdrawal_request', 10, '1 hour');
  perform 1 from public.wallets where user_id = uid for update;
  prev := private.claim_idempotency(uid, 'withdrawal', p_idempotency_key);
  if prev is not null then return prev ->> 'reference'; end if;

  select * into dest from public.payout_destinations where user_id = uid;
  if dest.user_id is null then
    raise exception 'set a payout destination first' using errcode = 'check_violation', hint = 'no_destination';
  end if;
  select * into pm from public.payment_methods where key = dest.provider;
  if pm.key is null or not pm.is_active or not pm.withdraw_enabled then
    raise exception 'method not available' using errcode = 'check_violation', hint = 'method_unavailable';
  end if;
  if not private.kyc_approved(uid) then
    raise exception 'verification required' using errcode = 'insufficient_privilege', hint = 'kyc_required_withdraw';
  end if;
  if private.on_hold(uid) then
    raise exception 'account frozen' using errcode = 'insufficient_privilege', hint = 'account_on_hold';
  end if;
  if private.collect_debt(uid) > 0 then
    raise exception 'debt outstanding' using errcode = 'check_violation', hint = 'debt_outstanding';
  end if;

  select * into q from private.withdrawal_quote(uid, p_amount, dest.provider);
  if q.amount < q.min_amount then
    raise exception 'below minimum' using errcode = 'check_violation', hint = 'below_minimum';
  end if;
  if dest.set_at > now() - interval '48 hours' then
    raise exception 'new destination is cooling down' using errcode = 'check_violation', hint = 'destination_cooldown';
  end if;
  if exists (select 1 from public.withdrawals where user_id = uid and status = 'pending') then
    raise exception 'one pending withdrawal at a time' using errcode = 'check_violation', hint = 'withdrawal_pending';
  end if;
  if exists (select 1 from public.orders o join public.stores s on s.id = o.store_id
             where s.owner_id = uid and o.status = 'disputed') then
    raise exception 'open disputes on your store' using errcode = 'check_violation', hint = 'open_disputes';
  end if;

  is_merchant := exists (select 1 from public.stores where owner_id = uid)
              or exists (select 1 from public.topup_agents where user_id = uid);
  if not is_merchant then
    if not exists (select 1 from public.orders where buyer_id = uid and status = 'completed') then
      raise exception 'buy something before withdrawing' using errcode = 'check_violation', hint = 'purchase_required';
    end if;
    if not exists (select 1 from public.topups where user_id = uid and status = 'confirmed'
                   and (case when dest.method = 'usdt_trc20' then method = 'usdt_trc20' else method in ('agent', 'cliq') end)) then
      raise exception 'withdraw with the method you topped up with' using errcode = 'check_violation', hint = 'method_mismatch';
    end if;
  end if;

  insert into public.withdrawals (user_id, method, destination, amount, fee, provider)
  values (uid, dest.method, dest.destination, q.amount, q.total_fee, dest.provider)
  returning id, reference into w_id, ref;
  perform private.move(uid, 'available', uid, 'withdrawing', q.amount, 'withdrawal_hold', gen_random_uuid(), null, null, w_id);
  perform private.save_idempotency(uid, 'withdrawal', p_idempotency_key, jsonb_build_object('reference', ref));
  return ref;
end $$;

create or replace function public.admin_resolve_dispute(p_order_id uuid, p_refund numeric, p_note text) returns void
language plpgsql security definer set search_path to '' as $$
declare
  admin_id uuid := private.require_admin();
  o public.orders := private.lock_order(p_order_id);
  seller uuid := private.store_owner(o.store_id);
  refund numeric(14, 2) := round(coalesce(p_refund, 0), 2);
  remaining numeric(14, 2);
  take numeric(14, 2);
  owed numeric(14, 2) := 0;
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
    -- What the seller cannot cover is advanced by the platform (a receivable) and owed by the seller.
    if remaining > 0 then
      owed := remaining;
      perform private.move(null, 'seller_debt', o.buyer_id, 'available', owed, 'fund_payout', grp, o.id);
      insert into private.user_debts (user_id, order_id, amount) values (seller, o.id, owed);
    end if;
    update public.orders set status = case when refund > 0 then 'refunded'::public.order_status else 'completed' end
    where id = o.id;
  end if;

  insert into public.notifications (user_id, kind, payload)
  values (o.buyer_id, 'dispute_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'refund', refund)),
         (seller, 'dispute_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'refund', refund, 'debt', owed));
  perform private.audit('dispute.resolve', 'order', o.id::text, jsonb_build_object('refund', refund, 'seller_debt', owed));
end $$;

-- What the seller still owes, for the wallet screen.
create or replace function public.my_debt() returns numeric
language plpgsql stable security definer set search_path to '' as $$
begin
  return private.debt_of(private.require_user());
end $$;
revoke all on function public.my_debt() from public, anon;
grant execute on function public.my_debt() to authenticated;
