-- Phase 4: financial safety, local payment methods, display currencies, delivery notes.
-- All money logic stays in the database; the app only calls these functions.

-- 1. The ledger is append-only ---------------------------------------------------------
-- Nothing in the app or in any function updates or deletes ledger rows; corrections are
-- new 'adjustment' entries. This makes that a hard rule, for every role.
create or replace function private.ledger_is_append_only()
returns trigger language plpgsql set search_path to '' as $$
begin
  raise exception 'wallet_ledger is append-only' using errcode = 'insufficient_privilege', hint = 'ledger_immutable';
end;
$$;
drop trigger if exists wallet_ledger_no_update on public.wallet_ledger;
create trigger wallet_ledger_no_update before update or delete on public.wallet_ledger
  for each row execute function private.ledger_is_append_only();
drop trigger if exists wallet_ledger_no_truncate on public.wallet_ledger;
create trigger wallet_ledger_no_truncate before truncate on public.wallet_ledger
  for each statement execute function private.ledger_is_append_only();

-- 2. Store and profile fields only the platform may change ------------------------------
-- Column grants already limit owners to name/bio/avatar/cover. This trigger is a second
-- wall: when the change comes straight from a client role (not from a server function),
-- reputation, verification and status fields cannot move.
create or replace function private.guard_store_fields()
returns trigger language plpgsql set search_path to '' as $$
begin
  if current_user in ('authenticated', 'anon') and (
       new.owner_id is distinct from old.owner_id or new.slug is distinct from old.slug
    or new.tier is distinct from old.tier or new.status is distinct from old.status
    or new.is_founder is distinct from old.is_founder
    or new.completed_deals is distinct from old.completed_deals or new.reviews_count is distinct from old.reviews_count
    or new.rating_weighted is distinct from old.rating_weighted or new.open_reports is distinct from old.open_reports
    or new.avg_response_minutes is distinct from old.avg_response_minutes
    or new.orders_completed is distinct from old.orders_completed or new.orders_disputed is distinct from old.orders_disputed
  ) then
    raise exception 'protected store field' using errcode = 'insufficient_privilege', hint = 'protected_field';
  end if;
  return new;
end;
$$;
drop trigger if exists stores_guard_fields on public.stores;
create trigger stores_guard_fields before update on public.stores
  for each row execute function private.guard_store_fields();

create or replace function private.guard_profile_fields()
returns trigger language plpgsql set search_path to '' as $$
begin
  if current_user in ('authenticated', 'anon') and (
       new.role is distinct from old.role or new.is_banned is distinct from old.is_banned
    or new.phone_verified_at is distinct from old.phone_verified_at
  ) then
    raise exception 'protected profile field' using errcode = 'insufficient_privilege', hint = 'protected_field';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guard_fields on public.profiles;
create trigger profiles_guard_fields before update on public.profiles
  for each row execute function private.guard_profile_fields();

-- 3. Idempotency keys ------------------------------------------------------------------
-- The app sends one key per tap-to-pay. A repeated or concurrent call with the same key
-- waits for the first one and gets its result back instead of doing the work twice.
create table if not exists private.idempotency_keys (
  user_id uuid not null,
  scope text not null,
  key uuid not null,
  result jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, scope, key)
);

