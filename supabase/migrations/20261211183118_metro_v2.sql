-- Metro Royale v2: weapons grouped by class with a picture per skin (Iron Front / Cobra / plain),
-- special traits per item kind (up to 4, like the game), a rarity colour chosen by the seller,
-- and a «full stash» listing that sells many items at once.
-- Rollback: drop the new listings columns and metro_items columns; restore listing_matches,
--   search_listings and listings_metro_guard from 20261211100502_metro_filter.sql / review_fixes_1.sql.

alter table public.metro_items
  add column if not exists weapon_class text
    check (weapon_class is null or weapon_class in ('ar', 'smg', 'sniper', 'dmr', 'lmg', 'shotgun', 'special')),
  add column if not exists image_iron_url text check (image_iron_url is null or image_iron_url ~ '^https://'),
  add column if not exists image_cobra_url text check (image_cobra_url is null or image_cobra_url ~ '^https://');

insert into public.metro_items (key, name_ar, kind, is_rare, sort) values
  ('js9', 'JS9', 'weapon', false, 57), ('asm_abakan', 'ASM Abakan', 'weapon', false, 22),
  ('honey_badger', 'Honey Badger', 'weapon', false, 23), ('air_rifle', 'بندقية هوائية', 'weapon', false, 35)
on conflict (key) do nothing;

update public.metro_items set weapon_class = c.cls from (values
  ('m416','ar'),('akm','ar'),('scar_l','ar'),('m762','ar'),('groza','ar'),('aug','ar'),('ace32','ar'),('famas','ar'),
  ('m16a4','ar'),('mk47','ar'),('g36c','ar'),('qbz','ar'),('asm_abakan','ar'),('honey_badger','ar'),
  ('ump45','smg'),('vector','smg'),('uzi','smg'),('p90','smg'),('mp5k','smg'),('tommy','smg'),('pp19','smg'),('js9','smg'),
  ('kar98k','sniper'),('m24','sniper'),('awm','sniper'),('amr','sniper'),('mosin','sniper'),('air_rifle','sniper'),
  ('mini14','dmr'),('sks','dmr'),('slr','dmr'),('mk14','dmr'),('mk12','dmr'),('vss','dmr'),
  ('m249','lmg'),('dp28','lmg'),('mg3','lmg'),
  ('s12k','shotgun'),('dbs','shotgun'),('s1897','shotgun'),('s686','shotgun')
) as c(k, cls) where metro_items.key = c.k;
update public.metro_items set name_ar = 'Kar98k' where key = 'kar98k';

alter table public.listings
  add column if not exists metro_variant text check (metro_variant is null or metro_variant in ('iron_front', 'cobra', 'plain')),
  add column if not exists metro_traits text[] not null default '{}' check (cardinality(metro_traits) <= 4),
  add column if not exists metro_rarity text not null default 'gold' check (metro_rarity in ('gold', 'red', 'purple')),
  add column if not exists metro_stash jsonb;
grant insert (metro_variant, metro_traits, metro_rarity, metro_stash),
      update (metro_variant, metro_traits, metro_rarity, metro_stash) on public.listings to authenticated;

/** The traits each kind of item can carry in the game. */
create or replace function private.metro_trait_ok(p_kind text, p_trait text)
returns boolean language sql immutable set search_path to '' as $$
  select case p_kind
    when 'weapon' then p_trait in ('light_mag','ext_mag','ap_rounds','pierce_rounds','explosive_rounds','excellent_rounds',
                                   'assembly','modified_rifle','smart_scope')
    when 'armor' then p_trait in ('poison_resist','lead_lined','blast_resist','fire_resist','cushioning','ergonomics',
                                  'limb_armor','durable','thick','protection_set')
    when 'helmet' then p_trait in ('protection_set','tactical_lens','durable','tactical_sonar','thick')
    when 'backpack' then p_trait in ('first_aid','encrypted','encrypted_adv','flexible','flexible_adv','loot_detector')
    else false end;
$$;

create or replace function private.listings_metro_guard()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  item public.metro_items;
  is_metro boolean := (select kind from public.categories where id = new.category_id) = 'metro_gear';
  sub text := coalesce(new.subcategory, 'gear');
  t text;
  n int;
