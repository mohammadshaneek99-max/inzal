-- Phase A (review fixes): delivery deadline for accepted orders, reminders, dispute evidence checks.
--
-- 1) After the seller accepts, the order gets a delivery deadline (per category, longer for
--    friendship gifts, scheduled orders and services with a stated ETA). Past it the buyer is told
--    and may cancel for a full refund (buyer_cancel_order now allows that).
-- 2) process_order_timers also sends: a reminder to the seller 10 minutes before the accept window
--    closes, a reminder to the buyer one hour before inspection ends, a notice to the buyer when an
--    order is auto-confirmed, and a notice to the seller when held earnings are released.
-- 3) Dispute evidence must be the caller's own images in the private evidence bucket (max 6).

alter table public.categories add column if not exists deliver_minutes integer not null default 1440
  check (deliver_minutes between 10 and 20160);
update public.categories set deliver_minutes = case kind
  when 'uc' then 60 when 'pass' then 60 when 'popularity' then 120 when 'metro_gear' then 1440
  when 'account' then 1440 when 'name' then 1440 when 'clan' then 1440 else 1440 end;

alter table public.orders add column if not exists deliver_deadline timestamptz;
alter table public.orders add column if not exists accept_reminded_at timestamptz;
alter table public.orders add column if not exists inspect_reminded_at timestamptz;
alter table public.orders add column if not exists late_notified_at timestamptz;

create or replace function private.deliver_deadline_for(o public.orders)
returns timestamptz language sql stable security definer set search_path to '' as $$
  select greatest(now(), coalesce(o.scheduled_for, now())) + make_interval(mins => greatest(
    c.deliver_minutes,
    coalesce(l.delivery_eta_minutes, 0) + 60,
    case when o.delivery_method = 'gift_friendship' then coalesce(l.friendship_days, 0) * 1440 + 1440 else 0 end))
  from public.categories c left join public.listings l on l.id = o.listing_id
  where c.id = o.category_id;
$$;

create or replace function public.seller_accept_order(p_order_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  o public.orders := private.lock_order(p_order_id);
begin
  if private.store_owner(o.store_id) <> uid or o.status <> 'paid' or o.accept_deadline < now() then
    raise exception 'order cannot be accepted' using errcode = 'check_violation', hint = 'order_state';
  end if;
  update public.orders set status = 'accepted', accepted_at = now(),
    deliver_deadline = coalesce(private.deliver_deadline_for(o), now() + interval '1 day')
  where id = o.id;
  insert into public.notifications (user_id, kind, payload)
  values (o.buyer_id, 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'accepted'));
end $$;

-- Buyer may cancel before acceptance, or after acceptance once the delivery deadline has passed.
create or replace function public.buyer_cancel_order(p_order_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  o public.orders := private.lock_order(p_order_id);
begin
  if o.buyer_id <> uid or not (o.status = 'paid' or (o.status = 'accepted' and o.deliver_deadline < now())) then
    raise exception 'order cannot be cancelled' using errcode = 'check_violation', hint = 'order_state';
  end if;
  perform private.refund_open_order(o, 'cancelled');
  if o.status = 'accepted' then
    insert into public.notifications (user_id, kind, payload)
    values (private.store_owner(o.store_id), 'order_update',
            jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'cancelled_late'));
  end if;
end $$;

create or replace function private.check_evidence(p_paths text[], p_uid uuid)
returns text[] language plpgsql stable security definer set search_path to '' as $$
declare p text;
begin
  if coalesce(cardinality(p_paths), 0) > 6 then
    raise exception 'too many files' using errcode = 'check_violation', hint = 'too_many_files';
  end if;
  foreach p in array coalesce(p_paths, '{}') loop
    if p !~ ('^' || p_uid::text || '/dispute/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$')
       or not exists (select 1 from storage.objects s where s.bucket_id = 'evidence' and s.name = p) then
      raise exception 'invalid evidence file' using errcode = 'check_violation', hint = 'invalid_evidence';
    end if;
  end loop;
  return coalesce(p_paths, '{}');
