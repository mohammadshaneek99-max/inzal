-- View counter: one view per signed-in user per listing per day (Amman day).
-- The owner's own views and guests are not counted. Rows older than yesterday are removed nightly.
create table if not exists private.listing_views (
  listing_id uuid not null references public.listings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  primary key (listing_id, user_id, day)
);
create index if not exists listing_views_day_idx on private.listing_views (day);
alter table private.listing_views enable row level security;
revoke all on private.listing_views from public, anon, authenticated;

create or replace function public.record_listing_view(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := private.require_user();
  d date := (now() at time zone 'Asia/Amman')::date;
begin
  if not exists (
    select 1 from public.listings l
    where l.id = p_listing_id and l.status = 'active'
      and l.store_id is distinct from private.my_store_id()
  ) then
    return;
  end if;
  insert into private.listing_views (listing_id, user_id, day)
  values (p_listing_id, uid, d)
  on conflict do nothing;
  if found then
    update public.listings set views_count = views_count + 1 where id = p_listing_id;
  end if;
end;
$$;

revoke execute on function public.record_listing_view(uuid) from public, anon;
grant execute on function public.record_listing_view(uuid) to authenticated;

select cron.schedule('inzal-views-cleanup', '23 3 * * *',
  $c$delete from private.listing_views where day < (now() at time zone 'Asia/Amman')::date - 1$c$);

-- Rollback:
-- select cron.unschedule('inzal-views-cleanup');
-- revoke execute on function public.record_listing_view(uuid) from authenticated;
-- drop table private.listing_views;
