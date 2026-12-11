-- Telegram bot for sellers.
-- A store owner links the store's Telegram chat from inside the app (one-time code in a deep link).
-- Ads forwarded to the bot (text, photos, one video) become private drafts the seller finishes in
-- the app. Photos are copied into listing-media/<owner>/tg/…; videos stay on Telegram and the
-- app plays them through the telegram-bot edge function (the phone never talks to Telegram).
-- Applied live as telegram_bot_tables, telegram_bot_user_rpcs, telegram_bot_service_rpcs.

-- ---------------------------------------------------------------------------- tables
create table if not exists private.telegram_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists private.telegram_links (
  store_id uuid primary key references public.stores(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  chat_id bigint not null unique,
  tg_username text,
  linked_at timestamptz not null default now()
);

create table if not exists private.telegram_link_codes (
  code_hash text primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists private.listing_drafts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  chat_id bigint not null,
  media_group_id text,
  body text,
  photo_paths text[] not null default '{}',
  video_file_id text,
  video_seconds int,
  video_bytes bigint,
  video_vertical boolean,
  status text not null default 'pending' check (status in ('pending', 'used', 'discarded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (cardinality(photo_paths) <= 15),
  check (body is null or length(body) <= 4000)
);
create unique index if not exists listing_drafts_album on private.listing_drafts (store_id, media_group_id) where media_group_id is not null;
create index if not exists listing_drafts_store on private.listing_drafts (store_id, status, created_at desc);

create table if not exists private.listing_tg_videos (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  file_id text not null,
  seconds int,
  bytes bigint,
  vertical boolean
);

-- Public flag so the product page knows to show the player; the Telegram file id stays private.
alter table public.listings add column if not exists tg_video_seconds int;

-- ---------------------------------------------------------------------------- app (signed-in seller)

-- Bot username (set by the edge function's admin setup) and whether this store is linked.
create or replace function public.my_telegram_link()
returns table (bot_username text, linked boolean, tg_username text, linked_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare s uuid;
begin
  perform private.require_user();
  s := private.my_store_id();
  return query
    select (select t.value from private.telegram_settings t where t.key = 'bot_username'),
           l.store_id is not null, l.tg_username, l.linked_at
    from (select 1) x
    left join private.telegram_links l on l.store_id = s and l.owner_id = auth.uid();
end;
$$;

-- A one-time code for t.me/<bot>?start=<code>, valid 15 minutes. Only the code's hash is kept.
create or replace function public.telegram_link_start()
returns table (code text, bot_username text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  s uuid := private.my_store_id();
  c text := encode(extensions.gen_random_bytes(18), 'hex');
  bot text := (select t.value from private.telegram_settings t where t.key = 'bot_username');
  exp timestamptz := now() + interval '15 minutes';
begin
  if s is null or not private.is_active_store_owner(s) then
    raise exception 'store required' using errcode = 'insufficient_privilege', hint = 'store_required';
  end if;
  if bot is null then
    raise exception 'bot not ready' using errcode = 'object_not_in_prerequisite_state', hint = 'telegram_not_ready';
  end if;
  delete from private.telegram_link_codes k where k.store_id = s or k.expires_at < now();
  insert into private.telegram_link_codes (code_hash, store_id, owner_id, expires_at)
  values (encode(extensions.digest(c, 'sha256'), 'hex'), s, uid, exp);
  return query select c, bot, exp;
end;
$$;

create or replace function public.telegram_unlink()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  delete from private.telegram_links where owner_id = auth.uid();
end;
$$;

create or replace function public.my_listing_drafts()
returns table (id uuid, body text, photo_paths text[], video_seconds int, video_bytes bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  return query
    select d.id, d.body, d.photo_paths, d.video_seconds, d.video_bytes, d.created_at
    from private.listing_drafts d
    where d.owner_id = auth.uid() and d.store_id = private.my_store_id() and d.status = 'pending'
      and d.created_at > now() - interval '14 days'
    order by d.created_at desc
    limit 50;
end;
$$;

-- Returns the photo paths so the app can delete the files from the seller's own folder.
create or replace function public.discard_listing_draft(p_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare paths text[];
begin
  perform private.require_user();
  update private.listing_drafts set status = 'discarded', updated_at = now()
   where id = p_id and owner_id = auth.uid() and status = 'pending'
  returning photo_paths into paths;
  if paths is null then
    raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found';
  end if;
  return paths;
end;
$$;

-- Attaches a draft's photos and video to a listing the same seller just created.
create or replace function public.use_listing_draft(p_draft uuid, p_listing uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d private.listing_drafts;
  l public.listings;
  have int;
  room int;
begin
  perform private.require_user();
  select * into d from private.listing_drafts where id = p_draft and owner_id = auth.uid() and status = 'pending' for update;
  select * into l from public.listings where id = p_listing;
  if d.id is null or l.id is null or l.store_id <> d.store_id or not private.is_active_store_owner(l.store_id) then
    raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found';
  end if;
  select count(*) into have from public.listing_media m where m.listing_id = l.id;
  room := greatest(0, 15 - have);
  insert into public.listing_media (listing_id, storage_path, sort_order)
  select l.id, p.path, have + p.n - 1
  from unnest(d.photo_paths) with ordinality as p(path, n)
  where p.n <= room and p.path like d.owner_id::text || '/tg/%';
  if l.cover_path is null and cardinality(d.photo_paths) > 0 then
    update public.listings set cover_path = d.photo_paths[1] where id = l.id;
  end if;
  if d.video_file_id is not null then
    insert into private.listing_tg_videos (listing_id, file_id, seconds, bytes, vertical)
    values (l.id, d.video_file_id, d.video_seconds, d.video_bytes, d.video_vertical)
    on conflict (listing_id) do update set file_id = excluded.file_id, seconds = excluded.seconds,
      bytes = excluded.bytes, vertical = excluded.vertical;
    update public.listings set tg_video_seconds = coalesce(d.video_seconds, 0) where id = l.id;
  end if;
  update private.listing_drafts set status = 'used', updated_at = now() where id = d.id;
end;
$$;

-- The seller can drop the Telegram video from a listing.
create or replace function public.remove_listing_tg_video(p_listing uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  perform private.require_user();
  select store_id into s from public.listings where id = p_listing;
  if s is null or not private.is_active_store_owner(s) then
    raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found';
  end if;
  delete from private.listing_tg_videos where listing_id = p_listing;
  update public.listings set tg_video_seconds = null where id = p_listing;
end;
$$;

-- Admin check used by the edge function before it registers the webhook.
create or replace function public.admin_telegram_check()
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return true;
end;
$$;

revoke all on function public.my_telegram_link() from public, anon;
revoke all on function public.telegram_link_start() from public, anon;
revoke all on function public.telegram_unlink() from public, anon;
revoke all on function public.my_listing_drafts() from public, anon;
revoke all on function public.discard_listing_draft(uuid) from public, anon;
revoke all on function public.use_listing_draft(uuid, uuid) from public, anon;
revoke all on function public.remove_listing_tg_video(uuid) from public, anon;
revoke all on function public.admin_telegram_check() from public, anon;
grant execute on function public.my_telegram_link() to authenticated;
grant execute on function public.telegram_link_start() to authenticated;
grant execute on function public.telegram_unlink() to authenticated;
grant execute on function public.my_listing_drafts() to authenticated;
grant execute on function public.discard_listing_draft(uuid) to authenticated;
grant execute on function public.use_listing_draft(uuid, uuid) to authenticated;
grant execute on function public.remove_listing_tg_video(uuid) to authenticated;
grant execute on function public.admin_telegram_check() to authenticated;

-- ---------------------------------------------------------------------------- bot (service role only)

create or replace function public.bot_set_username(p_username text)
returns void language sql security definer set search_path = '' as $$
  insert into private.telegram_settings (key, value) values ('bot_username', p_username)
  on conflict (key) do update set value = excluded.value, updated_at = now();
$$;

-- Consumes a link code. Returns the store name, or null when the code is wrong or expired.
create or replace function public.bot_link(p_code text, p_chat_id bigint, p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  c private.telegram_link_codes;
  name_ text;
begin
  if p_code is null or p_code !~ '^[0-9a-f]{36}$' then return null; end if;
  delete from private.telegram_link_codes
   where code_hash = encode(extensions.digest(p_code, 'sha256'), 'hex')
  returning * into c;
  if c.code_hash is null or c.expires_at < now() then return null; end if;
  select s.name into name_ from public.stores s
   join public.profiles p on p.id = s.owner_id
   where s.id = c.store_id and s.owner_id = c.owner_id and s.status = 'active' and not coalesce(p.is_banned, false);
  if name_ is null then return null; end if;
  -- One chat per store and one store per chat: a new link replaces both sides.
  delete from private.telegram_links where chat_id = p_chat_id or store_id = c.store_id;
  insert into private.telegram_links (store_id, owner_id, chat_id, tg_username)
  values (c.store_id, c.owner_id, p_chat_id, left(p_username, 64));
  return name_;
end;
$$;

-- The linked store for a chat, only while the store is active and its owner not banned.
create or replace function public.bot_chat_store(p_chat_id bigint)
returns table (store_id uuid, owner_id uuid, store_name text)
language sql stable security definer set search_path = '' as $$
  select l.store_id, l.owner_id, s.name::text
  from private.telegram_links l
  join public.stores s on s.id = l.store_id and s.owner_id = l.owner_id and s.status = 'active'
  join public.profiles p on p.id = l.owner_id and not coalesce(p.is_banned, false)
  where l.chat_id = p_chat_id;
$$;

create or replace function public.bot_unlink_chat(p_chat_id bigint)
returns void language sql security definer set search_path = '' as $$
  delete from private.telegram_links where chat_id = p_chat_id;
$$;

-- Adds one Telegram message to a draft. Messages of the same album (media group) share a draft.
-- p_merge: a message the seller typed (not forwarded, not in an album) joins the draft the same chat
-- touched in the last 2 minutes, so an ad sent as text + photos + video lands as one draft.
create or replace function public.bot_add_draft(p_chat_id bigint, p_media_group text, p_body text,
  p_photo_path text, p_video jsonb, p_merge boolean)
returns table (draft_id uuid, created boolean, photos int)
language plpgsql security definer set search_path = '' as $$
declare
  st record;
  d private.listing_drafts;
  is_new boolean := false;
begin
  select * into st from public.bot_chat_store(p_chat_id);
  if st.store_id is null then
    raise exception 'not linked' using errcode = 'insufficient_privilege', hint = 'telegram_not_linked';
  end if;
  if p_photo_path is not null and p_photo_path not like st.owner_id::text || '/tg/%' then
    raise exception 'bad path' using errcode = 'check_violation', hint = 'bad_path';
  end if;

  if p_media_group is not null then
    select * into d from private.listing_drafts x
     where x.store_id = st.store_id and x.media_group_id = p_media_group for update;
  elsif coalesce(p_merge, false) then
    select * into d from private.listing_drafts x
     where x.store_id = st.store_id and x.chat_id = p_chat_id and x.status = 'pending'
       and x.updated_at > now() - interval '2 minutes'
     order by x.updated_at desc limit 1 for update;
  end if;
  if d.id is null then
    if (select count(*) from private.listing_drafts x where x.store_id = st.store_id and x.status = 'pending'
          and x.created_at > now() - interval '14 days') >= 30 then
      raise exception 'too many drafts' using errcode = 'check_violation', hint = 'draft_limit';
    end if;
    insert into private.listing_drafts (store_id, owner_id, chat_id, media_group_id)
    values (st.store_id, st.owner_id, p_chat_id, p_media_group)
    on conflict (store_id, media_group_id) where media_group_id is not null do nothing
    returning * into d;
    if d.id is null then
      select * into d from private.listing_drafts x
       where x.store_id = st.store_id and x.media_group_id = p_media_group for update;
    else
      is_new := true;
    end if;
  end if;
  if d.status <> 'pending' then
    raise exception 'draft closed' using errcode = 'check_violation', hint = 'draft_closed';
  end if;

  update private.listing_drafts x set
    body = case when nullif(trim(p_body), '') is null then x.body
                when x.body is null then left(p_body, 4000)
                else left(x.body || E'\n' || p_body, 4000) end,
    photo_paths = case when p_photo_path is not null and cardinality(x.photo_paths) < 15
                       and not (p_photo_path = any (x.photo_paths)) then x.photo_paths || p_photo_path else x.photo_paths end,
    video_file_id = coalesce(p_video ->> 'file_id', x.video_file_id),
    video_seconds = coalesce((p_video ->> 'seconds')::int, x.video_seconds),
    video_bytes = coalesce((p_video ->> 'bytes')::bigint, x.video_bytes),
    video_vertical = coalesce((p_video ->> 'vertical')::boolean, x.video_vertical),
    updated_at = now()
  where x.id = d.id
  returning * into d;
  return query select d.id, is_new, cardinality(d.photo_paths);
end;
$$;

-- The Telegram file id behind a listing's video, for the relay. Listings that are gone return null.
create or replace function public.bot_listing_video(p_listing uuid)
returns text language sql stable security definer set search_path = '' as $$
  select v.file_id from private.listing_tg_videos v
  join public.listings l on l.id = v.listing_id and l.status in ('active', 'sold', 'paused')
  where v.listing_id = p_listing;
$$;

-- A draft's video for the seller's own preview (the relay checks the seller's JWT first).
create or replace function public.bot_draft_video(p_draft uuid, p_owner uuid)
returns text language sql stable security definer set search_path = '' as $$
  select d.video_file_id from private.listing_drafts d
  where d.id = p_draft and d.owner_id = p_owner and d.status = 'pending';
$$;

revoke all on function public.bot_set_username(text) from public, anon, authenticated;
revoke all on function public.bot_link(text, bigint, text) from public, anon, authenticated;
revoke all on function public.bot_chat_store(bigint) from public, anon, authenticated;
revoke all on function public.bot_unlink_chat(bigint) from public, anon, authenticated;
revoke all on function public.bot_add_draft(bigint, text, text, text, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.bot_listing_video(uuid) from public, anon, authenticated;
revoke all on function public.bot_draft_video(uuid, uuid) from public, anon, authenticated;
grant execute on function public.bot_set_username(text) to service_role;
grant execute on function public.bot_link(text, bigint, text) to service_role;
grant execute on function public.bot_chat_store(bigint) to service_role;
grant execute on function public.bot_unlink_chat(bigint) to service_role;
grant execute on function public.bot_add_draft(bigint, text, text, text, jsonb, boolean) to service_role;
grant execute on function public.bot_listing_video(uuid) to service_role;
grant execute on function public.bot_draft_video(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------- relay on Cloudflare
-- Applied live as telegram_relay_worker. Videos are relayed by a Cloudflare Worker (free, no
-- bandwidth billing) instead of Supabase. The Worker reads a listing's Telegram file id with the
-- public anon key: a file id is useless without the bot token, which only the Worker and the edge
-- function hold.
create or replace function public.listing_tg_file(p_listing uuid)
returns text language sql stable security definer set search_path = '' as $$
  select v.file_id from private.listing_tg_videos v
  join public.listings l on l.id = v.listing_id and l.status in ('active', 'sold', 'paused')
  where v.listing_id = p_listing;
$$;
revoke all on function public.listing_tg_file(uuid) from public;
grant execute on function public.listing_tg_file(uuid) to anon, authenticated, service_role;

-- Where the app sends video requests (set once the Worker exists). Null = no Telegram video playback.
create or replace function public.tg_relay_url()
returns text language sql stable security definer set search_path = '' as $$
  select t.value from private.telegram_settings t where t.key = 'relay_url';
$$;
revoke all on function public.tg_relay_url() from public;
grant execute on function public.tg_relay_url() to anon, authenticated, service_role;

create or replace function public.bot_relay_url()
returns text language sql stable security definer set search_path = '' as $$
  select t.value from private.telegram_settings t where t.key = 'relay_url';
$$;
revoke all on function public.bot_relay_url() from public, anon, authenticated;
grant execute on function public.bot_relay_url() to service_role;

-- Until a dedicated relay exists, the telegram-bot edge function serves /v/<listing> and /d/<draft>
-- itself (same paths as the Worker). The project is on Supabase's free plan, so this cannot be billed.
-- Moving videos later: update this one row to the Worker or VPS address.
insert into private.telegram_settings (key, value)
values ('relay_url', 'https://dliyimzbwjzokspgaxcv.supabase.co/functions/v1/telegram-bot')
on conflict (key) do update set value = excluded.value, updated_at = now();

-- ---------------------------------------------------------------------------- Oracle VM relay
-- Applied live as telegram_relay_vm and telegram_draft_video_info. The VM (server/tg-relay) reads
-- video info with the anon key, fetches the Telegram secrets from the relay-config edge function
-- with its own key (only the hash is stored here; the key is set once in the VM's cloud-init),
-- and registers its address, which also raises the bot's video limit.
create or replace function public.listing_tg_video(p_listing uuid)
returns table (file_id text, bytes bigint)
language sql stable security definer set search_path = '' as $$
  select v.file_id, v.bytes from private.listing_tg_videos v
  join public.listings l on l.id = v.listing_id and l.status in ('active', 'sold', 'paused')
  where v.listing_id = p_listing;
$$;
revoke all on function public.listing_tg_video(uuid) from public;
grant execute on function public.listing_tg_video(uuid) to anon, authenticated, service_role;

-- relay_key_hash is inserted live (not in the repo). Applied live as telegram_relay_register_v2.
-- The edge function passes the host only once the bot token exists, and the size the relay can serve.
drop function if exists public.relay_register(text, text);
create or replace function public.relay_register(p_key text, p_host text, p_max_mb int)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_key is null or encode(extensions.digest(p_key, 'sha256'), 'hex')
       <> (select t.value from private.telegram_settings t where t.key = 'relay_key_hash') then
    return false;
  end if;
  if p_host ~ '^[a-z0-9.-]{4,120}$' then
    insert into private.telegram_settings (key, value) values ('relay_url', 'https://' || p_host)
    on conflict (key) do update set value = excluded.value, updated_at = now();
    insert into private.telegram_settings (key, value) values ('max_video_mb', least(greatest(coalesce(p_max_mb, 20), 1), 1900)::text)
    on conflict (key) do update set value = excluded.value, updated_at = now();
  end if;
  return true;
end;
$$;
revoke all on function public.relay_register(text, text, int) from public, anon, authenticated;
grant execute on function public.relay_register(text, text, int) to service_role;

create or replace function public.bot_max_video_mb()
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select t.value::int from private.telegram_settings t where t.key = 'max_video_mb'), 20);
$$;
revoke all on function public.bot_max_video_mb() from public, anon, authenticated;
grant execute on function public.bot_max_video_mb() to service_role;

create or replace function public.bot_draft_video_info(p_draft uuid, p_owner uuid)
returns table (file_id text, bytes bigint)
language sql stable security definer set search_path = '' as $$
  select d.video_file_id, d.video_bytes from private.listing_drafts d
  where d.id = p_draft and d.owner_id = p_owner and d.status = 'pending' and d.video_file_id is not null;
$$;
revoke all on function public.bot_draft_video_info(uuid, uuid) from public, anon, authenticated;
grant execute on function public.bot_draft_video_info(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------- who may use the bot
-- Applied live as telegram_bot_identity and telegram_bot_identity_rpcs. Only the owner of an active
-- store, not banned (account or scammer ban), not flagged, on a trusted phone. Every Telegram account
-- ever linked is remembered, so a banned seller cannot come back with a new Inzal account.
create table if not exists private.telegram_link_history (
  chat_id bigint not null,
  owner_id uuid not null,
  store_id uuid not null,
  tg_username text,
  first_linked_at timestamptz not null default now(),
  last_linked_at timestamptz not null default now(),
  primary key (chat_id, owner_id)
);

create or replace function private.telegram_block_reason(p_owner uuid, p_store uuid, p_chat bigint)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.stores s where s.id = p_store and s.owner_id = p_owner and s.status = 'active') then
    return 'store';
  end if;
  if exists (select 1 from public.profiles p where p.id = p_owner and coalesce(p.is_banned, false))
     or private.is_banned_value('user', p_owner::text) then
    return 'banned';
  end if;
  if p_chat is not null and exists (
       select 1 from private.telegram_link_history h
       join public.profiles p on p.id = h.owner_id
       where h.chat_id = p_chat and h.owner_id <> p_owner
         and (coalesce(p.is_banned, false) or private.is_banned_value('user', h.owner_id::text))) then
    return 'banned';
  end if;
  if private.is_flagged_user(p_owner) then return 'flagged'; end if;
  if not private.has_trusted_device(p_owner) then return 'app'; end if;
  return null;
end;
$$;

create or replace function public.admin_user_telegram(p_user uuid)
returns table (chat_id bigint, tg_username text, first_linked_at timestamptz, last_linked_at timestamptz, linked_now boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query select h.chat_id, h.tg_username, h.first_linked_at, h.last_linked_at,
    exists (select 1 from private.telegram_links l where l.chat_id = h.chat_id and l.owner_id = h.owner_id)
  from private.telegram_link_history h where h.owner_id = p_user order by h.last_linked_at desc;
end;
$$;
revoke all on function public.admin_user_telegram(uuid) from public, anon;
grant execute on function public.admin_user_telegram(uuid) to authenticated;

create or replace function public.telegram_link_start()
returns table (code text, bot_username text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  s uuid := private.my_store_id();
  c text := encode(extensions.gen_random_bytes(18), 'hex');
  bot text := (select t.value from private.telegram_settings t where t.key = 'bot_username');
  exp timestamptz := now() + interval '15 minutes';
  why text;
begin
  if s is null then
    raise exception 'store required' using errcode = 'insufficient_privilege', hint = 'store_required';
  end if;
  why := private.telegram_block_reason(uid, s, null);
  if why = 'store' then raise exception 'store required' using errcode = 'insufficient_privilege', hint = 'store_required'; end if;
  if why = 'banned' then raise exception 'banned' using errcode = 'insufficient_privilege', hint = 'account_banned'; end if;
  if why = 'flagged' then raise exception 'flagged' using errcode = 'insufficient_privilege', hint = 'account_flagged'; end if;
  if why = 'app' then raise exception 'app required' using errcode = 'insufficient_privilege', hint = 'app_required'; end if;
  if bot is null then
    raise exception 'bot not ready' using errcode = 'object_not_in_prerequisite_state', hint = 'telegram_not_ready';
  end if;
  delete from private.telegram_link_codes k where k.store_id = s or k.expires_at < now();
  insert into private.telegram_link_codes (code_hash, store_id, owner_id, expires_at)
  values (encode(extensions.digest(c, 'sha256'), 'hex'), s, uid, exp);
  return query select c, bot, exp;
end;
$$;

-- 'ok:<store name>' or 'err:<code|store|banned|flagged|app>'.
create or replace function public.bot_link(p_code text, p_chat_id bigint, p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  c private.telegram_link_codes;
  why text;
  name_ text;
begin
  if p_code is null or p_code !~ '^[0-9a-f]{36}$' then return 'err:code'; end if;
  delete from private.telegram_link_codes
   where code_hash = encode(extensions.digest(p_code, 'sha256'), 'hex')
  returning * into c;
  if c.code_hash is null or c.expires_at < now() then return 'err:code'; end if;
  why := private.telegram_block_reason(c.owner_id, c.store_id, p_chat_id);
  if why is not null then return 'err:' || why; end if;
  select s.name into name_ from public.stores s where s.id = c.store_id;
  delete from private.telegram_links where chat_id = p_chat_id or store_id = c.store_id;
  insert into private.telegram_links (store_id, owner_id, chat_id, tg_username)
  values (c.store_id, c.owner_id, p_chat_id, left(p_username, 64));
  insert into private.telegram_link_history (chat_id, owner_id, store_id, tg_username)
  values (p_chat_id, c.owner_id, c.store_id, left(p_username, 64))
  on conflict (chat_id, owner_id) do update set last_linked_at = now(), store_id = excluded.store_id,
    tg_username = coalesce(excluded.tg_username, private.telegram_link_history.tg_username);
  return 'ok:' || name_;
end;
$$;

create or replace function public.bot_chat_store(p_chat_id bigint)
returns table (store_id uuid, owner_id uuid, store_name text)
language sql stable security definer set search_path = '' as $$
  select l.store_id, l.owner_id, s.name::text
  from private.telegram_links l
  join public.stores s on s.id = l.store_id
  where l.chat_id = p_chat_id and private.telegram_block_reason(l.owner_id, l.store_id, l.chat_id) is null;
$$;
revoke all on function public.bot_link(text, bigint, text) from public, anon, authenticated;
grant execute on function public.bot_link(text, bigint, text) to service_role;
revoke all on function public.bot_chat_store(bigint) from public, anon, authenticated;
grant execute on function public.bot_chat_store(bigint) to service_role;
