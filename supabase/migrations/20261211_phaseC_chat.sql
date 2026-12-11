-- Phase C (review fixes): chat read state and quieter message notifications.
-- conversation_reads keeps when each member last opened a conversation; unread counts come from
-- it. A new message creates a notification only if the recipient has no unread «new message»
-- notification for that conversation yet (one per conversation instead of one per message).

create table if not exists public.conversation_reads (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
alter table public.conversation_reads enable row level security;
create policy conversation_reads_own on public.conversation_reads for select using (user_id = (select auth.uid()));

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare uid uuid := private.require_user();
begin
  if private.conversation_other(p_conversation_id, uid) is null then return; end if;
  insert into public.conversation_reads (conversation_id, user_id, last_read_at) values (p_conversation_id, uid, now())
  on conflict (conversation_id, user_id) do update set last_read_at = now();
  update public.notifications set read_at = now()
  where user_id = uid and kind = 'new_message' and read_at is null and payload ->> 'conversation_id' = p_conversation_id::text;
end $$;

create or replace function public.my_unread_counts()
returns table (conversation_id uuid, unread integer) language sql stable security definer set search_path to '' as $$
  select m.conversation_id, count(*)::int
  from public.conversations c
  join public.stores s on s.id = c.store_id
  join public.messages m on m.conversation_id = c.id
  left join public.conversation_reads r on r.conversation_id = c.id and r.user_id = (select auth.uid())
  where (c.buyer_id = (select auth.uid()) or s.owner_id = (select auth.uid()))
    and m.sender_id is distinct from (select auth.uid())
    and m.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz)
  group by m.conversation_id;
$$;
revoke all on function public.mark_conversation_read(uuid), public.my_unread_counts() from public, anon;
grant execute on function public.mark_conversation_read(uuid), public.my_unread_counts() to authenticated;
create index if not exists messages_conv_created_idx on public.messages (conversation_id, created_at);

create or replace function private.after_message_insert()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  conv record;
begin
  update public.conversations set last_message_at = new.created_at
  where id = new.conversation_id
  returning buyer_id, store_id into conv;

  insert into public.notifications (user_id, kind, payload)
  select r, 'new_message', jsonb_build_object('conversation_id', new.conversation_id)
  from (select conv.buyer_id as r union select s.owner_id from public.stores s where s.id = conv.store_id) t
  where r is distinct from new.sender_id
    and not exists (select 1 from public.notifications n where n.user_id = t.r and n.kind = 'new_message' and n.read_at is null
                    and n.payload ->> 'conversation_id' = new.conversation_id::text);
  return null;
end;
$$;

-- «آخر ظهور» instead of a fake «متصل الآن»: the app touches the owner's store at most every 5 minutes.
alter table public.stores add column if not exists last_active_at timestamptz;
create or replace function public.touch_activity()
returns void language sql security definer set search_path to '' as $$
  update public.stores set last_active_at = now()
  where owner_id = (select auth.uid()) and (last_active_at is null or last_active_at < now() - interval '5 minutes');
$$;
revoke all on function public.touch_activity() from public, anon;
grant execute on function public.touch_activity() to authenticated;

-- Favorites: one toggle (the table only allows read/delete directly).
create or replace function public.toggle_favorite(p_listing_id uuid)
returns boolean language plpgsql security definer set search_path to '' as $$
declare uid uuid := private.require_user();
begin
  if exists (select 1 from public.favorites where user_id = uid and listing_id = p_listing_id) then
    delete from public.favorites where user_id = uid and listing_id = p_listing_id;
    return false;
  end if;
  insert into public.favorites (user_id, listing_id) values (uid, p_listing_id);
  return true;
end $$;
revoke all on function public.toggle_favorite(uuid) from public, anon;
grant execute on function public.toggle_favorite(uuid) to authenticated;

-- The seller sees where their identity check stands (pending / approved / rejected).
create or replace function public.my_verification_status()
returns text language sql stable security definer set search_path to '' as $$
  select v.status::text from private.store_verifications v
  join public.stores s on s.id = v.store_id
  where s.owner_id = (select auth.uid());
$$;
revoke all on function public.my_verification_status() from public, anon;
grant execute on function public.my_verification_status() to authenticated;
