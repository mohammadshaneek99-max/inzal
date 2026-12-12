-- Chats redesign: per-person chat settings (pin, mute, hide from my list), the active-order panel in a
-- chat (progress, deadline, buyer delivery info for the seller), order reminders with admin-set
-- intervals, the active-orders strip above the chat list, the profile behind the chat header, and a
-- private team chat for a store's owner and assistants.
-- Every function here is new (checked before writing); the three replaced ones are named below.

-- 1. Per-person chat settings. Hiding keeps every message: the chat comes back on the next message.
create table public.conversation_prefs (
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  pinned boolean not null default false,
  muted boolean not null default false,
  hidden_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, conversation_id)
);
alter table public.conversation_prefs enable row level security;
create policy conversation_prefs_own on public.conversation_prefs for select to authenticated
  using (user_id = (select auth.uid()));

create function public.set_conversation_pref(p_conversation_id uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user();
begin
  if not private.is_conversation_member(p_conversation_id) then
    raise exception 'not your conversation' using errcode = 'insufficient_privilege', hint = 'invalid_input';
  end if;
  if p_action not in ('pin', 'unpin', 'mute', 'unmute', 'hide', 'unhide') then
    raise exception 'bad action' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  insert into public.conversation_prefs as c (user_id, conversation_id, pinned, muted, hidden_at)
  values (uid, p_conversation_id, p_action = 'pin', p_action = 'mute', case when p_action = 'hide' then now() end)
  on conflict (user_id, conversation_id) do update set
    pinned = case p_action when 'pin' then true when 'unpin' then false when 'hide' then false else c.pinned end,
    muted = case p_action when 'mute' then true when 'unmute' then false else c.muted end,
    hidden_at = case p_action when 'hide' then now() when 'unhide' then null else c.hidden_at end,
    updated_at = now();
end $$;
revoke all on function public.set_conversation_pref(uuid, text) from public, anon;
grant execute on function public.set_conversation_pref(uuid, text) to authenticated;

-- Replaced (same body as before + one line): a muted chat sends no «new message» notification.
create or replace function private.after_message_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  conv record;
begin
  update public.conversations set last_message_at = new.created_at
  where id = new.conversation_id
  returning buyer_id, store_id into conv;

  insert into public.notifications (user_id, kind, payload)
  select r, 'new_message', jsonb_build_object('conversation_id', new.conversation_id)
  from (select conv.buyer_id as r union select s.owner_id from public.stores s where s.id = conv.store_id union select sm.user_id from public.store_members sm where sm.store_id = conv.store_id) t
  where new.kind <> 'system' and r is distinct from new.sender_id
    and not exists (select 1 from public.conversation_prefs cp where cp.user_id = t.r and cp.conversation_id = new.conversation_id and cp.muted)
    and not exists (select 1 from public.notifications n where n.user_id = t.r and n.kind = 'new_message' and n.read_at is null
                    and n.payload ->> 'conversation_id' = new.conversation_id::text);
  return null;
end;
$$;

-- 2. Reminder intervals, set by the admin (hours): buyer → seller while waiting, seller → buyer after delivery.
do $c$ begin
  if exists (select 1 from pg_constraint where conname = 'site_config_key_check' and conrelid = 'public.site_config'::regclass) then
    execute 'alter table public.site_config ' || 'drop constraint site_config_key_check';
  end if;
  alter table public.site_config add constraint site_config_key_check check (key = any (array['home_layout', 'theme', 'chat_reminders']));
end $c$;
insert into public.site_config (key, value) values ('chat_reminders', '{"buyer_hours": 3, "seller_hours": 12}') on conflict (key) do nothing;

-- Replaced: adds the «chat_reminders» key (whole hours, 1 to 72); the other keys are unchanged.
create or replace function public.admin_set_site_config(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare admin_id uuid := private.require_admin(); e jsonb; ids text[] := '{}'; k text; old jsonb;
begin
  if p_key = 'home_layout' then
    if jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 12 then
      raise exception 'bad layout' using errcode = 'check_violation', hint = 'invalid_input';
    end if;
    for e in select * from jsonb_array_elements(p_value) loop
      if jsonb_typeof(e) <> 'object'
         or not (e ->> 'id' = any (array['balance', 'banners', 'sections', 'stores', 'offers', 'how']))
         or e ->> 'id' = any (ids)
         or jsonb_typeof(e -> 'on') is distinct from 'boolean'
         or (e ? 'count' and (jsonb_typeof(e -> 'count') <> 'number' or (e ->> 'count')::numeric not between 1 and 10))
         or (e ? 'columns' and (e ->> 'columns') not in ('3', '4')) then
        raise exception 'bad layout' using errcode = 'check_violation', hint = 'invalid_input';
      end if;
      ids := ids || (e ->> 'id');
    end loop;
  elsif p_key = 'theme' then
    if jsonb_typeof(p_value) <> 'object' then
      raise exception 'bad theme' using errcode = 'check_violation', hint = 'invalid_input';
    end if;
    for k in select jsonb_object_keys(p_value) loop
      if not (k = any (array['primary', 'gold', 'bg', 'surface', 'text', 'success', 'danger']))
         or coalesce(p_value ->> k, '') !~ '^#[0-9A-Fa-f]{6}$' then
        raise exception 'bad theme' using errcode = 'check_violation', hint = 'invalid_input';
      end if;
    end loop;
  elsif p_key = 'chat_reminders' then
    if jsonb_typeof(p_value) <> 'object'
       or (select count(*) from jsonb_object_keys(p_value)) <> 2
       or jsonb_typeof(p_value -> 'buyer_hours') is distinct from 'number'
       or jsonb_typeof(p_value -> 'seller_hours') is distinct from 'number'
       or (p_value ->> 'buyer_hours')::numeric not in (select generate_series(1, 72))
       or (p_value ->> 'seller_hours')::numeric not in (select generate_series(1, 72)) then
      raise exception 'bad reminders' using errcode = 'check_violation', hint = 'reminder_hours_invalid';
    end if;
  else
    raise exception 'bad key' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  select value into old from public.site_config where key = p_key;
  insert into public.site_config (key, value, updated_at, updated_by) values (p_key, p_value, now(), admin_id)
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = admin_id;
  perform private.audit('site_config.set', 'site_config', p_key, jsonb_build_object('before', old, 'after', p_value));
end $$;

create table private.order_reminders (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  side text not null check (side in ('buyer', 'seller')),
  sent_by uuid not null references public.profiles(id) on delete cascade,
  sent_at timestamptz not null default now()
);
create index order_reminders_order on private.order_reminders (order_id, side, sent_at desc);

create function private.reminder_hours(p_side text) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value ->> (p_side || '_hours'))::integer from public.site_config where key = 'chat_reminders'),
                  case when p_side = 'buyer' then 3 else 12 end);
