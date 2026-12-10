-- Automatic checking of USDT (TRC-20) top-ups against the TRON chain.
--
-- Every minute, if any USDT top-up is pending, cron asks the usdt-verify edge function to check
-- them. The function reads each TXID from a solidified (final) TRON block and reports back
-- through usdt_auto_decide, which alone moves money, under a row lock, only while the top-up is
-- still pending. Doubtful cases are flagged for the admin and never auto-rejected; the admin's
-- manual approve/reject (admin_review_topup) keeps working as before, including when TronGrid is down.
--
-- The first wallet a user tops up from is tied to that user. A transfer from a wallet already tied
-- to someone else goes to manual review, which stops a user from claiming another person's TXID
-- after spotting it on the public chain.
--
-- Rollback: select cron.unschedule('inzal-usdt-verify'); drop function private.kick_usdt_verify();
--   drop function public.usdt_auto_decide(uuid, text, text, text); drop function public.usdt_pending_for_check();
--   drop table private.usdt_senders; alter table public.topups drop column chain_from,
--   drop column auto_checked_at, drop column auto_note;

alter table public.topups
  add column if not exists chain_from text,
  add column if not exists auto_checked_at timestamptz,
  add column if not exists auto_note text;

create table if not exists private.usdt_senders (
  address text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  first_seen timestamptz not null default now()
);

create or replace function public.usdt_pending_for_check()
returns table (id uuid, tx text, amount numeric, created_at timestamptz, deposit_address text)
language sql
security definer
set search_path = ''
as $$
  select t.id, t.chain_tx_hash, t.amount, t.created_at, pm.deposit_address
  from public.topups t
  cross join public.payment_methods pm
  where pm.key = 'usdt_trc20' and pm.deposit_address is not null
    and t.method = 'usdt_trc20' and t.status = 'pending' and t.chain_tx_hash is not null
    and t.created_at > now() - interval '7 days'
    and coalesce(t.auto_note, '') not like 'review:%'
    and (t.auto_checked_at is null or t.auto_checked_at < now() - interval '50 seconds')
  order by t.created_at
  limit 25;
$$;

create or replace function public.usdt_auto_decide(p_topup_id uuid, p_decision text, p_from text, p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.topups;
  bound_to uuid;
  ref text;
begin
  select * into t from public.topups where id = p_topup_id for update;
  if t.id is null or t.status <> 'pending' or t.method <> 'usdt_trc20' then
    return 'skip';
  end if;

  if p_decision = 'approve' then
    select user_id into bound_to from private.usdt_senders where address = p_from;
    if bound_to is not null and bound_to <> t.user_id then
      p_decision := 'review';
      p_note := 'sender_tied_to_another_user';
    end if;
  end if;

  if p_decision = 'approve' then
    insert into private.usdt_senders (address, user_id) values (p_from, t.user_id) on conflict do nothing;
    perform private.move(null, 'external_in', t.user_id, 'available', t.amount, 'topup', gen_random_uuid(), null, t.id);
    update public.topups set status = 'confirmed', reviewed_at = now(), chain_from = p_from,
      auto_checked_at = now(), auto_note = 'auto_approved'
    where id = t.id
    returning reference into ref;
    insert into public.notifications (user_id, kind, payload)
    values (t.user_id, 'topup_update', jsonb_build_object('reference', ref, 'status', 'confirmed'));
    perform private.audit('topup.auto_approve', 'topup', t.id::text,
                          jsonb_build_object('amount', t.amount, 'from', p_from));
    return 'approved';
  end if;

  if p_decision = 'review'
     or (p_note = 'not_final_yet' and t.created_at < now() - interval '2 hours') then
    update public.topups set chain_from = coalesce(p_from, chain_from), auto_checked_at = now(),
      auto_note = 'review:' || case when p_decision = 'review' then coalesce(p_note, '') else 'not_found_on_chain' end
    where id = t.id;
    insert into public.notifications (user_id, kind, payload)
    select p.id, 'topup_review', jsonb_build_object('reference', t.reference, 'method', 'usdt_trc20',
           'amount', t.amount, 'note', coalesce(p_note, ''))
    from public.profiles p where p.role = 'admin';
    return 'review';
  end if;

  update public.topups set auto_checked_at = now(), auto_note = left(coalesce(p_note, ''), 120) where id = t.id;
  return 'wait';
end;
$$;

revoke all on function public.usdt_pending_for_check() from public, anon, authenticated;
revoke all on function public.usdt_auto_decide(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.usdt_pending_for_check() to service_role;
grant execute on function public.usdt_auto_decide(uuid, text, text, text) to service_role;

-- Calls the edge function only when there is something to check. Signed with the same internal
-- vault token the storage cleaner uses.
create or replace function private.kick_usdt_verify()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.topups where method = 'usdt_trc20' and status = 'pending'
             and created_at > now() - interval '7 days' and coalesce(auto_note, '') not like 'review:%') then
    perform net.http_post(
      url := 'https://dliyimzbwjzokspgaxcv.supabase.co/functions/v1/usdt-verify',
      body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-cleaner-token', (select decrypted_secret from vault.decrypted_secrets where name = 'metadata_cleaner_token')),
      timeout_milliseconds := 30000);
  end if;
end;
$$;
revoke all on function private.kick_usdt_verify() from public, anon, authenticated;

select cron.unschedule('inzal-usdt-verify') where exists (select 1 from cron.job where jobname = 'inzal-usdt-verify');
select cron.schedule('inzal-usdt-verify', '* * * * *', 'select private.kick_usdt_verify()');
