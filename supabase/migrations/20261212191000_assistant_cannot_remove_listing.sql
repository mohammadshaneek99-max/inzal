-- Store assistants may pause or publish products, but only the owner removes them.
-- Rollback: re-create private.listings_owner_only_guard without the «removed» check.
create or replace function private.listings_owner_only_guard() returns trigger
language plpgsql security definer set search_path to '' as $function$
declare uid uuid := (select auth.uid()); owner uuid;
begin
  if uid is null or private.is_admin() then return new; end if;
  select owner_id into owner from public.stores where id = new.store_id;
  if owner = uid then return new; end if;
  if tg_op = 'INSERT' then
    raise exception 'only the owner adds products' using errcode = 'insufficient_privilege', hint = 'owner_only_listing';
  end if;
  if new.price_usdt is distinct from old.price_usdt or new.uc_amount is distinct from old.uc_amount
     or new.accepts_uc is distinct from old.accepts_uc then
    raise exception 'only the owner changes prices' using errcode = 'insufficient_privilege', hint = 'owner_only_price';
  end if;
  if new.status = 'removed' and old.status is distinct from 'removed' then
    raise exception 'only the owner removes products' using errcode = 'insufficient_privilege', hint = 'owner_only_remove';
  end if;
  return new;
end $function$;

-- Assistants could not see their store's paused or draft products (the read rule only knew the
-- owner), so pausing a product failed for them. Let them see their own store's products too.
-- NOTE: this function already existed (20261212104000_store_assistants.sql: the owner's store, else the
-- assistant's). This first version replaced it with members only and broke owners' chats and photo
-- uploads for about 30 minutes; 20261212203000_restore_my_work_store_id.sql put the original back.
create or replace function private.my_work_store_id() returns uuid
language sql stable security definer set search_path to '' as $f$
  select coalesce((select id from public.stores where owner_id = (select auth.uid())),
                  (select store_id from public.store_members where user_id = (select auth.uid())));
$f$;
revoke all on function private.my_work_store_id() from public;
-- Guests read listings through the same rule, so they need to call it too (it returns null for them).
grant execute on function private.my_work_store_id() to anon, authenticated;

alter policy listings_read on public.listings using (
  ((status = 'active'::listing_status)
    and exists (select 1 from public.stores s where s.id = listings.store_id and s.status = 'active'::store_status)
    and exists (select 1 from public.categories c where c.id = listings.category_id and c.is_active))
  or (store_id = (select private.my_store_id()))
  or (store_id = (select private.my_work_store_id()))
  or (select private.is_admin())
);
