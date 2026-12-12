-- The guard must run as the caller: as security definer current_user was the owner and the check never ran.
-- (The schema grant below already existed; it changes nothing.)
-- Rollback: alter function private.guard_own_image_urls() security definer;
alter function private.guard_own_image_urls() security invoker;
grant usage on schema private to authenticated;
grant execute on function private.guard_own_image_urls() to authenticated;
