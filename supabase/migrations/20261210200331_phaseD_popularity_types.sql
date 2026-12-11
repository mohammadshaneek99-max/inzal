-- Phase D: popularity sub-types (planes / cars and big gifts / misc), chosen by the seller and
-- filterable when browsing. Rollback at the end of the file.

alter table public.listings add column if not exists subcategory text
  check (subcategory in ('planes', 'cars_gifts', 'misc'));

comment on column public.listings.subcategory is
  'Popularity listings only: planes (shown with an instant-support tag), cars_gifts or misc.';

create index if not exists listings_category_subcategory_idx
  on public.listings (category_id, subcategory) where status = 'active';

grant insert (subcategory), update (subcategory) on public.listings to authenticated;

-- Popularity listings always carry a sub-type (misc when none is given); other categories never do.
create or replace function private.listing_subcategory()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.category_kind;
begin
  select c.kind into k from public.categories c where c.id = new.category_id;
  if k = 'popularity' then
    new.subcategory := coalesce(new.subcategory, 'misc');
  else
    new.subcategory := null;
  end if;
  return new;
end;
$$;

drop trigger if exists listings_subcategory on public.listings;
create trigger listings_subcategory before insert or update of category_id, subcategory on public.listings
  for each row execute function private.listing_subcategory();

update public.listings l set subcategory = 'misc'
from public.categories c
where c.id = l.category_id and c.kind = 'popularity' and l.subcategory is null;

