-- Sections managed from the admin panel: each section's name, picture, hint and order, and its
-- sub-sections (label, icon or picture, hint, order, shown or hidden). New sections can be added.
-- Rollback: drop the admin_* functions below, drop table public.subcategories, and drop the
-- columns icon_path and hint from public.categories.

alter table public.categories add column if not exists icon_path text, add column if not exists hint text;
do $c$ begin
  if not exists (select 1 from pg_constraint where conname = 'categories_hint_len') then
    alter table public.categories add constraint categories_hint_len check (hint is null or char_length(hint) <= 300);
  end if;
end $c$;

-- What people see today in the app, so nothing changes on screen when the app starts reading these.
update public.categories set name_ar = 'كونكر' where slug = 'conqueror';
update public.categories set name_ar = 'بدلات X' where slug = 'x-suits';

create table if not exists public.subcategories (
  category_id smallint not null references public.categories(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{2,30}$'),
  label text not null check (char_length(label) between 1 and 40),
  icon text check (icon is null or icon ~ '^[a-z0-9-]{2,40}$'),
  image_path text check (image_path is null or char_length(image_path) <= 300),
  hint text check (hint is null or char_length(hint) <= 300),
  sort_order int not null default 0,
  is_active boolean not null default true,
  primary key (category_id, key)
);
alter table public.subcategories enable row level security;
do $c$ begin
  if not exists (select 1 from pg_policy where polname = 'subcategories_read') then
    create policy subcategories_read on public.subcategories for select using (is_active or (select private.is_admin()));
  end if;
end $c$;
grant select on public.subcategories to anon, authenticated;

insert into public.subcategories (category_id, key, label, icon, hint, sort_order)
select c.id, v.key, v.label, v.icon, v.hint, v.ord
from (values
('popularity', 'planes', 'طيارات', 'airplane', 'تظهر الطائرات للمشتري مع وسم «دعم فوري»، أي يجب أن ترد على الطلبات بسرعة.', 1),
('popularity', 'cars_gifts', 'سيارات وهدايا كبيرة', 'car-sport', null, 2),
('popularity', 'misc', 'متفرقات', 'sparkles', null, 3),
('uc', 'uc_topup', 'اشحن بنفسك', 'flash', 'يعطيك المشتري معرّفه (ID) فتشحن له الشدات على حسابه مباشرة.', 1),
('uc', 'uc_code', 'رمز شحن', 'qr-code', 'تسلّم المشتري رمز شحن رسمياً يستخدمه بنفسه. يصل الرمز بعد الدفع فقط.', 2),
('uc', 'royal_pass', 'رويال باس', 'ribbon', null, 3),
('uc', 'prime', 'برايم وبرايم بلس', 'star', null, 4),
('cars', 'coop_card', 'كروت تعاون', 'card', null, 1),
('cars', 'car_skin', 'مظاهر السيارات', 'car-sport', null, 2),
('cars', 'car_seasonal', 'موسمية ومحدودة', 'time', 'سيارات تُطرح لفترة محدودة مع موسم أو تعاون.', 3),
('x-suits', 'x_suit', 'بدلات X', 'shirt', null, 1),
('x-suits', 'seasonal', 'محتوى الموسم', 'calendar', 'أزياء وأطقم الموسم الحالي والأحداث المحدودة.', 2),
('x-suits', 'outfit_skin', 'ملابس وأزياء', 'body', null, 3),
('x-suits', 'gun_skin', 'مظاهر الأسلحة', 'flame', null, 4),
('services', 'level_up', 'رفع المستوى', 'trending-up', null, 1),
('services', 'rank_push', 'رفع رتبة', 'medal', 'رفع الرتبة حتى الإيس. لرفع الكونكر قسم خاص.', 2),
('services', 'achievements', 'إنجازات وألقاب', 'trophy', null, 3),
('services', 'names', 'أسماء', 'text', null, 4),
('services', 'clans', 'كلانات', 'people', null, 5),
('services', 'channels', 'قنوات وصفحات', 'megaphone', null, 6),
('services', 'coaching', 'تدريب وإعدادات', 'school', null, 7),
('services', 'design', 'تصميم ومونتاج', 'color-palette', null, 8),
('services', 'merchant', 'خدمات تجار', 'briefcase', null, 9),
('services', 'other', 'غير ذلك', 'construct', null, 10),
('conqueror', 'conq_classic', 'كونكر', 'trophy', 'كونكر الكلاسيك: أعلى رتبة، لأول 500 لاعب في الخادم.', 1),
('conqueror', 'conq_ultimate', 'كونكر ألتيميت', 'diamond', 'ألتيميت رويال: رتبه من فانغارد إلى ليجند، وأعلى 500 لاعب يدخلون قائمة التوب.', 2),
('conqueror', 'conq_metro', 'كونكر مترو', 'cube', 'رفع تصنيف مترو رويال.', 3),
('metro', 'gear', 'سلاح أو عتاد', 'cube', null, 1),
('metro', 'stash', 'مخزون كامل', 'albums', null, 2)
) as v(slug, key, label, icon, hint, ord)
join public.categories c on c.slug = v.slug
on conflict (category_id, key) do nothing;

-- Keeps categories.subcategory_keys (checked when a listing is saved) equal to the sub-sections.
create or replace function private.sync_subcategory_keys(p_category smallint) returns void
language sql security definer set search_path to '' as $f$
  update public.categories c set subcategory_keys = coalesce(
    (select array_agg(s.key order by s.sort_order, s.key) from public.subcategories s where s.category_id = p_category), '{}')
  where c.id = p_category;
$f$;
revoke all on function private.sync_subcategory_keys(smallint) from public, anon, authenticated;

-- Sub-sections that listings already use but that the app list did not have (e.g. «services»).
insert into public.subcategories (category_id, key, label, sort_order)
select c.id, k, k, 100 + row_number() over (partition by c.id order by k)
from public.categories c, unnest(c.subcategory_keys) k
on conflict (category_id, key) do nothing;

create or replace function public.admin_save_section(
  p_slug text, p_name text, p_icon_path text, p_hint text, p_show_on_home boolean
) returns void language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); old jsonb;
begin
  if p_name is null or char_length(btrim(p_name)) not between 1 and 40 then
    raise exception 'bad name' using errcode = 'check_violation', hint = 'section_name_invalid';
  end if;
  if p_icon_path is not null and (char_length(p_icon_path) > 300 or p_icon_path !~ '^[0-9a-f-]{36}/') then
    raise exception 'bad image' using errcode = 'check_violation', hint = 'invalid_image';
  end if;
  select to_jsonb(c) - 'subcategory_keys' - 'sub_options' into old from public.categories c where c.slug = p_slug;
  if old is null then raise exception 'no section' using errcode = 'no_data_found', hint = 'section_not_found'; end if;
  update public.categories set name_ar = btrim(p_name), icon_path = p_icon_path, hint = nullif(btrim(coalesce(p_hint, '')), ''),
    show_on_home = coalesce(p_show_on_home, show_on_home)
  where slug = p_slug;
  perform private.audit('section.save', 'category', p_slug, jsonb_build_object('before', old, 'name', p_name, 'icon', p_icon_path, 'home', p_show_on_home));
