-- Phase E: one-payment cart checkout across stores.
-- The single-order logic moves into private.create_order so place_order and checkout_cart share it.
-- checkout_cart runs in one transaction: every item becomes its own escrow order (each with its own
-- inspection and dispute), and if any item fails nothing is charged. Rollback at the end of the file.

create or replace function private.create_order(p_uid uuid, p_listing_id uuid, p_quantity integer,
                                                p_player_uid text, p_scheduled_for timestamptz,
                                                p_popularity_open boolean)
returns table (order_id uuid, order_number text, order_total numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.listings;
  cat public.categories;
  st public.stores;
  qty integer := coalesce(p_quantity, 1);
  v_total numeric(14, 2);
  v_conv uuid;
  v_id uuid;
  v_number text := private.new_order_number();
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
end;
$$;

revoke all on function private.create_order(uuid, uuid, integer, text, timestamptz, boolean) from public, anon, authenticated;

create or replace function public.place_order(p_listing_id uuid, p_quantity integer default 1,
                                              p_player_uid text default null,
                                              p_scheduled_for timestamptz default null,
                                              p_popularity_open boolean default false,
                                              p_idempotency_key uuid default null)
returns table (order_id uuid, order_number text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  prev jsonb;
  r record;
begin
  prev := private.claim_idempotency(uid, 'place_order', p_idempotency_key);
  if prev is not null then
    return query select (prev ->> 'order_id')::uuid, prev ->> 'order_number';
    return;
  end if;

  select * into r from private.create_order(uid, p_listing_id, p_quantity, p_player_uid, p_scheduled_for,
                                             p_popularity_open);

  perform private.save_idempotency(uid, 'place_order', p_idempotency_key,
                                   jsonb_build_object('order_id', r.order_id, 'order_number', r.order_number));
  return query select r.order_id, r.order_number;
end;
$$;

-- p_items: [{ "listing_id": uuid, "quantity": int, "player_uid": text, "popularity_open": bool }, ...]
create or replace function public.checkout_cart(p_items jsonb, p_idempotency_key uuid)
returns table (order_id uuid, order_number text, total numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  prev jsonb;
  item jsonb;
  r record;
  results jsonb := '[]'::jsonb;
  v_needed numeric(14, 2);
  v_available numeric(14, 2);
begin
  if p_idempotency_key is null then
    raise exception 'idempotency key required' using errcode = 'check_violation', hint = 'idempotency_required';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'cart is empty' using errcode = 'check_violation', hint = 'cart_empty';
  end if;
  if jsonb_array_length(p_items) > 20 then
    raise exception 'too many items' using errcode = 'check_violation', hint = 'cart_too_large';
  end if;
  if (select count(distinct x ->> 'listing_id') from jsonb_array_elements(p_items) x) <> jsonb_array_length(p_items) then
    raise exception 'duplicate items' using errcode = 'check_violation', hint = 'cart_duplicate';
  end if;

  prev := private.claim_idempotency(uid, 'checkout_cart', p_idempotency_key);
  if prev is not null then
    return query select (x ->> 'order_id')::uuid, x ->> 'order_number', (x ->> 'total')::numeric
                 from jsonb_array_elements(prev) x;
    return;
  end if;

  -- Whole-cart balance check up front (from server prices), so the buyer gets one clear answer.
  select coalesce(sum(round(l.price_usdt * case when l.listing_type = 'single' then 1
                                                else greatest(coalesce((x ->> 'quantity')::int, 1), 1) end, 2)), 0)
  into v_needed
  from jsonb_array_elements(p_items) x
  join public.listings l on l.id = (x ->> 'listing_id')::uuid;

  select w.available into v_available from public.wallets w where w.user_id = uid for update;
  if coalesce(v_available, 0) < v_needed then
    raise exception 'insufficient balance' using errcode = 'check_violation', hint = 'insufficient_balance';
  end if;

  -- Listings are locked in a fixed order so two checkouts never deadlock each other.
  for item in
    select x from jsonb_array_elements(p_items) x order by x ->> 'listing_id'
  loop
    select * into r from private.create_order(uid, (item ->> 'listing_id')::uuid,
                                               coalesce((item ->> 'quantity')::int, 1),
                                               nullif(item ->> 'player_uid', ''), null,
                                               coalesce((item ->> 'popularity_open')::boolean, false));
    results := results || jsonb_build_object('order_id', r.order_id, 'order_number', r.order_number,
                                             'total', r.order_total);
  end loop;

  perform private.save_idempotency(uid, 'checkout_cart', p_idempotency_key, results);
  return query select (x ->> 'order_id')::uuid, x ->> 'order_number', (x ->> 'total')::numeric
               from jsonb_array_elements(results) x;
end;
$$;

revoke all on function public.checkout_cart(jsonb, uuid) from public, anon;
grant execute on function public.checkout_cart(jsonb, uuid) to authenticated;

-- Rollback:
--   drop function public.checkout_cart(jsonb, uuid);
--   recreate public.place_order from 20261210180705_phase4_financial_security.sql (self-contained body);
--   drop function private.create_order(uuid, uuid, integer, text, timestamptz, boolean);
