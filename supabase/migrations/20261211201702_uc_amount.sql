-- Phase 7c. UC listings carry their amount, so the wallet's «حوّل رصيدك لشدات» can rank offers by
-- price per UC. Required for self top-up (uc_topup) and code (uc_code) listings.
-- Also listing_new_columns_grants (20261211201714): listings uses column-level grants, so the new
-- seller fields must be granted to be writable from the app (sub_option from phase 3, uc_amount).
alter table public.listings add column if not exists uc_amount int;
alter table public.listings drop constraint if exists listings_uc_amount_range;
alter table public.listings add constraint listings_uc_amount_range check (uc_amount is null or uc_amount between 10 and 200000);

create or replace function private.listing_uc_amount()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.subcategory in ('uc_topup', 'uc_code') then
    if new.uc_amount is null then
      raise exception 'uc amount' using errcode = 'check_violation', hint = 'uc_amount_required';
    end if;
  else
    new.uc_amount := null;
  end if;
  return new;
end;
$$;
revoke all on function private.listing_uc_amount() from public, anon, authenticated;
drop trigger if exists listings_uc_amount on public.listings;
create trigger listings_uc_amount before insert or update of subcategory, uc_amount on public.listings
  for each row execute function private.listing_uc_amount();
create index if not exists listings_uc_offers on public.listings (category_id, subcategory) where status = 'active' and uc_amount is not null;

-- (listing_new_columns_grants)
grant insert (sub_option, uc_amount), update (sub_option, uc_amount) on public.listings to authenticated;

-- Rollback: revoke those grants; drop trigger listings_uc_amount, private.listing_uc_amount, the index and listings.uc_amount.
