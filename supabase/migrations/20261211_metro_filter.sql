-- Buyers can filter Metro Royale listings by catalog item (filter key metro_item).
-- Rollback: recreate private.listing_matches without the metro_item line.
create or replace function private.listing_matches(l public.listings, spec public.account_specs, f jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select
        (f ->> 'price_min' is null or l.price_usdt >= (f ->> 'price_min')::numeric)
    and (f ->> 'price_max' is null or l.price_usdt <= (f ->> 'price_max')::numeric)
    and (f ->> 'subcategory' is null or l.subcategory = f ->> 'subcategory')
    and (f ->> 'metro_item' is null or l.metro_item_key = f ->> 'metro_item')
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
$function$;