$$;

-- Who may remind now: the buyer while waiting for delivery, the seller's side after delivering.
create function private.order_remind_state(p_order public.orders, p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_side text; last_at timestamptz; hrs integer; next_at timestamptz;
begin
  if p_uid = p_order.buyer_id and p_order.status in ('paid', 'accepted') then v_side := 'buyer';
  elsif p_uid <> p_order.buyer_id and private.acts_for_store(p_order.store_id, p_uid) and p_order.status = 'delivered' then v_side := 'seller';
  else return jsonb_build_object('allowed', false);
  end if;
  hrs := private.reminder_hours(v_side);
  select max(sent_at) into last_at from private.order_reminders r where r.order_id = p_order.id and r.side = v_side;
  next_at := case when last_at is null then null else last_at + make_interval(hours => hrs) end;
  return jsonb_build_object('allowed', true, 'side', v_side, 'hours', hrs, 'last_at', last_at,
                            'next_at', case when next_at > now() then next_at end);
end $$;

create function public.remind_order(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); o public.orders; st jsonb; v_side text;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'no order' using errcode = 'no_data_found', hint = 'invalid_input'; end if;
  st := private.order_remind_state(o, uid);
  if not (st ->> 'allowed')::boolean then
    raise exception 'cannot remind' using errcode = 'insufficient_privilege', hint = 'reminder_not_allowed';
  end if;
  if st ->> 'next_at' is not null then
    raise exception 'too soon' using errcode = 'check_violation', hint = 'reminder_too_soon';
  end if;
  v_side := st ->> 'side';
  insert into private.order_reminders (order_id, side, sent_by) values (o.id, v_side, uid);
  if o.conversation_id is not null then
    insert into public.messages (conversation_id, sender_id, body) values (o.conversation_id, null,
      case when v_side = 'buyer'
        then 'ذكّر المشتري البائعَ بالطلب ' || o.number || '. ما زال بانتظار التسليم.'
        else 'ذكّر البائع المشتريَ بفحص الطلب ' || o.number || ' وتأكيد الاستلام من صفحة الطلب.' end);
  end if;
  insert into public.notifications (user_id, kind, payload)
  select t.r, 'order_update', jsonb_build_object('number', o.number, 'reminder', v_side, 'conversation_id', o.conversation_id)
  from (
    select o.buyer_id as r where v_side = 'seller'
    union select s.owner_id from public.stores s where s.id = o.store_id and v_side = 'buyer'
    union select m.user_id from public.store_members m where m.store_id = o.store_id and v_side = 'buyer'
  ) t where t.r is distinct from uid;
  return private.order_remind_state(o, uid);
end $$;
revoke all on function public.remind_order(uuid) from public, anon;
grant execute on function public.remind_order(uuid) to authenticated;

-- 3. The order card inside a chat: the newest open order, its deadline, reminders, and (for the
-- seller's side) the buyer's delivery details. The buyer's Player ID is only the one typed into
-- this paid order for delivery.
create function public.chat_order_panel(p_conversation_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); o public.orders; seller boolean; buyer jsonb;
begin
  if uid is null or not private.is_conversation_member(p_conversation_id) then return null; end if;
  select * into o from public.orders where conversation_id = p_conversation_id
    and status in ('paid', 'accepted', 'delivered', 'disputed') order by created_at desc limit 1;
  if not found then return null; end if;
  seller := uid <> o.buyer_id;
  if seller then
    select jsonb_build_object(
      'player_uid', o.player_uid,
      'game_name', pi.game_name, 'level', pi.level,
      'verified', private.kyc_approved(o.buyer_id),
      'purchases', (select count(*) from public.orders x where x.buyer_id = o.buyer_id and x.status = 'completed'),
      'disputes', (select count(*) from public.orders x where x.buyer_id = o.buyer_id and x.disputed_at is not null),
      'since', p.created_at)
    into buyer
    from public.profiles p left join private.player_identity pi on pi.user_id = p.id
    where p.id = o.buyer_id;
  end if;
  return jsonb_build_object(
    'id', o.id, 'number', o.number, 'status', o.status, 'role', case when seller then 'seller' else 'buyer' end,
    'listing_id', o.listing_id, 'title', o.listing_snapshot ->> 'title', 'cover_path', o.listing_snapshot ->> 'cover_path',
    'category', o.listing_snapshot ->> 'category', 'total', o.total, 'quantity', o.quantity,
    'deadline', case o.status when 'paid' then o.accept_deadline when 'accepted' then o.deliver_deadline
                              when 'delivered' then o.auto_complete_at end,
    'remind', private.order_remind_state(o, uid),
    'buyer', buyer);
end $$;
revoke all on function public.chat_order_panel(uuid) from public, anon;
grant execute on function public.chat_order_panel(uuid) to authenticated;

-- 4. The strip above the chat list: every open order of mine, as buyer or for my store.
create function public.my_active_orders()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select o.id, o.number, o.status, o.conversation_id, o.created_at,
      case when o.buyer_id = (select auth.uid()) then 'buyer' else 'seller' end as role,
      o.listing_snapshot ->> 'title' as title, o.listing_snapshot ->> 'cover_path' as cover_path, o.listing_snapshot ->> 'category' as category,
      case when o.buyer_id = (select auth.uid()) then s.name else coalesce(p.display_name, 'مشترٍ') end as peer,
      case o.status when 'paid' then o.accept_deadline when 'accepted' then o.deliver_deadline
                    when 'delivered' then o.auto_complete_at end as deadline
    from public.orders o
    join public.stores s on s.id = o.store_id
    left join public.profiles p on p.id = o.buyer_id
    where o.status in ('paid', 'accepted', 'delivered', 'disputed')
      and (o.buyer_id = (select auth.uid()) or o.store_id = (select private.my_work_store_id()))
    order by o.created_at desc limit 20
  ) x;
$$;
revoke all on function public.my_active_orders() from public, anon;
grant execute on function public.my_active_orders() to authenticated;

-- 5. The profile behind a chat's header. The buyer sees the store (the app loads the store's public
-- page data); the store's side sees the buyer as a person. Only people in this chat can ask.
create function public.conversation_peer_profile(p_conversation_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); c public.conversations; i_buyer boolean; person jsonb; other uuid;
begin
  if uid is null or not private.is_conversation_member(p_conversation_id) then return null; end if;
  select * into c from public.conversations where id = p_conversation_id;
  i_buyer := c.buyer_id = uid;
  other := private.conversation_other(p_conversation_id, uid);
  if not i_buyer then
    select jsonb_build_object(
      'id', p.id, 'name', coalesce(p.display_name, 'مشترٍ'), 'avatar_url', p.avatar_url, 'since', p.created_at,
      'verified', private.kyc_approved(p.id),
      'purchases', (select count(*) from public.orders x where x.buyer_id = p.id and x.status = 'completed'),
      'disputes', (select count(*) from public.orders x where x.buyer_id = p.id and x.disputed_at is not null),
      'game_name', pi.game_name, 'level', pi.level,
      'store', (select jsonb_build_object('id', s.id, 'name', s.name) from public.stores s where s.owner_id = p.id and s.status = 'active'))
    into person
    from public.profiles p left join private.player_identity pi on pi.user_id = p.id
    where p.id = c.buyer_id;
  end if;
  return jsonb_build_object(
    'kind', case when i_buyer then 'store' else 'person' end,
    'store_id', c.store_id,
    'person', person,
    'pinned', coalesce((select pinned from public.conversation_prefs where user_id = uid and conversation_id = c.id), false),
    'muted', coalesce((select muted from public.conversation_prefs where user_id = uid and conversation_id = c.id), false),
    'i_blocked', exists (select 1 from public.user_blocks b where b.blocker = uid and b.blocked = other),
    'media', (select count(*) from public.messages m where m.conversation_id = c.id and cardinality(m.attachment_paths) > 0),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('number', o.number, 'title', o.listing_snapshot ->> 'title',
                                 'status', o.status, 'total', o.total, 'created_at', o.created_at) order by o.created_at desc)
                        from (select * from public.orders o where o.buyer_id = c.buyer_id and o.store_id = c.store_id
                              order by created_at desc limit 10) o), '[]'::jsonb));
