-- Phase 5 (operations): indexes for the filters and admin queues that had none, plus the two
-- items the performance advisor flagged. All tables are small today, so this is cheap now.

-- Account filters that run on their own (the existing index leads with account_level).
create index if not exists account_specs_collection_idx on public.account_specs (collection_level);
create index if not exists account_specs_mythic_idx on public.account_specs (mythic_items);

-- Admin queues.
create index if not exists orders_disputed_idx on public.orders (disputed_at) where status = 'disputed';
create index if not exists topups_pending_idx on public.topups (created_at) where status = 'pending';

-- Advisor: unindexed foreign key, and a table without a primary key.
create index if not exists usdt_senders_user_idx on private.usdt_senders (user_id);
alter table private.rate_events add column if not exists id bigint generated always as identity;
do $$ begin
  alter table private.rate_events add primary key (id);
exception when invalid_table_definition then null;
end $$;
