-- Over-the-air updates served from this project (no outside service). The phone asks the `ota`
-- edge function for the newest update of its runtime version; the answer is a manifest signed with a
-- key that lives only in the vault. Publishing is done by the repository's GitHub workflow.

create table private.ota_updates (
  id uuid primary key,
  platform text not null check (platform in ('ios', 'android')),
  runtime_version text not null check (char_length(runtime_version) between 1 and 100),
  manifest text not null,      -- the exact JSON body the phone receives (this is what is signed)
  signature text not null,     -- base64 RSA-SHA256 signature of `manifest`
  git_sha text,
  message text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index ota_updates_latest_idx on private.ota_updates (platform, runtime_version, created_at desc) where active;
alter table private.ota_updates enable row level security;

-- Public settings of the update system (the signing certificate, the runtime of the last store build).
create table private.ota_config (key text primary key, value text not null, updated_at timestamptz not null default now());
alter table private.ota_config enable row level security;

create or replace function public.ota_latest(p_platform text, p_runtime text)
returns table (id uuid, manifest text, signature text)
language sql stable security definer set search_path to '' as $$
  select u.id, u.manifest, u.signature from private.ota_updates u
  where u.platform = p_platform and u.runtime_version = p_runtime and u.active
  order by u.created_at desc limit 1;
$$;

create or replace function public.ota_commit(p_id uuid, p_platform text, p_runtime text, p_manifest text, p_signature text, p_git_sha text, p_message text)
returns void language sql security definer set search_path to '' as $$
  insert into private.ota_updates (id, platform, runtime_version, manifest, signature, git_sha, message)
  values (p_id, p_platform, p_runtime, p_manifest, p_signature, left(p_git_sha, 64), left(p_message, 300));
$$;

create or replace function public.ota_config_get(p_key text) returns text
language sql stable security definer set search_path to '' as $$
  select value from private.ota_config where key = p_key;
$$;

create or replace function public.ota_config_set(p_key text, p_value text) returns void
language sql security definer set search_path to '' as $$
  insert into private.ota_config (key, value) values (p_key, p_value)
  on conflict (key) do update set value = excluded.value, updated_at = now();
$$;

-- The signing key: written once, never replaced, readable only by the edge function (service role).
create or replace function public.ota_key_store(p_private_pkcs8 text, p_certificate text) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
  if exists (select 1 from vault.secrets where name = 'ota_signing_key') then
    return false;
  end if;
  perform vault.create_secret(p_private_pkcs8, 'ota_signing_key', 'Signs over-the-air update manifests');
  insert into private.ota_config (key, value) values ('certificate', p_certificate)
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return true;
end;
$$;

create or replace function public.ota_key_get() returns text
language sql stable security definer set search_path to '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'ota_signing_key';
$$;

revoke execute on function public.ota_latest(text, text), public.ota_commit(uuid, text, text, text, text, text, text),
  public.ota_config_get(text), public.ota_config_set(text, text), public.ota_key_store(text, text), public.ota_key_get()
  from public, anon, authenticated;
grant execute on function public.ota_latest(text, text), public.ota_commit(uuid, text, text, text, text, text, text),
  public.ota_config_get(text), public.ota_config_set(text, text), public.ota_key_store(text, text), public.ota_key_get()
  to service_role;

-- Update files (JavaScript bundle and pictures). Public to read, written only by the edge function.
insert into storage.buckets (id, name, public, file_size_limit)
values ('ota', 'ota', true, 31457280)
on conflict (id) do nothing;

-- Rollback: drop the six public.ota_* functions, drop private.ota_updates and private.ota_config,
-- delete the vault secret 'ota_signing_key' and empty then delete the 'ota' bucket.
