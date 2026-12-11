-- Scammer bans: one admin action bans a scammer everywhere we can reach, and only an admin can
-- lift it again.
--
-- admin_ban_scammer(user, reason) opens a ban incident and:
--   * bans the account and every other account that ever used one of its devices
--     (a phone and an iPad of the same person end up together);
--   * bans every device those accounts used, so new accounts on them are banned on first open
--     (device_gate), and the device gate also flags the device with Apple DeviceCheck once the
--     DeviceCheck key is configured, which survives reinstalling and even erasing the device;
--   * flags the home or mobile networks the scammer used in the last 30 days. Mobile carriers
--     put many people behind one address, so a network is never banned outright: new accounts
--     seen on it are marked and cannot trade in Metro Royale or sell until the admin clears them;
--   * blacklists the PUBG player IDs from the scammer's orders and listings, so no order or
--     listing can use them again;
--   * blacklists the national ID of any verified store they own, and suspends those stores.
-- admin_lift_ban_incident(incident) undoes all of it.
--
-- Rollback: drop the triggers orders_ban_guard, listings_ban_guard, listing_player_ids_ban_guard,
--   store_verifications_ban_guard; drop the functions added here; drop tables private.bans,
--   private.ban_incidents, private.user_flags.

create table if not exists private.ban_incidents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  reason text not null,
  order_number text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  lifted_by uuid,
  lifted_at timestamptz,
  summary jsonb not null default '{}'
);

create table if not exists private.bans (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references private.ban_incidents (id) on delete cascade,
  kind text not null check (kind in ('user', 'device', 'network', 'player_id', 'national_id')),
  value text not null,
  created_at timestamptz not null default now(),
  lifted_at timestamptz
);
create index if not exists bans_active_lookup on private.bans (kind, value) where lifted_at is null;
create index if not exists bans_incident on private.bans (incident_id);

-- Accounts first seen on a flagged network: they may browse and buy outside Metro Royale, but not
-- trade in Metro Royale or sell until an admin clears them.
create table if not exists private.user_flags (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  reason text not null,
  incident_id uuid references private.ban_incidents (id) on delete set null,
  created_at timestamptz not null default now(),
  cleared_at timestamptz,
  cleared_by uuid
);

create index if not exists user_devices_hash on private.user_devices (device_hash);
create index if not exists user_devices_ip on private.user_devices (ip_hash);

