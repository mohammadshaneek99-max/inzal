-- Real account deletion from inside the app (App Store guideline 5.1.1(v)).
-- Refuses while money or obligations are open: open orders (buyer or seller), an active store
-- (close it first through the store closing request), any balance / pending top-up / pending withdrawal,
-- unpaid debt or an open account hold. The owner (admin) account cannot delete itself here.
-- On success: personal data and content are removed, the profile becomes «حساب محذوف»,
-- Apple/Google/email sign-in is detached, sessions end and the login is blocked.
-- Orders, payments and the ledger stay as financial records.
-- Tested (rolled back): buyer=account_open_orders seller=account_open_orders owner=account_is_admin
--   with_balance=account_has_balance fresh=deleted again=account_deleted identities=0 banned=infinity books=0.00
-- Rollback: drop function public.delete_my_account(); alter table public.profiles drop column deleted_at;

alter table public.profiles add column if not exists deleted_at timestamptz;

create or replace function public.delete_my_account() returns jsonb language plpgsql security definer set search_path to '' as $f$
declare
  uid uuid := private.require_user();
  w public.wallets;
  st public.stores;
begin
  if exists (select 1 from public.profiles where id = uid and role = 'admin') then
    raise exception 'owner account' using errcode = 'check_violation', hint = 'account_is_admin';
  end if;
  if exists (select 1 from public.profiles where id = uid and deleted_at is not null) then
    raise exception 'already deleted' using errcode = 'check_violation', hint = 'account_deleted';
  end if;
  -- Open purchases or sales: money is still moving through escrow.
  if exists (select 1 from public.orders o left join public.stores s on s.id = o.store_id
             where o.status in ('paid', 'accepted', 'delivered', 'disputed')
               and (o.buyer_id = uid or s.owner_id = uid)) then
    raise exception 'open orders' using errcode = 'check_violation', hint = 'account_open_orders';
  end if;
  -- An active store goes through the store closing request first (bond, reviews, buyers).
  select * into st from public.stores where owner_id = uid;
  if found and st.status not in ('closed', 'banned') then
    raise exception 'store open' using errcode = 'check_violation', hint = 'account_store_open';
  end if;
  -- Money that belongs to the user, or requests still being reviewed.
  select * into w from public.wallets where user_id = uid;
  if coalesce(w.available, 0) + coalesce(w.escrow, 0) + coalesce(w.pending, 0) + coalesce(w.bond, 0) + coalesce(w.withdrawing, 0) <> 0
     or exists (select 1 from public.topups where user_id = uid and status = 'pending')
     or exists (select 1 from public.withdrawals where user_id = uid and status = 'pending') then
    raise exception 'balance left' using errcode = 'check_violation', hint = 'account_has_balance';
  end if;
  if exists (select 1 from private.user_debts where user_id = uid and settled_at is null)
     or exists (select 1 from private.account_holds where user_id = uid and released_at is null) then
    raise exception 'pending review' using errcode = 'check_violation', hint = 'account_under_review';
  end if;

  -- Personal data and content tied to the person. Orders, payments and the ledger stay
  -- (financial records), now attached to «حساب محذوف».
  if st.id is not null then
    update public.listings set status = 'removed' where store_id = st.id and status in ('draft', 'active', 'paused');
    update public.stores set name = 'متجر محذوف', bio = null, avatar_url = null, cover_url = null where id = st.id;
  end if;
  delete from public.store_members where user_id = uid;
  delete from private.staff where user_id = uid;
  delete from public.favorites where user_id = uid;
  delete from public.saved_searches where user_id = uid;
  delete from public.buyer_requests where buyer_id = uid;
  delete from public.notifications where user_id = uid;
  delete from public.payout_destinations where user_id = uid;
  delete from public.user_blocks where blocker = uid;
  delete from private.push_tokens where user_id = uid;
  delete from private.user_contacts where user_id = uid;
  delete from private.telegram_links where owner_id = uid;
  delete from private.listing_drafts where owner_id = uid;

  update public.profiles
     set display_name = 'حساب محذوف', avatar_url = null, username = null, deleted_at = now()
   where id = uid;

  perform private.audit('account.delete', 'profile', uid::text, '{}'::jsonb);

  -- Sign-in is removed: the Apple/Google/email identity is detached, sessions end, and the login is blocked.
  delete from auth.identities where user_id = uid;
  delete from auth.mfa_factors where user_id = uid;
  delete from auth.sessions where user_id = uid;
  delete from auth.refresh_tokens where user_id = uid::text;
  update auth.users
     set email = 'deleted-' || uid::text || '@deleted.invalid', phone = null,
         raw_user_meta_data = '{}'::jsonb, banned_until = 'infinity'
   where id = uid;
  return jsonb_build_object('deleted', true);
end $f$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
