-- The transfer number becomes optional when marking a withdrawal paid: some transfers
-- (Binance internal transfers, some wallets) show no TxID. When given it is kept as before;
-- when missing, the audit log records the payment without one.
-- Rollback: restore the previous body (the check `char_length(trim(p_tx_ref)) < 4 → tx_ref_required`).
create or replace function public.admin_decide_withdrawal(p_withdrawal_id uuid, p_paid boolean, p_tx_ref text default null, p_reason text default null)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  admin_id uuid := private.require_staff('money');
  w public.withdrawals;
  grp uuid := gen_random_uuid();
  ref text := nullif(left(trim(coalesce(p_tx_ref, '')), 120), '');
begin
  select * into w from public.withdrawals where id = p_withdrawal_id for update;
  if w.id is null or w.status <> 'pending' then
    raise exception 'withdrawal not pending' using errcode = 'check_violation', hint = 'not_pending';
  end if;

  if not p_paid then
    perform private.move(w.user_id, 'withdrawing', w.user_id, 'available', w.amount, 'withdrawal_return', grp, null, null, w.id);
    update public.withdrawals set status = 'rejected', decided_at = now(), reject_reason = left(p_reason, 300)
    where id = w.id;
    perform private.audit('withdrawal.reject', 'withdrawal', w.id::text, jsonb_build_object('by', admin_id));
    return 'rejected';
  end if;

  perform private.move(w.user_id, 'withdrawing', null, 'external_out', w.amount - w.fee, 'withdrawal_hold', grp, null, null, w.id);
  perform private.move(w.user_id, 'withdrawing', null, 'commission', w.fee, 'withdrawal_fee', grp, null, null, w.id);
  update public.withdrawals set status = 'paid', decided_at = now(), tx_ref = ref where id = w.id;
  insert into public.notifications (user_id, kind, payload)
  values (w.user_id, 'withdrawal_update', jsonb_build_object('reference', w.reference, 'status', 'paid'));
  perform private.audit('withdrawal.paid', 'withdrawal', w.id::text,
                        jsonb_build_object('amount', w.amount, 'by', admin_id, 'tx_ref', coalesce(ref, 'بدون رقم')));
  return 'paid';
end;
$function$;
