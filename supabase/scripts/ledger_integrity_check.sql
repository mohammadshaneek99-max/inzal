-- Read-only health check for the money tables. Every number should be 0.
select
  -- wallets whose stored balance differs from the sum of their ledger entries
  (select count(*) from public.wallets w
    where w.available   <> coalesce((select sum(amount) from public.wallet_ledger l where l.user_id = w.user_id and l.bucket = 'available'), 0)
       or w.escrow      <> coalesce((select sum(amount) from public.wallet_ledger l where l.user_id = w.user_id and l.bucket = 'escrow'), 0)
       or w.pending     <> coalesce((select sum(amount) from public.wallet_ledger l where l.user_id = w.user_id and l.bucket = 'pending'), 0)
       or w.withdrawing <> coalesce((select sum(amount) from public.wallet_ledger l where l.user_id = w.user_id and l.bucket = 'withdrawing'), 0)
  ) as mismatched_wallets,
  -- double-entry: every movement's two sides must cancel out
  (select count(*) from (select entry_group from public.wallet_ledger group by entry_group having sum(amount) <> 0) g) as unbalanced_groups,
  (select coalesce(sum(amount), 0) from public.wallet_ledger) as ledger_total,
  -- escrow held for orders that are no longer open
  (select count(*) from public.orders o where o.status in ('cancelled', 'refunded') and o.completed_at is null
     and exists (select 1 from public.wallet_ledger l where l.order_id = o.id and l.bucket = 'escrow' group by l.order_id having sum(l.amount) <> 0)) as stuck_escrow;
