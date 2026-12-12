-- The platform's own home banners, made by the admin: picture, optional text, what a tap opens,
-- order, and an optional start and end. Store banners (public.banners) stay as they are; the
-- admin can also correct a store banner's text.
-- Rollback: drop the functions below and drop table public.site_banners.

create table if not exists public.site_banners (
  id uuid primary key default gen_random_uuid(),
  title text check (title is null or char_length(title) <= 60),
  subtitle text check (subtitle is null or char_length(subtitle) <= 100),
  image_path text not null check (char_length(image_path) <= 300),
  show_text boolean not null default true,
  link_kind text not null default 'none' check (link_kind in ('none', 'listing', 'store', 'section', 'search', 'url')),
  link_value text check (link_value is null or char_length(link_value) <= 300),
  sort_order int not null default 0,
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
alter table public.site_banners enable row level security;
do $c$ begin
  if not exists (select 1 from pg_policy where polname = 'site_banners_read') then
    create policy site_banners_read on public.site_banners for select using (
      (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()))
      or (select private.is_admin()));
  end if;
end $c$;
grant select on public.site_banners to anon, authenticated;

create or replace function public.admin_save_site_banner(
  p_id uuid, p_title text, p_subtitle text, p_image_path text, p_show_text boolean,
  p_link_kind text, p_link_value text, p_active boolean, p_starts_at timestamptz, p_ends_at timestamptz
) returns uuid language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); out_id uuid; v text := nullif(btrim(coalesce(p_link_value, '')), '');
begin
  if p_image_path is null or p_image_path !~ '^[0-9a-f-]{36}/' then
    raise exception 'bad image' using errcode = 'check_violation', hint = 'invalid_image';
  end if;
  if p_link_kind not in ('none', 'listing', 'store', 'section', 'search', 'url') then
    raise exception 'bad link' using errcode = 'check_violation', hint = 'banner_link_invalid';
  end if;
  if (p_link_kind in ('listing', 'store') and (v is null or v !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
     or (p_link_kind = 'section' and not exists (select 1 from public.categories where slug = v))
     or (p_link_kind = 'search' and (v is null or char_length(v) > 60))
     or (p_link_kind = 'url' and (v is null or v !~ '^https://[^\s]+$')) then
    raise exception 'bad link' using errcode = 'check_violation', hint = 'banner_link_invalid';
  end if;
  if p_ends_at is not null and p_starts_at is not null and p_ends_at <= p_starts_at then
    raise exception 'bad dates' using errcode = 'check_violation', hint = 'banner_dates_invalid';
  end if;
  if p_id is null then
    insert into public.site_banners (title, subtitle, image_path, show_text, link_kind, link_value, sort_order, is_active, starts_at, ends_at, created_by)
    values (nullif(btrim(coalesce(p_title, '')), ''), nullif(btrim(coalesce(p_subtitle, '')), ''), p_image_path, coalesce(p_show_text, true),
      p_link_kind, case when p_link_kind = 'none' then null else v end,
      coalesce((select min(sort_order) - 1 from public.site_banners), 0), coalesce(p_active, true), p_starts_at, p_ends_at, admin_id)
    returning id into out_id;
  else
    update public.site_banners set title = nullif(btrim(coalesce(p_title, '')), ''), subtitle = nullif(btrim(coalesce(p_subtitle, '')), ''),
      image_path = p_image_path, show_text = coalesce(p_show_text, true), link_kind = p_link_kind,
      link_value = case when p_link_kind = 'none' then null else v end, is_active = coalesce(p_active, true),
      starts_at = p_starts_at, ends_at = p_ends_at
    where id = p_id returning id into out_id;
    if out_id is null then raise exception 'no banner' using errcode = 'no_data_found', hint = 'not_found'; end if;
  end if;
  perform private.audit('site_banner.save', 'site_banner', out_id::text,
    jsonb_build_object('title', p_title, 'link', p_link_kind, 'value', v, 'active', p_active, 'ends', p_ends_at));
  return out_id;
end $f$;

create or replace function public.admin_delete_site_banner(p_id uuid) returns void
language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); b public.site_banners;
begin
  delete from public.site_banners where id = p_id returning * into b;
  if b.id is null then raise exception 'no banner' using errcode = 'no_data_found', hint = 'not_found'; end if;
  perform private.audit('site_banner.delete', 'site_banner', p_id::text, to_jsonb(b));
end $f$;

create or replace function public.admin_reorder_site_banners(p_ids uuid[]) returns void
language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); i int;
begin
  for i in 1 .. coalesce(array_length(p_ids, 1), 0) loop
    update public.site_banners set sort_order = i where id = p_ids[i];
  end loop;
  perform private.audit('site_banner.reorder', 'site_banner', 'all', jsonb_build_object('order', p_ids));
end $f$;

-- Correcting a store banner's words (a typo, a misleading line) without refusing it.
create or replace function public.admin_edit_store_banner(p_id uuid, p_title text, p_subtitle text) returns void
language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); old jsonb;
begin
  select jsonb_build_object('title', title, 'subtitle', subtitle) into old from public.banners where id = p_id;
  if old is null then raise exception 'no banner' using errcode = 'no_data_found', hint = 'not_found'; end if;
  update public.banners set title = btrim(p_title), subtitle = nullif(btrim(coalesce(p_subtitle, '')), '') where id = p_id;
  perform private.audit('banner.edit', 'banner', p_id::text, jsonb_build_object('before', old, 'title', p_title, 'subtitle', p_subtitle));
end $f$;

revoke all on function public.admin_save_site_banner(uuid, text, text, text, boolean, text, text, boolean, timestamptz, timestamptz) from public, anon;
revoke all on function public.admin_delete_site_banner(uuid) from public, anon;
revoke all on function public.admin_reorder_site_banners(uuid[]) from public, anon;
revoke all on function public.admin_edit_store_banner(uuid, text, text) from public, anon;
grant execute on function public.admin_save_site_banner(uuid, text, text, text, boolean, text, text, boolean, timestamptz, timestamptz) to authenticated;
grant execute on function public.admin_delete_site_banner(uuid) to authenticated;
grant execute on function public.admin_reorder_site_banners(uuid[]) to authenticated;
grant execute on function public.admin_edit_store_banner(uuid, text, text) to authenticated;
