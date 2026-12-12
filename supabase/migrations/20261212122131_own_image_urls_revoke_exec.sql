-- Trigger functions need no EXECUTE grant for the caller; take back the one given above.
-- Rollback: none needed.
revoke execute on function private.guard_own_image_urls() from public, anon, authenticated;
