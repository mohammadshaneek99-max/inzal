-- Phase 7a. Exchange rates update themselves once a day from open.er-api.com (free, no key; the
-- owner approved it on 11/12). The server fetches; phones never call it. A value far from the
-- expected range is ignored, so a bad answer can't move prices. The admin can still set a rate by
-- hand; it stays until the next daily update.
create table if not exists private.fx_jobs (
  request_id bigint primary key,
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  note text
);
alter table private.fx_jobs enable row level security;
revoke all on private.fx_jobs from public, anon, authenticated;

create or replace function private.fx_request()
returns void language plpgsql security definer set search_path to '' as $$
declare rid bigint;
begin
  select net.http_get(url := 'https://open.er-api.com/v6/latest/USD', timeout_milliseconds := 15000) into rid;
  insert into private.fx_jobs (request_id) values (rid);
  delete from private.fx_jobs where created_at < now() - interval '30 days';
end;
$$;

create or replace function private.fx_apply()
returns text language plpgsql security definer set search_path to '' as $$
declare
  job private.fx_jobs;
  body jsonb;
  jod numeric; sar numeric;
begin
  select * into job from private.fx_jobs where applied_at is null order by created_at desc limit 1;
  if not found then return 'no job'; end if;
  select (r.content)::jsonb into body from net._http_response r where r.id = job.request_id and r.status_code = 200;
  if body is null or body ->> 'result' is distinct from 'success' then
    update private.fx_jobs set applied_at = now(), note = 'no valid response' where request_id = job.request_id;
    return 'no valid response';
  end if;
  jod := (body -> 'rates' ->> 'JOD')::numeric;
  sar := (body -> 'rates' ->> 'SAR')::numeric;
  -- JOD and SAR are pegged to the dollar: anything outside these bands is a bad answer.
  if jod between 0.65 and 0.75 then update public.fx_rates set per_usd = round(jod, 4), updated_at = now(), updated_by = null where code = 'JOD'; end if;
  if sar between 3.6 and 3.9 then update public.fx_rates set per_usd = round(sar, 4), updated_at = now(), updated_by = null where code = 'SAR'; end if;
  update private.fx_jobs set applied_at = now(), note = format('JOD %s SAR %s', jod, sar) where request_id = job.request_id;
  return format('JOD %s SAR %s', jod, sar);
end;
$$;
revoke all on function private.fx_request(), private.fx_apply() from public, anon, authenticated;

select cron.schedule('inzal-fx-request', '7 2 * * *', 'select private.fx_request()');
select cron.schedule('inzal-fx-apply', '12 2 * * *', 'select private.fx_apply()');

-- Phase 7b. Withdrawals carry the verified legal name, so the admin pays the right person.
-- CliQ (local transfer) needs a verified identity even to save the destination.
alter table public.withdrawals add column if not exists holder_name text;
alter table public.payout_destinations add column if not exists holder_name text;

create or replace function private.kyc_withdraw_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if private.on_hold(new.user_id) then
    raise exception 'on hold' using errcode = 'insufficient_privilege', hint = 'account_on_hold';
  end if;
  if not private.kyc_approved(new.user_id) then
    raise exception 'verification required' using errcode = 'insufficient_privilege', hint = 'kyc_required_withdraw';
  end if;
  new.holder_name := (select v.legal_name from private.user_verifications v where v.user_id = new.user_id);
  return new;
end;
$$;

create or replace function public.set_payout_destination(p_method withdrawal_method, p_destination text, p_provider text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  dest text := trim(p_destination);
  prov text := case when p_method = 'usdt_trc20' then 'usdt_trc20' else p_provider end;
  holder text;
begin
  perform private.rate_limit('payout_destination', 5, '1 day');
  if p_method = 'usdt_trc20' and dest !~ '^T[1-9A-HJ-NP-Za-km-z]{33}$' then
    raise exception 'invalid TRC20 address' using errcode = 'check_violation', hint = 'invalid_address';
  end if;
  if p_method = 'local_transfer' then
    if not exists (select 1 from public.payment_methods where key = prov and channel = 'local' and withdraw_enabled and is_active) then
      raise exception 'method not available' using errcode = 'check_violation', hint = 'method_unavailable';
    end if;
    if char_length(coalesce(dest, '')) not between 3 and 80 then
      raise exception 'invalid destination' using errcode = 'check_violation', hint = 'invalid_destination';
    end if;
    select v.legal_name into holder from private.user_verifications v where v.user_id = uid and v.status = 'approved';
    if holder is null then
      raise exception 'verification required' using errcode = 'insufficient_privilege', hint = 'kyc_required_withdraw';
    end if;
  end if;
  insert into public.payout_destinations (user_id, method, destination, provider, holder_name) values (uid, p_method, dest, prov, holder)
  on conflict (user_id) do update set method = excluded.method, destination = excluded.destination,
    provider = excluded.provider, holder_name = excluded.holder_name, set_at = now()
  where public.payout_destinations.destination is distinct from excluded.destination
     or public.payout_destinations.method is distinct from excluded.method
     or public.payout_destinations.provider is distinct from excluded.provider;
end;
$$;

-- Rollback: cron.unschedule('inzal-fx-request'), cron.unschedule('inzal-fx-apply'); drop private.fx_*;
-- restore kyc_withdraw_guard (20261211201207) and set_payout_destination; drop the holder_name columns.
