-- Money review, 12/12/2026.
-- 1. Payout destination: the 48-hour wait after setting or changing it is removed (owner's decision).
--    Every withdrawal is still paid by hand by the admin, who is now notified of each request and told
--    when the destination was set less than 48 hours before it.
-- 2. USDT reserved amount: when the plain amount is taken and cents are added, an amount sitting exactly
--    on a fee step (101, 202, ...) crossed into the next step and cost one more dollar of fee
--    (101.15 -> fee 2). The cents are now subtracted in that case, so the fee never changes.
-- Rollback: restore request_withdrawal from 20261212063552 (with the destination_cooldown check) and
--   create_usdt_intent from 20261212085008.
create or replace function public.create_usdt_intent(p_amount numeric, p_idempotency_key uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  pm public.payment_methods;
  net numeric := round(coalesce(p_amount, 0), 2);
  base numeric;
  amt numeric;
  c numeric;
  prev jsonb;
  ref text;
  exp timestamptz := now() + interval '60 minutes';
  tries int := 0;
begin
  perform private.rate_limit('usdt_intent', 10, '1 hour');
  perform 1 from public.wallets where user_id = uid for update;
  prev := private.claim_idempotency(uid, 'usdt_intent', p_idempotency_key);
  if prev is not null then return prev; end if;

  select * into pm from public.payment_methods where key = 'usdt_trc20';
  if pm.key is null or not pm.is_active or not pm.topup_enabled or coalesce(pm.deposit_address, '') = '' then
    raise exception 'method not available' using errcode = 'check_violation', hint = 'method_unavailable';
  end if;
  if net < pm.topup_min then
    raise exception 'below minimum' using errcode = 'check_violation', hint = 'topup_below_minimum';
  end if;
  if net > 19700 then
    raise exception 'too large' using errcode = 'check_violation', hint = 'invalid_amount';
  end if;
  if (select count(*) from public.topups where user_id = uid and status = 'pending') >= 3 then
    raise exception 'too many pending top-ups' using errcode = 'check_violation', hint = 'too_many_pending';
  end if;

  base := net + private.topup_fee_for_net(net);
  loop
    tries := tries + 1;
    -- First try the plain amount; only when it is taken, tell this user apart with a few cents.
    if tries = 1 then
      amt := base;
    else
      c := (1 + floor(random() * 99)) / 100.0;
      amt := base + c;
      -- Never let the cents push the amount into the next fee step.
      if private.topup_fee(amt) <> private.topup_fee(base) then amt := base - c; end if;
    end if;
    begin
      insert into public.topups (user_id, method, amount, expires_at)
      values (uid, 'usdt_trc20', amt, exp)
      returning reference into ref;
      exit;
    exception when unique_violation then
      if tries >= 60 then
        raise exception 'busy, try again' using errcode = 'check_violation', hint = 'service_unavailable';
      end if;
    end;
  end loop;

  prev := jsonb_build_object('reference', ref, 'amount', amt, 'address', pm.deposit_address,
                             'expires_at', exp, 'credit', amt - private.topup_fee(amt));
  perform private.save_idempotency(uid, 'usdt_intent', p_idempotency_key, prev);
  return prev;
end;
$$;

create or replace function public.request_withdrawal(p_amount numeric, p_idempotency_key uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  dest public.payout_destinations;
  pm public.payment_methods;
  q record;
  prev jsonb;
  is_merchant boolean;
  w_id uuid;
  ref text;
begin
  perform private.rate_limit('withdrawal_request', 10, '1 hour');
  perform 1 from public.wallets where user_id = uid for update;
  prev := private.claim_idempotency(uid, 'withdrawal', p_idempotency_key);
  if prev is not null then return prev ->> 'reference'; end if;

  select * into dest from public.payout_destinations where user_id = uid;
  if dest.user_id is null then
    raise exception 'set a payout destination first' using errcode = 'check_violation', hint = 'no_destination';
  end if;
  select * into pm from public.payment_methods where key = dest.provider;
  if pm.key is null or not pm.is_active or not pm.withdraw_enabled then
    raise exception 'method not available' using errcode = 'check_violation', hint = 'method_unavailable';
  end if;
  if not private.kyc_approved(uid) then
    raise exception 'verification required' using errcode = 'insufficient_privilege', hint = 'kyc_required_withdraw';
  end if;
  if private.on_hold(uid) then
    raise exception 'account frozen' using errcode = 'insufficient_privilege', hint = 'account_on_hold';
  end if;
  if private.collect_debt(uid) > 0 then
    raise exception 'debt outstanding' using errcode = 'check_violation', hint = 'debt_outstanding';
  end if;

  select * into q from private.withdrawal_quote(uid, p_amount, dest.provider);
  if q.amount < q.min_amount then
    raise exception 'below minimum' using errcode = 'check_violation', hint = 'below_minimum';
  end if;
  if exists (select 1 from public.withdrawals where user_id = uid and status = 'pending') then
    raise exception 'one pending withdrawal at a time' using errcode = 'check_violation', hint = 'withdrawal_pending';
  end if;
  if exists (select 1 from public.orders o join public.stores s on s.id = o.store_id
             where s.owner_id = uid and o.status = 'disputed') then
    raise exception 'open disputes on your store' using errcode = 'check_violation', hint = 'open_disputes';
  end if;

  is_merchant := exists (select 1 from public.stores where owner_id = uid)
              or exists (select 1 from public.topup_agents where user_id = uid);
  if not is_merchant then
    if not exists (select 1 from public.orders where buyer_id = uid and status = 'completed') then
      raise exception 'buy something before withdrawing' using errcode = 'check_violation', hint = 'purchase_required';
    end if;
    if not exists (select 1 from public.topups where user_id = uid and status = 'confirmed'
                   and (case when dest.method = 'usdt_trc20' then method = 'usdt_trc20' else method in ('agent', 'cliq') end)) then
      raise exception 'withdraw with the method you topped up with' using errcode = 'check_violation', hint = 'method_mismatch';
    end if;
  end if;

  insert into public.withdrawals (user_id, method, destination, amount, fee, provider)
  values (uid, dest.method, dest.destination, q.amount, q.total_fee, dest.provider)
  returning id, reference into w_id, ref;
  perform private.move(uid, 'available', uid, 'withdrawing', q.amount, 'withdrawal_hold', gen_random_uuid(), null, null, w_id);
  -- The admin pays every withdrawal by hand: tell them, and say when the destination is brand new.
  insert into public.notifications (user_id, kind, payload)
  select p.id, 'withdrawal_review', jsonb_build_object('reference', ref, 'amount', q.amount,
           'new_destination', dest.set_at > now() - interval '48 hours')
  from public.profiles p where p.role = 'admin';
  perform private.save_idempotency(uid, 'withdrawal', p_idempotency_key, jsonb_build_object('reference', ref));
  return ref;
end $$;
