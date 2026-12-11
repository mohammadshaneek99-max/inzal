-- Phase 3: mandatory inspection checklist before confirming, and «دعم إنزال» joining the
-- order's conversation when a dispute opens.

-- 1. Inspection checklist ---------------------------------------------------------------
alter table public.orders
  add column if not exists inspection_checklist text[],
  add column if not exists inspected_at timestamptz;

-- The items a buyer must tick before confirming, by how the order is delivered.
-- Keys must match the app (src/data/escrow.ts).
create or replace function private.required_checklist(p_method public.delivery_method)
returns text[] language sql immutable set search_path to '' as $$
  select case p_method
    when 'account_handover' then array['specs_match', 'password_changed', 'links_unbound']
    when 'service_session' then array['service_done', 'account_secured']
    else array['received', 'matches_description']
  end;
$$;
grant execute on function private.required_checklist(public.delivery_method) to authenticated;

drop function if exists public.buyer_confirm_order(uuid);
create function public.buyer_confirm_order(p_order_id uuid, p_checklist text[] default null)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  o public.orders := private.lock_order(p_order_id);
begin
  if o.buyer_id <> uid or o.status <> 'delivered' then
    raise exception 'order cannot be confirmed' using errcode = 'check_violation', hint = 'order_state';
  end if;
  if p_checklist is null or not (p_checklist @> private.required_checklist(o.delivery_method)) then
    raise exception 'inspection checklist incomplete' using errcode = 'check_violation', hint = 'checklist_required';
  end if;
  update public.orders set inspection_checklist = p_checklist, inspected_at = now() where id = o.id;
  perform private.settle_order(o, o.total);
end;
$$;
revoke all on function public.buyer_confirm_order(uuid, text[]) from public, anon;
grant execute on function public.buyer_confirm_order(uuid, text[]) to authenticated;

-- 2. Support in the order conversation -------------------------------------------------
alter table public.conversations add column if not exists support_joined_at timestamptz;
alter table public.messages alter column sender_id drop not null;
alter table public.messages add column if not exists kind text not null default 'user'
  check (kind in ('user', 'support', 'system'));

-- The kind is decided here, never by the client: no sender means a system note (only
-- server functions can insert those), an admin outside the conversation is support.
create or replace function private.before_message_insert()
returns trigger language plpgsql set search_path to '' as $$
declare
  result record;
begin
  select * into result from private.redact_contact_info(new.body);
  new.body := result.redacted;
  new.contained_contact_info := result.changed;
  new.created_at := now();
  new.kind := case
    when new.sender_id is null then 'system'
    when not private.is_conversation_member(new.conversation_id) and private.is_admin() then 'support'
    else 'user'
  end;
  return new;
end;
$$;

-- Notify both sides about anything they did not send themselves.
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
  where r is distinct from new.sender_id;
  return null;
end;
$$;

-- Support (an admin) may write in a conversation once it has joined it for a dispute.
drop policy if exists messages_send on public.messages;
create policy messages_send on public.messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and not (select private.is_current_user_banned())
  and (
    (private.is_conversation_member(conversation_id)
     and exists (select 1 from public.conversations c join public.stores s on s.id = c.store_id
                 where c.id = messages.conversation_id and s.status = 'active'))
    or ((select private.is_admin())
        and exists (select 1 from public.conversations c
                    where c.id = messages.conversation_id and c.support_joined_at is not null))
  )
);

create or replace function public.open_dispute(p_order_id uuid, p_reason text, p_evidence_paths text[] default '{}')
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  o public.orders := private.lock_order(p_order_id);
begin
  if o.buyer_id <> uid then
    raise exception 'not your order' using errcode = 'insufficient_privilege', hint = 'order_state';
  end if;
  if not (o.status in ('accepted', 'delivered')
          or (o.status = 'completed' and o.dispute_until > now())) then
    raise exception 'order cannot be disputed' using errcode = 'check_violation', hint = 'dispute_closed';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 10 then
    raise exception 'describe the problem' using errcode = 'check_violation', hint = 'reason_required';
  end if;

  -- 'disputed' freezes the money: the timers only auto-confirm 'delivered' orders and only
  -- release 'completed' ones, so nothing moves until an admin resolves it.
  update public.orders set status = 'disputed', disputed_at = now(), dispute_reason = trim(p_reason),
    dispute_evidence_paths = coalesce(p_evidence_paths, '{}')
  where id = o.id;

  if o.conversation_id is not null then
    update public.conversations set support_joined_at = coalesce(support_joined_at, now()) where id = o.conversation_id;
    insert into public.messages (conversation_id, sender_id, body)
    values (o.conversation_id, null,
            'انفتح نزاع على الطلب ' || o.number || ' وانضم «دعم إنزال» للمحادثة. المبلغ مجمّد لحد ما ينحل النزاع.');
  end if;

  insert into public.notifications (user_id, kind, payload)
  values (private.store_owner(o.store_id), 'dispute_update',
          jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'opened'));
  insert into public.notifications (user_id, kind, payload)
  select p.id, 'dispute_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'opened')
  from public.profiles p where p.role = 'admin';
end;
$$;
