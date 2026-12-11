-- Phase 4: the player's PUBG identity, set once at sign-up.
-- The Player ID is permanent: only an admin (with MFA) can change it, through support, and every
-- change is logged. One Player ID per account. The in-game name can change once every 30 days and
-- every past name stays visible to buyers. The account level can only go up; a lower value is not
-- saved and is flagged for support. A screenshot of the in-game profile is kept privately in the
-- verification bucket (<uid>/player/...), readable by the owner and admins only.

create table if not exists private.player_identity (
  user_id uuid primary key references auth.users(id) on delete cascade,
  player_id text not null unique check (player_id ~ '^[0-9]{5,15}$'),
  game_name text not null check (char_length(game_name) between 1 and 32),
  level int not null check (level between 1 and 100),
  screenshot_path text not null,
  created_at timestamptz not null default now(),
  name_changed_at timestamptz not null default now(),
  level_changed_at timestamptz not null default now()
);

create table if not exists private.player_name_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  game_name text not null,
  used_from timestamptz not null,
  used_until timestamptz not null default now()
);
create index if not exists player_name_history_user on private.player_name_history (user_id, used_until desc);

create table if not exists private.player_flags (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists player_flags_open on private.player_flags (created_at desc) where resolved_at is null;

create table if not exists private.player_id_changes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  old_player_id text not null,
  new_player_id text not null,
  reason text not null,
  admin_id uuid not null,
  created_at timestamptz not null default now()
);

alter table private.player_identity enable row level security;
alter table private.player_name_history enable row level security;
alter table private.player_flags enable row level security;
alter table private.player_id_changes enable row level security;
revoke all on private.player_identity, private.player_name_history, private.player_flags, private.player_id_changes from public, anon, authenticated;

-- My identity (null when not set yet).
create or replace function public.my_player_identity()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select jsonb_build_object(
    'player_id', p.player_id, 'game_name', p.game_name, 'level', p.level,
    'name_changed_at', p.name_changed_at, 'next_name_change', p.name_changed_at + interval '30 days',
    'names', coalesce((select jsonb_agg(jsonb_build_object('name', h.game_name, 'until', h.used_until) order by h.used_until desc)
                       from private.player_name_history h where h.user_id = p.user_id), '[]'::jsonb))
  from private.player_identity p where p.user_id = (select auth.uid());
$$;

-- Set once. The ID is typed twice; the screenshot must already be uploaded to the caller's own
-- folder in the private verification bucket.
create or replace function public.set_player_identity(p_player_id text, p_player_id_confirm text, p_game_name text, p_level int, p_screenshot_path text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := private.require_user();
  pid text := regexp_replace(coalesce(p_player_id, ''), '\s', '', 'g');
  pid2 text := regexp_replace(coalesce(p_player_id_confirm, ''), '\s', '', 'g');
  nm text := btrim(coalesce(p_game_name, ''));
begin
  perform private.rate_limit('player_identity', 10, interval '1 hour');
  if exists (select 1 from private.player_identity where user_id = uid) then
    raise exception 'already set' using errcode = 'check_violation', hint = 'player_id_locked';
  end if;
  if pid !~ '^[0-9]{5,15}$' then
    raise exception 'bad id' using errcode = 'check_violation', hint = 'player_id_format';
  end if;
  if pid <> pid2 then
    raise exception 'ids differ' using errcode = 'check_violation', hint = 'player_id_mismatch';
  end if;
  if char_length(nm) not between 1 and 32 then
    raise exception 'bad name' using errcode = 'check_violation', hint = 'game_name_format';
  end if;
  if p_level is null or p_level not between 1 and 100 then
    raise exception 'bad level' using errcode = 'check_violation', hint = 'player_level_format';
  end if;
  if p_screenshot_path is null or split_part(p_screenshot_path, '/', 1) <> uid::text
     or split_part(p_screenshot_path, '/', 2) <> 'player'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'verification' and o.name = p_screenshot_path) then
    raise exception 'screenshot missing' using errcode = 'check_violation', hint = 'player_screenshot_required';
  end if;
  if exists (select 1 from private.player_identity where player_id = pid) then
    raise exception 'id taken' using errcode = 'unique_violation', hint = 'player_id_taken';
  end if;
  insert into private.player_identity (user_id, player_id, game_name, level, screenshot_path)
  values (uid, pid, nm, p_level, p_screenshot_path);
end;
$$;