create or replace function private.is_banned_value(p_kind text, p_value text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_value is not null and exists (
    select 1 from private.bans where kind = p_kind and value = p_value and lifted_at is null);
$$;

create or replace function private.national_id_hash(p_national_id text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest('inzal-nid:' || regexp_replace(coalesce(p_national_id, ''), '[^0-9]', '', 'g'), 'sha256'), 'hex');
$$;

create or replace function private.is_flagged_user(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.user_flags where user_id = p_user and cleared_at is null);
$$;

-- ---------------------------------------------------------------------------
-- Admin actions
-- ---------------------------------------------------------------------------
create or replace function public.admin_ban_scammer(p_user uuid, p_reason text, p_order_number text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid := private.require_admin();
  inc uuid;
  accounts uuid[];
  n_devices integer;
  n_networks integer;
  n_players integer;
  n_ids integer;
  stores_before jsonb;
  v_summary jsonb;
begin
  if char_length(coalesce(trim(p_reason), '')) < 5 then
    raise exception 'reason required' using errcode = 'check_violation', hint = 'reason_required';
  end if;
  if exists (select 1 from public.profiles where id = p_user and role = 'admin') or p_user = admin_id then
    raise exception 'cannot ban an admin' using errcode = 'check_violation', hint = 'invalid_decision';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'user not found' using errcode = 'check_violation', hint = 'invalid_input';
  end if;

  insert into private.ban_incidents (user_id, reason, order_number, created_by)
  values (p_user, trim(p_reason), nullif(trim(coalesce(p_order_number, '')), ''), admin_id)
  returning id into inc;

  -- The scammer plus every non-admin account that shared a device with them.
  select array_agg(distinct u) into accounts from (
    select p_user as u
    union
    select d2.user_id from private.user_devices d1
    join private.user_devices d2 on d2.device_hash = d1.device_hash
    where d1.user_id = p_user
  ) x
  where not exists (select 1 from public.profiles p where p.id = x.u and p.role = 'admin');

  insert into private.bans (incident_id, kind, value)
  select inc, 'user', a::text from unnest(accounts) a;
  update public.profiles set is_banned = true where id = any (accounts) and not is_banned;

  insert into private.bans (incident_id, kind, value)
  select distinct inc, 'device', d.device_hash from private.user_devices d where d.user_id = any (accounts);
  get diagnostics n_devices = row_count;

  insert into private.bans (incident_id, kind, value)
  select distinct inc, 'network', d.ip_hash from private.user_devices d
  where d.user_id = any (accounts) and d.ip_hash is not null and d.last_seen > now() - interval '30 days';
  get diagnostics n_networks = row_count;

  insert into private.bans (incident_id, kind, value)
  select distinct inc, 'player_id', pid from (
    select o.player_uid as pid from public.orders o where o.buyer_id = any (accounts) and o.player_uid is not null
    union
    select lp.player_id from private.listing_player_ids lp
    join public.listings l on l.id = lp.listing_id
    join public.stores s on s.id = l.store_id
    where s.owner_id = any (accounts)
  ) p where pid ~ '^[0-9]{5,15}$';
  get diagnostics n_players = row_count;

  insert into private.bans (incident_id, kind, value)
  select distinct inc, 'national_id',
         private.national_id_hash(extensions.pgp_sym_decrypt(v.national_id_encrypted, private.verification_key()))
  from private.store_verifications v
  join public.stores s on s.id = v.store_id
  where s.owner_id = any (accounts) and v.national_id_encrypted is not null and private.verification_key() is not null;
  get diagnostics n_ids = row_count;

  select coalesce(jsonb_object_agg(id::text, status), '{}') into stores_before
  from public.stores where owner_id = any (accounts) and status <> 'suspended';
  update public.stores set status = 'suspended' where owner_id = any (accounts) and status = 'active';

  v_summary := jsonb_build_object('accounts', cardinality(accounts), 'devices', n_devices, 'networks', n_networks,
                                'player_ids', n_players, 'national_ids', n_ids, 'stores_before', stores_before);
  update private.ban_incidents set summary = v_summary where id = inc;
  perform private.audit('scammer.ban', 'profile', p_user::text,
                        jsonb_build_object('incident', inc, 'reason', trim(p_reason), 'order', p_order_number) || (v_summary - 'stores_before'));
  return v_summary - 'stores_before' || jsonb_build_object('incident', inc);
end;
$$;

create or replace function public.admin_lift_ban_incident(p_incident uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid := private.require_admin();
  i private.ban_incidents;
begin
  select * into i from private.ban_incidents where id = p_incident for update;
  if i.id is null or i.lifted_at is not null then
    raise exception 'ban not active' using errcode = 'check_violation', hint = 'invalid_decision';
  end if;
  update private.bans set lifted_at = now() where incident_id = i.id and lifted_at is null;
  -- Unban accounts unless another active incident still bans them.
  update public.profiles p set is_banned = false
  where p.id in (select b.value::uuid from private.bans b where b.incident_id = i.id and b.kind = 'user')
    and not exists (select 1 from private.bans b2 where b2.kind = 'user' and b2.value = p.id::text and b2.lifted_at is null);
  -- Restore stores this incident suspended.
  update public.stores s set status = (i.summary -> 'stores_before' ->> s.id::text)::public.store_status
  where i.summary -> 'stores_before' ? s.id::text and s.status = 'suspended';
  update private.user_flags set cleared_at = now(), cleared_by = admin_id
  where incident_id = i.id and cleared_at is null;
  update private.ban_incidents set lifted_at = now(), lifted_by = admin_id where id = i.id;
  perform private.audit('scammer.unban', 'ban_incident', i.id::text, jsonb_build_object('user', i.user_id));
end;
$$;

create or replace function public.admin_clear_user_flag(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid := private.require_admin();
begin
  update private.user_flags set cleared_at = now(), cleared_by = admin_id where user_id = p_user and cleared_at is null;
  perform private.audit('user.flag_clear', 'profile', p_user::text, '{}');
end;
$$;

create or replace function public.admin_list_ban_incidents()
returns table (id uuid, user_id uuid, user_name text, user_email text, reason text, order_number text,
               created_at timestamptz, lifted_at timestamptz, summary jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select i.id, i.user_id, p.display_name, u.email::text, i.reason, i.order_number, i.created_at, i.lifted_at,
         i.summary - 'stores_before'
  from private.ban_incidents i
  join public.profiles p on p.id = i.user_id
  left join auth.users u on u.id = i.user_id
  order by i.lifted_at is not null, i.created_at desc
  limit 200;
end;
$$;

create or replace function public.admin_list_flagged_users()
returns table (user_id uuid, user_name text, user_email text, reason text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select f.user_id, p.display_name, u.email::text, f.reason, f.created_at
  from private.user_flags f
  join public.profiles p on p.id = f.user_id
  left join auth.users u on u.id = f.user_id
  where f.cleared_at is null
  order by f.created_at desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Device gate: called by the app on every launch, signed in or not.
-- Returns {banned: true} for a banned device. For a signed-in user it also records the device
-- and network, bans a new account opened on a banned device, and flags one opened on a
-- flagged network.
-- ---------------------------------------------------------------------------
create or replace function public.device_gate(p_device_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  dev text := lower(coalesce(p_device_hash, ''));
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

  insert into private.user_devices (user_id, device_hash, ip_hash)
  values (uid, dev, ip_digest)
  on conflict (user_id, device_hash)
  do update set last_seen = now(), ip_hash = coalesce(excluded.ip_hash, private.user_devices.ip_hash);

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
                            'flagged', private.is_flagged_user(uid));
end;
$$;

-- Marks a device as banned from the Apple DeviceCheck flag (called by the device-check edge
-- function with the service role when Apple reports the device as banned).
create or replace function public.device_mark_banned_by_apple(p_device_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  inc uuid;
begin
  if exists (select 1 from private.bans where kind = 'device' and value = lower(p_device_hash) and lifted_at is null) then
    return;
  end if;
  -- Attach to the most recent active incident so lifting that incident lifts this too.
  select id into inc from private.ban_incidents where lifted_at is null order by created_at desc limit 1;
  if inc is not null then
    insert into private.bans (incident_id, kind, value) values (inc, 'device', lower(p_device_hash));
  end if;
end;
$$;

create or replace function public.device_is_banned(p_device_hash text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_banned_value('device', lower(p_device_hash));
$$;

-- ---------------------------------------------------------------------------
-- Guards: blacklisted player IDs and national IDs, and flagged accounts in Metro Royale
-- ---------------------------------------------------------------------------
create or replace function private.orders_ban_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_banned_value('player_id', new.player_uid) then
    raise exception 'player id banned' using errcode = 'check_violation', hint = 'player_id_banned';
  end if;
  if private.is_flagged_user(new.buyer_id)
     and (select kind from public.categories where id = new.category_id) = 'metro_gear' then
    raise exception 'account under review' using errcode = 'check_violation', hint = 'network_flagged';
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
begin
  if private.is_flagged_user((select owner_id from public.stores where id = new.store_id)) then
    raise exception 'account under review' using errcode = 'check_violation', hint = 'network_flagged';
  end if;
  return new;
end;
$$;

create or replace function private.listing_player_ids_ban_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_banned_value('player_id', new.player_id) then
    raise exception 'player id banned' using errcode = 'check_violation', hint = 'player_id_banned';
  end if;
  return new;
end;
$$;

create or replace function private.store_verifications_ban_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  key text := private.verification_key();
begin
  if key is not null and new.national_id_encrypted is not null
     and private.is_banned_value('national_id', private.national_id_hash(extensions.pgp_sym_decrypt(new.national_id_encrypted, key))) then
    raise exception 'identity banned' using errcode = 'check_violation', hint = 'identity_banned';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_ban_guard on public.orders;
create trigger orders_ban_guard before insert on public.orders
  for each row execute function private.orders_ban_guard();
drop trigger if exists listings_ban_guard on public.listings;
create trigger listings_ban_guard before insert on public.listings
  for each row execute function private.listings_ban_guard();
drop trigger if exists listing_player_ids_ban_guard on private.listing_player_ids;
create trigger listing_player_ids_ban_guard before insert or update of player_id on private.listing_player_ids
  for each row execute function private.listing_player_ids_ban_guard();
drop trigger if exists store_verifications_ban_guard on private.store_verifications;
create trigger store_verifications_ban_guard before insert or update of national_id_encrypted on private.store_verifications
  for each row execute function private.store_verifications_ban_guard();

revoke all on function private.is_banned_value(text, text) from public, anon, authenticated;
revoke all on function private.is_flagged_user(uuid) from public, anon, authenticated;
revoke all on function public.admin_ban_scammer(uuid, text, text) from public, anon;
revoke all on function public.admin_lift_ban_incident(uuid) from public, anon;
revoke all on function public.admin_clear_user_flag(uuid) from public, anon;
revoke all on function public.admin_list_ban_incidents() from public, anon;
revoke all on function public.admin_list_flagged_users() from public, anon;
revoke all on function public.device_mark_banned_by_apple(text) from public, anon, authenticated;
revoke all on function public.device_is_banned(text) from public, anon, authenticated;
grant execute on function public.admin_ban_scammer(uuid, text, text) to authenticated;
grant execute on function public.admin_lift_ban_incident(uuid) to authenticated;
grant execute on function public.admin_clear_user_flag(uuid) to authenticated;
grant execute on function public.admin_list_ban_incidents() to authenticated;
grant execute on function public.admin_list_flagged_users() to authenticated;
grant execute on function public.device_gate(text) to anon, authenticated;
grant execute on function public.device_mark_banned_by_apple(text) to service_role;
grant execute on function public.device_is_banned(text) to service_role;
