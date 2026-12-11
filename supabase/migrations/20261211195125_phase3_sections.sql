-- Phase 3: each home tile gets its own sub-types, and some sub-types a second level of options
-- (listings.sub_option, allowed values in categories.sub_options). Two migrations applied together:
-- phase3_sections and phase3_sections_filter (20261211195254).
alter table public.categories add column if not exists sub_options jsonb not null default '{}'::jsonb;
alter table public.listings add column if not exists sub_option text;
alter table public.listings drop constraint if exists listings_sub_option_format;
alter table public.listings add constraint listings_sub_option_format check (sub_option is null or sub_option ~ '^[a-z_]{2,24}$');

update public.categories set subcategory_keys = array['conq_classic','conq_ultimate','conq_metro'],
  sub_options = '{"conq_classic":["normal","high_kd","top"],"conq_ultimate":["legend","top","title"],"conq_metro":["normal","top"]}'::jsonb
  where slug = 'conqueror';
update public.categories set subcategory_keys = array['gear','stash'] where slug = 'metro';
update public.categories set subcategory_keys = array['uc_topup','uc_code','royal_pass','prime'] where slug = 'uc';
update public.categories set subcategory_keys = array['coop_card','car_skin','car_seasonal'] where slug = 'cars';
update public.categories set subcategory_keys = array['x_suit','seasonal','outfit_skin','gun_skin'] where slug = 'x-suits';
update public.categories set subcategory_keys = array['names','clans','channels','level_up','rank_push','achievements','coaching','design','merchant','other']
  where slug = 'services';

-- The sub-type must be one of the category's, and when that sub-type has options, one of them.
create or replace function private.listing_subcategory()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  keys text[];
  opts jsonb;
  slug_ text;
begin
  select c.subcategory_keys, c.sub_options, c.slug into keys, opts, slug_ from public.categories c where c.id = new.category_id;
  if coalesce(cardinality(keys), 0) = 0 then
    new.subcategory := null;
  elsif new.subcategory is null then
    if slug_ = 'popularity' then new.subcategory := 'misc'; end if;
  elsif not (new.subcategory = any (keys)) then
    raise exception 'bad subcategory' using errcode = 'check_violation', hint = 'bad_subcategory';
  end if;

  opts := case when new.subcategory is null then null else opts -> new.subcategory end;
  if jsonb_typeof(opts) = 'array' and jsonb_array_length(opts) > 0 then
    if new.sub_option is null then
      raise exception 'option required' using errcode = 'check_violation', hint = 'sub_option_required';
    elsif not (opts ? new.sub_option) then
      raise exception 'bad option' using errcode = 'check_violation', hint = 'bad_sub_option';
    end if;
  else
    new.sub_option := null;
  end if;
  return new;
end;
$function$;

-- (phase3_sections_filter) Check the option on any change to it too.
drop trigger if exists listings_subcategory on public.listings;
create trigger listings_subcategory before insert or update of category_id, subcategory, sub_option on public.listings
  for each row execute function private.listing_subcategory();

-- (phase3_sections_filter) private.listing_matches gained one line, filtering by option:
--   and (f ->> 'sub_option' is null or l.sub_option = f ->> 'sub_option')
-- The full body is in the live database; see 20261210200331_phaseD_popularity_types.sql for the rest.

-- Rollback: restore the previous subcategory_keys (see 20261211065109_phaseD_categories.sql),
-- the previous listing_subcategory() and trigger, drop listings.sub_option and categories.sub_options.