-- In-game name: once every 30 days; the old one goes into the visible history.
create or replace function public.update_game_name(p_game_name text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := private.require_user();
  nm text := btrim(coalesce(p_game_name, ''));
  cur private.player_identity;
begin
  select * into cur from private.player_identity where user_id = uid for update;
  if not found then raise exception 'no identity' using errcode = 'check_violation', hint = 'player_identity_required'; end if;
  if char_length(nm) not between 1 and 32 then
    raise exception 'bad name' using errcode = 'check_violation', hint = 'game_name_format';
  end if;
  if nm = cur.game_name then return; end if;
  if cur.name_changed_at > now() - interval '30 days' then
    raise exception 'too soon' using errcode = 'check_violation', hint = 'game_name_cooldown';
  end if;
  insert into private.player_name_history (user_id, game_name, used_from) values (uid, cur.game_name, cur.name_changed_at);
  update private.player_identity set game_name = nm, name_changed_at = now() where user_id = uid;
end;
$$;

-- Level only goes up. A lower value isn't saved: it's flagged for support and reported back.
create or replace function public.update_player_level(p_level int)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := private.require_user();
  cur int;
begin
  perform private.rate_limit('player_level', 20, interval '1 day');
  select level into cur from private.player_identity where user_id = uid for update;
  if not found then raise exception 'no identity' using errcode = 'check_violation', hint = 'player_identity_required'; end if;
  if p_level is null or p_level not between 1 and 100 then
    raise exception 'bad level' using errcode = 'check_violation', hint = 'player_level_format';
  end if;
  if p_level < cur then
    insert into private.player_flags (user_id, kind, detail) values (uid, 'level_drop', jsonb_build_object('from', cur, 'to', p_level));
    return 'flagged';
  end if;
  if p_level > cur then
    update private.player_identity set level = p_level, level_changed_at = now() where user_id = uid;
  end if;
  return 'ok';
end;
$$;

-- What a buyer sees about a store's owner: Player ID, in-game name, level, and every past name.
create or replace function public.store_player_identity(p_store uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select jsonb_build_object(
    'player_id', p.player_id, 'game_name', p.game_name, 'level', p.level, 'since', p.created_at,
    'names', coalesce((select jsonb_agg(jsonb_build_object('name', h.game_name, 'until', h.used_until) order by h.used_until desc)
                       from private.player_name_history h where h.user_id = p.user_id), '[]'::jsonb))
  from public.stores s
  join private.player_identity p on p.user_id = s.owner_id
  where s.id = p_store and s.status = 'active';
$$;

-- Support: change a Player ID (admin with MFA, reason required, logged).
create or replace function public.admin_set_player_id(p_user uuid, p_player_id text, p_reason text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  admin uuid := private.require_admin();
  pid text := regexp_replace(coalesce(p_player_id, ''), '\s', '', 'g');
  old text;
begin
  if pid !~ '^[0-9]{5,15}$' then raise exception 'bad id' using errcode = 'check_violation', hint = 'player_id_format'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'reason' using errcode = 'check_violation', hint = 'reason_required'; end if;
  select player_id into old from private.player_identity where user_id = p_user for update;
  if not found then raise exception 'no identity' using errcode = 'check_violation', hint = 'player_identity_required'; end if;
  if exists (select 1 from private.player_identity where player_id = pid and user_id <> p_user) then
    raise exception 'id taken' using errcode = 'unique_violation', hint = 'player_id_taken';
  end if;
  update private.player_identity set player_id = pid where user_id = p_user;
  insert into private.player_id_changes (user_id, old_player_id, new_player_id, reason, admin_id) values (p_user, old, pid, btrim(p_reason), admin);
  perform private.audit('player_id_change', 'user', p_user::text, jsonb_build_object('from', old, 'to', pid, 'reason', btrim(p_reason)));
end;
$$;

revoke execute on function public.my_player_identity(), public.set_player_identity(text, text, text, int, text),
  public.update_game_name(text), public.update_player_level(int), public.store_player_identity(uuid),
  public.admin_set_player_id(uuid, text, text) from public, anon;
grant execute on function public.my_player_identity(), public.set_player_identity(text, text, text, int, text),
  public.update_game_name(text), public.update_player_level(int), public.admin_set_player_id(uuid, text, text) to authenticated;
grant execute on function public.store_player_identity(uuid) to anon, authenticated;

-- Rollback: drop the six functions above and the four private.player_* tables.
