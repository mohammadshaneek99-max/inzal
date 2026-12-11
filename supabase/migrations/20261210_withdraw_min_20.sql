-- Minimum withdrawal lowered from $50 to $20 (decided 2026-12-10).
alter table public.withdrawals drop constraint if exists withdrawals_amount_check;
alter table public.withdrawals add constraint withdrawals_amount_check check (amount >= 20);
alter table public.payment_methods drop constraint if exists payment_methods_withdraw_min_check;
alter table public.payment_methods add constraint payment_methods_withdraw_min_check check (withdraw_min >= 20);
update public.payment_methods set withdraw_min = 20 where withdraw_min = 50;
-- private.withdrawal_quote: the floor in min_amount is now greatest(20, withdraw_min).
do $$
declare def text := pg_get_functiondef('private.withdrawal_quote'::regproc);
begin
  if position('greatest(50, coalesce(pm.withdraw_min, 50))' in def) > 0 then
    execute replace(def, 'greatest(50, coalesce(pm.withdraw_min, 50))', 'greatest(20, coalesce(pm.withdraw_min, 20))');
  end if;
end $$;
