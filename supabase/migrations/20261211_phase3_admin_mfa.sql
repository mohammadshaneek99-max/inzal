-- Phase 3: admin powers require two-step verification.
-- An admin counts as admin only when the session was confirmed with an authenticator code
-- (JWT claim aal = 'aal2'). With a password-only session the account behaves like a normal user,
-- and admin functions fail with hint 'admin_mfa_required'. The app walks the admin through
-- enrolling a TOTP factor and entering the code.
-- Rollback: recreate private.is_admin and private.require_admin without the aal check.

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and not is_banned
  ) and coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2';
$$;

create or replace function private.require_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
begin
  if not private.is_admin() then
    if exists (select 1 from public.profiles where id = uid and role = 'admin' and not is_banned) then
      raise exception 'admin two-step verification required' using errcode = 'insufficient_privilege',
        hint = 'admin_mfa_required';
    end if;
    raise exception 'admin only' using errcode = 'insufficient_privilege', hint = 'admin_only';
  end if;
  return uid;
end;
$$;
