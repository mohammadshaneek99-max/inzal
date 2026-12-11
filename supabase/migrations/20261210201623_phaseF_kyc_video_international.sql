-- Phase F: video identity check, store country (local vs international) and the rules the
-- server applies to international stores that are not verified by Jordanian ID.
-- Rollback at the end of the file.

-- 1) The private verification bucket also takes the short verification video (≤ 50 MB).
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime']
where id = 'verification';

-- 2) Country of the store. Chosen on the store application, copied to the store on approval and
--    changeable only by an admin (no column grant, and guarded below). Local means Jordan.
alter table public.store_applications add column if not exists country text not null default 'JO'
  check (country ~ '^[A-Z]{2}$');
alter table public.stores add column if not exists country text not null default 'JO'
  check (country ~ '^[A-Z]{2}$');
alter table public.stores add column if not exists id_verified boolean not null default false;

comment on column public.stores.country is 'ISO 3166-1 alpha-2. JO = local store; anything else is international.';
comment on column public.stores.id_verified is 'Set by admin_review_verification when a Jordanian ID check (with video) is approved.';

create or replace function private.guard_store_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and (
       new.owner_id is distinct from old.owner_id or new.slug is distinct from old.slug
    or new.tier is distinct from old.tier or new.status is distinct from old.status
    or new.is_founder is distinct from old.is_founder
    or new.completed_deals is distinct from old.completed_deals or new.reviews_count is distinct from old.reviews_count
    or new.rating_weighted is distinct from old.rating_weighted or new.open_reports is distinct from old.open_reports
    or new.avg_response_minutes is distinct from old.avg_response_minutes
    or new.orders_completed is distinct from old.orders_completed or new.orders_disputed is distinct from old.orders_disputed
    or new.country is distinct from old.country or new.id_verified is distinct from old.id_verified
  ) then
    raise exception 'protected store field' using errcode = 'insufficient_privilege', hint = 'protected_field';
  end if;
  return new;
end;
$$;

/** International = outside Jordan and not verified by Jordanian ID. */
create or replace function private.store_is_international(p_store uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.country <> 'JO' and not s.id_verified from public.stores s where s.id = p_store), false);
$$;

-- 3) Store applications carry the country.
drop function if exists public.submit_store_application(text, text, jsonb, text[], public.category_kind[], text);
create function public.submit_store_application(p_store_name text, p_slug text, p_contact_links jsonb,
                                                p_sales_proof_paths text[], p_categories public.category_kind[],
                                                p_note text default null, p_country text default 'JO')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  new_id uuid;
  v_slug text := lower(trim(p_slug));
  v_norm text := private.normalize_name(p_store_name);
  v_country text := upper(trim(coalesce(p_country, 'JO')));
begin
  if v_country !~ '^[A-Z]{2}$' then
    raise exception 'invalid country' using errcode = 'check_violation', hint = 'invalid_country';
  end if;
  if exists (select 1 from public.stores where owner_id = uid) then
    raise exception 'already a seller' using errcode = 'check_violation', hint = 'already_seller';
  end if;
  if exists (select 1 from private.reserved_slugs r where r.slug = v_slug)
     or exists (select 1 from public.stores s where s.slug = v_slug)
     or exists (select 1 from public.store_applications a where a.requested_slug = v_slug and a.status = 'pending') then
    raise exception 'slug taken' using errcode = 'check_violation', hint = 'slug_taken';
  end if;
  if exists (select 1 from public.stores s
             where private.normalize_name(s.name) = v_norm
                or extensions.similarity(private.normalize_name(s.name), v_norm) > 0.7
                or extensions.similarity(s.slug, v_slug) > 0.7) then
    raise exception 'name imitates an existing store' using errcode = 'check_violation', hint = 'name_too_similar';
  end if;

  insert into public.store_applications (applicant_id, store_name, requested_slug, contact_links,
                                         sales_proof_paths, categories, note, country)
  values (uid, trim(p_store_name), v_slug, coalesce(p_contact_links, '[]'::jsonb),
          coalesce(p_sales_proof_paths, '{}'), coalesce(p_categories, '{}'), nullif(trim(p_note), ''), v_country)
  returning id into new_id;
  return new_id;
exception
  when unique_violation then
    raise exception 'pending application exists' using errcode = 'unique_violation', hint = 'application_pending';
end;
$$;
revoke all on function public.submit_store_application(text, text, jsonb, text[], public.category_kind[], text, text) from public, anon;
grant execute on function public.submit_store_application(text, text, jsonb, text[], public.category_kind[], text, text) to authenticated;