-- Returns null when this call owns the key, or the earlier result when it was used before.
create or replace function private.claim_idempotency(p_user uuid, p_scope text, p_key uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  prev jsonb;
begin
  if p_key is null then return null; end if;
  insert into private.idempotency_keys (user_id, scope, key) values (p_user, p_scope, p_key)
  on conflict do nothing;
  if found then return null; end if;
  select result into prev from private.idempotency_keys where user_id = p_user and scope = p_scope and key = p_key;
  if prev is null then
    raise exception 'duplicate request' using errcode = 'check_violation', hint = 'duplicate_request';
  end if;
  return prev;
end;
$$;

create or replace function private.save_idempotency(p_user uuid, p_scope text, p_key uuid, p_result jsonb)
returns void language sql security definer set search_path to '' as $$
  update private.idempotency_keys set result = p_result
  where p_key is not null and user_id = p_user and scope = p_scope and key = p_key;
$$;

-- 4. Payment methods (shown in the app, used for withdrawal fees and minimums) -----------
create table if not exists public.payment_methods (
  key text primary key,
  name_ar text not null,
  channel text not null check (channel in ('local', 'usdt', 'card')),
  topup_enabled boolean not null default false,
  withdraw_enabled boolean not null default false,
  topup_fee_percent numeric(5, 2) not null default 0 check (topup_fee_percent >= 0),
  topup_min numeric(14, 2) not null default 1,
  withdraw_fee_percent numeric(5, 2) not null default 0 check (withdraw_fee_percent >= 0),
  withdraw_fee_fixed numeric(14, 2) not null default 0 check (withdraw_fee_fixed >= 0),
  withdraw_min numeric(14, 2) not null default 20 check (withdraw_min >= 20),
  eta_ar text,
  note_ar text,
  sort smallint not null default 0,
  is_active boolean not null default true
);
alter table public.payment_methods enable row level security;
drop policy if exists payment_methods_read on public.payment_methods;
create policy payment_methods_read on public.payment_methods for select using (true);
grant select on public.payment_methods to anon, authenticated;

insert into public.payment_methods
  (key, name_ar, channel, topup_enabled, withdraw_enabled, topup_fee_percent, topup_min, withdraw_fee_percent, withdraw_fee_fixed, withdraw_min, eta_ar, note_ar, sort, is_active)
values
  ('cliq', 'كليك (CliQ)', 'local', true, true, 0, 5, 0, 0, 50, 'خلال ساعة', 'تحويل فوري بين البنوك الأردنية عن طريق الاسم المستعار.', 1, true),
  ('zain_cash', 'زين كاش', 'local', true, true, 1, 5, 1, 0, 50, 'خلال ساعة', null, 2, true),
  ('orange_money', 'أورنج موني', 'local', true, true, 1, 5, 1, 0, 50, 'خلال ساعة', null, 3, true),
  ('usdt_trc20', 'USDT (TRC20)', 'usdt', true, true, 0, 10, 0, 1, 50, 'خلال 24 ساعة', 'رسوم الشبكة $1 على السحب.', 4, true),
  ('card', 'بطاقة بنكية', 'card', false, false, 3, 5, 0, 0, 50, null, 'قريباً', 5, false)
on conflict (key) do nothing;

alter table public.payout_destinations add column if not exists provider text references public.payment_methods (key);
alter table public.withdrawals add column if not exists provider text references public.payment_methods (key);

-- 5. Withdrawal fees: one function, used both for the preview and for the real request ---
create or replace function private.withdrawal_quote(p_user uuid, p_amount numeric, p_provider text)
returns table (amount numeric, platform_fee numeric, provider_fee numeric, total_fee numeric, net numeric, min_amount numeric)
language plpgsql stable security definer set search_path to '' as $$
declare
  amt numeric(14, 2) := round(coalesce(p_amount, 0), 2);
  pm public.payment_methods;
  is_merchant boolean;
  pf numeric(14, 2) := 0;
  vf numeric(14, 2) := 0;
begin
  select * into pm from public.payment_methods where key = p_provider;
  is_merchant := exists (select 1 from public.stores where owner_id = p_user)
              or exists (select 1 from public.topup_agents where user_id = p_user);
  if not is_merchant and amt > 0 then
    pf := round(amt * case when amt < 100 then 0.03 when amt < 500 then 0.02 else 0.01 end, 2);
  end if;
  if pm.key is not null and amt > 0 then
    vf := round(amt * pm.withdraw_fee_percent / 100 + pm.withdraw_fee_fixed, 2);
  end if;
  return query select amt, pf, vf, pf + vf, greatest(amt - pf - vf, 0), greatest(50, coalesce(pm.withdraw_min, 50));
end;
$$;

create or replace function public.quote_withdrawal(p_amount numeric)
returns table (amount numeric, platform_fee numeric, provider_fee numeric, total_fee numeric, net numeric, min_amount numeric, provider text)
language plpgsql stable security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  dest public.payout_destinations;
begin
  select * into dest from public.payout_destinations where user_id = uid;
  return query
    select q.amount, q.platform_fee, q.provider_fee, q.total_fee, q.net, q.min_amount,
           coalesce(dest.provider, case when dest.method = 'usdt_trc20' then 'usdt_trc20' end)
    from private.withdrawal_quote(uid, p_amount, coalesce(dest.provider, case when dest.method = 'usdt_trc20' then 'usdt_trc20' end)) q;
end;
$$;
revoke all on function public.quote_withdrawal(numeric) from public, anon;
grant execute on function public.quote_withdrawal(numeric) to authenticated;

-- 6. Payout destination with a local provider -----------------------------------------
drop function if exists public.set_payout_destination(public.withdrawal_method, text);
create function public.set_payout_destination(p_method public.withdrawal_method, p_destination text, p_provider text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  dest text := trim(p_destination);
  prov text := case when p_method = 'usdt_trc20' then 'usdt_trc20' else p_provider end;
begin
  if p_method = 'usdt_trc20' and dest !~ '^T[1-9A-HJ-NP-Za-km-z]{33}$' then
    raise exception 'invalid TRC20 address' using errcode = 'check_violation', hint = 'invalid_address';
  end if;
  if p_method = 'local_transfer' then
    if not exists (select 1 from public.payment_methods where key = prov and channel = 'local' and withdraw_enabled and is_active) then
      raise exception 'method not available' using errcode = 'check_violation', hint = 'method_unavailable';
    end if;
    if char_length(coalesce(dest, '')) not between 3 and 80 then
      raise exception 'invalid destination' using errcode = 'check_violation', hint = 'invalid_destination';
    end if;
  end if;
  insert into public.payout_destinations (user_id, method, destination, provider) values (uid, p_method, dest, prov)
  on conflict (user_id) do update set method = excluded.method, destination = excluded.destination,
    provider = excluded.provider, set_at = now()
  where public.payout_destinations.destination is distinct from excluded.destination
     or public.payout_destinations.method is distinct from excluded.method
     or public.payout_destinations.provider is distinct from excluded.provider;
end;
$$;
revoke all on function public.set_payout_destination(public.withdrawal_method, text, text) from public, anon;
grant execute on function public.set_payout_destination(public.withdrawal_method, text, text) to authenticated;

-- 7. Withdrawal request: wallet row locked first, idempotent, fees from the quote ---------
drop function if exists public.request_withdrawal(numeric);
create function public.request_withdrawal(p_amount numeric, p_idempotency_key uuid default null)
returns text language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  dest public.payout_destinations;
  q record;
  prev jsonb;
  is_merchant boolean;
  w_id uuid;
  ref text;
begin
  -- One request at a time per user: everything below runs with the wallet row locked, so
  -- two taps cannot both pass the "no pending withdrawal" check.
  perform 1 from public.wallets where user_id = uid for update;
  prev := private.claim_idempotency(uid, 'withdrawal', p_idempotency_key);
  if prev is not null then return prev ->> 'reference'; end if;

  select * into dest from public.payout_destinations where user_id = uid;
  if dest.user_id is null then
    raise exception 'set a payout destination first' using errcode = 'check_violation', hint = 'no_destination';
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
                   and method = case when dest.method = 'usdt_trc20' then 'usdt_trc20'::public.topup_method else 'agent' end) then
      raise exception 'withdraw with the method you topped up with' using errcode = 'check_violation', hint = 'method_mismatch';
    end if;
  end if;

  insert into public.withdrawals (user_id, method, destination, amount, fee, provider)
  values (uid, dest.method, dest.destination, q.amount, q.total_fee, dest.provider)
  returning id, reference into w_id, ref;
  perform private.move(uid, 'available', uid, 'withdrawing', q.amount, 'withdrawal_hold', gen_random_uuid(), null, null, w_id);
  perform private.save_idempotency(uid, 'withdrawal', p_idempotency_key, jsonb_build_object('reference', ref));
  return ref;
end;
$$;
revoke all on function public.request_withdrawal(numeric, uuid) from public, anon;
grant execute on function public.request_withdrawal(numeric, uuid) to authenticated;

-- 8. Agent top-up request: locked and idempotent -----------------------------------------
drop function if exists public.request_agent_topup(uuid, numeric, text, numeric, text, text, text);
create function public.request_agent_topup(p_agent_id uuid, p_amount numeric, p_local_method text, p_local_amount numeric,
  p_transfer_ref text, p_sender_name text, p_proof_path text, p_idempotency_key uuid default null)
returns text language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  ag public.topup_agents;
  prev jsonb;
  ref text;
begin
  perform 1 from public.wallets where user_id = uid for update;
  prev := private.claim_idempotency(uid, 'topup', p_idempotency_key);
  if prev is not null then return prev ->> 'reference'; end if;

  select * into ag from public.topup_agents where id = p_agent_id and is_active;
  if ag.id is null or ag.user_id = uid then
    raise exception 'agent unavailable' using errcode = 'check_violation', hint = 'agent_unavailable';
  end if;
  if p_local_method is null or not (p_local_method = any (ag.methods)) then
    raise exception 'method not offered' using errcode = 'check_violation', hint = 'method_unavailable';
  end if;
  if char_length(coalesce(trim(p_transfer_ref), '')) < 4 then
    raise exception 'transfer reference required' using errcode = 'check_violation', hint = 'transfer_ref_required';
  end if;
  if (select count(*) from public.topups where user_id = uid and status = 'pending') >= 3 then
    raise exception 'too many pending top-ups' using errcode = 'check_violation', hint = 'too_many_pending';
  end if;
  if exists (select 1 from public.payment_methods where key = p_local_method and round(p_amount, 2) < topup_min) then
    raise exception 'below minimum' using errcode = 'check_violation', hint = 'topup_below_minimum';
  end if;

  begin
    insert into public.topups (user_id, method, agent_id, amount, local_method, local_amount, transfer_ref, sender_name, proof_path)
    values (uid, 'agent', ag.id, round(p_amount, 2), p_local_method, p_local_amount, trim(p_transfer_ref),
            trim(p_sender_name), p_proof_path)
    returning reference into ref;
  exception when unique_violation then
    raise exception 'transfer already used' using errcode = 'unique_violation', hint = 'transfer_ref_used';
  end;

  insert into public.notifications (user_id, kind, payload)
  values (ag.user_id, 'topup_update', jsonb_build_object('reference', ref, 'status', 'requested'));
  perform private.save_idempotency(uid, 'topup', p_idempotency_key, jsonb_build_object('reference', ref));
  return ref;
end;
$$;
revoke all on function public.request_agent_topup(uuid, numeric, text, numeric, text, text, text, uuid) from public, anon;
grant execute on function public.request_agent_topup(uuid, numeric, text, numeric, text, text, text, uuid) to authenticated;

-- 9. Place order: idempotent ------------------------------------------------------------
drop function if exists public.place_order(uuid, integer, text, timestamptz, boolean);
create function public.place_order(p_listing_id uuid, p_quantity integer default 1, p_player_uid text default null,
  p_scheduled_for timestamptz default null, p_popularity_open boolean default false, p_idempotency_key uuid default null)
returns table(order_id uuid, order_number text)
language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  prev jsonb;
  l public.listings;
  cat public.categories;
  st public.stores;
  qty integer := coalesce(p_quantity, 1);
  v_total numeric(14, 2);
  v_conv uuid;
  v_id uuid;
  v_number text;
begin
  prev := private.claim_idempotency(uid, 'place_order', p_idempotency_key);
  if prev is not null then
    return query select (prev ->> 'order_id')::uuid, prev ->> 'order_number';
    return;
  end if;
  v_number := private.new_order_number();

  select * into l from public.listings where id = p_listing_id for update;
  if l.id is null or l.status <> 'active' then
    raise exception 'listing unavailable' using errcode = 'check_violation', hint = 'listing_unavailable';
  end if;
  select * into st from public.stores where id = l.store_id;
  if st.status <> 'active' then
    raise exception 'store unavailable' using errcode = 'check_violation', hint = 'store_unavailable';
  end if;
  if st.owner_id = uid then
    raise exception 'cannot buy from your own store' using errcode = 'check_violation', hint = 'own_store';
  end if;
  select * into cat from public.categories where id = l.category_id;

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

  insert into public.conversations (buyer_id, store_id, listing_id)
  values (uid, st.id, l.id)
  on conflict (buyer_id, store_id, coalesce(listing_id, '00000000-0000-0000-0000-000000000000'::uuid))
  do update set listing_id = excluded.listing_id
  returning id into v_conv;

  insert into public.orders (number, buyer_id, store_id, listing_id, category_id, conversation_id, listing_snapshot,
                             quantity, unit_price, total, commission_rate, commission, delivery_method, player_uid,
                             scheduled_for, popularity_open_confirmed, accept_deadline)
  values (v_number, uid, st.id, l.id, l.category_id, v_conv,
          jsonb_build_object('title', l.title, 'price', l.price_usdt, 'attributes', l.attributes,
                             'store_name', st.name, 'category', cat.slug),
          qty, l.price_usdt, v_total, cat.commission_rate, round(v_total * cat.commission_rate, 2),
          l.delivery_method, p_player_uid, p_scheduled_for, coalesce(p_popularity_open, false),
          now() + make_interval(mins => cat.accept_minutes))
  returning id into v_id;

  perform private.move(uid, 'available', uid, 'escrow', v_total, 'order_hold', gen_random_uuid(), v_id);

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

  perform private.save_idempotency(uid, 'place_order', p_idempotency_key,
                                   jsonb_build_object('order_id', v_id, 'order_number', v_number));
  return query select v_id, v_number;
end;
$$;
revoke all on function public.place_order(uuid, integer, text, timestamptz, boolean, uuid) from public, anon;
grant execute on function public.place_order(uuid, integer, text, timestamptz, boolean, uuid) to authenticated;

-- 10. Display currencies -----------------------------------------------------------------
-- Balances and prices stay in USD; these rates only change what the app displays.
create table if not exists public.fx_rates (
  code text primary key check (code in ('USD', 'JOD', 'SAR')),
  per_usd numeric(12, 6) not null check (per_usd > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);
alter table public.fx_rates enable row level security;
drop policy if exists fx_rates_read on public.fx_rates;
create policy fx_rates_read on public.fx_rates for select using (true);
grant select on public.fx_rates to anon, authenticated;
insert into public.fx_rates (code, per_usd) values ('USD', 1), ('JOD', 0.709), ('SAR', 3.75)
on conflict (code) do nothing;

create or replace function public.admin_set_fx_rate(p_code text, p_per_usd numeric)
returns void language plpgsql security definer set search_path to '' as $$
declare
  admin_id uuid := private.require_admin();
begin
  if p_code = 'USD' or p_code not in ('JOD', 'SAR') or p_per_usd is null or p_per_usd <= 0 or p_per_usd > 1000 then
    raise exception 'invalid rate' using errcode = 'check_violation', hint = 'invalid_rate';
  end if;
  update public.fx_rates set per_usd = round(p_per_usd, 6), updated_at = now(), updated_by = admin_id where code = p_code;
  perform private.audit('fx.set', 'fx_rate', p_code, jsonb_build_object('per_usd', p_per_usd));
end;
$$;
revoke all on function public.admin_set_fx_rate(text, numeric) from public, anon;
grant execute on function public.admin_set_fx_rate(text, numeric) to authenticated;

-- 11. Delivery note shown to the buyer --------------------------------------------------
alter table public.orders add column if not exists delivery_note text;

drop function if exists public.seller_mark_delivered(uuid, text[]);
create function public.seller_mark_delivered(p_order_id uuid, p_proof_paths text[] default '{}', p_note text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  o public.orders := private.lock_order(p_order_id);
  cat public.categories;
  note text := nullif(left(trim(coalesce(p_note, '')), 1000), '');
begin
  if private.store_owner(o.store_id) <> uid or o.status <> 'accepted' then
    raise exception 'order cannot be delivered now' using errcode = 'check_violation', hint = 'order_state';
  end if;
  -- Hand-over style deliveries need proof: photos, or a written note of what was handed over.
  if o.delivery_method in ('account_handover', 'in_match', 'gift_friendship', 'clan_transfer', 'service_session')
     and coalesce(cardinality(p_proof_paths), 0) = 0 and char_length(coalesce(note, '')) < 5 then
    raise exception 'delivery proof required' using errcode = 'check_violation', hint = 'proof_required';
  end if;
  select * into cat from public.categories where id = o.category_id;
  update public.orders set status = 'delivered', delivered_at = now(),
    delivery_proof_paths = coalesce(p_proof_paths, '{}'), delivery_note = note,
    auto_complete_at = now() + make_interval(mins => cat.auto_confirm_minutes)
  where id = o.id;
  insert into public.notifications (user_id, kind, payload)
  values (o.buyer_id, 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'delivered'));
end;
$$;
revoke all on function public.seller_mark_delivered(uuid, text[], text) from public, anon;
grant execute on function public.seller_mark_delivered(uuid, text[], text) to authenticated;