begin
  if not is_metro then
    if new.metro_item_key is not null or new.metro_variant is not null or cardinality(new.metro_traits) > 0
       or new.metro_stash is not null then
      raise exception 'metro fields on a non-metro listing' using errcode = 'check_violation', hint = 'invalid_input';
    end if;
    return new;
  end if;

  if sub = 'stash' then
    -- A whole stash: counts of each kind, no single catalog item.
    if new.metro_item_key is not null or new.metro_stash is null or jsonb_typeof(new.metro_stash) <> 'object' then
      raise exception 'stash needs counts' using errcode = 'check_violation', hint = 'metro_stash_required';
    end if;
    n := 0;
    for t in select jsonb_object_keys(new.metro_stash) loop
      if t not in ('weapons', 'armor', 'helmets', 'backpacks', 'mythic')
         or jsonb_typeof(new.metro_stash -> t) <> 'number'
         or (new.metro_stash ->> t)::numeric not between 0 and 9999
         or (new.metro_stash ->> t)::numeric <> trunc((new.metro_stash ->> t)::numeric) then
        raise exception 'invalid stash' using errcode = 'check_violation', hint = 'invalid_input';
      end if;
      n := n + (new.metro_stash ->> t)::int;
    end loop;
    if n = 0 then
      raise exception 'stash needs counts' using errcode = 'check_violation', hint = 'metro_stash_required';
    end if;
    new.metro_variant := null;
    new.metro_traits := '{}';
    return new;
  end if;
  new.metro_stash := null;

  if new.metro_item_key is null then
    if sub <> 'carry' then
      raise exception 'metro item required' using errcode = 'check_violation', hint = 'metro_item_required';
    end if;
    new.metro_variant := null;
    new.metro_traits := '{}';
    return new;
  end if;

  select * into item from public.metro_items where key = new.metro_item_key;
  if not found or (not item.is_active and (tg_op = 'INSERT' or new.metro_item_key is distinct from old.metro_item_key)) then
    raise exception 'invalid metro item' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  if new.metro_variant is not null and item.kind not in ('weapon', 'armor', 'helmet') then
    raise exception 'no skins for this item' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  foreach t in array new.metro_traits loop
    if not private.metro_trait_ok(item.kind, t) then
      raise exception 'invalid trait' using errcode = 'check_violation', hint = 'invalid_input';
    end if;
  end loop;
  if (select count(distinct x) from unnest(new.metro_traits) x) <> cardinality(new.metro_traits) then
    raise exception 'duplicate trait' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  if item.is_rare and private.is_member_request()
     and (tg_op = 'INSERT' or new.metro_item_key is distinct from old.metro_item_key or new.store_id <> old.store_id)
     and not coalesce((select id_verified from public.stores where id = new.store_id), false) then
    raise exception 'rare metro item needs a verified store' using errcode = 'check_violation', hint = 'rare_requires_verification';
  end if;
  return new;
end;
$function$;
drop trigger if exists listings_metro_guard on public.listings;
create trigger listings_metro_guard
  before insert or update of metro_item_key, store_id, category_id, subcategory, metro_variant, metro_traits, metro_stash
  on public.listings for each row execute function private.listings_metro_guard();

-- Filters: skin, rarity, minimum trait count, and traits that must all be present.
create or replace function private.listing_matches(l public.listings, spec public.account_specs, f jsonb)
returns boolean language sql immutable set search_path to '' as $function$
  select
        (f ->> 'price_min' is null or l.price_usdt >= (f ->> 'price_min')::numeric)
    and (f ->> 'price_max' is null or l.price_usdt <= (f ->> 'price_max')::numeric)
    and (f ->> 'subcategory' is null or l.subcategory = f ->> 'subcategory')
    and (f ->> 'metro_item' is null or l.metro_item_key = f ->> 'metro_item')
    and (jsonb_typeof(f -> 'metro_items') is distinct from 'array'
         or l.metro_item_key in (select jsonb_array_elements_text(f -> 'metro_items')))
    and (f ->> 'metro_variant' is null or l.metro_variant = f ->> 'metro_variant')
    and (f ->> 'metro_rarity' is null or l.metro_rarity = f ->> 'metro_rarity')
    and (f ->> 'metro_traits_min' is null or cardinality(l.metro_traits) >= (f ->> 'metro_traits_min')::int)
    and (jsonb_typeof(f -> 'metro_traits') is distinct from 'array'
         or l.metro_traits @> array(select jsonb_array_elements_text(f -> 'metro_traits')))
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

-- search_listings gains the Metro columns and a «strongest» sort (most traits first).
drop function if exists public.search_listings(smallint, jsonb, text, integer, integer);
create function public.search_listings(p_category smallint, p_filters jsonb default '{}'::jsonb, p_sort text default 'newest',
  p_limit integer default 20, p_offset integer default 0)
