-- Review fixes, batch 1 (from the four-AI review on 2026-12-11), part 1: guards.
--   1. Evidence can't be deleted: users may delete only their own listing photos and avatar.
--   2. Editing a listing (not just creating one) needs a trusted device and an unflagged account,
--      when the store owner makes the change.
--   3. A seller accepting or delivering an order needs a trusted device (selling is app-only).
--   4. Metro Royale gear listings must name a catalog item, so rare items can't be listed without one.
--   5. Unbanning someone with an active scam incident only works by lifting the incident.
--   6. Network flags: only accounts created after the ban, only for 14 days after it, never for
--      ID-verified sellers or accounts with completed orders; a flag clears when its incident is
--      lifted or after 30 days; a cleared account is flagged again only by a newer incident.
--   7. A dispute the admin already ruled on can't be opened again.
-- Rollback: restore the functions from 20261211090339_scammer_bans.sql, 20261211094133_app_only_trading.sql,
--   20261211100316_metro_catalog.sql and 20261210184620_prelaunch_hardening.sql (storage policy).

-- 1 -------------------------------------------------------------------------------------------
drop policy if exists "own folder delete" on storage.objects;
create policy "own folder delete" on storage.objects for delete to authenticated
using (
  bucket_id = any (array['listing-media', 'avatars'])
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- 2 -------------------------------------------------------------------------------------------
create or replace function private.listings_ban_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := (select owner_id from public.stores where id = new.store_id);
begin
  -- On edits, only the seller's own changes are checked (a buyer's purchase also updates the row).
  if tg_op = 'UPDATE' and (select auth.uid()) is distinct from owner then
    return new;
  end if;
  if private.is_flagged_user(owner) then
    raise exception 'account under review' using errcode = 'check_violation', hint = 'network_flagged';
  end if;
  if private.is_member_request() and not private.has_trusted_device(owner) then
    raise exception 'phone app required' using errcode = 'check_violation', hint = 'app_required';
  end if;
  return new;
end;
$$;
drop trigger if exists listings_ban_guard on public.listings;
create trigger listings_ban_guard before insert or update on public.listings
  for each row execute function private.listings_ban_guard();

-- 3 -------------------------------------------------------------------------------------------
create or replace function private.orders_seller_app_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('accepted', 'delivered') and new.status is distinct from old.status
     and private.is_member_request()
     and (select auth.uid()) = private.store_owner(new.store_id)
     and not private.has_trusted_device((select auth.uid())) then
    raise exception 'phone app required' using errcode = 'check_violation', hint = 'app_required';
  end if;
  return new;
end;
$$;
revoke all on function private.orders_seller_app_guard() from public, anon, authenticated;
drop trigger if exists orders_seller_app_guard on public.orders;
create trigger orders_seller_app_guard before update of status on public.orders
  for each row execute function private.orders_seller_app_guard();

-- 4 -------------------------------------------------------------------------------------------
create or replace function private.listings_metro_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item public.metro_items;
  is_metro boolean := (select kind from public.categories where id = new.category_id) = 'metro_gear';
begin
  if new.metro_item_key is null then
    if is_metro and coalesce(new.subcategory, 'gear') <> 'carry' then
      raise exception 'metro item required' using errcode = 'check_violation', hint = 'metro_item_required';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.metro_item_key is not distinct from old.metro_item_key
     and new.store_id = old.store_id and new.category_id = old.category_id
     and new.subcategory is not distinct from old.subcategory then
    return new;
  end if;
  select * into item from public.metro_items where key = new.metro_item_key;
  if not found or not item.is_active or not is_metro then
    raise exception 'invalid metro item' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  if item.is_rare and private.is_member_request()
     and not coalesce((select id_verified from public.stores where id = new.store_id), false) then
    raise exception 'rare metro item needs a verified store' using errcode = 'check_violation', hint = 'rare_requires_verification';
  end if;
  return new;
end;
$$;
drop trigger if exists listings_metro_guard on public.listings;
create trigger listings_metro_guard
  before insert or update of metro_item_key, store_id, category_id, subcategory on public.listings
  for each row execute function private.listings_metro_guard();

