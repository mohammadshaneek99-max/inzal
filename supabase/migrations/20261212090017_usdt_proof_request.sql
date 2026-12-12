-- USDT top-ups as a request with a receipt (owner, 12/12/2026): the user reserves the amount, transfers,
-- uploads a screenshot of the transfer and sends the request; the admin approves or rejects it from the
-- top-ups tab. The chain scan keeps running behind it: a transfer that shows up for a still-pending
-- request credits it, and one that shows up after a manual approval is recorded on that request (never
-- credited twice, never left in the unmatched list).
--   submit_usdt_proof(reference, proof_path): own pending request only; the file must be the caller's
--     own upload under <uid>/usdt/ in the private evidence bucket; keeps the request open for 24 hours.
--   usdt_expire_intents: no longer expires a request that has a receipt.
--   usdt_match_transfer: adds the "seen_after_approval" branch.
-- Rollback: drop submit_usdt_proof; restore the two functions from 20261211164250_usdt_intents.sql.
-- (Function bodies as applied in production; see the migration history for the exact text.)

create or replace function public.submit_usdt_proof(p_reference text, p_proof_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  t public.topups;
begin
  perform private.rate_limit('usdt_proof', 10, '1 hour');
  select * into t from public.topups
  where reference = p_reference and user_id = uid and method = 'usdt_trc20' and expires_at is not null
  for update;
  if t.id is null or t.status <> 'pending' then
    raise exception 'top-up not pending' using errcode = 'check_violation', hint = 'not_pending';
  end if;
  if coalesce(p_proof_path, '') !~ ('^' || uid::text || '/usdt/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'evidence' and o.name = p_proof_path) then
    raise exception 'proof required' using errcode = 'check_violation', hint = 'transfer_proof_required';
  end if;
  update public.topups set proof_path = p_proof_path, expires_at = now() + interval '24 hours' where id = t.id;
  if t.proof_path is null then
    insert into public.notifications (user_id, kind, payload)
    select p.id, 'topup_review', jsonb_build_object('reference', t.reference, 'method', 'usdt_trc20', 'amount', t.amount)
    from public.profiles p where p.role = 'admin';
  end if;
end;
$$;
revoke all on function public.submit_usdt_proof(text, text) from public, anon;
grant execute on function public.submit_usdt_proof(text, text) to authenticated;

create or replace function public.usdt_expire_intents()
returns integer language sql security definer set search_path = '' as $$
  with x as (
    update public.topups set status = 'rejected', reviewed_at = now(), reject_reason = 'انتهت مدة الحجز'
    where method = 'usdt_trc20' and status = 'pending' and expires_at is not null and proof_path is null
      and expires_at < now() - interval '15 minutes'
    returning 1)
  select count(*)::int from x;
$$;

-- usdt_match_transfer: same as 20261211164250, plus this branch placed before the "unmatched" insert:
--   select id into done_id from public.topups
--   where method = 'usdt_trc20' and status = 'confirmed' and chain_tx_hash is null and expires_at is not null
--     and amount = round(p_amount, 2) and p_block_time between created_at - interval '2 minutes' and expires_at
--   order by created_at limit 1 for update;
--   if done_id is not null then
--     update public.topups set chain_tx_hash = tx, chain_from = p_from, auto_checked_at = now(),
--       auto_note = 'seen_after_approval' where id = done_id;
--     return 'seen';
--   end if;
