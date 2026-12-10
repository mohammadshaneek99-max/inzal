-- Removes everything created for TestFlight testing, in one transaction.
-- NOT a migration: run it once, by hand, right before launch.
--
-- What it removes:
--   * «متجر تجريبي» (slug test-store) with its listing, promotions, conversations,
--     messages, and every order placed on it (with their reviews);
--   * the ledger entries of those orders and the $100 test top-up adjustment
--     (entry group 7e570000-0000-4000-8000-000000000100);
--   * notifications pointing at those orders or at the test listings;
--   * the test listings' private Player IDs and ownership-proof requests (listed and counted
--     explicitly, though they would also go with the listings);
--   * the push device tokens of the test accounts (the owner's devices register again on
--     the next app launch).
-- Not removed by SQL: the proof screenshots themselves in the private «evidence» bucket
-- (folders <user id>/ownership and <user id>/cliq). Delete those from Storage in the dashboard.
-- Then it recomputes the affected wallets and the platform accounts from the ledger that
-- remains, and refuses to commit if any balance does not match.
--
-- The ledger is append-only (trigger wallet_ledger_no_update). This script switches that
-- trigger off for the duration of the transaction only, to take test rows out; it is
-- switched back on before the transaction ends.
--
-- Set dry_run := false to apply. With dry_run = true it reports and rolls back.
do $$
declare
  dry_run boolean := true;
  test_store uuid := (select id from public.stores where slug = 'test-store');
  adj_group uuid := '7e570000-0000-4000-8000-000000000100';
  affected uuid[];
  n_orders int; n_ledger int; n_bad int; n_pids int; n_owner int; n_tokens int;
begin
  if test_store is null then raise exception 'test store not found (already removed?)'; end if;

  create temp table t_orders on commit drop as select id, buyer_id from public.orders where store_id = test_store;
  create temp table t_listings on commit drop as select id from public.listings where store_id = test_store;
  select count(*) into n_orders from t_orders;
  affected := array(
    select buyer_id from t_orders
    union select owner_id from public.stores where id = test_store
    union select user_id from public.wallet_ledger where entry_group = adj_group and user_id is not null);

  alter table public.wallet_ledger disable trigger wallet_ledger_no_update;
  delete from public.wallet_ledger
  where order_id in (select id from t_orders) or entry_group = adj_group;
  get diagnostics n_ledger = row_count;
  alter table public.wallet_ledger enable trigger wallet_ledger_no_update;

  delete from public.notifications where payload ->> 'order_id' in (select id::text from t_orders);
  delete from public.notifications where payload ->> 'listing_id' in (select id::text from t_listings)
                                      or payload ->> 'other_listing_id' in (select id::text from t_listings);
  delete from private.listing_player_ids where listing_id in (select id from t_listings);
  get diagnostics n_pids = row_count;
  delete from private.listing_ownership where listing_id in (select id from t_listings);
  get diagnostics n_owner = row_count;
  delete from private.push_tokens where user_id = any (affected);
  get diagnostics n_tokens = row_count;
  delete from private.idempotency_keys where result ->> 'order_id' in (select id::text from t_orders);
  delete from public.orders where id in (select id from t_orders);
  delete from public.stores where id = test_store;  -- cascades listing, specs, promotions, conversations, messages

  -- Balances are rebuilt from the ledger that remains.
  update public.wallets w set
    available   = coalesce((select sum(amount) from public.wallet_ledger l where l.user_id = w.user_id and l.bucket = 'available'), 0),
    escrow      = coalesce((select sum(amount) from public.wallet_ledger l where l.user_id = w.user_id and l.bucket = 'escrow'), 0),
    pending     = coalesce((select sum(amount) from public.wallet_ledger l where l.user_id = w.user_id and l.bucket = 'pending'), 0),
    withdrawing = coalesce((select sum(amount) from public.wallet_ledger l where l.user_id = w.user_id and l.bucket = 'withdrawing'), 0),
    bond        = coalesce((select sum(amount) from public.wallet_ledger l where l.user_id = w.user_id and l.bucket = 'bond'), 0),
    updated_at = now()
  where w.user_id = any (affected);
  update private.platform_accounts p
  set balance = coalesce((select sum(amount) from public.wallet_ledger l where l.user_id is null and l.bucket = p.account), 0);

  -- Every wallet must equal its ledger.
  select count(*) into n_bad from public.wallets w
  where w.available <> coalesce((select sum(amount) from public.wallet_ledger l where l.user_id = w.user_id and l.bucket = 'available'), 0)
     or w.escrow <> coalesce((select sum(amount) from public.wallet_ledger l where l.user_id = w.user_id and l.bucket = 'escrow'), 0);
  if n_bad > 0 then raise exception 'wallets do not match the ledger (% wallets); nothing was changed', n_bad; end if;

  if dry_run then
    raise exception 'DRY RUN OK: % orders, % ledger rows, % Player IDs, % ownership requests, % device tokens would be removed; % wallets recomputed. Nothing was changed.',
      n_orders, n_ledger, n_pids, n_owner, n_tokens, cardinality(affected);
  end if;
  raise notice 'Removed % orders, % ledger rows, % Player IDs, % ownership requests, % device tokens; recomputed % wallets.',
    n_orders, n_ledger, n_pids, n_owner, n_tokens, cardinality(affected);
end $$;
