-- Selling anything and trading in Metro Royale need the phone app, not the website.
-- A banned scammer can wipe a browser in seconds, but an iPhone is remembered by Apple DeviceCheck
-- and an Android phone by its Android ID. So:
--   * device_gate records the platform the device reported (ios / android / web);
--   * the device-check edge function marks an iPhone as Apple-verified once Apple accepts its token;
--   * a trusted device is an Apple-verified iPhone or an Android phone seen in the last 30 days;
--   * new listings need the store owner to have a trusted device, and Metro Royale orders need the
--     buyer to have one (hint app_required). Admins, the service role and cron are not affected.
-- Android is the weaker half: its platform is self-reported until Play Integrity is added.
-- Rollback: drop function private.has_trusted_device and public.device_mark_apple_verified;
--   recreate device_gate(text) and the two guards from 20261211090339_scammer_bans.sql; drop the two columns.

alter table private.user_devices
  add column if not exists platform text check (platform in ('ios', 'android', 'web')),
  add column if not exists apple_verified_at timestamptz;

drop function if exists public.device_gate(text);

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
  forwarded text := split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1);
  ip_digest text;
  dev_incident uuid;
  net_incident uuid;
begin
  if dev !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid device hash' using errcode = 'invalid_parameter_value', hint = 'invalid_input';
  end if;
  if forwarded <> '' then
    ip_digest := encode(extensions.digest(trim(forwarded), 'sha256'), 'hex');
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

  if ip_digest is not null then
    select incident_id into net_incident from private.bans where kind = 'network' and value = ip_digest and lifted_at is null limit 1;
    if net_incident is not null and not exists (select 1 from private.user_flags where user_id = uid) then
      insert into private.user_flags (user_id, reason, incident_id) values (uid, 'network_linked', net_incident);
    end if;
  end if;

  return jsonb_build_object('banned', coalesce((select is_banned from public.profiles where id = uid), false),
                            'flagged', private.is_flagged_user(uid),
                            'trusted', private.has_trusted_device(uid));
end;
$$;

-- Called by the device-check edge function (service role) after Apple accepted the device token.
create or replace function public.device_mark_apple_verified(p_device_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.user_devices
  set apple_verified_at = now(), platform = 'ios'
  where device_hash = lower(p_device_hash);
$$;

create or replace function private.has_trusted_device(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.user_devices
    where user_id = p_user
      and last_seen > now() - interval '30 days'
      and (apple_verified_at is not null or platform = 'android')
  );
$$;

-- True when the change comes from a signed-in non-admin user (not the service role, cron or an admin).
create or replace function private.is_member_request()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and not private.is_admin();
$$;

create or replace function private.orders_ban_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_metro boolean := (select kind from public.categories where id = new.category_id) = 'metro_gear';
begin
  if private.is_banned_value('player_id', new.player_uid) then
    raise exception 'player id banned' using errcode = 'check_violation', hint = 'player_id_banned';
  end if;
  if is_metro and private.is_flagged_user(new.buyer_id) then
    raise exception 'account under review' using errcode = 'check_violation', hint = 'network_flagged';
  end if;
  if is_metro and private.is_member_request() and not private.has_trusted_device(new.buyer_id) then
    raise exception 'phone app required' using errcode = 'check_violation', hint = 'app_required';
  end if;
  return new;
end;
$$;

create or replace function private.listings_ban_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := (select owner_id from public.stores where id = new.store_id);
begin
  if private.is_flagged_user(owner) then
    raise exception 'account under review' using errcode = 'check_violation', hint = 'network_flagged';
  end if;
  if private.is_member_request() and not private.has_trusted_device(owner) then
    raise exception 'phone app required' using errcode = 'check_violation', hint = 'app_required';
  end if;
  return new;
end;
$$;

revoke all on function public.device_gate(text, text) from public;
grant execute on function public.device_gate(text, text) to anon, authenticated;
revoke all on function public.device_mark_apple_verified(text) from public, anon, authenticated;
grant execute on function public.device_mark_apple_verified(text) to service_role;
revoke all on function private.has_trusted_device(uuid) from public;
revoke all on function private.is_member_request() from public;
