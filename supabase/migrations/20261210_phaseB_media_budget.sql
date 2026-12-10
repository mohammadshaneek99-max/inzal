-- Phase B: no video files in our storage (bandwidth cost). Stock videos are YouTube/TikTok
-- links played in the provider's embed; photos are capped at 15 per listing.

-- Only canonical YouTube / TikTok links (the app normalises what the seller pastes).
update public.listings set video_url = null
where video_url is not null
  and video_url !~ '^https://www\.youtube\.com/(watch\?v=|shorts/)[A-Za-z0-9_-]{11}$'
  and video_url !~ '^https://www\.tiktok\.com/@[A-Za-z0-9_.]+/video/[0-9]{8,25}$';
alter table public.listings drop constraint if exists listings_video_url_check;
alter table public.listings add constraint listings_video_url_check check (
  video_url is null
  or video_url ~ '^https://www\.youtube\.com/(watch\?v=|shorts/)[A-Za-z0-9_-]{11}$'
  or video_url ~ '^https://www\.tiktok\.com/@[A-Za-z0-9_.]+/video/[0-9]{8,25}$'
);

-- Nobody can upload to the video bucket any more (it stays readable until it is emptied).
drop policy if exists "own folder upload" on storage.objects;
create policy "own folder upload" on storage.objects for insert to authenticated
with check (
  bucket_id = any (array['listing-media', 'avatars', 'chat-media', 'evidence', 'verification'])
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
update storage.buckets set file_size_limit = 1, allowed_mime_types = array['video/none'] where id = 'listing-video';

-- At most 15 photos per listing.
create or replace function private.limit_listing_media()
returns trigger language plpgsql set search_path to '' as $$
begin
  if (select count(*) from public.listing_media where listing_id = new.listing_id) >= 15 then
    raise exception 'too many photos' using errcode = 'check_violation', hint = 'too_many_photos';
  end if;
  return new;
end;
$$;
drop trigger if exists listing_media_limit on public.listing_media;
create trigger listing_media_limit before insert on public.listing_media
  for each row execute function private.limit_listing_media();
