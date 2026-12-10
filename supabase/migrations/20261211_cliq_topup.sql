-- CliQ as the single local payment method (it covers bank apps, Zain Cash and Orange Money).
-- Zain Cash and Orange Money are switched off, not deleted.
-- Users send JOD to the platform's CliQ alias, then submit the JOD amount, the transfer
-- reference and a screenshot of the transfer. The top-up stays pending until an admin confirms
-- it; every admin gets a notification. The alias lives in payment_methods.deposit_address
-- (set from the admin panel), never in the public repo.
-- Requires migration cliq_topup_enum (topup_method 'cliq').

update public.payment_methods
set is_active = false, topup_enabled = false, withdraw_enabled = false
where key in ('zain_cash', 'orange_money');

update public.payment_methods
set name_ar = 'كليك', topup_fee_percent = 0, eta_ar = 'بعد مراجعة الإدارة',
    note_ar = 'حوّل من تطبيق بنكك أو من زين كاش أو أورنج موني على كليك، كلهم بيدعموا كليك.'
where key = 'cliq';

-- One transfer reference can top up only once.
create unique index if not exists topups_cliq_ref_uidx on public.topups (lower(transfer_ref)) where method = 'cliq';
alter table public.topups drop constraint if exists topups_cliq_fields;
alter table public.topups add constraint topups_cliq_fields
  check (method <> 'cliq' or (transfer_ref is not null and proof_path is not null and local_amount is not null));

create or replace function public.request_cliq_topup(
  p_jod_amount numeric, p_transfer_ref text, p_proof_path text,
  p_sender_name text default null, p_idempotency_key uuid default null)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := private.require_user();
  pm public.payment_methods;
  per_usd numeric;
  jod numeric := round(coalesce(p_jod_amount, 0), 2);
  usd numeric;
  tref text := trim(coalesce(p_transfer_ref, ''));
  sender text := nullif(trim(coalesce(p_sender_name, '')), '');
  prev jsonb;
  ref text;
begin
  perform private.rate_limit('topup_request', 10, '1 hour');
  perform 1 from public.wallets where user_id = uid for update;
  prev := private.claim_idempotency(uid, 'cliq_topup', p_idempotency_key);
  if prev is not null then return prev ->> 'reference'; end if;

  select * into pm from public.payment_methods where key = 'cliq';
  if pm.key is null or not pm.is_active or not pm.topup_enabled or coalesce(pm.deposit_address, '') = '' then
    raise exception 'method not available' using errcode = 'check_violation', hint = 'cliq_unavailable';
  end if;

  select f.per_usd into per_usd from public.fx_rates f where f.code = 'JOD';
  if per_usd is null or per_usd <= 0 then
    raise exception 'no JOD rate' using errcode = 'check_violation', hint = 'service_unavailable';
  end if;
  usd := round(jod / per_usd, 2);
  if jod <= 0 or usd < pm.topup_min then
    raise exception 'below minimum' using errcode = 'check_violation', hint = 'topup_below_minimum';
  end if;
  if usd > 20000 then
    raise exception 'too large' using errcode = 'check_violation', hint = 'invalid_amount';
  end if;

  if tref !~ '^[A-Za-z0-9/_ -]{4,40}$' then
    raise exception 'invalid transfer reference' using errcode = 'check_violation', hint = 'transfer_ref_required';
  end if;
  if sender is not null and char_length(sender) not between 2 and 80 then
    raise exception 'invalid sender name' using errcode = 'check_violation', hint = 'invalid_input';
  end if;

  -- The screenshot must be the caller's own upload in the private evidence bucket.
  if coalesce(p_proof_path, '') !~ ('^' || uid::text || '/cliq/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'evidence' and o.name = p_proof_path) then
    raise exception 'proof required' using errcode = 'check_violation', hint = 'transfer_proof_required';
  end if;

  if (select count(*) from public.topups where user_id = uid and status = 'pending') >= 3 then
    raise exception 'too many pending top-ups' using errcode = 'check_violation', hint = 'too_many_pending';
  end if;

  begin
    insert into public.topups (user_id, method, amount, local_method, local_amount, transfer_ref, sender_name, proof_path)
    values (uid, 'cliq', usd, 'cliq', jod, tref, sender, p_proof_path)
    returning reference into ref;
  exception when unique_violation then
    raise exception 'transfer reference already used' using errcode = 'unique_violation', hint = 'transfer_ref_used';
  end;

  insert into public.notifications (user_id, kind, payload)
  select p.id, 'topup_review', jsonb_build_object('reference', ref, 'method', 'cliq', 'amount', usd, 'local_amount', jod)
  from public.profiles p where p.role = 'admin';

  perform private.save_idempotency(uid, 'cliq_topup', p_idempotency_key, jsonb_build_object('reference', ref));
  return ref;
end;
$$;
revoke all on function public.request_cliq_topup(numeric, text, text, text, uuid) from public, anon;
grant execute on function public.request_cliq_topup(numeric, text, text, text, uuid) to authenticated;

-- Admin sets the platform's CliQ alias (CliQ aliases are letters and digits; a mobile number also works).
create or replace function public.admin_set_cliq_alias(p_alias text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  admin_id uuid := private.require_admin();
  alias text := upper(trim(coalesce(p_alias, '')));
begin
  if alias !~ '^[A-Z0-9]{2,20}$' then
    raise exception 'invalid alias' using errcode = 'check_violation', hint = 'invalid_alias';
  end if;
  update public.payment_methods set deposit_address = alias where key = 'cliq';
  perform private.audit('payment_method.cliq_alias', 'payment_method', 'cliq', jsonb_build_object('by', admin_id, 'alias', alias));
end;
$$;
revoke all on function public.admin_set_cliq_alias(text) from public, anon;
grant execute on function public.admin_set_cliq_alias(text) to authenticated;

-- Buyers who topped up by CliQ may withdraw by CliQ (before, only agent top-ups counted as local).
do $$
declare
  def text := pg_get_functiondef('public.request_withdrawal'::regproc);
  v_old text := $q$and method = case when dest.method = 'usdt_trc20' then 'usdt_trc20'::public.topup_method else 'agent' end) then$q$;
  v_new text := $q$and (case when dest.method = 'usdt_trc20' then method = 'usdt_trc20' else method in ('agent', 'cliq') end)) then$q$;
begin
  if position(v_old in def) = 0 then raise exception 'request_withdrawal changed; update this migration'; end if;
  execute replace(def, v_old, v_new);
end $$;