create or replace function public.admin_review_application(p_application_id uuid, p_approve boolean, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid := private.require_admin();
  app public.store_applications;
  new_store uuid;
begin
  select * into app from public.store_applications where id = p_application_id for update;
  if app.id is null or app.status <> 'pending' then
    raise exception 'application not pending' using errcode = 'check_violation', hint = 'not_pending';
  end if;
  update public.store_applications
  set status = case when p_approve then 'approved'::public.application_status else 'rejected' end,
      reviewed_by = admin_id, reviewed_at = now(), review_note = nullif(trim(p_note), '')
  where id = app.id;
  if p_approve then
    insert into public.stores (owner_id, slug, name, country)
    values (app.applicant_id, app.requested_slug, app.store_name, app.country)
    returning id into new_store;
  end if;
  insert into public.notifications (user_id, kind, payload)
  values (app.applicant_id, 'application_update', jsonb_build_object('approved', p_approve, 'store_id', new_store));
  perform private.audit(case when p_approve then 'application.approve' else 'application.reject' end,
                        'store_application', app.id::text, jsonb_build_object('store_id', new_store));
  return new_store;
end;
$$;

-- 4) Identity check with a short video in which the seller reads the pledge holding the ID.
alter table private.store_verifications add column if not exists video_path text;
alter table private.store_verifications add column if not exists legal_name text;
alter table private.store_verifications alter column selfie_path drop not null;

drop function if exists public.submit_verification(text, text, text);
create function public.submit_verification(p_national_id text, p_legal_name text, p_id_document_path text,
                                           p_video_path text, p_selfie_path text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  sid uuid := private.my_store_id();
  key text := private.verification_key();
  national_id text := regexp_replace(coalesce(p_national_id, ''), '[^0-9]', '', 'g');
  v_name text := regexp_replace(trim(coalesce(p_legal_name, '')), '\s+', ' ', 'g');
begin
  if sid is null then
    raise exception 'no store' using errcode = 'insufficient_privilege', hint = 'not_seller';
  end if;
  if national_id !~ '^[0-9]{10}$' then
    raise exception 'invalid national id' using errcode = 'invalid_parameter_value', hint = 'invalid_national_id';
  end if;
  if char_length(v_name) < 6 or v_name !~ ' ' then
    raise exception 'full legal name required' using errcode = 'invalid_parameter_value', hint = 'legal_name_required';
  end if;
  if key is null then
    raise exception 'verification unavailable' using errcode = 'object_not_in_prerequisite_state', hint = 'service_unavailable';
  end if;
  if p_video_path is null or p_id_document_path is null then
    raise exception 'video and id required' using errcode = 'invalid_parameter_value', hint = 'verification_video_required';
  end if;
  if split_part(p_id_document_path, '/', 1) <> uid::text or split_part(p_video_path, '/', 1) <> uid::text
     or (p_selfie_path is not null and split_part(p_selfie_path, '/', 1) <> uid::text) then
    raise exception 'invalid document path' using errcode = 'invalid_parameter_value', hint = 'invalid_input';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'verification' and o.name = p_video_path) then
    raise exception 'video not uploaded' using errcode = 'invalid_parameter_value', hint = 'verification_video_required';
  end if;

  insert into private.store_verifications (store_id, national_id_encrypted, national_id_last4, legal_name,
                                           id_document_path, selfie_path, video_path, status, submitted_at)
  values (sid, extensions.pgp_sym_encrypt(national_id, key), right(national_id, 4), v_name,
          p_id_document_path, p_selfie_path, p_video_path, 'pending', now())
  on conflict (store_id) do update set
    national_id_encrypted = excluded.national_id_encrypted,
    national_id_last4 = excluded.national_id_last4,
    legal_name = excluded.legal_name,
    id_document_path = excluded.id_document_path,
    selfie_path = excluded.selfie_path,
    video_path = excluded.video_path,
    status = 'pending', submitted_at = now(), reviewed_by = null, reviewed_at = null;
end;
$$;
revoke all on function public.submit_verification(text, text, text, text, text) from public, anon;
grant execute on function public.submit_verification(text, text, text, text, text) to authenticated;

