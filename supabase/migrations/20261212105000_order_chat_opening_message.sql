-- Opening system message in the order's conversation, written when an order is created.
-- System messages do not raise a "new message" notification (the order already notifies).
-- Tested in a rolled-back run: kind=system, sender null, notif_after_system=0, notif_after_seller_msg=1.
-- Rollback: drop trigger z_order_started_message on public.orders; drop function private.order_started_message();
--           and remove "new.kind <> 'system' and " from private.after_message_insert.

create or replace function private.order_started_message() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if new.conversation_id is null then return null; end if;
  begin
    insert into public.messages (conversation_id, sender_id, body)
    values (new.conversation_id, null,
      'بدأ طلب شراء جديد ' || new.number || '، ' || coalesce(nullif(left(new.listing_snapshot ->> 'title', 120), ''), 'منتج')
      || '. هذه محادثة الطلب: اتفقا هنا على التسليم، ولا تتبادلا أرقاماً أو حسابات تواصل خارج إنزال.');
  exception when others then null; -- a chat hiccup must never block a paid order
  end;
  return null;
end $f$;
revoke all on function private.order_started_message() from public, anon, authenticated;

do $m$
declare def text; a text := 'where r is distinct from new.sender_id'; b text := 'where new.kind <> ''system'' and r is distinct from new.sender_id';
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'after_message_insert';
  if position(b in def) = 0 then
    if position(a in def) = 0 then raise exception 'pattern missing'; end if;
    execute replace(def, a, b);
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'z_order_started_message' and tgrelid = 'public.orders'::regclass) then
    create trigger z_order_started_message after insert on public.orders for each row execute function private.order_started_message();
  end if;
end $m$;
