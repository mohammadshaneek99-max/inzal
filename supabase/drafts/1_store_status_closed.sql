-- NOT APPLIED YET (waiting for the owner's approval). Apply first, on its own.
-- A store can be closed (by its owner's request or by the admin). Closed is not banned: no fraud involved.
alter type public.store_status add value if not exists 'closed';
-- Rollback: enum values cannot be dropped; leaving 'closed' unused is harmless.
