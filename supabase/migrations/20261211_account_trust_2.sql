-- Account trust, round 2:
-- 1) «نزاع سابق» counts only disputes decided for the buyer, fully or in part (refunded_amount > 0).
--    Rejected disputes or ones decided for the seller do not count. Admins still see every dispute.
-- 2) The same Player ID on an active listing of another store does not block the listing:
--    admins get a notification, and both listings show in the admin panel (live list).

create or replace function public.listing_history(p_listing_id uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  with me as (select player_id from private.listing_player_ids where listing_id = p_listing_id),
  orders as (
    select o.status, o.disputed_at, o.refunded_amount from public.orders o
    join private.listing_player_ids p on p.listing_id = o.listing_id
    where p.player_id = (select player_id from me))
  select jsonb_build_object(
    'known', exists (select 1 from me),
    'sold_count', (select count(*) from orders where status = 'completed'),
    'had_dispute', exists (select 1 from orders where disputed_at is not null and coalesce(refunded_amount, 0) > 0));
$$;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'new_message', 'saved_search_match', 'request_offer', 'deal_proposed', 'deal_completed', 'new_review', 'report_update',
  'application_update', 'store_status', 'order_new', 'order_update', 'dispute_update', 'topup_update', 'withdrawal_update',
  'large_order', 'topup_review', 'ticket_new', 'ticket_reply', 'listing_moderated', 'ownership_review', 'ownership_update',
  'player_id_conflict']));

create or replace function public.set_listing_player_id(p_listing_id uuid, p_player_id text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  l public.listings := private.my_account_listing(p_listing_id);
  pid text := regexp_replace(coalesce(p_player_id, ''), '\s', '', 'g');
  prev text;
  other public.listings;
begin
  if pid !~ '^[0-9]{5,15}$' then
    raise exception 'invalid player id' using errcode = 'check_violation', hint = 'invalid_player_id';
  end if;
  select player_id into prev from private.listing_player_ids where listing_id = l.id;
  insert into private.listing_player_ids (listing_id, player_id) values (l.id, pid)
  on conflict (listing_id) do update set player_id = excluded.player_id, updated_at = now();

  -- Same game account offered by another store right now: tell the admins (once per new value).
  if prev is distinct from pid then
    select o.* into other from private.listing_player_ids p join public.listings o on o.id = p.listing_id
    where p.player_id = pid and o.id <> l.id and o.store_id <> l.store_id and o.status = 'active'
    order by o.created_at limit 1;
    if other.id is not null then
      insert into public.notifications (user_id, kind, payload)
      select a.id, 'player_id_conflict', jsonb_build_object('listing_id', l.id, 'other_listing_id', other.id)
      from public.profiles a where a.role = 'admin';
    end if;
  end if;
end $$;

-- Active listings of different stores that share a Player ID, grouped by that ID.
create or replace function public.admin_player_id_conflicts()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('player_id', g.player_id, 'listings', g.listings) order by g.player_id)
    from (
      select p.player_id,
        jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'store', s.name, 'created_at', l.created_at) order by l.created_at) listings
      from private.listing_player_ids p
      join public.listings l on l.id = p.listing_id and l.status = 'active'
      join public.stores s on s.id = l.store_id
      group by p.player_id
      having count(distinct l.store_id) > 1
    ) g), '[]'::jsonb);
end $$;
revoke all on function public.admin_player_id_conflicts() from public, anon;
grant execute on function public.admin_player_id_conflicts() to authenticated;
