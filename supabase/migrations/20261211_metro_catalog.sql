-- Metro Royale catalog: the items sellers pick from when listing Metro gear (weapons, armour,
-- seasonal rare pieces). Admins manage names, pictures and which items count as rare.
-- Rare Metro items (e.g. a season's special melee weapon, often around $50) can only be listed by
-- an ID-verified store (hint rare_requires_verification).
-- Rollback: drop trigger listings_metro_guard; drop function private.listings_metro_guard,
--   public.admin_save_metro_item; alter table public.listings drop column metro_item_key;
--   drop table public.metro_items.

create table if not exists public.metro_items (
  key text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  name_ar text not null check (length(trim(name_ar)) between 1 and 60),
  kind text not null default 'weapon' check (kind in ('weapon', 'armor', 'helmet', 'backpack', 'melee', 'other')),
  is_rare boolean not null default false,
  image_url text check (image_url is null or image_url ~ '^https://'),
  sort smallint not null default 0,
  is_active boolean not null default true
);
alter table public.metro_items enable row level security;
drop policy if exists metro_items_read on public.metro_items;
create policy metro_items_read on public.metro_items for select using (true);
grant select on public.metro_items to anon, authenticated;

insert into public.metro_items (key, name_ar, kind, is_rare, sort) values
  ('thunder_sword', 'سيف حاكم الرعد', 'melee', true, 1),
  ('claw', 'المخلب', 'melee', true, 2),
  ('m416', 'M416', 'weapon', false, 10), ('akm', 'AKM', 'weapon', false, 11), ('scar_l', 'SCAR-L', 'weapon', false, 12),
  ('m762', 'M762', 'weapon', false, 13), ('groza', 'Groza', 'weapon', false, 14), ('aug', 'AUG', 'weapon', false, 15),
  ('ace32', 'ACE32', 'weapon', false, 16), ('famas', 'FAMAS', 'weapon', false, 17), ('m16a4', 'M16A4', 'weapon', false, 18),
  ('mk47', 'Mk47', 'weapon', false, 19), ('g36c', 'G36C', 'weapon', false, 20), ('qbz', 'QBZ', 'weapon', false, 21),
  ('kar98k', 'Kar98K', 'weapon', false, 30), ('m24', 'M24', 'weapon', false, 31), ('awm', 'AWM', 'weapon', false, 32),
  ('amr', 'AMR', 'weapon', false, 33), ('mosin', 'Mosin', 'weapon', false, 34),
  ('mini14', 'Mini14', 'weapon', false, 40), ('sks', 'SKS', 'weapon', false, 41), ('slr', 'SLR', 'weapon', false, 42),
  ('mk14', 'Mk14', 'weapon', false, 43), ('mk12', 'Mk12', 'weapon', false, 44), ('vss', 'VSS', 'weapon', false, 45),
  ('ump45', 'UMP45', 'weapon', false, 50), ('vector', 'Vector', 'weapon', false, 51), ('uzi', 'UZI', 'weapon', false, 52),
  ('p90', 'P90', 'weapon', false, 53), ('mp5k', 'MP5K', 'weapon', false, 54), ('tommy', 'Tommy Gun', 'weapon', false, 55),
  ('pp19', 'PP-19 Bizon', 'weapon', false, 56),
  ('m249', 'M249', 'weapon', false, 60), ('dp28', 'DP-28', 'weapon', false, 61), ('mg3', 'MG3', 'weapon', false, 62),
  ('s12k', 'S12K', 'weapon', false, 70), ('dbs', 'DBS', 'weapon', false, 71), ('s1897', 'S1897', 'weapon', false, 72),
  ('s686', 'S686', 'weapon', false, 73),
  ('armor', 'درع', 'armor', false, 80), ('helmet', 'خوذة', 'helmet', false, 81), ('backpack', 'حقيبة', 'backpack', false, 82)
on conflict (key) do nothing;

alter table public.listings add column if not exists metro_item_key text references public.metro_items (key);
create index if not exists listings_metro_item on public.listings (metro_item_key) where metro_item_key is not null;
grant insert (metro_item_key), update (metro_item_key) on public.listings to authenticated;

create or replace function public.admin_save_metro_item(p_key text, p_name text, p_kind text, p_rare boolean,
  p_image_url text, p_sort smallint, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid := private.require_admin();
begin
  if p_key !~ '^[a-z0-9_]{2,40}$' or length(trim(coalesce(p_name, ''))) not between 1 and 60
     or p_kind not in ('weapon', 'armor', 'helmet', 'backpack', 'melee', 'other')
     or (p_image_url is not null and p_image_url !~ '^https://') then
    raise exception 'invalid metro item' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  insert into public.metro_items (key, name_ar, kind, is_rare, image_url, sort, is_active)
  values (p_key, trim(p_name), p_kind, coalesce(p_rare, false), p_image_url, coalesce(p_sort, 0), coalesce(p_active, true))
  on conflict (key) do update set name_ar = excluded.name_ar, kind = excluded.kind, is_rare = excluded.is_rare,
    image_url = excluded.image_url, sort = excluded.sort, is_active = excluded.is_active;
  perform private.audit('metro_item.save', 'metro_item', p_key,
    jsonb_build_object('by', admin_id, 'rare', coalesce(p_rare, false), 'active', coalesce(p_active, true)));
end;
$$;
revoke all on function public.admin_save_metro_item(text, text, text, boolean, text, smallint, boolean) from public, anon;
grant execute on function public.admin_save_metro_item(text, text, text, boolean, text, smallint, boolean) to authenticated;

-- A Metro item must be an active catalog item on a Metro listing, and rare items need an ID-verified store.
create or replace function private.listings_metro_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item public.metro_items;
begin
  if new.metro_item_key is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.metro_item_key is not distinct from old.metro_item_key
     and new.store_id = old.store_id and new.category_id = old.category_id then
    return new;
  end if;
  select * into item from public.metro_items where key = new.metro_item_key;
  if not found or not item.is_active
     or (select kind from public.categories where id = new.category_id) is distinct from 'metro_gear' then
    raise exception 'invalid metro item' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  if item.is_rare and private.is_member_request()
     and not coalesce((select id_verified from public.stores where id = new.store_id), false) then
    raise exception 'rare metro item needs a verified store' using errcode = 'check_violation', hint = 'rare_requires_verification';
  end if;
  return new;
end;
$$;
revoke all on function private.listings_metro_guard() from public, anon, authenticated;
drop trigger if exists listings_metro_guard on public.listings;
create trigger listings_metro_guard before insert or update of metro_item_key, store_id, category_id on public.listings
  for each row execute function private.listings_metro_guard();
