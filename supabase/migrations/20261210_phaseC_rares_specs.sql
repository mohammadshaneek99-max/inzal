-- Phase C: rare items, collection-level filtering, and the fields the new account cards show.

create table if not exists public.rare_items (
  key text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  name_ar text not null,
  image_url text,
  sort smallint not null default 0,
  is_active boolean not null default true
);
alter table public.rare_items enable row level security;
drop policy if exists rare_items_read on public.rare_items;
create policy rare_items_read on public.rare_items for select using (true);
grant select on public.rare_items to anon, authenticated;

insert into public.rare_items (key, name_ar, sort) values
  ('mummy_yellow', 'المومياء الصفراء', 1),
  ('mummy_white', 'المومياء البيضاء', 2),
  ('mummy_helmet', 'خوذة المومياء', 3),
  ('bape', 'بدلة BAPE', 4),
  ('godzilla', 'بدلة غودزيلا', 5),
  ('pharaoh', 'الفرعون', 6),
  ('season2_suit', 'بدلة سيزون 2', 7),
  ('season3_suit', 'بدلة سيزون 3', 8),
  ('joker_backpack', 'حقيبة الجوكر', 9)
on conflict (key) do nothing;

alter table public.account_specs add column if not exists rare_items text[] not null default '{}';
create index if not exists account_specs_rares_idx on public.account_specs using gin (rare_items);

-- Admins manage the list (names and pictures).
create or replace function public.admin_save_rare_item(p_key text, p_name text, p_image_url text, p_sort smallint, p_active boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare
  admin_id uuid := private.require_admin();
begin
  if p_image_url is not null and p_image_url !~ '^https://' then
    raise exception 'invalid image url' using errcode = 'check_violation', hint = 'invalid_decision';
  end if;
  insert into public.rare_items (key, name_ar, image_url, sort, is_active)
  values (p_key, trim(p_name), p_image_url, coalesce(p_sort, 0), coalesce(p_active, true))
  on conflict (key) do update set name_ar = excluded.name_ar, image_url = excluded.image_url,
    sort = excluded.sort, is_active = excluded.is_active;
  perform private.audit('rare_item.save', 'rare_item', p_key, jsonb_build_object('by', admin_id));
end;
$$;
revoke all on function public.admin_save_rare_item(text, text, text, smallint, boolean) from public, anon;
grant execute on function public.admin_save_rare_item(text, text, text, smallint, boolean) to authenticated;

create or replace function private.listing_matches(l public.listings, spec public.account_specs, f jsonb)
returns boolean language sql immutable set search_path to '' as $$
  select
        (f ->> 'price_min' is null or l.price_usdt >= (f ->> 'price_min')::numeric)
    and (f ->> 'price_max' is null or l.price_usdt <= (f ->> 'price_max')::numeric)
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

drop function if exists public.search_listings(smallint, jsonb, text, integer, integer);
create function public.search_listings(p_category smallint, p_filters jsonb default '{}'::jsonb,
  p_sort text default 'newest', p_limit integer default 20, p_offset integer default 0)
returns table(listing_id uuid, title text, price_usdt numeric, listing_type public.listing_type, cover_path text,
  has_video boolean, published_at timestamptz, is_promoted boolean, store_id uuid, store_slug text, store_name text,
  store_avatar text, store_tier public.store_tier, store_verified boolean, store_rating numeric, store_deals integer,
  store_reviews integer, delivery_method public.delivery_method, delivery_eta_minutes integer, instant boolean,
  warranty_days smallint, account_level smallint, collection_level smallint, highest_rank public.game_rank,
  x_suits smallint, mythic_items smallint, upgradable_guns smallint, maxed_guns smallint, upgraded_vehicles smallint,
  upgraded_gun_list text[], rare_items text[], region public.game_region,
  link_email public.link_state, link_phone public.link_state, link_facebook public.link_state, link_twitter public.link_state)
language sql stable set search_path to '' as $$
  select l.id, l.title, l.price_usdt, l.listing_type, l.cover_path, l.video_url is not null, l.published_at,
         exists (select 1 from public.promotions p
                 where p.listing_id = l.id and p.placement = 'list_top' and now() between p.starts_at and p.ends_at),
         s.id, s.slug, s.name, s.avatar_url, s.tier, s.tier <> 'new', s.rating_weighted, s.completed_deals,
         s.reviews_count, l.delivery_method, l.delivery_eta_minutes,
         private.is_instant_delivery(l.delivery_method, l.delivery_eta_minutes), l.warranty_days,
         a.account_level, a.collection_level, a.highest_rank, a.x_suits, a.mythic_items, a.upgradable_guns,
         a.maxed_guns, a.upgraded_vehicles, coalesce(a.upgraded_gun_list, '{}'), coalesce(a.rare_items, '{}'), a.region,
         a.link_email, a.link_phone, a.link_facebook, a.link_twitter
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
grant execute on function public.search_listings(smallint, jsonb, text, integer, integer) to anon, authenticated;

-- Listing titles and descriptions never carry contact details (applied as phaseC_listing_text_redaction).
-- The app already strips them when it auto-fills from a pasted ad; this enforces it for every write.
create or replace function private.redact_listing_text()
returns trigger language plpgsql set search_path to '' as $$
begin
  new.title := (private.redact_contact_info(new.title)).redacted;
  new.description := (private.redact_contact_info(new.description)).redacted;
  return new;
end;
$$;
drop trigger if exists listings_redact_text on public.listings;
create trigger listings_redact_text before insert or update of title, description on public.listings
  for each row execute function private.redact_listing_text();
