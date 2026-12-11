-- Pre-launch: a bucket for stock videos (listing-media only accepts images up to 5 MB),
-- and indexes for the foreign keys added in phases 4-5.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-video', 'listing-video', true, 52428800, array['video/mp4', 'video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "own folder upload" on storage.objects;
create policy "own folder upload" on storage.objects for insert to authenticated
with check (
  bucket_id = any (array['listing-media', 'listing-video', 'avatars', 'chat-media', 'evidence', 'verification'])
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
drop policy if exists "own folder delete" on storage.objects;
create policy "own folder delete" on storage.objects for delete to authenticated
using (
  bucket_id = any (array['listing-media', 'listing-video', 'avatars', 'chat-media', 'evidence'])
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
drop policy if exists "public media read" on storage.objects;
create policy "public media read" on storage.objects for select to anon, authenticated
using (bucket_id = any (array['listing-media', 'listing-video', 'avatars']));

create index if not exists fx_rates_updated_by_idx on public.fx_rates (updated_by);
create index if not exists payout_destinations_provider_idx on public.payout_destinations (provider);
create index if not exists profiles_referred_by_idx on public.profiles (referred_by);
create index if not exists support_messages_sender_idx on public.support_messages (sender_id);
create index if not exists support_tickets_user_idx on public.support_tickets (user_id, updated_at desc);
create index if not exists withdrawals_provider_idx on public.withdrawals (provider);
