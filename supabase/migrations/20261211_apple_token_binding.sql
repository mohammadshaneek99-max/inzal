-- Ties Apple DeviceCheck proof to one account and one device, and pushes bans back to Apple.
-- Before: anyone could send a token from one real iPhone with any device hash and make that hash
-- look verified. Now:
--   * device-check only marks the caller's own (account, device) row, and keeps the token;
--   * when a device is banned, the tokens seen for it are queued and the edge function sets the
--     ban bit at Apple on that physical iPhone at once, so it can never vouch for another account;
--   * when an admin lifts an incident, the bit is cleared at Apple the same way;
--   * an iPhone that Apple reports as banned bans the signed-in account too.
-- Rollback: drop the triggers bans_apple_sync and the queue table; restore
--   device_mark_apple_verified(text) and device_mark_banned_by_apple(text) from earlier files.

alter table private.user_devices add column if not exists apple_token text;

create table if not exists private.apple_bit_queue (
  id bigint generated always as identity primary key,
  token text not null,
  banned boolean not null,
  created_at timestamptz not null default now()
);

drop function if exists public.device_mark_apple_verified(text);
create or replace function public.device_mark_apple_verified(p_user uuid, p_device_hash text, p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.user_devices (user_id, device_hash, platform, apple_verified_at, apple_token)
  values (p_user, lower(p_device_hash), 'ios', now(), p_token)
  on conflict (user_id, device_hash)
  do update set apple_verified_at = now(), platform = 'ios', apple_token = excluded.apple_token, last_seen = now();
$$;

drop function if exists public.device_mark_banned_by_apple(text);
create or replace function public.device_mark_banned_by_apple(p_device_hash text, p_user uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  dev text := lower(p_device_hash);
  inc uuid;
begin
  select id into inc from private.ban_incidents where lifted_at is null order by created_at desc limit 1;
  if inc is null then
    return;
  end if;
  if not exists (select 1 from private.bans where kind = 'device' and value = dev and lifted_at is null) then
    insert into private.bans (incident_id, kind, value) values (inc, 'device', dev);
  end if;
  if p_user is not null and not exists (select 1 from public.profiles where id = p_user and role = 'admin') then
    if not exists (select 1 from private.bans where kind = 'user' and value = p_user::text and lifted_at is null) then
      insert into private.bans (incident_id, kind, value) values (inc, 'user', p_user::text);
    end if;
    update public.profiles set is_banned = true where id = p_user and not is_banned;
  end if;
end;
$$;

-- Asks the device-check function to work through the queue now (signed with the internal token).
create or replace function private.kick_apple_sync()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://dliyimzbwjzokspgaxcv.supabase.co/functions/v1/device-check',
    body := '{"action":"sync"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cleaner-token', (select decrypted_secret from vault.decrypted_secrets where name = 'metadata_cleaner_token')),
    timeout_milliseconds := 30000);
end;
$$;

-- A device ban (or its lifting) queues every Apple token seen for that device.
create or replace function private.bans_apple_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_banned boolean := new.lifted_at is null;
begin
  if new.kind <> 'device' or (tg_op = 'UPDATE' and old.lifted_at is not distinct from new.lifted_at) then
    return new;
  end if;
  -- Clear the bit only when no other active ban still covers this device.
  if not is_banned and exists (select 1 from private.bans where kind = 'device' and value = new.value and lifted_at is null) then
    return new;
  end if;
  insert into private.apple_bit_queue (token, banned)
  select distinct d.apple_token, is_banned from private.user_devices d
  where d.device_hash = new.value and d.apple_token is not null;
  if found then
    perform private.kick_apple_sync();
  end if;
  return new;
end;
$$;
drop trigger if exists bans_apple_sync on private.bans;
create trigger bans_apple_sync after insert or update of lifted_at on private.bans
  for each row execute function private.bans_apple_sync();

-- The function takes up to 50 queued tokens at a time; failures are re-queued by the function.
create or replace function public.apple_bit_queue_take(p_limit int default 50)
returns table (token text, banned boolean)
language sql
security definer
set search_path = ''
as $$
  delete from private.apple_bit_queue
  where id in (select id from private.apple_bit_queue order by id limit least(greatest(p_limit, 1), 50))
  returning token, banned;
$$;
create or replace function public.apple_bit_queue_put(p_token text, p_banned boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.apple_bit_queue (token, banned) values (p_token, p_banned);
$$;

revoke all on function public.device_mark_apple_verified(uuid, text, text) from public, anon, authenticated;
grant execute on function public.device_mark_apple_verified(uuid, text, text) to service_role;
revoke all on function public.device_mark_banned_by_apple(text, uuid) from public, anon, authenticated;
grant execute on function public.device_mark_banned_by_apple(text, uuid) to service_role;
revoke all on function public.apple_bit_queue_take(int) from public, anon, authenticated;
grant execute on function public.apple_bit_queue_take(int) to service_role;
revoke all on function public.apple_bit_queue_put(text, boolean) from public, anon, authenticated;
grant execute on function public.apple_bit_queue_put(text, boolean) to service_role;
revoke all on function private.kick_apple_sync() from public, anon, authenticated;
revoke all on function private.bans_apple_sync() from public, anon, authenticated;

-- Retry anything left in the queue every 10 minutes.
select cron.unschedule('inzal-apple-sync') where exists (select 1 from cron.job where jobname = 'inzal-apple-sync');
select cron.schedule('inzal-apple-sync', '*/10 * * * *',
  'select private.kick_apple_sync() where exists (select 1 from private.apple_bit_queue)');
