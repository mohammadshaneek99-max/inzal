-- Server-side removal of location/EXIF metadata from every uploaded photo.
-- After a photo is stored, a trigger asks the strip-metadata edge function to clean it in place.
-- The call carries a random token kept in the vault; the function checks it through
-- metadata_cleaner_token_ok, which only the service role may run. Videos are not touched.
-- Rollback: drop trigger objects_strip_metadata on storage.objects;
--           drop function private.queue_metadata_strip(); drop function public.metadata_cleaner_token_ok(text);
--           delete from vault.secrets where name = 'metadata_cleaner_token';

create extension if not exists pg_net with schema extensions;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'metadata_cleaner_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'metadata_cleaner_token',
                                'Signs calls from the storage trigger to the strip-metadata edge function');
  end if;
end $$;

create or replace function public.metadata_cleaner_token_ok(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select coalesce(p_token <> '' and p_token = (
    select decrypted_secret from vault.decrypted_secrets where name = 'metadata_cleaner_token'), false);
$$;
revoke all on function public.metadata_cleaner_token_ok(text) from public, anon, authenticated;
grant execute on function public.metadata_cleaner_token_ok(text) to service_role;

create or replace function private.queue_metadata_strip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.bucket_id = any (array['listing-media', 'avatars', 'chat-media', 'evidence', 'verification'])
     and new.name ~* '\.(jpe?g|png|webp)$' then
    perform net.http_post(
      url := 'https://dliyimzbwjzokspgaxcv.supabase.co/functions/v1/strip-metadata',
      body := jsonb_build_object('bucket', new.bucket_id, 'name', new.name),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cleaner-token', (select decrypted_secret from vault.decrypted_secrets where name = 'metadata_cleaner_token')),
      timeout_milliseconds := 10000);
  end if;
  return new;
end;
$$;
revoke all on function private.queue_metadata_strip() from public, anon, authenticated;

drop trigger if exists objects_strip_metadata on storage.objects;
create trigger objects_strip_metadata after insert on storage.objects
  for each row execute function private.queue_metadata_strip();
