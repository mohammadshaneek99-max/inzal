-- Admin-adjustable money rules (owner's decisions, 12/12).
-- 1) Settings the admin edits from the panel: daily withdrawal limit per user ($10,000),
--    the fee on a merchant who cashes out through the other channel (2%).
-- 2) The daily withdrawal limit is enforced by a trigger on the withdrawals table (every path).
-- 3) Cross-channel fee: a merchant whose buyers mostly paid in through one channel (bank/CliQ/agent/
--    card vs USDT) and who withdraws through the other one pays the fee. No fee when the buyers'
--    funding is unknown.
-- 4) Auto-confirm for UC and popularity goes from 60 to 180 minutes (editable per category already).
-- 5) The earnings hold (days) of a category becomes editable by the admin.
-- Rollback: drop the trigger b_daily_limit, private.withdrawal_daily_guard, private.cross_method,
-- private.setting, admin_settings, admin_set_setting, admin_set_category_hold, private.app_settings;
-- restore private.withdrawal_quote from 20261211-era definition; set auto_confirm_minutes back to 60.

create table if not exists private.app_settings (
  key text primary key,
  value numeric not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table private.app_settings enable row level security;
insert into private.app_settings (key, value) values
  ('withdraw_daily_limit', 10000), ('cross_method_fee_percent', 2)
on conflict do nothing;

create or replace function private.setting(p_key text) returns numeric
language sql stable security definer set search_path to '' as $$
  select coalesce((select value from private.app_settings where key = p_key),
                  case p_key when 'withdraw_daily_limit' then 10000 when 'cross_method_fee_percent' then 2 else 0 end);
$$;

create or replace function public.admin_settings() returns table(key text, value numeric)
language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.require_admin();
  return query select s.key, s.value from private.app_settings s order by s.key;
end $$;
revoke all on function public.admin_settings() from public, anon;
grant execute on function public.admin_settings() to authenticated;

create or replace function public.admin_set_setting(p_key text, p_value numeric) returns void
language plpgsql security definer set search_path to '' as $$
declare admin_id uuid := private.require_admin(); was numeric;
begin
  select s.value into was from private.app_settings s where s.key = p_key for update;
  if was is null then raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found'; end if;
  if p_value is null
     or (p_key = 'withdraw_daily_limit' and p_value not between 20 and 1000000)
     or (p_key = 'cross_method_fee_percent' and p_value not between 0 and 10) then
    raise exception 'bad value' using errcode = 'check_violation', hint = 'bad_setting';
  end if;
  update private.app_settings set value = round(p_value, 2), updated_at = now(), updated_by = admin_id where key = p_key;
  perform private.audit('setting.set', 'setting', p_key, jsonb_build_object('before', was, 'after', round(p_value, 2)));
end $$;
revoke all on function public.admin_set_setting(text, numeric) from public, anon;
grant execute on function public.admin_set_setting(text, numeric) to authenticated;

create or replace function public.admin_set_category_hold(p_slug text, p_days integer) returns void
language plpgsql security definer set search_path to '' as $$
declare was integer;
begin
  perform private.require_admin();
  select protection_days into was from public.categories where slug = p_slug for update;
  if was is null then raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found'; end if;
  if p_days is null or p_days not between 0 and 90 then
    raise exception 'bad value' using errcode = 'check_violation', hint = 'bad_setting';
  end if;
  update public.categories set protection_days = p_days where slug = p_slug;
  perform private.audit('category.hold', 'category', p_slug, jsonb_build_object('before', was, 'after', p_days));
end $$;
revoke all on function public.admin_set_category_hold(text, integer) from public, anon;
grant execute on function public.admin_set_category_hold(text, integer) to authenticated;

create or replace function private.withdrawal_daily_guard() returns trigger
language plpgsql security definer set search_path to '' as $$
declare lim numeric := private.setting('withdraw_daily_limit'); used numeric;
begin
  select coalesce(sum(amount), 0) into used from public.withdrawals
  where user_id = new.user_id and status in ('pending', 'paid') and created_at > now() - interval '24 hours';
  if used + new.amount > lim then
    raise exception 'daily withdrawal limit' using errcode = 'check_violation', hint = 'withdraw_daily_limit';
  end if;
  return new;
end $$;
drop trigger if exists b_daily_limit on public.withdrawals;
create trigger b_daily_limit before insert on public.withdrawals for each row execute function private.withdrawal_daily_guard();

create or replace function private.cross_method(p_user uuid, p_provider text) returns boolean
language plpgsql stable security definer set search_path to '' as $$
declare usdt_part numeric; known numeric;
begin
  select sum(b.t * b.u / b.a), sum(b.t) into usdt_part, known
  from (
    select o.total as t,
      (select coalesce(sum(tp.amount) filter (where tp.method = 'usdt_trc20'), 0) from public.topups tp where tp.user_id = o.buyer_id and tp.status = 'confirmed') as u,
      (select coalesce(sum(tp.amount), 0) from public.topups tp where tp.user_id = o.buyer_id and tp.status = 'confirmed') as a
    from public.orders o join public.stores s on s.id = o.store_id
    where s.owner_id = p_user and o.status = 'completed' and o.completed_at > now() - interval '90 days'
  ) b where b.a > 0;
  if coalesce(known, 0) <= 0 then return false; end if;
  if p_provider = 'usdt_trc20' then return usdt_part / known < 0.5; end if;
  return usdt_part / known > 0.5;
end $$;

create or replace function private.withdrawal_quote(p_user uuid, p_amount numeric, p_provider text)
returns table(amount numeric, platform_fee numeric, provider_fee numeric, total_fee numeric, net numeric, min_amount numeric)
language plpgsql stable security definer set search_path to '' as $$
declare
  amt numeric(14, 2) := round(coalesce(p_amount, 0), 2);
  pm public.payment_methods;
  is_merchant boolean;
  pf numeric(14, 2) := 0;
  vf numeric(14, 2) := 0;
  cross_pct numeric;
begin
  select * into pm from public.payment_methods where key = p_provider;
  is_merchant := exists (select 1 from public.stores where owner_id = p_user)
              or exists (select 1 from public.topup_agents where user_id = p_user);
  if not is_merchant and amt > 0 then
    pf := round(amt * case when amt < 100 then 0.03 when amt < 500 then 0.02 else 0.01 end, 2);
  elsif is_merchant and amt > 0 then
    cross_pct := private.setting('cross_method_fee_percent');
    if cross_pct > 0 and private.cross_method(p_user, p_provider) then
      pf := round(amt * cross_pct / 100, 2);
    end if;
  end if;
  if pm.key is not null and amt > 0 then
    vf := round(amt * pm.withdraw_fee_percent / 100 + pm.withdraw_fee_fixed, 2);
  end if;
  return query select amt, pf, vf, pf + vf, greatest(amt - pf - vf, 0), greatest(20, coalesce(pm.withdraw_min, 20));
end $$;

update public.categories set auto_confirm_minutes = 180 where slug in ('uc', 'popularity') and auto_confirm_minutes < 180;
