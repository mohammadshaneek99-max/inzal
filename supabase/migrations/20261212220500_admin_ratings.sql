-- Ratings tools for the admin: hide a review that breaks the rules (with a reason; the store's
-- rating is recomputed without it), give a store a badge, and mark products «موصى به».
-- Stars stay what buyers gave: the admin cannot write or raise a rating.
-- Rollback: drop the four functions below and the columns reviews.hidden_reason, reviews.hidden_by,
-- stores.admin_badge, listings.admin_pick.

alter table public.reviews add column if not exists hidden_reason text, add column if not exists hidden_by uuid references auth.users(id) on delete set null;
alter table public.stores add column if not exists admin_badge text;
alter table public.listings add column if not exists admin_pick boolean not null default false;
do $c$ begin
  if not exists (select 1 from pg_constraint where conname = 'stores_admin_badge_check') then
    alter table public.stores add constraint stores_admin_badge_check
      check (admin_badge is null or admin_badge in ('featured', 'recommended', 'top_seller', 'official'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reviews_hidden_reason_len') then
    alter table public.reviews add constraint reviews_hidden_reason_len check (hidden_reason is null or char_length(hidden_reason) <= 200);
  end if;
end $c$;

create or replace function public.admin_list_reviews(p_hidden boolean, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin();
begin
  return coalesce((select jsonb_agg(x order by x ->> 'at' desc) from (
    select jsonb_build_object('id', r.id, 'rating', r.rating, 'comment', r.comment, 'tags', r.tags, 'hidden', r.is_flagged,
      'reason', r.hidden_reason, 'at', r.created_at, 'store', s.name, 'store_id', s.id, 'buyer', p.display_name,
      'order', o.number) x
    from public.reviews r
    join public.stores s on s.id = r.store_id
    left join public.profiles p on p.id = r.buyer_id
    left join public.orders o on o.id = r.order_id
    where r.is_flagged = coalesce(p_hidden, false)
    order by r.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0)) q), '[]'::jsonb);
end $f$;

create or replace function public.admin_set_review_hidden(p_id uuid, p_hidden boolean, p_reason text) returns void
language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); st uuid;
begin
  if coalesce(p_hidden, false) and char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason' using errcode = 'check_violation', hint = 'reason_required';
  end if;
  update public.reviews set is_flagged = coalesce(p_hidden, false),
    hidden_reason = case when p_hidden then left(btrim(p_reason), 200) end,
    hidden_by = case when p_hidden then admin_id end
  where id = p_id returning store_id into st;
  if st is null then raise exception 'no review' using errcode = 'no_data_found', hint = 'not_found'; end if;
  perform private.audit(case when p_hidden then 'review.hide' else 'review.show' end, 'review', p_id::text,
    jsonb_build_object('reason', p_reason, 'store', st));
end $f$;

create or replace function public.admin_set_store_badge(p_store uuid, p_badge text) returns void
language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); old text;
begin
  if p_badge is not null and p_badge not in ('featured', 'recommended', 'top_seller', 'official') then
    raise exception 'bad badge' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  select admin_badge into old from public.stores where id = p_store;
  if not found then raise exception 'no store' using errcode = 'no_data_found', hint = 'not_found'; end if;
  update public.stores set admin_badge = p_badge where id = p_store;
  perform private.audit('store.badge', 'store', p_store::text, jsonb_build_object('before', old, 'after', p_badge));
end $f$;

create or replace function public.admin_set_listing_pick(p_listing uuid, p_pick boolean) returns void
language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin();
begin
  update public.listings set admin_pick = coalesce(p_pick, false) where id = p_listing;
  if not found then raise exception 'no listing' using errcode = 'no_data_found', hint = 'not_found'; end if;
  perform private.audit('listing.pick', 'listing', p_listing::text, jsonb_build_object('pick', p_pick));
end $f$;

revoke all on function public.admin_list_reviews(boolean, int, int) from public, anon;
revoke all on function public.admin_set_review_hidden(uuid, boolean, text) from public, anon;
revoke all on function public.admin_set_store_badge(uuid, text) from public, anon;
revoke all on function public.admin_set_listing_pick(uuid, boolean) from public, anon;
grant execute on function public.admin_list_reviews(boolean, int, int) to authenticated;
grant execute on function public.admin_set_review_hidden(uuid, boolean, text) to authenticated;
grant execute on function public.admin_set_store_badge(uuid, text) to authenticated;
grant execute on function public.admin_set_listing_pick(uuid, boolean) to authenticated;