create or replace function private.listing_matches(l public.listings, spec public.account_specs, f jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
        (f ->> 'price_min' is null or l.price_usdt >= (f ->> 'price_min')::numeric)
    and (f ->> 'price_max' is null or l.price_usdt <= (f ->> 'price_max')::numeric)
    and (f ->> 'subcategory' is null or l.subcategory = f ->> 'subcategory')
    and (f ->> 'region' is null or spec.region::text = f ->> 'region')
    and (f ->> 'account_level_min' is null or spec.account_level >= (f ->> 'account_level_min')::int)
    and (f ->> 'account_level_max' is null or spec.account_level <= (f ->> 'account_level_max')::int)
    and (f ->> 'collection_level_min' is null or spec.collection_level >= (f ->> 'collection_level_min')::int)
    and (f ->> 'collection_level_max' is null or spec.collection_level <= (f ->> 'collection_level_max')::int)
    and (f ->> 'x_suits_min' is null or spec.x_suits >= (f ->> 'x_suits_min')::int)
    and (f ->> 'mythic_items_min' is null or spec.mythic_items >= (f ->> 'mythic_items_min')::int)
    and (f ->> 'upgradable_guns_min' is null or spec.upgradable_guns >= (f ->> 'upgradable_guns_min')::int)
    and (f ->> 'maxed_guns_min' is null or spec.maxed_guns >= (f ->> 'maxed_guns_min')::int)
    and (f ->> 'vehicles_min' is null or spec.upgraded_vehicles >= (f ->> 'vehicles_min')::int)
    and (f ->> 'warranty_min' is null or coalesce(l.warranty_days, 0) >= (f ->> 'warranty_min')::int)
    and (coalesce((f ->> 'instant')::boolean, false) = false
         or private.is_instant_delivery(l.delivery_method, l.delivery_eta_minutes))
    and (jsonb_typeof(f -> 'guns') is distinct from 'array'
         or spec.upgraded_gun_list @> array(select jsonb_array_elements_text(f -> 'guns')))
    and (jsonb_typeof(f -> 'rares') is distinct from 'array'
         or spec.rare_items @> array(select jsonb_array_elements_text(f -> 'rares')))
    and (jsonb_typeof(f -> 'ranks') is distinct from 'array'
         or spec.highest_rank::text in (select jsonb_array_elements_text(f -> 'ranks')))
    and (jsonb_typeof(f -> 'changeable_links') is distinct from 'array'
         or not exists (
           select 1 from jsonb_array_elements_text(f -> 'changeable_links') link
           where case link
             when 'email' then spec.link_email
             when 'phone' then spec.link_phone
             when 'facebook' then spec.link_facebook
             when 'twitter' then spec.link_twitter
           end is distinct from 'changeable'));
$$;

-- The result row gains the sub-type, so the function is recreated.
drop function if exists public.search_listings(smallint, jsonb, text, integer, integer);
create function public.search_listings(p_category smallint, p_filters jsonb default '{}'::jsonb,
                                       p_sort text default 'newest', p_limit integer default 20,
                                       p_offset integer default 0)
returns table (listing_id uuid, title text, price_usdt numeric, listing_type public.listing_type, cover_path text,
               has_video boolean, published_at timestamptz, is_promoted boolean, store_id uuid, store_slug text,
               store_name text, store_avatar text, store_tier public.store_tier, store_verified boolean,
               store_rating numeric, store_deals integer, store_reviews integer,
               delivery_method public.delivery_method, delivery_eta_minutes integer, instant boolean,
               warranty_days smallint, account_level smallint, collection_level smallint,
               highest_rank public.game_rank, x_suits smallint, mythic_items smallint, upgradable_guns smallint,
               maxed_guns smallint, upgraded_vehicles smallint, upgraded_gun_list text[], rare_items text[],
               region public.game_region, link_email public.link_state, link_phone public.link_state,
               link_facebook public.link_state, link_twitter public.link_state, subcategory text)
language sql
stable
set search_path = ''
as $$
  select l.id, l.title, l.price_usdt, l.listing_type, l.cover_path, l.video_url is not null, l.published_at,
         exists (select 1 from public.promotions p
                 where p.listing_id = l.id and p.placement = 'list_top' and now() between p.starts_at and p.ends_at),
         s.id, s.slug, s.name, s.avatar_url, s.tier, s.tier <> 'new', s.rating_weighted, s.completed_deals,
         s.reviews_count, l.delivery_method, l.delivery_eta_minutes,
         private.is_instant_delivery(l.delivery_method, l.delivery_eta_minutes), l.warranty_days,
         a.account_level, a.collection_level, a.highest_rank, a.x_suits, a.mythic_items, a.upgradable_guns,
         a.maxed_guns, a.upgraded_vehicles, coalesce(a.upgraded_gun_list, '{}'), coalesce(a.rare_items, '{}'), a.region,
         a.link_email, a.link_phone, a.link_facebook, a.link_twitter, l.subcategory
  from public.listings l
  join public.stores s on s.id = l.store_id and s.status = 'active'
  left join public.account_specs a on a.listing_id = l.id
  where l.category_id = p_category
    and l.status = 'active'
    and private.listing_matches(l, a, coalesce(p_filters, '{}'::jsonb))
    and (coalesce(p_filters ->> 'q', '') = '' or l.search_text @@ plainto_tsquery('simple', p_filters ->> 'q'))
  order by
    exists (select 1 from public.promotions p
            where p.listing_id = l.id and p.placement = 'list_top' and now() between p.starts_at and p.ends_at) desc,
    case when p_sort = 'price_asc' then l.price_usdt end asc,
    case when p_sort = 'price_desc' then l.price_usdt end desc,
    case when p_sort = 'rating' then s.rating_weighted end desc nulls last,
    l.published_at desc
  limit least(greatest(p_limit, 1), 50)
  offset greatest(p_offset, 0);
$$;

revoke all on function public.search_listings(smallint, jsonb, text, integer, integer) from public;
grant execute on function public.search_listings(smallint, jsonb, text, integer, integer) to anon, authenticated;

-- Rollback:
--   drop function public.search_listings(smallint, jsonb, text, integer, integer);
--   (recreate it from 20261210194157_phaseC_rares_specs.sql), and the same for private.listing_matches;
--   drop trigger listings_subcategory on public.listings; drop function private.listing_subcategory();
--   drop index public.listings_category_subcategory_idx; alter table public.listings drop column subcategory;