end $f$;

create or replace function public.admin_create_section(p_name text, p_slug text, p_delivery public.delivery_method)
returns void language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); new_sort smallint;
begin
  if p_name is null or char_length(btrim(p_name)) not between 1 and 40 then
    raise exception 'bad name' using errcode = 'check_violation', hint = 'section_name_invalid';
  end if;
  if p_slug is null or p_slug !~ '^[a-z][a-z0-9-]{1,28}[a-z0-9]$' then
    raise exception 'bad slug' using errcode = 'check_violation', hint = 'section_slug_invalid';
  end if;
  if exists (select 1 from public.categories where slug = p_slug)
     or p_slug in ('accounts','uc','popularity','cars','services','conqueror','metro','xsuits') then
    raise exception 'slug taken' using errcode = 'unique_violation', hint = 'section_slug_taken';
  end if;
  select coalesce(max(sort_order), 0) + 1 into new_sort from public.categories;
  -- Starts hidden so the admin can add a picture and sub-sections before people see it.
  insert into public.categories (slug, kind, name_ar, sort_order, is_active, show_on_home, default_warranty_days,
    accept_minutes, auto_confirm_minutes, protection_days, dispute_window_days, commission_rate, default_delivery,
    deliver_minutes, subcategory_keys, sub_options)
  values (p_slug, 'service', btrim(p_name), new_sort, false, true, 0,
    60, 1440, 3, 14, 0.10, coalesce(p_delivery, 'by_player_id'), 1440, '{}', '{}'::jsonb);
  perform private.audit('section.create', 'category', p_slug, jsonb_build_object('name', p_name, 'delivery', p_delivery));
