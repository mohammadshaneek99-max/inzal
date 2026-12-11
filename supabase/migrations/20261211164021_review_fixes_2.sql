-- Review fixes, batch 1, part 2: disputes, order timers, Apple ban queue.
--   7. A dispute the admin already ruled on (resolved_by set) can't be opened again.
--   8. process_order_timers: every reminder runs in its own sub-transaction (one failing
--      notification no longer rolls back refunds, auto-confirms and payouts), and each step
--      handles at most 200 orders per run.
--   9. apple_bit_queue: rows are claimed, then deleted only after Apple accepted them
--      (apple_bit_queue_ack); a crash mid-batch leaves them to be retried after 10 minutes.
-- Rollback: restore open_dispute and process_order_timers from 20261211063204_phaseA_orders.sql and
--   apple_bit_queue_take from 20261211100007_apple_token_binding.sql; drop apple_bit_queue_ack and claimed_at.

create or replace function public.open_dispute(p_order_id uuid, p_reason text, p_evidence_paths text[] default '{}'::text[])
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  uid uuid := private.require_user();
  o public.orders := private.lock_order(p_order_id);
begin
  perform private.rate_limit('open_dispute', 10, '1 day');
  if o.buyer_id <> uid then
    raise exception 'not your order' using errcode = 'insufficient_privilege', hint = 'order_state';
  end if;
  if o.resolved_by is not null then
    raise exception 'dispute already decided' using errcode = 'check_violation', hint = 'dispute_closed';
  end if;
  if not (o.status in ('accepted', 'delivered')
          or (o.status = 'completed' and o.dispute_until > now())) then
    raise exception 'order cannot be disputed' using errcode = 'check_violation', hint = 'dispute_closed';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 10 then
    raise exception 'describe the problem' using errcode = 'check_violation', hint = 'reason_required';
  end if;

  update public.orders set status = 'disputed', disputed_at = now(), dispute_reason = trim(p_reason),
    dispute_evidence_paths = private.check_evidence(p_evidence_paths, uid)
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
$function$;

create or replace function public.process_order_timers()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  o public.orders;
  expired integer := 0;
  confirmed integer := 0;
  released integer := 0;
  reminded integer := 0;
  failed integer := 0;
begin
  for o in select * from public.orders where status = 'paid' and accept_deadline < now()
           order by accept_deadline limit 200 for update skip locked loop
    begin
      perform private.refund_open_order(o, 'cancelled');
      expired := expired + 1;
    exception when others then
      failed := failed + 1;
      perform private.audit('timer.error', 'order', o.id::text, jsonb_build_object('step', 'expire', 'error', sqlerrm));
    end;
  end loop;

  for o in select * from public.orders where status = 'delivered' and auto_complete_at < now()
           order by auto_complete_at limit 200 for update skip locked loop
    begin
      perform private.settle_order(o, o.total);
      insert into public.notifications (user_id, kind, payload)
      values (o.buyer_id, 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'auto_confirmed'));
      confirmed := confirmed + 1;
    exception when others then
      failed := failed + 1;
      perform private.audit('timer.error', 'order', o.id::text, jsonb_build_object('step', 'auto_confirm', 'error', sqlerrm));
    end;
  end loop;

  for o in select * from public.orders
           where status in ('completed', 'refunded') and released_at is null and release_at < now()
           order by release_at limit 200 for update skip locked loop
    begin
      perform private.move(private.store_owner(o.store_id), 'pending', private.store_owner(o.store_id), 'available',
                           o.seller_hold, 'pending_release', gen_random_uuid(), o.id);
      update public.orders set released_at = now(), seller_hold = 0 where id = o.id;
      if o.seller_hold > 0 then
        insert into public.notifications (user_id, kind, payload)
        values (private.store_owner(o.store_id), 'order_update',
                jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'released', 'amount', o.seller_hold));
      end if;
      released := released + 1;
    exception when others then
      failed := failed + 1;
      perform private.audit('timer.error', 'order', o.id::text, jsonb_build_object('step', 'release', 'error', sqlerrm));
    end;
  end loop;

  for o in select * from public.orders where status = 'paid' and accept_reminded_at is null
           and accept_deadline between now() and now() + interval '10 minutes'
           limit 200 for update skip locked loop
    begin
      update public.orders set accept_reminded_at = now() where id = o.id;
      insert into public.notifications (user_id, kind, payload)
      values (private.store_owner(o.store_id), 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'accept_soon'));
      reminded := reminded + 1;
    exception when others then
      failed := failed + 1;
      perform private.audit('timer.error', 'order', o.id::text, jsonb_build_object('step', 'accept_reminder', 'error', sqlerrm));
    end;
  end loop;

  for o in select * from public.orders where status = 'delivered' and inspect_reminded_at is null
           and auto_complete_at between now() and now() + interval '1 hour'
           limit 200 for update skip locked loop
    begin
      update public.orders set inspect_reminded_at = now() where id = o.id;
      insert into public.notifications (user_id, kind, payload)
      values (o.buyer_id, 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'inspect_soon'));
      reminded := reminded + 1;
    exception when others then
      failed := failed + 1;
      perform private.audit('timer.error', 'order', o.id::text, jsonb_build_object('step', 'inspect_reminder', 'error', sqlerrm));
    end;
  end loop;

  for o in select * from public.orders where status = 'accepted' and late_notified_at is null
           and deliver_deadline < now() limit 200 for update skip locked loop
    begin
      update public.orders set late_notified_at = now() where id = o.id;
      insert into public.notifications (user_id, kind, payload)
      values (o.buyer_id, 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'late')),
             (private.store_owner(o.store_id), 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'late_seller'));
      reminded := reminded + 1;
    exception when others then
      failed := failed + 1;
      perform private.audit('timer.error', 'order', o.id::text, jsonb_build_object('step', 'late_notice', 'error', sqlerrm));
    end;
  end loop;

  return jsonb_build_object('expired', expired, 'auto_confirmed', confirmed, 'released', released, 'reminded', reminded, 'failed', failed);
end
$function$;

alter table private.apple_bit_queue add column if not exists claimed_at timestamptz;

drop function if exists public.apple_bit_queue_take(int);
create or replace function public.apple_bit_queue_take(p_limit int default 50)
returns table (id bigint, token text, banned boolean)
language sql
security definer
set search_path = ''
as $$
  update private.apple_bit_queue q set claimed_at = now()
  where q.id in (select x.id from private.apple_bit_queue x
                 where x.claimed_at is null or x.claimed_at < now() - interval '10 minutes'
                 order by x.id limit least(greatest(p_limit, 1), 50)
                 for update skip locked)
  returning q.id, q.token, q.banned;
$$;
create or replace function public.apple_bit_queue_ack(p_ids bigint[], p_done boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.apple_bit_queue where id = any (p_ids) and p_done;
  update private.apple_bit_queue set claimed_at = null where id = any (p_ids) and not p_done;
$$;
revoke all on function public.apple_bit_queue_take(int) from public, anon, authenticated;
grant execute on function public.apple_bit_queue_take(int) to service_role;
revoke all on function public.apple_bit_queue_ack(bigint[], boolean) from public, anon, authenticated;
grant execute on function public.apple_bit_queue_ack(bigint[], boolean) to service_role;
