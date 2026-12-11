-- Phase D: eight home tiles, each with its own sub-types (listings.subcategory).
-- Applied live as phaseD_subcategory_keys / _values / _trigger / _check / phaseD_fold_categories.

alter table public.categories add column if not exists subcategory_keys text[] not null default '{}';

update public.categories set subcategory_keys = array['planes','cars_gifts','misc'] where slug = 'popularity';
update public.categories set subcategory_keys = array['uc_topup','royal_pass','prime'] where slug = 'uc';
update public.categories set subcategory_keys = array['coop_card','car_skin'] where slug = 'cars';
update public.categories set subcategory_keys = array['x_suit','outfit_skin','gun_skin'] where slug = 'x-suits';
update public.categories set subcategory_keys = array['names','clans','channels','merchant','other'] where slug = 'services';
update public.categories set subcategory_keys = array['conqueror','ace','crown'] where slug = 'conqueror';
update public.categories set subcategory_keys = array['gear','carry'] where slug = 'metro';

-- The sub-type must belong to the listing's category; popularity defaults to 'misc'.
create or replace function private.listing_subcategory() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  keys text[];
  slug_ text;
begin
  select c.subcategory_keys, c.slug into keys, slug_ from public.categories c where c.id = new.category_id;
  if coalesce(cardinality(keys), 0) = 0 then
    new.subcategory := null;
  elsif new.subcategory is null then
    if slug_ = 'popularity' then new.subcategory := 'misc'; end if;
  elsif not (new.subcategory = any (keys)) then
    raise exception 'bad subcategory' using errcode = 'check_violation', hint = 'bad_subcategory';
  end if;
  return new;
end;
$$;

alter table public.listings drop constraint if exists listings_subcategory_check;
alter table public.listings add constraint listings_subcategory_format check (subcategory is null or subcategory ~ '^[a-z_]{2,24}$');

-- Old stand-alone categories now live as sub-types of a tile (passes → uc, coop cards → cars,
-- skins → x-suits, names/clans/channels/merchant services → services). Only empty ones are hidden.
update public.categories set is_active = false, show_on_home = false
 where slug in ('passes','coop-cards','skins','names','clans','channels','merchant-services')
   and not exists (select 1 from public.listings l where l.category_id = categories.id);
