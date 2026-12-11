-- The buyer pays the price they saw. If the seller changes it between the screen and the tap,
-- the order is refused (hint price_changed) instead of charging the new price.
-- p_expected_price is optional so builds that do not send it keep working.

create or replace function private.check_expected_price(p_listing_id uuid, p_expected numeric)
returns void language plpgsql security definer set search_path to '' as $$
declare v_price numeric(14, 2);
begin
  if p_expected is null then return; end if;
  select l.price_usdt into v_price from public.listings l where l.id = p_listing_id for update;
  if v_price is not null and round(v_price, 2) <> round(p_expected, 2) then
    raise exception 'price changed' using errcode = 'check_violation', hint = 'price_changed';
  end if;
end $$;
revoke all on function private.check_expected_price(uuid, numeric) from public, anon, authenticated;

drop function public.place_order(uuid, integer, text, timestamptz, boolean, uuid);
create function public.place_order(p_listing_id uuid, p_quantity integer default 1, p_player_uid text default null,
  p_scheduled_for timestamptz default null, p_popularity_open boolean default false, p_idempotency_key uuid default null,
  p_expected_price numeric default null)
returns table(order_id uuid, order_number text) language plpgsql security definer set search_path to '' as $function$
declare
  uid uuid := private.require_user();
  prev jsonb;
  r record;
begin
  perform private.rate_limit('place_order', 20, '10 minutes');
  prev := private.claim_idempotency(uid, 'place_order', p_idempotency_key);
  if prev is not null then
    return query select (prev ->> 'order_id')::uuid, prev ->> 'order_number';
    return;
  end if;

  perform private.check_expected_price(p_listing_id, p_expected_price);
  select * into r from private.create_order(uid, p_listing_id, p_quantity, p_player_uid, p_scheduled_for,
                                             p_popularity_open);

  perform private.save_idempotency(uid, 'place_order', p_idempotency_key,
                                   jsonb_build_object('order_id', r.order_id, 'order_number', r.order_number));
  return query select r.order_id, r.order_number;
end;
$function$;
revoke all on function public.place_order(uuid, integer, text, timestamptz, boolean, uuid, numeric) from public, anon;
grant execute on function public.place_order(uuid, integer, text, timestamptz, boolean, uuid, numeric) to authenticated, service_role;

create or replace function public.checkout_cart(p_items jsonb, p_idempotency_key uuid)
returns table(order_id uuid, order_number text, total numeric) language plpgsql security definer set search_path to '' as $function$
declare
  uid uuid := private.require_user();
  prev jsonb;
  item jsonb;
  r record;
  results jsonb := '[]'::jsonb;
  v_needed numeric(14, 2);
  v_available numeric(14, 2);
begin
  perform private.rate_limit('checkout_cart', 10, '10 minutes');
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

  for item in select x from jsonb_array_elements(p_items) x order by x ->> 'listing_id' loop
    perform private.check_expected_price((item ->> 'listing_id')::uuid,
                                         case when jsonb_typeof(item -> 'expected_price') = 'number'
                                              then (item ->> 'expected_price')::numeric end);
  end loop;

  select coalesce(sum(round(l.price_usdt * case when l.listing_type = 'single' then 1
                                                else greatest(coalesce((x ->> 'quantity')::int, 1), 1) end, 2)), 0)
  into v_needed
  from jsonb_array_elements(p_items) x
  join public.listings l on l.id = (x ->> 'listing_id')::uuid;

  select w.available into v_available from public.wallets w where w.user_id = uid for update;
  if coalesce(v_available, 0) < v_needed then
    raise exception 'insufficient balance' using errcode = 'check_violation', hint = 'insufficient_balance';
  end if;

  for item in select x from jsonb_array_elements(p_items) x order by x ->> 'listing_id' loop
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
$function$;