end $$;
revoke all on function public.conversation_peer_profile(uuid) from public, anon;
grant execute on function public.conversation_peer_profile(uuid) to authenticated;

-- 6. Team chat: one private room per store for its owner and assistants.
create table public.team_messages (
  id bigint generated always as identity primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index team_messages_store on public.team_messages (store_id, id desc);
alter table public.team_messages enable row level security;
create policy team_messages_read on public.team_messages for select to authenticated
  using (store_id = (select private.my_work_store_id()));
create policy team_messages_send on public.team_messages for insert to authenticated
  with check (store_id = (select private.my_work_store_id()) and sender_id = (select auth.uid())
              and private.acts_for_store(store_id, (select auth.uid())));
create trigger b_mask_offensive before insert on public.team_messages for each row execute function private.mask_offensive_trigger();
create trigger team_messages_rate_limit before insert on public.team_messages for each row execute function private.rate_limit_trigger('team_message', '40', '1 minute');
create function private.team_message_defaults() returns trigger language plpgsql set search_path = '' as $$
begin new.created_at := now(); new.sender_id := (select auth.uid()); return new; end $$;
create trigger a_team_message_defaults before insert on public.team_messages for each row execute function private.team_message_defaults();
alter publication supabase_realtime add table public.team_messages;

-- Replaced (one branch added for team messages); the other branches are unchanged.
create or replace function private.mask_offensive_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name in ('messages', 'team_messages') then
    new.body := private.mask_offensive(new.body);
  elsif tg_table_name = 'listings' then
    new.title := private.mask_offensive(new.title);
    new.description := private.mask_offensive(new.description);
  elsif tg_table_name = 'stores' then
    new.name := private.mask_offensive(new.name);
    new.bio := private.mask_offensive(new.bio);
  elsif tg_table_name = 'profiles' then
    new.display_name := private.mask_offensive(new.display_name);
  end if;
  return new;
end $$;

create table public.team_reads (
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, store_id)
);
alter table public.team_reads enable row level security;
create policy team_reads_own on public.team_reads for select to authenticated using (user_id = (select auth.uid()));

