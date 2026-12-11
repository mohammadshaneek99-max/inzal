-- Phase 6: delivery the Binance P2P way.
-- 1) «تم التسليم» needs at least one proof photo (the app takes it with the camera only).
-- 2) Each side of an order sees the other's locked PUBG identity to match in the game.
-- 3) A fraud report on a disputed order puts the other party on hold until the dispute is decided:
--    no withdrawals, no new listings, and no new sales. The hold lifts when the dispute closes.
-- Replaces private.kyc_withdraw_guard, kyc_listing_guard and kyc_order_guard from
-- 20261211200358_user_verification.sql (they now also check holds).

create or replace function private.delivery_proof_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered'
     and coalesce(cardinality(new.delivery_proof_paths), 0) = 0 then
    raise exception 'proof required' using errcode = 'check_violation', hint = 'delivery_proof_required';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_delivery_proof on public.orders;
create trigger orders_delivery_proof before update of status on public.orders for each row execute function private.delivery_proof_guard();

alter table public.orders add column if not exists fraud_reported_at timestamptz;
alter table public.orders add column if not exists fraud_reported_by uuid;

create table if not exists private.account_holds (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid not null unique references public.orders(id) on delete cascade,
  reported_by uuid not null,
  details text not null,
  created_at timestamptz not null default now(),
  released_at timestamptz
);
create index if not exists account_holds_active on private.account_holds (user_id) where released_at is null;
alter table private.account_holds enable row level security;
revoke all on private.account_holds from public, anon, authenticated;

create or replace function private.on_hold(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from private.account_holds h where h.user_id = p_user and h.released_at is null);
$$;
revoke all on function private.on_hold(uuid) from public, anon, authenticated;

create or replace function public.report_fraud(p_order uuid, p_details text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  o public.orders;
  seller uuid;
  accused uuid;
begin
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
  values (accused, 'dispute_update', jsonb_build_object('order_number', o.number, 'fraud_hold', true));
end;
$$;
revoke execute on function public.report_fraud(uuid, text) from public, anon;
grant execute on function public.report_fraud(uuid, text) to authenticated;

create or replace function private.release_holds_on_decision()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if old.status = 'disputed' and new.status <> 'disputed' then
    update private.account_holds set released_at = now() where order_id = new.id and released_at is null;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_release_holds on public.orders;
create trigger orders_release_holds after update of status on public.orders for each row execute function private.release_holds_on_decision();

create or replace function private.kyc_withdraw_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if private.on_hold(new.user_id) then
    raise exception 'on hold' using errcode = 'insufficient_privilege', hint = 'account_on_hold';
  end if;
  if not private.kyc_approved(new.user_id) then
    raise exception 'verification required' using errcode = 'insufficient_privilege', hint = 'kyc_required_withdraw';
  end if;
  return new;
end;
$$;

create or replace function private.kyc_listing_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
declare slug_ text; owner uuid;
begin
  if new.status <> 'active' then return new; end if;
  select s.owner_id into owner from public.stores s where s.id = new.store_id;
  if (tg_op = 'INSERT' or old.status is distinct from 'active') and private.on_hold(owner) then
    raise exception 'on hold' using errcode = 'insufficient_privilege', hint = 'account_on_hold';
  end if;
  if tg_op = 'UPDATE' and old.status = 'active' and new.price_usdt <= old.price_usdt and new.category_id = old.category_id then
    return new;
  end if;
  select c.slug into slug_ from public.categories c where c.id = new.category_id;
  if slug_ = 'accounts' or (coalesce(slug_, '') <> 'metro' and new.price_usdt > 50) then
    if not private.kyc_approved(owner) then
      raise exception 'verification required' using errcode = 'insufficient_privilege', hint = 'kyc_required_sell';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.kyc_order_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
declare slug_ text; seller uuid;
begin
  select s.owner_id into seller from public.stores s where s.id = new.store_id;
  if private.on_hold(seller) then
    raise exception 'seller on hold' using errcode = 'insufficient_privilege', hint = 'seller_on_hold';
  end if;
  select c.slug into slug_ from public.categories c where c.id = new.category_id;
  if (slug_ = 'accounts' or (coalesce(slug_, '') <> 'metro' and new.total > 100))
     and not private.kyc_approved(new.buyer_id) then
    raise exception 'verification required' using errcode = 'insufficient_privilege', hint = 'kyc_required_buy';
  end if;
  return new;
end;
$$;

create or replace function public.order_counterparty(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  uid uuid := (select auth.uid());
  o public.orders;
  seller uuid;
  other uuid;
begin
  select * into o from public.orders where id = p_order;
  if not found then return null; end if;
  select owner_id into seller from public.stores where id = o.store_id;
  if uid = o.buyer_id then other := seller;
  elsif uid = seller then other := o.buyer_id;
  elsif private.is_admin() then other := seller;
  else return null; end if;
  return (
    select jsonb_build_object(
      'role', case when other = seller then 'seller' else 'buyer' end,
      'player_id', p.player_id, 'game_name', p.game_name, 'level', p.level,
      'verified', private.kyc_approved(other),
      'names', coalesce((select jsonb_agg(jsonb_build_object('name', h.game_name, 'until', h.used_until) order by h.used_until desc)
                         from private.player_name_history h where h.user_id = other), '[]'::jsonb),
      'on_hold', private.on_hold(other))
    from private.player_identity p where p.user_id = other);
end;
$$;
revoke execute on function public.order_counterparty(uuid) from public, anon;
grant execute on function public.order_counterparty(uuid) to authenticated;

-- Rollback: drop triggers orders_delivery_proof and orders_release_holds, the functions above,
-- private.account_holds, orders.fraud_reported_at/by; restore the three guards from 20261211200358.
