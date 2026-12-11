-- Inzal's commission moves from sales to top-ups (owner's decision, 2026-12-11).
--   * Buyers pay exactly the listed price (the sales commission is set back to 10% in 20261211101746_sales_commission_10.sql).
--   * Every top-up carries a fee on top of the amount credited: $0.5 under $10, then $1 for each
--     started $100 ($10–100 → $1, $100.01–200 → $2, …). The app shows the amount to send
--     (credit + fee); topups.amount stays the gross amount actually sent, which is what every
--     check (USDT on chain, CliQ screenshot, agent) compares against.
--   * On approval the user is credited amount − fee and the fee goes to the platform commission account.
-- For a gross amount G the fee is 0.5 when G < 10.5, otherwise ceil(G / 101): the inverse of
-- fee(net) = 0.5 (net < 10) / ceil(net / 100), so net + fee(net) always credits exactly net.
-- Rollback: restore the four crediting functions from their earlier files, drop trigger
--   topups_fee and functions private.topup_fee / private.credit_topup, drop column topups.fee,
--   and set the category commission rates back (accounts etc. 0.10, uc 0.06, passes 0.08).

alter table public.topups add column if not exists fee numeric(14, 2) not null default 0;

create or replace function private.topup_fee(p_gross numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when p_gross is null or p_gross <= 0 then 0
              when p_gross < 10.5 then least(0.5, p_gross)
              else ceil(p_gross / 101) end::numeric(14, 2);
$$;

create or replace function private.topups_set_fee()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.fee := private.topup_fee(new.amount);
  return new;
end;
$$;
drop trigger if exists topups_fee on public.topups;
create trigger topups_fee before insert or update of amount on public.topups
  for each row execute function private.topups_set_fee();

-- Credits a confirmed top-up: amount − fee to the user, the fee to the platform. With an agent the
-- money comes out of the agent's wallet instead of from outside.
create or replace function private.credit_topup(p_topup uuid, p_agent uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.topups;
  grp uuid := gen_random_uuid();
begin
  select * into t from public.topups where id = p_topup;
  if p_agent is null then
    perform private.move(null, 'external_in', t.user_id, 'available', t.amount - t.fee, 'topup', grp, null, t.id);
    perform private.move(null, 'external_in', null, 'commission', t.fee, 'commission', grp, null, t.id);
  else
    perform private.move(p_agent, 'available', t.user_id, 'available', t.amount - t.fee, 'agent_transfer', grp, null, t.id);
    perform private.move(p_agent, 'available', null, 'commission', t.fee, 'commission', grp, null, t.id);
  end if;
end;
$$;
revoke all on function private.credit_topup(uuid, uuid) from public, anon, authenticated;

update public.categories set commission_rate = 0 where commission_rate <> 0;
CREATE OR REPLACE FUNCTION public.admin_review_topup(p_topup_id uuid, p_approve boolean, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  admin_id uuid := private.require_admin();
  t public.topups;
begin
  select * into t from public.topups where id = p_topup_id for update;
  if t.id is null or t.status <> 'pending' then
    raise exception 'top-up not pending' using errcode = 'check_violation', hint = 'not_pending';
  end if;
  if p_approve then
    perform private.credit_topup(t.id);
  end if;
  update public.topups set status = case when p_approve then 'confirmed'::public.topup_status else 'rejected' end,
    reviewed_at = now(), reject_reason = case when p_approve then null else left(p_reason, 300) end
  where id = t.id;
  insert into public.notifications (user_id, kind, payload)
  values (t.user_id, 'topup_update', jsonb_build_object('reference', t.reference,
          'status', case when p_approve then 'confirmed' else 'rejected' end));
  perform private.audit(case when p_approve then 'topup.approve' else 'topup.reject' end, 'topup', t.id::text,
                        jsonb_build_object('amount', t.amount, 'fee', t.fee, 'by', admin_id));
end;
$function$;

CREATE OR REPLACE FUNCTION public.agent_review_topup(p_topup_id uuid, p_approve boolean, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := private.require_user();
  t public.topups;
begin
  select t2.* into t from public.topups t2 join public.topup_agents a on a.id = t2.agent_id
  where t2.id = p_topup_id and a.user_id = uid for update of t2;
  if t.id is null or t.status <> 'pending' then
    raise exception 'top-up not pending' using errcode = 'check_violation', hint = 'not_pending';
  end if;

  if p_approve then
    perform private.credit_topup(t.id, uid);
  end if;
  update public.topups set status = case when p_approve then 'confirmed'::public.topup_status else 'rejected' end,
    reviewed_at = now(), reject_reason = case when p_approve then null else left(p_reason, 300) end
  where id = t.id;
  insert into public.notifications (user_id, kind, payload)
  values (t.user_id, 'topup_update', jsonb_build_object('reference', t.reference,
          'status', case when p_approve then 'confirmed' else 'rejected' end));
end;
$function$;

CREATE OR REPLACE FUNCTION public.credit_chain_deposit(p_address text, p_tx_hash text, p_amount numeric)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  owner uuid;
  t_id uuid;
  ref text;
begin
  select user_id into owner from public.deposit_addresses where address = p_address;
  if owner is null then
    raise exception 'unknown deposit address' using errcode = 'check_violation', hint = 'unknown_address';
  end if;
  insert into public.topups (user_id, method, amount, chain_tx_hash, status, reviewed_at)
  values (owner, 'usdt_trc20', round(p_amount, 2), lower(p_tx_hash), 'confirmed', now())
  on conflict (chain_tx_hash) do nothing
  returning id, reference into t_id, ref;
  if t_id is null then
    return 'duplicate';
  end if;
  perform private.credit_topup(t_id);
  insert into public.notifications (user_id, kind, payload)
  values (owner, 'topup_update', jsonb_build_object('reference', ref, 'status', 'confirmed'));
  return ref;
end;
$function$;

CREATE OR REPLACE FUNCTION public.usdt_auto_decide(p_topup_id uuid, p_decision text, p_from text, p_note text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- Sending addresses are not tied to one user any more: exchanges send from shared addresses.
    -- bound_to is still recorded below for the admin's reference.
  end if;

  if p_decision = 'approve' then
    insert into private.usdt_senders (address, user_id) values (p_from, t.user_id) on conflict do nothing;
    perform private.credit_topup(t.id);
    update public.topups set status = 'confirmed', reviewed_at = now(), chain_from = p_from,
      auto_checked_at = now(), auto_note = 'auto_approved'
    where id = t.id
    returning reference into ref;
    insert into public.notifications (user_id, kind, payload)
    values (t.user_id, 'topup_update', jsonb_build_object('reference', ref, 'status', 'confirmed'));
    perform private.audit('topup.auto_approve', 'topup', t.id::text,
                          jsonb_build_object('amount', t.amount, 'fee', t.fee, 'from', p_from));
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
$function$;
