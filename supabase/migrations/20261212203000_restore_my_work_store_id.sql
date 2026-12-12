-- Puts back the original private.my_work_store_id (owner's store, else the assistant's store), which
-- 20261212191000 replaced by mistake. Guests may call it because listings_read uses it.
create or replace function private.my_work_store_id() returns uuid
language sql stable security definer set search_path to '' as $f$
  select coalesce((select id from public.stores where owner_id = (select auth.uid())),
                  (select store_id from public.store_members where user_id = (select auth.uid())));
$f$;
grant execute on function private.my_work_store_id() to anon, authenticated;
