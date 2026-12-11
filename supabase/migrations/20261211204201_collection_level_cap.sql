-- The highest collection level in the game is 101. Anything above it is rejected with a
-- stable hint so the app can show «ليفل المجموعات غلط».
create or replace function private.account_specs_limits() returns trigger language plpgsql set search_path to '' as $f$
begin
  if new.collection_level > 101 then
    raise exception 'collection level above the game maximum' using errcode = 'check_violation', hint = 'collection_level_invalid';
  end if;
  return new;
end; $f$;

create trigger account_specs_limits before insert or update of collection_level on public.account_specs
  for each row execute function private.account_specs_limits();

alter table public.account_specs drop constraint account_specs_collection_level_check;
alter table public.account_specs add constraint account_specs_collection_level_check check (collection_level between 0 and 101);

-- Rollback: drop trigger account_specs_limits on public.account_specs; drop function private.account_specs_limits();
-- and restore the constraint as check (collection_level between 0 and 200).
