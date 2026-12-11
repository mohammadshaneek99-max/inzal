-- Phase 9b: ad banners. A store asks for one (picture, title, optional product, 1–30 days); the
-- admin approves (it runs from approval for the asked days) or refuses with a reason. Approved,
-- running banners show on the home screen. One pending or running banner per store.
create table if not exists public.banners (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 60),
  subtitle text check (subtitle is null or char_length(subtitle) <= 100),
  image_path text not null,
  listing_id uuid references public.listings(id) on delete set null,
  days int not null check (days between 1 and 30),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reject_reason text,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  reviewed_by uuid
);
create index if not exists banners_running on public.banners (ends_at) where status = 'approved';
alter table public.banners enable row level security;
revoke all on public.banners from anon, authenticated;
grant select on public.banners to anon, authenticated;
drop policy if exists banners_read on public.banners;
create policy banners_read on public.banners for select to anon, authenticated using (
  (status = 'approved' and starts_at <= now() and ends_at > now())
  or store_id = (select private.my_store_id())
  or (select private.is_admin()));

create or replace function public.request_banner(p_title text, p_subtitle text, p_image_path text, p_listing uuid, p_days int)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  sid uuid := private.my_store_id();
  bid uuid;
begin
  perform private.rate_limit('request_banner', 5, interval '1 day');
  if sid is null or not exists (select 1 from public.stores where id = sid and status = 'active') then
    raise exception 'no store' using errcode = 'insufficient_privilege', hint = 'not_seller';
  end if;
  if private.on_hold(uid) then raise exception 'on hold' using errcode = 'insufficient_privilege', hint = 'account_on_hold'; end if;
  if exists (select 1 from public.banners b where b.store_id = sid and (b.status = 'pending' or (b.status = 'approved' and b.ends_at > now()))) then
    raise exception 'one at a time' using errcode = 'check_violation', hint = 'banner_exists';
  end if;
  if p_image_path is null or split_part(p_image_path, '/', 1) <> uid::text or split_part(p_image_path, '/', 2) <> 'banners'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'listing-media' and o.name = p_image_path) then
    raise exception 'image' using errcode = 'check_violation', hint = 'banner_image_required';
  end if;
  if p_listing is not null and not exists (select 1 from public.listings l where l.id = p_listing and l.store_id = sid and l.status = 'active') then
    raise exception 'listing' using errcode = 'check_violation', hint = 'not_found';
  end if;
  insert into public.banners (store_id, title, subtitle, image_path, listing_id, days)
  values (sid, btrim(p_title), nullif(btrim(coalesce(p_subtitle, '')), ''), p_image_path, p_listing, p_days)
  returning id into bid;
  insert into public.notifications (user_id, kind, payload)
  select p.id, 'store_status', jsonb_build_object('banner_request', bid) from public.profiles p where p.role = 'admin';
  return bid;
end;
$$;

create or replace function public.admin_review_banner(p_banner uuid, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare admin uuid := private.require_admin(); b public.banners;
begin
  if not p_approve and char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason' using errcode = 'check_violation', hint = 'reason_required';
  end if;
  update public.banners set
    status = case when p_approve then 'approved' else 'rejected' end,
    reject_reason = case when p_approve then null else btrim(p_reason) end,
    starts_at = case when p_approve then now() end,
    ends_at = case when p_approve then now() + make_interval(days => days) end,
    reviewed_by = admin
  where id = p_banner and status = 'pending'
  returning * into b;
  if b.id is null then raise exception 'not pending' using errcode = 'check_violation', hint = 'not_pending'; end if;
  insert into public.notifications (user_id, kind, payload)
  select s.owner_id, 'store_status', jsonb_build_object('banner_approved', p_approve, 'reason', b.reject_reason)
  from public.stores s where s.id = b.store_id;
  perform private.audit('banner.review', 'banner', p_banner::text, jsonb_build_object('approved', p_approve, 'reason', p_reason));
end;
$$;

create or replace function public.admin_stop_banner(p_banner uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.require_admin();
  update public.banners set ends_at = now() where id = p_banner and status = 'approved' and ends_at > now();
  if not found then raise exception 'not running' using errcode = 'check_violation', hint = 'not_pending'; end if;
  perform private.audit('banner.stop', 'banner', p_banner::text, '{}'::jsonb);
end;
$$;

revoke execute on function public.request_banner(text, text, text, uuid, int), public.admin_review_banner(uuid, boolean, text),
  public.admin_stop_banner(uuid) from public, anon;
grant execute on function public.request_banner(text, text, text, uuid, int), public.admin_review_banner(uuid, boolean, text),
  public.admin_stop_banner(uuid) to authenticated;

-- Rollback: drop the three functions and public.banners.