drop function if exists public.admin_list_verifications(public.verification_status);
create function public.admin_list_verifications(p_status public.verification_status default 'pending')
returns table (store_id uuid, store_name text, store_country text, legal_name text, national_id_last4 text,
               id_document_path text, selfie_path text, video_path text, status public.verification_status,
               submitted_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
    select v.store_id, s.name, s.country, v.legal_name, v.national_id_last4, v.id_document_path, v.selfie_path,
           v.video_path, v.status, v.submitted_at
    from private.store_verifications v join public.stores s on s.id = v.store_id
    where v.status = p_status
    order by v.submitted_at
    limit 100;
end;
$$;
revoke all on function public.admin_list_verifications(public.verification_status) from public, anon;
grant execute on function public.admin_list_verifications(public.verification_status) to authenticated;

create or replace function public.admin_review_verification(p_store_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid := private.require_admin();
begin
  update private.store_verifications
  set status = case when p_approve then 'approved'::public.verification_status else 'rejected' end,
      reviewed_by = admin_id, reviewed_at = now()
  where store_id = p_store_id and status = 'pending';
  if not found then
    raise exception 'no pending verification' using errcode = 'check_violation', hint = 'not_pending';
  end if;

  if p_approve then
    -- A Jordanian ID check makes the store local-verified, whatever country it applied from.
    update public.stores set tier = case when tier = 'new' then 'verified'::public.store_tier else tier end,
                             id_verified = true
    where id = p_store_id;
  end if;

  insert into public.notifications (user_id, kind, payload)
  select owner_id, 'store_status', jsonb_build_object('verification_approved', p_approve)
  from public.stores where id = p_store_id;

  perform private.audit('verification.review', 'store', p_store_id::text, jsonb_build_object('approved', p_approve));
end;
$$;

-- Admins set a store's country (for example after checking documents of a foreign seller).
create or replace function public.admin_set_store_country(p_store_id uuid, p_country text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_country text := upper(trim(coalesce(p_country, '')));
begin
  perform private.require_admin();
  if v_country !~ '^[A-Z]{2}$' then
    raise exception 'invalid country' using errcode = 'check_violation', hint = 'invalid_country';
  end if;
  update public.stores set country = v_country where id = p_store_id;
  if not found then
    raise exception 'store not found' using errcode = 'no_data_found', hint = 'store_not_found';
  end if;
  perform private.audit('store.country', 'store', p_store_id::text, jsonb_build_object('country', v_country));
end;
$$;
revoke all on function public.admin_set_store_country(uuid, text) from public, anon;
grant execute on function public.admin_set_store_country(uuid, text) to authenticated;

-- 5) International stores: listings capped at $300.
create or replace function private.before_listing_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  store_row public.stores;
  limits public.plan_limits;
  kind public.category_kind;
  active_count integer;
begin
  if tg_op = 'UPDATE' and new.store_id <> old.store_id then
    raise exception 'store_id is immutable' using errcode = 'check_violation';
  end if;

  if new.status <> 'active' then
    return new;
  end if;

  select * into store_row from public.stores where id = new.store_id;
  if store_row.status <> 'active' then
    raise exception 'store is not active' using errcode = 'insufficient_privilege';
  end if;

  select * into limits from public.plan_limits where tier = store_row.tier;
  if new.price_usdt > limits.max_listing_price_usdt then
    raise exception 'price exceeds the limit for this store level' using errcode = 'check_violation',
      hint = 'max_listing_price';
  end if;
  if store_row.country <> 'JO' and not store_row.id_verified and new.price_usdt > 300 then
    raise exception 'international stores are limited to $300 per listing' using errcode = 'check_violation',
      hint = 'international_price_cap';
  end if;

  if tg_op = 'INSERT' or old.status <> 'active' then
    select count(*) into active_count
    from public.listings where store_id = new.store_id and status = 'active' and id <> new.id;
    if active_count >= limits.max_active_listings then
      raise exception 'active listings limit reached' using errcode = 'check_violation',
        hint = 'max_active_listings';
    end if;

    select c.kind into kind from public.categories c where c.id = new.category_id;
    if kind = 'account' and not exists (select 1 from public.account_specs where listing_id = new.id) then
      raise exception 'account listings need specs before publishing' using errcode = 'check_violation',
        hint = 'account_specs_required';
    end if;

    new.published_at := coalesce(new.published_at, now());
  end if;

  return new;
end;
$$;

-- 6) International stores: earnings stay pending for twice the warranty before they can be withdrawn.
create or replace function private.settle_order(o public.orders, p_amount numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  seller uuid := private.store_owner(o.store_id);
  cat public.categories;
  fee numeric(14, 2) := round(p_amount * o.commission_rate, 2);
  fund numeric(14, 2) := least(round(p_amount * 0.005, 2), round(p_amount * o.commission_rate, 2));
  grp uuid := gen_random_uuid();
  hold_days integer;
  warranty integer;
  in_protection boolean;
begin
  select * into cat from public.categories where id = o.category_id;
  hold_days := cat.protection_days;
  if (select tier from public.stores where id = o.store_id) = 'new' then
    hold_days := hold_days * 2;
  end if;
  if private.store_is_international(o.store_id) then
    select coalesce(l.warranty_days, cat.default_warranty_days, 0) into warranty
    from public.listings l where l.id = o.listing_id;
    hold_days := greatest(hold_days, 2 * greatest(coalesce(warranty, cat.default_warranty_days, 0), cat.protection_days));
  end if;
  in_protection := hold_days > 0;

  perform private.move(o.buyer_id, 'escrow', seller, case when in_protection then 'pending' else 'available' end,
                       p_amount - fee, 'order_release', grp, o.id);
  perform private.move(o.buyer_id, 'escrow', null, 'commission', fee - fund, 'commission', grp, o.id);
  perform private.move(o.buyer_id, 'escrow', null, 'protection_fund', fund, 'protection_fund', grp, o.id);

  update public.orders set
    status = case when o.refunded_amount > 0 then 'refunded'::public.order_status else 'completed' end,
    completed_at = now(),
    release_at = case when in_protection then now() + make_interval(days => hold_days) end,
    released_at = case when in_protection then null else now() end,
    dispute_until = now() + make_interval(days => cat.dispute_window_days),
    suspicious = exists (
      select 1 from private.user_devices b join private.user_devices s
        on (s.device_hash = b.device_hash or (s.ip_hash is not null and s.ip_hash = b.ip_hash))
      where b.user_id = o.buyer_id and s.user_id = seller
    )
  where id = o.id;

  insert into public.notifications (user_id, kind, payload)
  values (seller, 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'completed'));
end;
$$;

-- 7) Wallet summary for the wallet screen: what can be withdrawn now, what is held in purchases,
--    what is pending (and when the next amount frees up), and what is being withdrawn.
create or replace function public.my_wallet_summary()
returns table (available numeric, escrow numeric, pending numeric, withdrawing numeric,
               next_release_at timestamptz, next_release_amount numeric, international boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select w.available, w.escrow, w.pending, w.withdrawing,
         (select min(o.release_at) from public.orders o join public.stores s on s.id = o.store_id
          where s.owner_id = w.user_id and o.released_at is null and o.release_at is not null),
         (select sum(o.total - o.commission) from public.orders o join public.stores s on s.id = o.store_id
          where s.owner_id = w.user_id and o.released_at is null and o.release_at is not null
            and o.release_at = (select min(o2.release_at) from public.orders o2 join public.stores s2 on s2.id = o2.store_id
                                where s2.owner_id = w.user_id and o2.released_at is null and o2.release_at is not null)),
         coalesce((select private.store_is_international(s.id) from public.stores s where s.owner_id = w.user_id), false)
  from public.wallets w
  where w.user_id = (select auth.uid());
$$;
revoke all on function public.my_wallet_summary() from public, anon;
grant execute on function public.my_wallet_summary() to authenticated;
revoke all on function private.store_is_international(uuid) from public, anon, authenticated;

-- 8) search_listings also says whether the store is ID-verified (for the «موثق بالهوية» badge).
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
               link_facebook public.link_state, link_twitter public.link_state, subcategory text,
               store_id_verified boolean, store_country text)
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
         a.link_email, a.link_phone, a.link_facebook, a.link_twitter, l.subcategory, s.id_verified, s.country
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

-- Stores already approved before this migration count as ID-verified.
update public.stores s set id_verified = true
from private.store_verifications v where v.store_id = s.id and v.status = 'approved' and not s.id_verified;

-- Rollback:
--   restore private.settle_order, private.before_listing_write, private.guard_store_fields,
--   public.admin_review_application/admin_review_verification/admin_list_verifications/submit_verification
--   and public.search_listings from their previous migrations; drop public.my_wallet_summary(),
--   public.admin_set_store_country(uuid, text), private.store_is_international(uuid);
--   recreate submit_store_application without p_country; drop the new columns
--   (stores.country, stores.id_verified, store_applications.country, store_verifications.video_path/legal_name);
--   update storage.buckets set file_size_limit = 5242880,
--     allowed_mime_types = array['image/jpeg','image/png','image/webp'] where id = 'verification';