end $$;
revoke all on function private.check_evidence(text[], uuid) from public, anon, authenticated;

do $$
declare def text;
begin
  def := pg_get_functiondef('public.open_dispute'::regproc);
  if position('dispute_evidence_paths = coalesce(p_evidence_paths, ''{}'')' in def) = 0 then raise exception 'open_dispute changed'; end if;
  execute replace(def, 'dispute_evidence_paths = coalesce(p_evidence_paths, ''{}'')',
                       'dispute_evidence_paths = private.check_evidence(p_evidence_paths, uid)');
  def := pg_get_functiondef('public.seller_respond_dispute'::regproc);
  if position('dispute_evidence_paths || coalesce(p_evidence_paths, ''{}'')' in def) = 0 then raise exception 'seller_respond_dispute changed'; end if;
  execute replace(def, 'dispute_evidence_paths || coalesce(p_evidence_paths, ''{}'')',
                       'dispute_evidence_paths || private.check_evidence(p_evidence_paths, uid)');
end $$;

create or replace function public.process_order_timers()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  o public.orders;
  expired integer := 0;
  confirmed integer := 0;
  released integer := 0;
  reminded integer := 0;
  failed integer := 0;
begin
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
      insert into public.notifications (user_id, kind, payload)
      values (o.buyer_id, 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'auto_confirmed'));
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
      if o.seller_hold > 0 then
        insert into public.notifications (user_id, kind, payload)
        values (private.store_owner(o.store_id), 'order_update',
                jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'released', 'amount', o.seller_hold));
      end if;
      released := released + 1;
    exception when others then
      failed := failed + 1;
      perform private.audit('timer.error', 'order', o.id::text, jsonb_build_object('step', 'release', 'error', sqlerrm));
    end;
  end loop;

  -- Reminders (each sent once per order).
  for o in select * from public.orders where status = 'paid' and accept_reminded_at is null
           and accept_deadline between now() and now() + interval '10 minutes' for update skip locked loop
    update public.orders set accept_reminded_at = now() where id = o.id;
    insert into public.notifications (user_id, kind, payload)
    values (private.store_owner(o.store_id), 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'accept_soon'));
    reminded := reminded + 1;
  end loop;

  for o in select * from public.orders where status = 'delivered' and inspect_reminded_at is null
           and auto_complete_at between now() and now() + interval '1 hour' for update skip locked loop
    update public.orders set inspect_reminded_at = now() where id = o.id;
    insert into public.notifications (user_id, kind, payload)
    values (o.buyer_id, 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'inspect_soon'));
    reminded := reminded + 1;
  end loop;

  for o in select * from public.orders where status = 'accepted' and late_notified_at is null
           and deliver_deadline < now() for update skip locked loop
    update public.orders set late_notified_at = now() where id = o.id;
    insert into public.notifications (user_id, kind, payload)
    values (o.buyer_id, 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'late')),
           (private.store_owner(o.store_id), 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'late_seller'));
    reminded := reminded + 1;
  end loop;

  return jsonb_build_object('expired', expired, 'auto_confirmed', confirmed, 'released', released, 'reminded', reminded, 'failed', failed);
end $$;

-- Package listings: hide from the market when stock runs out, show again when it is refilled
-- (by the seller, or by a refund that puts units back).
create or replace function private.listing_stock_status()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.listing_type = 'package' and new.stock is not null then
    if new.stock <= 0 and new.status = 'active' then
      new.status := 'sold';
    elsif new.stock > 0 and old.status = 'sold' and new.status = 'sold' and coalesce(old.stock, 0) <= 0 then
      new.status := 'active';
    end if;
  end if;
  return new;
end $$;
create or replace trigger listings_stock_status before update of stock, status on public.listings
  for each row execute function private.listing_stock_status();
