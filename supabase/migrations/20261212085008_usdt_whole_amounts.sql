-- USDT top-ups: whole amounts first (owner, 12/12/2026).
-- Wanting 50 in the wallet, the user is told to send exactly 51 (50 + the top-up fee) and gets exactly 50.
-- Random cents are added only when the same amount is already reserved by someone else at that moment,
-- so two transfers can never be mixed up. Everything else (60-minute window, automatic matching, limits)
-- is unchanged.
-- Rollback: restore create_usdt_intent from 20261211164250_usdt_intents.sql.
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
    amt := case when tries = 1 then base else base + (1 + floor(random() * 99)) / 100.0 end;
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
