-- A user may set his avatar (and a store owner his store avatar/cover) only to his own upload in the
-- public avatars bucket (<project>/storage/v1/object/public/avatars/<uid>/<uuid>.jpg|png|webp), or clear it.
-- Stops external links that would make every viewer's phone fetch from an outside server.
-- Values set by the system (e.g. the Google avatar at sign-up) are not checked.
-- Rollback: drop trigger profiles_own_images on public.profiles; drop trigger stores_own_images on public.stores;
--           drop function private.guard_own_image_urls();
create or replace function private.guard_own_image_urls()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  uid uuid := (select auth.uid());
  prefix text;
  v text;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  prefix := '^https://dliyimzbwjzokspgaxcv\.supabase\.co/storage/v1/object/public/avatars/'
            || coalesce(uid::text, 'x') || '/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$';
  foreach v in array array[
    case when new.avatar_url is distinct from old.avatar_url then new.avatar_url end,
    case when tg_table_name = 'stores' and (to_jsonb(new) ->> 'cover_url') is distinct from (to_jsonb(old) ->> 'cover_url')
         then to_jsonb(new) ->> 'cover_url' end
  ] loop
    if v is not null and v !~ prefix then
      raise exception 'image must be your own upload' using errcode = 'check_violation', hint = 'invalid_image';
    end if;
  end loop;
  return new;
end $function$;

revoke all on function private.guard_own_image_urls() from public, anon, authenticated;

drop trigger if exists profiles_own_images on public.profiles;
create trigger profiles_own_images before update on public.profiles
  for each row execute function private.guard_own_image_urls();
drop trigger if exists stores_own_images on public.stores;
create trigger stores_own_images before update on public.stores
  for each row execute function private.guard_own_image_urls();
