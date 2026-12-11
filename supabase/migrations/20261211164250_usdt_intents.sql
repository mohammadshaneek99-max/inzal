-- USDT top-ups by reserved unique amount (fixes TXID claiming: before, whoever typed a
-- transfer's TXID first got its money, and transfers to the platform address are public).
--   1. The user says how much should reach the wallet. The server reserves a unique amount to
--      send (credit + top-up fee + random cents, e.g. 51.37) for 60 minutes: create_usdt_intent.
--   2. The usdt-verify edge function reads the platform address's incoming, confirmed USDT
--      transfers and hands each one to usdt_match_transfer, which credits the reservation with
--      exactly that amount whose window covers the transfer's block time. Nobody types a TXID.
--   3. A transfer that matches nothing is kept in private.usdt_unmatched for the admin, who can
--      credit it to the right user after checking with them (admin_assign_usdt_unmatched).
--   4. The old TXID claim (request_usdt_topup) is closed.
-- Rollback: drop the new functions, table, column and index; restore request_usdt_topup and
--   kick_usdt_verify from 20261210182402_phase5_support_referrals_usdt.sql / 20261210213810_usdt_auto_verify.sql.

alter table public.topups add column if not exists expires_at timestamptz;
create unique index if not exists topups_usdt_intent_amount
  on public.topups (amount) where method = 'usdt_trc20' and status = 'pending' and expires_at is not null;

create table if not exists private.usdt_unmatched (
  txid text primary key,
  amount numeric(14, 2) not null,
  from_address text,
  block_time timestamptz not null,
  seen_at timestamptz not null default now(),
  assigned_topup uuid references public.topups (id),
  assigned_by uuid,
  assigned_at timestamptz
);

-- Fee for an amount the user wants credited (mirror of src/lib/fees.ts feeForNet).
create or replace function private.topup_fee_for_net(p_net numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when p_net is null or p_net <= 0 then 0 when p_net < 10 then 0.5 else ceil(p_net / 100) end::numeric(14, 2);
$$;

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
    amt := base + (1 + floor(random() * 99)) / 100.0;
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
revoke all on function public.create_usdt_intent(numeric, uuid) from public, anon;
grant execute on function public.create_usdt_intent(numeric, uuid) to authenticated;

-- My open USDT reservations, so the screen survives closing the app.
create or replace function public.my_usdt_intents()
returns table (reference text, amount numeric, address text, expires_at timestamptz, credit numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select t.reference, t.amount, (select deposit_address from public.payment_methods where key = 'usdt_trc20'),
         t.expires_at, t.amount - t.fee
  from public.topups t
  where t.user_id = (select auth.uid()) and t.method = 'usdt_trc20' and t.status = 'pending'
    and t.expires_at > now()
  order by t.created_at desc;
$$;
revoke all on function public.my_usdt_intents() from public, anon;
grant execute on function public.my_usdt_intents() to authenticated;

-- Called by usdt-verify (service role) for every confirmed incoming transfer it reads.
create or replace function public.usdt_match_transfer(p_txid text, p_amount numeric, p_from text, p_block_time timestamptz)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  tx text := lower(trim(p_txid));
  t public.topups;
begin
  if tx !~ '^[0-9a-f]{64}$' then
    return 'invalid';
  end if;
  if exists (select 1 from public.topups where chain_tx_hash = tx)
     or exists (select 1 from private.usdt_unmatched where txid = tx) then
    return 'seen';
  end if;
  select * into t from public.topups
  where method = 'usdt_trc20' and status = 'pending' and expires_at is not null
    and amount = round(p_amount, 2)
    and p_block_time between created_at - interval '2 minutes' and expires_at
  order by created_at
  limit 1
  for update;
  if t.id is null then
    insert into private.usdt_unmatched (txid, amount, from_address, block_time)
    values (tx, round(p_amount, 2), p_from, p_block_time)
    on conflict do nothing;
    insert into public.notifications (user_id, kind, payload)
    select p.id, 'topup_review', jsonb_build_object('method', 'usdt_trc20', 'amount', round(p_amount, 2), 'note', 'unmatched')
    from public.profiles p where p.role = 'admin';
    return 'unmatched';
  end if;
  update public.topups set chain_tx_hash = tx, chain_from = p_from, status = 'confirmed', reviewed_at = now(),
    auto_checked_at = now(), auto_note = 'matched'
  where id = t.id;
  perform private.credit_topup(t.id);
  insert into public.notifications (user_id, kind, payload)
  values (t.user_id, 'topup_update', jsonb_build_object('reference', t.reference, 'status', 'confirmed'));
  perform private.audit('topup.auto_match', 'topup', t.id::text, jsonb_build_object('amount', t.amount, 'fee', t.fee, 'tx', tx));
  return 'credited';
end;
$$;
revoke all on function public.usdt_match_transfer(text, numeric, text, timestamptz) from public, anon, authenticated;
grant execute on function public.usdt_match_transfer(text, numeric, text, timestamptz) to service_role;

-- Reservations past their window (plus 15 minutes) close, freeing the amount for others.
create or replace function public.usdt_expire_intents()
returns int
language sql
security definer
set search_path = ''
as $$
  with x as (
    update public.topups set status = 'rejected', reviewed_at = now(), reject_reason = 'انتهت مدة الحجز'
    where method = 'usdt_trc20' and status = 'pending' and expires_at is not null
      and expires_at < now() - interval '15 minutes'
    returning 1)
  select count(*)::int from x;
$$;
revoke all on function public.usdt_expire_intents() from public, anon, authenticated;
grant execute on function public.usdt_expire_intents() to service_role;

-- Where the scanner starts: the oldest open reservation, or the last 3 hours.
create or replace function public.usdt_scan_info()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'address', (select deposit_address from public.payment_methods where key = 'usdt_trc20'),
    'since', least(now() - interval '3 hours',
                   coalesce((select min(created_at) - interval '5 minutes' from public.topups
                             where method = 'usdt_trc20' and status = 'pending' and expires_at is not null), now())));
$$;
revoke all on function public.usdt_scan_info() from public, anon, authenticated;
grant execute on function public.usdt_scan_info() to service_role;

-- Admin: transfers that matched no reservation, and crediting one to a user after checking.
create or replace function public.admin_list_usdt_unmatched()
returns table (txid text, amount numeric, from_address text, block_time timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select u.txid, u.amount, u.from_address, u.block_time from private.usdt_unmatched u
  where private.require_admin() is not null and u.assigned_topup is null
  order by u.block_time desc limit 200;
$$;
create or replace function public.admin_assign_usdt_unmatched(p_txid text, p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid := private.require_admin();
  u private.usdt_unmatched;
  tid uuid;
  ref text;
begin
  select * into u from private.usdt_unmatched where txid = lower(p_txid) and assigned_topup is null for update;
  if u.txid is null then
    raise exception 'not found' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'user not found' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  insert into public.topups (user_id, method, amount, chain_tx_hash, chain_from, status, reviewed_at, auto_note)
  values (p_user, 'usdt_trc20', u.amount, u.txid, u.from_address, 'confirmed', now(), 'admin_assigned')
  returning id, reference into tid, ref;
  perform private.credit_topup(tid);
  update private.usdt_unmatched set assigned_topup = tid, assigned_by = admin_id, assigned_at = now() where txid = u.txid;
  insert into public.notifications (user_id, kind, payload)
  values (p_user, 'topup_update', jsonb_build_object('reference', ref, 'status', 'confirmed'));
  perform private.audit('topup.assign_unmatched', 'topup', tid::text,
                        jsonb_build_object('amount', u.amount, 'tx', u.txid, 'user', p_user, 'by', admin_id));
  return ref;
end;
$$;
revoke all on function public.admin_list_usdt_unmatched() from public, anon;
grant execute on function public.admin_list_usdt_unmatched() to authenticated;
revoke all on function public.admin_assign_usdt_unmatched(text, uuid) from public, anon;
grant execute on function public.admin_assign_usdt_unmatched(text, uuid) to authenticated;

-- The old flow: typing a TXID no longer claims a transfer.
create or replace function public.request_usdt_topup(p_amount numeric, p_txid text, p_idempotency_key uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  raise exception 'update the app' using errcode = 'check_violation', hint = 'usdt_flow_changed';
end;
$$;

-- The checker runs while any reservation is open (or recently closed).
create or replace function private.kick_usdt_verify()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.topups where method = 'usdt_trc20' and status = 'pending' and expires_at is not null)
     or exists (select 1 from public.topups where method = 'usdt_trc20' and expires_at > now() - interval '30 minutes') then
    perform net.http_post(
      url := 'https://dliyimzbwjzokspgaxcv.supabase.co/functions/v1/usdt-verify',
      body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-cleaner-token', (select decrypted_secret from vault.decrypted_secrets where name = 'metadata_cleaner_token')),
      timeout_milliseconds := 30000);
  end if;
end;
$$;
