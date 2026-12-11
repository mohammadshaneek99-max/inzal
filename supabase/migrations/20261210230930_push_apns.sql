-- Push notifications (iOS, straight to APNs; no Expo push service, nothing paid).
-- private.push_tokens keeps one row per device; a user may have several devices.
-- Every row added to public.notifications queues a call to the push-send edge function
-- (only when that user has a device token). The function signs with the .p8 key kept in
-- Supabase secrets, and drops tokens Apple reports as invalid.

create table if not exists private.push_tokens (
  token text primary key check (token ~ '^[0-9a-f]{64,200}$'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null default 'ios' check (platform in ('ios')),
  env text not null default 'production' check (env in ('production', 'sandbox')),
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on private.push_tokens (user_id);
alter table private.push_tokens enable row level security;

-- Called by the app after the person allows notifications (and on later launches to refresh).
-- A token moves to whoever signed in last on that device.
create or replace function public.register_push_token(p_token text, p_env text default 'production')
returns void language plpgsql security definer set search_path to '' as $$
declare uid uuid := private.require_user();
begin
  perform private.rate_limit('push_register', 30, '1 hour');
  if lower(coalesce(p_token, '')) !~ '^[0-9a-f]{64,200}$' or coalesce(p_env, '') not in ('production', 'sandbox') then
    raise exception 'invalid token' using errcode = 'invalid_parameter_value', hint = 'invalid_input';
  end if;
  insert into private.push_tokens (token, user_id, env) values (lower(p_token), uid, p_env)
  on conflict (token) do update set user_id = excluded.user_id, env = excluded.env, last_seen = now();
end $$;

-- Called on sign-out, before the session ends.
create or replace function public.unregister_push_token(p_token text)
returns void language plpgsql security definer set search_path to '' as $$
declare uid uuid := private.require_user();
begin
  delete from private.push_tokens where token = lower(coalesce(p_token, '')) and user_id = uid;
end $$;

revoke all on function public.register_push_token(text, text), public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text), public.unregister_push_token(text) to authenticated;

-- For the push-send function only (service role): what to send for one notification.
create or replace function public.push_payload(p_notification_id bigint)
returns jsonb language sql security definer set search_path to '' as $$
  select jsonb_build_object(
    'kind', n.kind, 'payload', n.payload,
    'badge', (select count(*) from public.notifications x where x.user_id = n.user_id and x.read_at is null),
    'tokens', coalesce((select jsonb_agg(jsonb_build_object('token', t.token, 'env', t.env))
                        from private.push_tokens t where t.user_id = n.user_id), '[]'::jsonb))
  from public.notifications n where n.id = p_notification_id;
$$;

create or replace function public.push_drop_tokens(p_tokens text[])
returns void language sql security definer set search_path to '' as $$
  delete from private.push_tokens where token = any(p_tokens);
$$;

revoke all on function public.push_payload(bigint), public.push_drop_tokens(text[]) from public, anon, authenticated;
grant execute on function public.push_payload(bigint), public.push_drop_tokens(text[]) to service_role;

create or replace function private.queue_push()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if exists (select 1 from private.push_tokens where user_id = new.user_id) then
    perform net.http_post(
      url := 'https://dliyimzbwjzokspgaxcv.supabase.co/functions/v1/push-send',
      body := jsonb_build_object('notification_id', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-cleaner-token', (select decrypted_secret from vault.decrypted_secrets where name = 'metadata_cleaner_token')),
      timeout_milliseconds := 15000);
  end if;
  return new;
exception when others then
  return new; -- a push problem must never block the in-app notification
end $$;

create or replace trigger notifications_push after insert on public.notifications
  for each row execute function private.queue_push();
