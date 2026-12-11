-- «مسوداتي» in the bot: how many drafts are waiting in the app for this Telegram chat's store.
-- Rollback: drop function public.bot_chat_drafts(bigint).
create or replace function public.bot_chat_drafts(p_chat_id bigint)
returns table (pending int, latest timestamptz)
language sql stable security definer set search_path = '' as $$
  select count(*)::int, max(d.created_at)
  from private.telegram_links l
  join private.listing_drafts d on d.store_id = l.store_id and d.owner_id = l.owner_id and d.status = 'pending'
  where l.chat_id = p_chat_id;
$$;
revoke all on function public.bot_chat_drafts(bigint) from public, anon, authenticated;
grant execute on function public.bot_chat_drafts(bigint) to service_role;
