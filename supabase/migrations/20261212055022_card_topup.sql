-- Card top-up through a payment gateway (no gateway connected yet). The edge function «card-pay» is the
-- only caller: it creates the gateway order, and credits the wallet only after the gateway confirms
-- a completed capture of the exact amount. Nothing here can be called from the app directly.
-- Card money can be spent but not withdrawn by a non-merchant (the existing «same method» rule),
-- and a daily cap limits what a stolen card can do.
-- Rollback: drop the three functions, the trigger and the index; set payment_methods.card inactive.

create unique index if not exists topups_card_ref_uidx on public.topups (lower(transfer_ref)) where method = 'card';

create or replace function public.card_topup_begin(p_user uuid, p_net numeric) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  pm public.payment_methods;
  net numeric(14, 2) := round(coalesce(p_net, 0), 2);
  gross numeric(14, 2);
  charge numeric(14, 2);
  day_total numeric(14, 2);
  t public.topups;
begin
  if not exists (select 1 from public.profiles where id = p_user and not is_banned) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege', hint = 'account_banned';
  end if;
  if private.on_hold(p_user) then
    raise exception 'account frozen' using errcode = 'insufficient_privilege', hint = 'account_on_hold';
  end if;
  select * into pm from public.payment_methods where key = 'card';
  if pm.key is null or not pm.is_active or not pm.topup_enabled then
    raise exception 'method not available' using errcode = 'check_violation', hint = 'method_unavailable';
  end if;
  if net < pm.topup_min then
    raise exception 'below minimum' using errcode = 'check_violation', hint = 'topup_below_minimum';
  end if;
  perform 1 from public.wallets where user_id = p_user for update;
  update public.topups set status = 'rejected', reject_reason = 'expired', reviewed_at = now()
  where user_id = p_user and method = 'card' and status = 'pending' and expires_at < now();
  select coalesce(sum(amount), 0) into day_total from public.topups
  where user_id = p_user and method = 'card' and status in ('pending', 'confirmed') and created_at > now() - interval '24 hours';
  gross := net + case when net < 10 then 0.5 else ceil(net / 100) end;
  if day_total + gross > 300 then
    raise exception 'daily card limit' using errcode = 'check_violation', hint = 'card_daily_limit';
  end if;
  if (select count(*) from public.topups where user_id = p_user and status = 'pending') >= 3 then
    raise exception 'too many pending top-ups' using errcode = 'check_violation', hint = 'too_many_pending';
  end if;
  charge := round(gross * (1 + pm.topup_fee_percent / 100), 2);
  insert into public.topups (user_id, method, amount, local_method, local_amount, expires_at)
  values (p_user, 'card', gross, 'card', charge, now() + interval '2 hours')
  returning * into t;
  return jsonb_build_object('topup_id', t.id, 'reference', t.reference, 'charge', charge, 'credit', net);
end $$;

create or replace function public.card_topup_set_ref(p_topup uuid, p_ref text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.topups set transfer_ref = p_ref
  where id = p_topup and method = 'card' and status = 'pending' and transfer_ref is null;
  if not found then raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found'; end if;
end $$;

create or replace function public.card_topup_confirm(p_ref text, p_paid numeric, p_currency text) returns text
language plpgsql security definer set search_path to '' as $$
declare t public.topups;
begin
  select * into t from public.topups where method = 'card' and lower(transfer_ref) = lower(p_ref) for update;
  if t.id is null then return 'unknown'; end if;
  if t.status = 'confirmed' then return 'duplicate'; end if;
  if t.status <> 'pending' then return 'closed'; end if;
  if upper(coalesce(p_currency, '')) <> 'USD' or coalesce(p_paid, 0) < t.local_amount then
    update public.topups set status = 'rejected', reject_reason = 'amount mismatch', reviewed_at = now() where id = t.id;
    perform private.audit('topup.card_mismatch', 'topup', t.id::text, jsonb_build_object('paid', p_paid, 'currency', p_currency, 'expected', t.local_amount));
    return 'mismatch';
  end if;
  perform set_config('inzal.card_confirm', '1', true);
  update public.topups set status = 'confirmed', reviewed_at = now() where id = t.id;
  perform set_config('inzal.card_confirm', '', true);
  perform private.credit_topup(t.id);
  insert into public.notifications (user_id, kind, payload)
  values (t.user_id, 'topup_update', jsonb_build_object('reference', t.reference, 'status', 'confirmed'));
  perform private.audit('topup.card', 'topup', t.id::text, jsonb_build_object('paid', p_paid, 'credited', t.amount - t.fee));
  return t.reference;
end $$;

revoke all on function public.card_topup_begin(uuid, numeric) from public, anon, authenticated;
revoke all on function public.card_topup_set_ref(uuid, text) from public, anon, authenticated;
revoke all on function public.card_topup_confirm(text, numeric, text) from public, anon, authenticated;
grant execute on function public.card_topup_begin(uuid, numeric) to service_role;
grant execute on function public.card_topup_set_ref(uuid, text) to service_role;
grant execute on function public.card_topup_confirm(text, numeric, text) to service_role;

-- A card top-up is confirmed by the gateway only, never by hand from the admin queue.
create or replace function private.topups_card_guard() returns trigger
language plpgsql set search_path to '' as $$
begin
  if new.method = 'card' and new.status = 'confirmed' and old.status is distinct from 'confirmed'
     and coalesce(current_setting('inzal.card_confirm', true), '') <> '1' then
    raise exception 'card top-ups are confirmed by the gateway' using errcode = 'check_violation', hint = 'card_gateway_only';
  end if;
  return new;
end $$;
drop trigger if exists topups_card_guard on public.topups;
create trigger topups_card_guard before update on public.topups for each row execute function private.topups_card_guard();

update public.payment_methods set note_ar = null, eta_ar = 'فوري' where key = 'card';
