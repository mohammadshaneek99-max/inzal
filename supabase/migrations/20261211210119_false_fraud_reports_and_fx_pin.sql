-- 1) False fraud reports: when support decides a dispute fully against the person who filed the fraud
--    report, the report is recorded as false. The reporter is warned; two false reports in 90 days block
--    new fraud reports for 30 days and raise a flag for the admin.
-- 2) Exchange rates: a rate typed by the admin is pinned and the daily update leaves it alone.

alter table private.account_holds add column outcome text check (outcome in ('false', 'upheld'));

create or replace function private.fraud_reports_blocked(p_user uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce(count(*) >= 2 and max(released_at) > now() - interval '30 days', false)
  from private.account_holds
  where reported_by = p_user and outcome = 'false' and released_at > now() - interval '90 days';
$$;

create or replace function private.release_holds_on_decision() returns trigger
language plpgsql security definer set search_path to '' as $$
declare hold private.account_holds; verdict text; cnt int;
begin
  if old.status = 'disputed' and new.status <> 'disputed' then
    for hold in select * from private.account_holds where order_id = new.id and released_at is null loop
      verdict := case
        when new.resolved_by is null or new.refunded_amount is null then null
        when hold.reported_by = new.buyer_id and new.refunded_amount = 0 then 'false'
        when hold.reported_by <> new.buyer_id and new.refunded_amount = new.total then 'false'
        when hold.reported_by = new.buyer_id and new.refunded_amount = new.total then 'upheld'
        when hold.reported_by <> new.buyer_id and new.refunded_amount = 0 then 'upheld'
        else null end;
      update private.account_holds set released_at = now(), outcome = verdict where id = hold.id;
      if verdict = 'false' then
        select count(*) into cnt from private.account_holds
        where reported_by = hold.reported_by and outcome = 'false' and released_at > now() - interval '90 days';
        insert into public.notifications (user_id, kind, payload)
        values (hold.reported_by, 'dispute_update',
                jsonb_build_object('false_fraud', true, 'count', cnt, 'blocked', cnt >= 2, 'order_number', new.number));
        if cnt >= 2 then
          insert into private.player_flags (user_id, kind, detail)
          values (hold.reported_by, 'false_fraud_reports', jsonb_build_object('count', cnt, 'order_number', new.number));
        end if;
      end if;
    end loop;
  end if;
  return new;
end;
$$;

create or replace function public.report_fraud(p_order uuid, p_details text) returns void
language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  o public.orders;
  seller uuid;
  accused uuid;
begin
  if private.fraud_reports_blocked(uid) then
    raise exception 'fraud reports blocked' using errcode = 'check_violation', hint = 'fraud_report_blocked';
  end if;
  perform private.rate_limit('report_fraud', 5, interval '1 day');
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'no order' using errcode = 'no_data_found', hint = 'not_found'; end if;
  select owner_id into seller from public.stores where id = o.store_id;
  if uid <> o.buyer_id and uid <> seller then raise exception 'not party' using errcode = 'insufficient_privilege', hint = 'not_allowed'; end if;
  if o.status <> 'disputed' then raise exception 'dispute first' using errcode = 'check_violation', hint = 'fraud_needs_dispute'; end if;
  if o.fraud_reported_at is not null then raise exception 'already' using errcode = 'check_violation', hint = 'fraud_already_reported'; end if;
  if char_length(btrim(coalesce(p_details, ''))) < 10 then raise exception 'details' using errcode = 'check_violation', hint = 'fraud_details_required'; end if;
  accused := case when uid = o.buyer_id then seller else o.buyer_id end;
  update public.orders set fraud_reported_at = now(), fraud_reported_by = uid where id = o.id;
  insert into private.account_holds (user_id, order_id, reported_by, details) values (accused, o.id, uid, btrim(p_details));
  insert into public.notifications (user_id, kind, payload)
  values (accused, 'dispute_update', jsonb_build_object('order_number', o.number, 'fraud_hold', true));
end;
$$;

alter table public.fx_rates add column pinned boolean not null default false;

create or replace function public.admin_set_fx_rate(p_code text, p_per_usd numeric) returns void
language plpgsql security definer set search_path to '' as $$
declare
  admin_id uuid := private.require_admin();
begin
  if p_code = 'USD' or p_code not in ('JOD', 'SAR') or p_per_usd is null or p_per_usd <= 0 or p_per_usd > 1000 then
    raise exception 'invalid rate' using errcode = 'check_violation', hint = 'invalid_rate';
  end if;
  -- A rate typed by the admin stays until he hands it back to the daily update.
  update public.fx_rates set per_usd = round(p_per_usd, 6), updated_at = now(), updated_by = admin_id, pinned = true where code = p_code;
  perform private.audit('fx.set', 'fx_rate', p_code, jsonb_build_object('per_usd', p_per_usd, 'pinned', true));
end;
$$;

create or replace function public.admin_unpin_fx_rate(p_code text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform private.require_admin();
  update public.fx_rates set pinned = false where code = p_code and pinned;
  if not found then raise exception 'not pinned' using errcode = 'check_violation', hint = 'invalid_rate'; end if;
  perform private.audit('fx.unpin', 'fx_rate', p_code, '{}'::jsonb);
end;
$$;
revoke execute on function public.admin_unpin_fx_rate(text) from public, anon;
grant execute on function public.admin_unpin_fx_rate(text) to authenticated;
revoke execute on function private.fraud_reports_blocked(uuid) from public, anon, authenticated;

create or replace function private.fx_apply() returns text
language plpgsql security definer set search_path to '' as $$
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
  -- A rate the admin pinned by hand is left alone.
  if jod between 0.65 and 0.75 then update public.fx_rates set per_usd = round(jod, 4), updated_at = now(), updated_by = null where code = 'JOD' and not pinned; end if;
  if sar between 3.6 and 3.9 then update public.fx_rates set per_usd = round(sar, 4), updated_at = now(), updated_by = null where code = 'SAR' and not pinned; end if;
  update private.fx_jobs set applied_at = now(), note = format('JOD %s SAR %s', jod, sar) where request_id = job.request_id;
  return format('JOD %s SAR %s', jod, sar);
end;
$$;

-- Rollback: restore release_holds_on_decision, report_fraud, admin_set_fx_rate and fx_apply from
-- 20261211 migrations; drop admin_unpin_fx_rate and private.fraud_reports_blocked;
-- alter table private.account_holds drop column outcome; alter table public.fx_rates drop column pinned.