-- 5 -------------------------------------------------------------------------------------------
create or replace function public.admin_set_user_banned(p_user uuid, p_banned boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare admin_id uuid := private.require_admin();
begin
  if p_user = admin_id or exists (select 1 from public.profiles where id = p_user and role = 'admin') then
    raise exception 'cannot ban an admin' using errcode = 'check_violation', hint = 'invalid_decision';
  end if;
  if not p_banned and exists (select 1 from private.bans where kind = 'user' and value = p_user::text and lifted_at is null) then
    raise exception 'lift the scam incident instead' using errcode = 'check_violation', hint = 'ban_incident_active';
  end if;
  update public.profiles set is_banned = p_banned where id = p_user;
  if not found then raise exception 'user not found' using errcode = 'check_violation', hint = 'invalid_input'; end if;
  perform private.audit(case when p_banned then 'user.ban' else 'user.unban' end, 'profile', p_user::text, jsonb_build_object('by', admin_id));
end;
$$;

-- 6 -------------------------------------------------------------------------------------------
create or replace function private.is_flagged_user(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.user_flags f
    left join private.ban_incidents i on i.id = f.incident_id
    where f.user_id = p_user and f.cleared_at is null
      and f.created_at > now() - interval '30 days'
      and (f.incident_id is null or i.lifted_at is null)
  );
$$;

create or replace function public.device_gate(p_device_hash text, p_platform text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  dev text := lower(coalesce(p_device_hash, ''));
  plat text := case when p_platform in ('ios', 'android', 'web') then p_platform end;
  hdrs json := current_setting('request.headers', true)::json;
  client_ip text := coalesce(nullif(trim(hdrs ->> 'cf-connecting-ip'), ''),
                             nullif(trim(split_part(coalesce(hdrs ->> 'x-forwarded-for', ''), ',', 1)), ''));
  ip_digest text;
  dev_incident uuid;
  net_incident uuid;
  net_at timestamptz;
begin
  if dev !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid device hash' using errcode = 'invalid_parameter_value', hint = 'invalid_input';
  end if;
  if client_ip is not null then
    ip_digest := encode(extensions.digest(client_ip, 'sha256'), 'hex');
  end if;
  select incident_id into dev_incident from private.bans where kind = 'device' and value = dev and lifted_at is null limit 1;

  if uid is null then
    return jsonb_build_object('banned', dev_incident is not null);
  end if;
  if exists (select 1 from public.profiles where id = uid and role = 'admin') then
    return jsonb_build_object('banned', false);
  end if;

  insert into private.user_devices (user_id, device_hash, ip_hash, platform)
  values (uid, dev, ip_digest, plat)
  on conflict (user_id, device_hash)
  do update set last_seen = now(),
                ip_hash = coalesce(excluded.ip_hash, private.user_devices.ip_hash),
                platform = coalesce(excluded.platform, private.user_devices.platform);

  if dev_incident is not null then
    insert into private.bans (incident_id, kind, value)
    select dev_incident, 'user', uid::text
    where not exists (select 1 from private.bans where kind = 'user' and value = uid::text and lifted_at is null);
    update public.profiles set is_banned = true where id = uid and not is_banned;
    return jsonb_build_object('banned', true);
  end if;

  -- A scammer's network marks only accounts opened after the ban, for 14 days, and never sellers
  -- verified by ID or accounts with completed orders (mobile carriers share one address widely).
  if ip_digest is not null then
    select b.incident_id, b.created_at into net_incident, net_at
    from private.bans b
    where b.kind = 'network' and b.value = ip_digest and b.lifted_at is null
      and b.created_at > now() - interval '14 days'
    order by b.created_at desc limit 1;
    if net_incident is not null
       and (select created_at from public.profiles where id = uid) > net_at
       and not exists (select 1 from public.stores s where s.owner_id = uid and s.id_verified)
       and not exists (select 1 from public.orders o where o.buyer_id = uid and o.status = 'completed')
       and not exists (select 1 from public.orders o join public.stores s on s.id = o.store_id
                       where s.owner_id = uid and o.status = 'completed') then
      insert into private.user_flags (user_id, reason, incident_id)
      values (uid, 'network_linked', net_incident)
      on conflict (user_id) do update
        set reason = excluded.reason, incident_id = excluded.incident_id, created_at = now(),
            cleared_at = null, cleared_by = null
        where private.user_flags.cleared_at is not null and private.user_flags.cleared_at < net_at;
    end if;
  end if;

  return jsonb_build_object('banned', coalesce((select is_banned from public.profiles where id = uid), false),
                            'flagged', private.is_flagged_user(uid),
                            'trusted', private.has_trusted_device(uid));
end;
$$;
revoke all on function public.device_gate(text, text) from public;
grant execute on function public.device_gate(text, text) to anon, authenticated;
