-- A chat message may only attach files the sender uploaded into this same conversation's folder
-- in the chat-media bucket (path <sender>/<conversation>/<uuid>.<ext>), and the file must exist.
-- System messages (no sender) are not checked.
-- Rollback: drop trigger messages_attachments_guard on public.messages; drop function private.message_attachments_guard();
create or replace function private.message_attachments_guard()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare p text;
begin
  if new.sender_id is null or coalesce(cardinality(new.attachment_paths), 0) = 0 then
    return new;
  end if;
  foreach p in array new.attachment_paths loop
    if p is null
       or p !~ ('^' || new.sender_id::text || '/' || new.conversation_id::text || '/[0-9a-f-]{36}\.[a-z0-9]{2,5}$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'chat-media' and o.name = p) then
      raise exception 'invalid attachment' using errcode = 'check_violation', hint = 'invalid_attachment';
    end if;
  end loop;
  return new;
end $function$;

revoke all on function private.message_attachments_guard() from public, anon, authenticated;

drop trigger if exists messages_attachments_guard on public.messages;
create trigger messages_attachments_guard before insert on public.messages
  for each row execute function private.message_attachments_guard();
