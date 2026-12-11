-- Phase 8: chat quality.
-- Reply to a message (must be in the same conversation), «seen» ticks from the other side's last
-- read time, and support tickets update live (realtime, still limited by their read rules).
-- «يكتب الآن» uses an ephemeral realtime broadcast and stores nothing.
alter table public.messages add column if not exists reply_to bigint references public.messages(id) on delete set null;
grant insert (reply_to) on public.messages to authenticated;

create or replace function private.message_reply_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.reply_to is not null and not exists (
    select 1 from public.messages m where m.id = new.reply_to and m.conversation_id = new.conversation_id) then
    new.reply_to := null;
  end if;
  return new;
end;
$$;
revoke all on function private.message_reply_guard() from public, anon, authenticated;
drop trigger if exists messages_reply_guard on public.messages;
create trigger messages_reply_guard before insert on public.messages for each row execute function private.message_reply_guard();

create or replace function public.conversation_peer_read(p_conversation uuid)
returns timestamptz language plpgsql stable security definer set search_path to '' as $$
declare
  uid uuid := (select auth.uid());
  c public.conversations;
  owner uuid;
  peer uuid;
begin
  select * into c from public.conversations where id = p_conversation;
  if not found then return null; end if;
  select s.owner_id into owner from public.stores s where s.id = c.store_id;
  if uid = c.buyer_id then peer := owner; elsif uid = owner then peer := c.buyer_id; else return null; end if;
  return (select r.last_read_at from public.conversation_reads r where r.conversation_id = p_conversation and r.user_id = peer);
end;
$$;
revoke execute on function public.conversation_peer_read(uuid) from public, anon;
grant execute on function public.conversation_peer_read(uuid) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'support_messages') then
    alter publication supabase_realtime add table public.support_messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'conversation_reads') then
    alter publication supabase_realtime add table public.conversation_reads;
  end if;
end $$;

-- Rollback: drop the trigger, both functions and messages.reply_to; remove the two tables from supabase_realtime.