returns table(listing_id uuid, title text, price_usdt numeric, listing_type listing_type, cover_path text, has_video boolean,
  published_at timestamptz, is_promoted boolean, store_id uuid, store_slug text, store_name text, store_avatar text,
  store_tier store_tier, store_verified boolean, store_rating numeric, store_deals integer, store_reviews integer,
  delivery_method delivery_method, delivery_eta_minutes integer, instant boolean, warranty_days smallint,
  account_level smallint, collection_level smallint, highest_rank game_rank, x_suits smallint, mythic_items smallint,
  upgradable_guns smallint, maxed_guns smallint, upgraded_vehicles smallint, upgraded_gun_list text[], rare_items text[],
  region game_region, link_email link_state, link_phone link_state, link_facebook link_state, link_twitter link_state,
  subcategory text, store_id_verified boolean, store_country text,
  metro_item_key text, metro_variant text, metro_traits text[], metro_rarity text, metro_stash jsonb)
language sql stable set search_path to '' as $function$
  select l.id, l.title, l.price_usdt, l.listing_type, l.cover_path, l.video_url is not null, l.published_at,
         exists (select 1 from public.promotions p
                 where p.listing_id = l.id and p.placement = 'list_top' and now() between p.starts_at and p.ends_at),
         s.id, s.slug, s.name, s.avatar_url, s.tier, s.tier <> 'new', s.rating_weighted, s.completed_deals,
         s.reviews_count, l.delivery_method, l.delivery_eta_minutes,
         private.is_instant_delivery(l.delivery_method, l.delivery_eta_minutes), l.warranty_days,
         a.account_level, a.collection_level, a.highest_rank, a.x_suits, a.mythic_items, a.upgradable_guns,
         a.maxed_guns, a.upgraded_vehicles, coalesce(a.upgraded_gun_list, '{}'), coalesce(a.rare_items, '{}'), a.region,
         a.link_email, a.link_phone, a.link_facebook, a.link_twitter, l.subcategory, s.id_verified, s.country,
         l.metro_item_key, l.metro_variant, l.metro_traits, l.metro_rarity, l.metro_stash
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
    l.ownership_verified desc,
    case when p_sort = 'strongest' then cardinality(l.metro_traits) end desc nulls last,
    case when p_sort = 'price_asc' then l.price_usdt end asc,
    case when p_sort = 'price_desc' then l.price_usdt end desc,
    case when p_sort = 'rating' then s.rating_weighted end desc nulls last,
    l.published_at desc
  limit least(greatest(p_limit, 1), 50)
  offset greatest(p_offset, 0);
$function$;
grant execute on function public.search_listings(smallint, jsonb, text, integer, integer) to anon, authenticated, service_role;

-- How many active listings each Metro item has, for the counts on the item grid.
create or replace function public.metro_item_counts()
returns table(metro_item_key text, listings bigint, min_price numeric)
language sql stable set search_path to '' as $$
  select l.metro_item_key, count(*), min(l.price_usdt)
  from public.listings l
  join public.stores s on s.id = l.store_id and s.status = 'active'
  where l.status = 'active' and l.metro_item_key is not null
  group by l.metro_item_key;
$$;
grant execute on function public.metro_item_counts() to anon, authenticated;

create or replace function public.admin_set_metro_images(p_key text, p_plain text, p_iron text, p_cobra text)
returns void language plpgsql security definer set search_path to '' as $$
declare admin_id uuid := private.require_admin();
begin
  if (p_plain is not null and p_plain !~ '^https://') or (p_iron is not null and p_iron !~ '^https://')
     or (p_cobra is not null and p_cobra !~ '^https://') then
    raise exception 'invalid url' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  update public.metro_items set image_url = p_plain, image_iron_url = p_iron, image_cobra_url = p_cobra where key = p_key;
  perform private.audit('metro_item.images', 'metro_item', p_key, jsonb_build_object('by', admin_id));
end $$;
revoke all on function public.admin_set_metro_images(text, text, text, text) from public, anon;
grant execute on function public.admin_set_metro_images(text, text, text, text) to authenticated;

-- «Full stash» is a Metro subcategory.
update public.categories set subcategory_keys = array_append(subcategory_keys, 'stash')
 where kind = 'metro_gear' and not ('stash' = any (coalesce(subcategory_keys, '{}')));