-- My store's team: who is in it, the last message and how many I haven't read. Null without a store.
create function public.my_team_info()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); sid uuid := private.my_work_store_id(); last_read timestamptz;
begin
  if uid is null or sid is null then return null; end if;
  select last_read_at into last_read from public.team_reads where user_id = uid and store_id = sid;
  return (select jsonb_build_object(
    'store_id', s.id, 'store_name', s.name,
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.display_name, 'عضو'), 'owner', p.id = s.owner_id)
                                          order by p.id = s.owner_id desc), '[]'::jsonb)
                from public.profiles p where p.id = s.owner_id or p.id in (select m.user_id from public.store_members m where m.store_id = s.id)),
    'last', (select jsonb_build_object('body', t.body, 'at', t.created_at) from public.team_messages t where t.store_id = s.id order by t.id desc limit 1),
    'unread', (select count(*) from public.team_messages t where t.store_id = s.id and t.sender_id <> uid
               and t.created_at > coalesce(last_read, '-infinity'::timestamptz)))
    from public.stores s where s.id = sid);
end $$;
revoke all on function public.my_team_info() from public, anon;
grant execute on function public.my_team_info() to authenticated;

create function public.mark_team_read()
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); sid uuid := private.my_work_store_id();
begin
  if sid is null then return; end if;
  insert into public.team_reads (user_id, store_id, last_read_at) values (uid, sid, now())
  on conflict (user_id, store_id) do update set last_read_at = now();
end $$;
revoke all on function public.mark_team_read() from public, anon;
grant execute on function public.mark_team_read() to authenticated;

-- New tables get no default grants here: reads go through RLS, writes through the functions above
-- (team messages are inserted directly, checked by their policy).
grant select on public.conversation_prefs to authenticated;
grant select on public.team_reads to authenticated;
grant select, insert on public.team_messages to authenticated;
