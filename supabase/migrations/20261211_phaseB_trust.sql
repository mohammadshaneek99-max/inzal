-- Phase B (review fixes): account anti-fraud, blocking, appeals.
--
-- 1) After paying, the buyer of an account listing may see its Player ID (to check the delivered
--    account is the one advertised); the account checklist gains «الـ ID مطابق» and «استلمت
--    طريقة التأسيس».
-- 2) account_specs.first_link: how the account was originally created (the founding link), the
--    usual way a seller reclaims a sold account. Shown to buyers.
-- 3) Every new order keeps what was advertised (specs, description, cover) in listing_snapshot.
-- 4) Changing a listing's Player ID clears «ملكية موثّقة».
-- 5) Users can block each other: a blocked side cannot send messages in their conversations.
-- 6) Contact details are shown only while an order is open (not forever after the first sale).
-- 7) USDT: no longer tie a sending address to the first user (exchanges share addresses).

alter table public.account_specs add column if not exists first_link text
  check (first_link in ('email', 'facebook', 'twitter', 'google', 'game_center', 'apple', 'phone', 'vk', 'guest', 'other'));

create or replace function public.order_account_player_id(p_order_id uuid)
returns text language sql stable security definer set search_path to '' as $$
  select p.player_id from public.orders o
  join private.listing_player_ids p on p.listing_id = o.listing_id
  where o.id = p_order_id and o.buyer_id = (select auth.uid())
    and o.status in ('accepted', 'delivered', 'disputed', 'completed');
$$;
revoke all on function public.order_account_player_id(uuid) from public, anon;
grant execute on function public.order_account_player_id(uuid) to authenticated;

create or replace function private.required_checklist(p_method public.delivery_method)
returns text[] language sql immutable set search_path to '' as $$
  select case p_method
    when 'account_handover' then array['specs_match', 'player_id_match', 'founding_link', 'social_unbound', 'seller_email_removed',
                                       'email_phone_changed', 'no_old_links', 'password_changed']
    when 'service_session' then array['service_done', 'account_secured']
    else array['received', 'matches_description']
  end;
$$;

create or replace function private.order_snapshot_extras()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  new.listing_snapshot := coalesce(new.listing_snapshot, '{}'::jsonb) || jsonb_build_object(
    'description', (select l.description from public.listings l where l.id = new.listing_id),
    'cover_path', (select l.cover_path from public.listings l where l.id = new.listing_id),
    'specs', (select to_jsonb(a) - 'listing_id' from public.account_specs a where a.listing_id = new.listing_id));
  return new;
end $$;
create or replace trigger orders_snapshot_extras before insert on public.orders
  for each row execute function private.order_snapshot_extras();

do $$
declare def text := pg_get_functiondef('public.set_listing_player_id(uuid, text)'::regprocedure);
begin
  if position('on conflict (listing_id) do update set player_id = excluded.player_id, updated_at = now();' in def) = 0 then
    raise exception 'set_listing_player_id changed';
  end if;
  execute replace(def, 'on conflict (listing_id) do update set player_id = excluded.player_id, updated_at = now();',
    'on conflict (listing_id) do update set player_id = excluded.player_id, updated_at = now();
  if prev is not null and prev <> pid then
    update public.listings set ownership_verified = false where id = l.id and ownership_verified;
    update private.listing_ownership set status = ''code_issued'', proof_path = null where listing_id = l.id and status in (''pending'', ''verified'');
  end if;');
end $$;

create table if not exists public.user_blocks (
  blocker uuid not null references public.profiles(id) on delete cascade,
  blocked uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.user_blocks enable row level security;
create policy user_blocks_own on public.user_blocks for select using (blocker = (select auth.uid()));
create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked);

-- The other side of a conversation for the caller (buyer ↔ store owner).
create or replace function private.conversation_other(p_conversation_id uuid, p_uid uuid)
returns uuid language sql stable security definer set search_path to '' as $$
  select case when c.buyer_id = p_uid then s.owner_id else c.buyer_id end
  from public.conversations c join public.stores s on s.id = c.store_id
  where c.id = p_conversation_id and (c.buyer_id = p_uid or s.owner_id = p_uid);
$$;

create or replace function public.set_conversation_block(p_conversation_id uuid, p_block boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare uid uuid := private.require_user(); other uuid := private.conversation_other(p_conversation_id, uid);
begin
  if other is null then raise exception 'not your conversation' using errcode = 'insufficient_privilege', hint = 'invalid_input'; end if;
  if p_block then
    insert into public.user_blocks (blocker, blocked) values (uid, other) on conflict do nothing;
  else
    delete from public.user_blocks where blocker = uid and blocked = other;
  end if;
end $$;

create or replace function public.conversation_block_state(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  with me as (select (select auth.uid()) as uid),
  o as (select private.conversation_other(p_conversation_id, (select uid from me)) as other)
  select jsonb_build_object(
    'i_blocked', exists (select 1 from public.user_blocks b, me, o where b.blocker = me.uid and b.blocked = o.other),
    'blocked_me', exists (select 1 from public.user_blocks b, me, o where b.blocker = o.other and b.blocked = me.uid));
$$;
revoke all on function public.set_conversation_block(uuid, boolean), public.conversation_block_state(uuid) from public, anon;
grant execute on function public.set_conversation_block(uuid, boolean), public.conversation_block_state(uuid) to authenticated;

create or replace function private.blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.user_blocks x where (x.blocker = a and x.blocked = b) or (x.blocker = b and x.blocked = a));
$$;

create or replace function private.before_message_insert()
returns trigger language plpgsql set search_path to '' as $$
declare
  result record;
  open_order boolean;
  other uuid;
begin
  new.created_at := now();
  new.kind := case
    when new.sender_id is null then 'system'
    when not private.is_conversation_member(new.conversation_id) and private.is_admin() then 'support'
    else 'user'
  end;
  if new.kind = 'user' then
    other := private.conversation_other(new.conversation_id, new.sender_id);
    if other is not null and private.blocked_between(other, new.sender_id) then
      raise exception 'blocked' using errcode = 'insufficient_privilege', hint = 'conversation_blocked';
    end if;
  end if;
  -- Contact details pass only while an order in this conversation is open.
  select exists (
    select 1 from public.orders o
    where o.conversation_id = new.conversation_id
      and o.status in ('paid', 'accepted', 'delivered', 'disputed')
  ) into open_order;
  if new.kind = 'user' and not open_order then
    select * into result from private.redact_contact_info(new.body);
    new.body := result.redacted;
    new.contained_contact_info := result.changed;
  else
    new.contained_contact_info := false;
  end if;
  return new;
end;
$$;

do $$
declare def text := pg_get_functiondef('public.usdt_auto_decide'::regproc);
  v_old text := $q$    if bound_to is not null and bound_to <> t.user_id then
      p_decision := 'review';
      p_note := 'sender_tied_to_another_user';
    end if;$q$;
begin
  if position(v_old in def) = 0 then raise exception 'usdt_auto_decide changed'; end if;
  execute replace(def, v_old, $q$    -- Sending addresses are not tied to one user any more: exchanges send from shared addresses.
    -- bound_to is still recorded below for the admin's reference.$q$);
end $$;
