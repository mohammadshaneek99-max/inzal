-- Review: anonymous RPCs.
-- listing_tg_file: only the telegram-bot edge function (service role) uses it.
-- record_listing_view: not called by the app; anyone could inflate view counts.
-- Kept open on purpose: listing_history (public listing page), listing_tg_video
-- (relay VM; file_id is useless without the bot token, active listings only),
-- tg_relay_url (public relay address the app needs).
revoke execute on function public.listing_tg_file(uuid) from public, anon, authenticated;
revoke execute on function public.record_listing_view(uuid) from public, anon, authenticated;
-- Rollback:
-- grant execute on function public.listing_tg_file(uuid) to anon, authenticated;
-- grant execute on function public.record_listing_view(uuid) to anon, authenticated;
