-- Phase 1 hardening: tighter upload rules per bucket.
--  * listing-media (public): only active store owners or admins may upload, so the public
--    bucket can't be used by any signed-in account to host arbitrary files.
--  * chat-media (private): the second folder must be a conversation the uploader belongs to,
--    so nobody can drop files into another conversation's folder (admins excepted, for support).
--  * avatars, evidence, verification: unchanged (own folder only).
-- Rollback: drop the three policies below and recreate "own folder upload" as in
-- the base schema (own folder, buckets listing-media, avatars, chat-media, evidence, verification).

drop policy if exists "own folder upload" on storage.objects;

create policy "own folder upload" on storage.objects for insert to authenticated
with check (
  bucket_id = any (array['avatars', 'evidence', 'verification'])
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "listing media upload" on storage.objects for insert to authenticated
with check (
  bucket_id = 'listing-media'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (private.my_store_id() is not null and private.is_active_store_owner(private.my_store_id())
       or (select private.is_admin()))
);

create policy "chat media upload" on storage.objects for insert to authenticated
with check (
  bucket_id = 'chat-media'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (private.is_conversation_member(((storage.foldername(name))[2])::uuid)
       or (select private.is_admin()))  -- support staff attach files in joined chats
);
