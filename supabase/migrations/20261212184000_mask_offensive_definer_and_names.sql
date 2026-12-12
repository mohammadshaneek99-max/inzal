-- The bad-word filter trigger ran with the caller's rights, and signed-in users cannot call
-- private.mask_offensive, so direct inserts/updates by users on messages, listings and stores
-- failed with «permission denied». Run the trigger as its owner, and filter display names too.
-- Rollback: drop trigger b_mask_offensive on public.profiles; and re-create the function from
-- 20261212160500_mask_offensive_words.sql (without security definer).
create or replace function private.mask_offensive_trigger() returns trigger
language plpgsql security definer set search_path to '' as $f$
begin
  if tg_table_name = 'messages' then
    new.body := private.mask_offensive(new.body);
  elsif tg_table_name = 'listings' then
    new.title := private.mask_offensive(new.title);
    new.description := private.mask_offensive(new.description);
  elsif tg_table_name = 'stores' then
    new.name := private.mask_offensive(new.name);
    new.bio := private.mask_offensive(new.bio);
  elsif tg_table_name = 'profiles' then
    new.display_name := private.mask_offensive(new.display_name);
  end if;
  return new;
end $f$;
revoke all on function private.mask_offensive_trigger() from public, anon, authenticated;

do $m$
begin
  if not exists (select 1 from pg_trigger where tgname = 'b_mask_offensive' and tgrelid = 'public.profiles'::regclass) then
    create trigger b_mask_offensive before insert or update of display_name on public.profiles
      for each row execute function private.mask_offensive_trigger();
  end if;
end $m$;