end $f$;

create or replace function public.admin_reorder_sections(p_slugs text[]) returns void
language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); i int;
begin
  for i in 1 .. coalesce(array_length(p_slugs, 1), 0) loop
    update public.categories set sort_order = i where slug = p_slugs[i];
  end loop;
  perform private.audit('section.reorder', 'category', 'all', jsonb_build_object('order', p_slugs));
end $f$;

create or replace function public.admin_save_subsection(
  p_slug text, p_key text, p_label text, p_icon text, p_image_path text, p_hint text, p_active boolean
) returns void language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); cat smallint; next_sort int;
begin
  select id into cat from public.categories where slug = p_slug;
  if cat is null then raise exception 'no section' using errcode = 'no_data_found', hint = 'section_not_found'; end if;
  if p_key is null or p_key !~ '^[a-z0-9_]{2,30}$' then
    raise exception 'bad key' using errcode = 'check_violation', hint = 'subsection_key_invalid';
  end if;
  if p_label is null or char_length(btrim(p_label)) not between 1 and 40 then
    raise exception 'bad label' using errcode = 'check_violation', hint = 'section_name_invalid';
  end if;
  if p_image_path is not null and (char_length(p_image_path) > 300 or p_image_path !~ '^[0-9a-f-]{36}/') then
    raise exception 'bad image' using errcode = 'check_violation', hint = 'invalid_image';
  end if;
  select coalesce(max(sort_order), 0) + 1 into next_sort from public.subcategories where category_id = cat;
  insert into public.subcategories as s (category_id, key, label, icon, image_path, hint, sort_order, is_active)
  values (cat, p_key, btrim(p_label), nullif(p_icon, ''), p_image_path, nullif(btrim(coalesce(p_hint, '')), ''), next_sort, coalesce(p_active, true))
  on conflict (category_id, key) do update set label = excluded.label, icon = excluded.icon, image_path = excluded.image_path,
    hint = excluded.hint, is_active = excluded.is_active;
  perform private.sync_subcategory_keys(cat);
  perform private.audit('subsection.save', 'category', p_slug, jsonb_build_object('key', p_key, 'label', p_label, 'active', p_active));
end $f$;

create or replace function public.admin_reorder_subsections(p_slug text, p_keys text[]) returns void
language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); cat smallint; i int;
begin
  select id into cat from public.categories where slug = p_slug;
  if cat is null then raise exception 'no section' using errcode = 'no_data_found', hint = 'section_not_found'; end if;
  for i in 1 .. coalesce(array_length(p_keys, 1), 0) loop
    update public.subcategories set sort_order = i where category_id = cat and key = p_keys[i];
  end loop;
  perform private.sync_subcategory_keys(cat);
  perform private.audit('subsection.reorder', 'category', p_slug, jsonb_build_object('order', p_keys));
end $f$;

revoke all on function public.admin_save_section(text, text, text, text, boolean) from public, anon;
revoke all on function public.admin_create_section(text, text, public.delivery_method) from public, anon;
revoke all on function public.admin_reorder_sections(text[]) from public, anon;
revoke all on function public.admin_save_subsection(text, text, text, text, text, text, boolean) from public, anon;
revoke all on function public.admin_reorder_subsections(text, text[]) from public, anon;
grant execute on function public.admin_save_section(text, text, text, text, boolean) to authenticated;
grant execute on function public.admin_create_section(text, text, public.delivery_method) to authenticated;
grant execute on function public.admin_reorder_sections(text[]) to authenticated;
grant execute on function public.admin_save_subsection(text, text, text, text, text, text, boolean) to authenticated;
grant execute on function public.admin_reorder_subsections(text, text[]) to authenticated;

-- The home grid now follows sort_order, so it is set to the order the app showed before.
update public.categories c set sort_order = v.ord from (values ('accounts',1),('uc',2),('popularity',3),('cars',4),('services',5),
  ('conqueror',6),('metro',7),('x-suits',8),('passes',20),('names',21),('skins',22),('channels',23),('coop-cards',24),('clans',25),
  ('merchant-services',26)) v(slug, ord) where c.slug = v.slug;
