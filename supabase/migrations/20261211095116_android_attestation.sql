-- Android counts as a trusted device only after hardware key attestation, never by its say-so.
-- The app asks for a one-time challenge, makes a key inside the phone's secure hardware with it,
-- and the android-attest edge function checks the Google-signed certificate chain (real locked
-- phone, genuine Inzal package and signature). Only then is android_attested_at set.
-- Rollback: restore private.has_trusted_device from 20261211094133_app_only_trading.sql; drop
--   public.android_attest_challenge, public.device_mark_android_attested, private.attest_challenges,
--   and the android_attested_at column.

alter table private.user_devices add column if not exists android_attested_at timestamptz;

create table if not exists private.attest_challenges (
  nonce text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  device_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists attest_challenges_user on private.attest_challenges (user_id, created_at);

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
      and (apple_verified_at is not null or android_attested_at > now() - interval '30 days')
  );
$$;

-- A fresh 32-byte challenge (base64) for this account and device. At most 10 per hour per account.
create or replace function public.android_attest_challenge(p_device_hash text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  dev text := lower(coalesce(p_device_hash, ''));
  n text := encode(extensions.gen_random_bytes(32), 'base64');
begin
  if dev !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid device hash' using errcode = 'invalid_parameter_value', hint = 'invalid_input';
  end if;
  delete from private.attest_challenges where created_at < now() - interval '1 hour';
  if (select count(*) from private.attest_challenges where user_id = uid) >= 10 then
    raise exception 'too many attempts' using errcode = 'check_violation', hint = 'rate_limited';
  end if;
  insert into private.attest_challenges (nonce, user_id, device_hash) values (n, uid, dev);
  return n;
end;
$$;

-- Called by the android-attest edge function (service role) after the chain checked out.
-- The challenge must belong to this account and device, be under 10 minutes old, and is used up.
create or replace function public.device_mark_android_attested(p_user uuid, p_device_hash text, p_nonce text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  dev text := lower(coalesce(p_device_hash, ''));
begin
  delete from private.attest_challenges
  where nonce = p_nonce and user_id = p_user and device_hash = dev and created_at > now() - interval '10 minutes';
  if not found then
    return false;
  end if;
  update private.user_devices set android_attested_at = now(), platform = 'android'
  where user_id = p_user and device_hash = dev;
  return found;
end;
$$;

revoke all on function public.android_attest_challenge(text) from public, anon;
grant execute on function public.android_attest_challenge(text) to authenticated;
revoke all on function public.device_mark_android_attested(uuid, text, text) from public, anon, authenticated;
grant execute on function public.device_mark_android_attested(uuid, text, text) to service_role;
