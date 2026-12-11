-- Phase 5: identity verification belongs to the person (buyer, seller, withdrawals), not the store.
-- Three migrations applied together: user_verification (20261211200358), user_verification_rules
-- (20261211200421) and user_verification_reveal (20261211200505).
--
-- A photo of the document and a video of the person holding it and reading a pledge, both taken
-- with the app's camera, in the private verification bucket (<uid>/kyc/...). The document number
-- is stored encrypted. Once approved the legal name is locked; only an admin can reopen it.
--
-- Required (checked by the database): buying an account or any non-Metro order above $100;
-- publishing an account or any non-Metro listing above $50; every withdrawal. Metro Royale and
-- small amounts never need it.

create table if not exists private.user_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  doc_type text not null check (doc_type in ('national_id', 'passport', 'driving_license')),
  doc_number_encrypted bytea not null,
  doc_number_last4 text not null,
  legal_name text not null,
  id_document_path text not null,
  video_path text not null,
  status public.verification_status not null default 'pending',
  reject_reason text,
  submitted_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz
);
create index if not exists user_verifications_pending on private.user_verifications (submitted_at) where status = 'pending';
alter table private.user_verifications enable row level security;
revoke all on private.user_verifications from public, anon, authenticated;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'new_message','saved_search_match','request_offer','deal_proposed','deal_completed','new_review','report_update',
  'application_update','store_status','order_new','order_update','dispute_update','topup_update','withdrawal_update',
  'large_order','topup_review','ticket_new','ticket_reply','listing_moderated','ownership_review','ownership_update',
  'player_id_conflict','verification_update']));

create or replace function private.kyc_approved(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from private.user_verifications v where v.user_id = p_user and v.status = 'approved');
$$;
revoke all on function private.kyc_approved(uuid) from public, anon, authenticated;

create or replace function public.submit_user_verification(p_doc_type text, p_doc_number text, p_legal_name text, p_id_document_path text, p_video_path text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  key text := private.verification_key();
  num text := upper(regexp_replace(coalesce(p_doc_number, ''), '[^0-9A-Za-z]', '', 'g'));
  nm text := regexp_replace(btrim(coalesce(p_legal_name, '')), '\s+', ' ', 'g');
  cur public.verification_status;
begin
  perform private.rate_limit('submit_user_verification', 5, interval '1 day');
  select status into cur from private.user_verifications where user_id = uid;
  if cur = 'approved' then raise exception 'locked' using errcode = 'check_violation', hint = 'kyc_locked'; end if;
  if cur = 'pending' then raise exception 'pending' using errcode = 'check_violation', hint = 'kyc_pending'; end if;
  if p_doc_type not in ('national_id', 'passport', 'driving_license') then
    raise exception 'doc type' using errcode = 'invalid_parameter_value', hint = 'invalid_input';
  end if;
  if (p_doc_type = 'national_id' and num !~ '^[0-9]{10}$') or num !~ '^[0-9A-Z]{5,20}$' then
    raise exception 'doc number' using errcode = 'invalid_parameter_value', hint = 'invalid_doc_number';
  end if;
  if char_length(nm) < 6 or nm !~ ' ' then
    raise exception 'name' using errcode = 'invalid_parameter_value', hint = 'legal_name_required';
  end if;
  if key is null then
    raise exception 'unavailable' using errcode = 'object_not_in_prerequisite_state', hint = 'service_unavailable';
  end if;
  if p_id_document_path is null or p_video_path is null
     or split_part(p_id_document_path, '/', 1) <> uid::text or split_part(p_id_document_path, '/', 2) <> 'kyc'
     or split_part(p_video_path, '/', 1) <> uid::text or split_part(p_video_path, '/', 2) <> 'kyc'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'verification' and o.name = p_id_document_path)
     or not exists (select 1 from storage.objects o where o.bucket_id = 'verification' and o.name = p_video_path) then
    raise exception 'files' using errcode = 'invalid_parameter_value', hint = 'verification_video_required';
  end if;
  insert into private.user_verifications (user_id, doc_type, doc_number_encrypted, doc_number_last4, legal_name, id_document_path, video_path, status, submitted_at, reject_reason, reviewed_by, reviewed_at)
  values (uid, p_doc_type, extensions.pgp_sym_encrypt(num, key), right(num, 4), nm, p_id_document_path, p_video_path, 'pending', now(), null, null, null)
  on conflict (user_id) do update set doc_type = excluded.doc_type, doc_number_encrypted = excluded.doc_number_encrypted,
    doc_number_last4 = excluded.doc_number_last4, legal_name = excluded.legal_name, id_document_path = excluded.id_document_path,
    video_path = excluded.video_path, status = 'pending', submitted_at = now(), reject_reason = null, reviewed_by = null, reviewed_at = null;
end;
$$;

create or replace function public.my_verification()
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('status', v.status, 'legal_name', case when v.status = 'approved' then v.legal_name end,
                            'doc_type', v.doc_type, 'reject_reason', v.reject_reason, 'submitted_at', v.submitted_at)
  from private.user_verifications v where v.user_id = (select auth.uid());
$$;

create or replace function public.admin_user_verifications(p_status text default 'pending')
returns table (user_id uuid, display_name text, legal_name text, doc_type text, doc_last4 text, id_document_path text, video_path text,
               status text, reject_reason text, submitted_at timestamptz, player_id text, game_name text, store_name text)
language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.require_admin();
  return query
  select v.user_id, p.display_name, v.legal_name, v.doc_type, v.doc_number_last4, v.id_document_path, v.video_path,
         v.status::text, v.reject_reason, v.submitted_at, pi.player_id, pi.game_name, s.name
  from private.user_verifications v
  join public.profiles p on p.id = v.user_id
  left join private.player_identity pi on pi.user_id = v.user_id
  left join public.stores s on s.owner_id = v.user_id
  where p_status is null or v.status::text = p_status
  order by v.submitted_at
  limit 200;
end;
$$;

create or replace function public.admin_review_user_verification(p_user uuid, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare admin uuid := private.require_admin();
begin
  if not p_approve and char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason' using errcode = 'check_violation', hint = 'reason_required';
  end if;
  update private.user_verifications
  set status = case when p_approve then 'approved'::public.verification_status else 'rejected' end,
      reject_reason = case when p_approve then null else btrim(p_reason) end,
      reviewed_by = admin, reviewed_at = now()
  where user_id = p_user and status = 'pending';
  if not found then raise exception 'not pending' using errcode = 'check_violation', hint = 'not_pending'; end if;
  if p_approve then
    update public.stores set id_verified = true,
      tier = case when tier = 'new' then 'verified'::public.store_tier else tier end
    where owner_id = p_user;
  end if;
  insert into public.notifications (user_id, kind, payload)
  values (p_user, 'verification_update', jsonb_build_object('approved', p_approve, 'reason', case when p_approve then null else btrim(p_reason) end));
  perform private.audit('user_verification.review', 'user', p_user::text, jsonb_build_object('approved', p_approve, 'reason', p_reason));
end;
$$;

create or replace function public.admin_reopen_user_verification(p_user uuid, p_reason text)
returns void language plpgsql security definer set search_path to '' as $$
declare admin uuid := private.require_admin();
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'reason' using errcode = 'check_violation', hint = 'reason_required'; end if;
  update private.user_verifications set status = 'rejected', reject_reason = btrim(p_reason), reviewed_by = admin, reviewed_at = now()
  where user_id = p_user and status = 'approved';
  if not found then raise exception 'not approved' using errcode = 'check_violation', hint = 'not_pending'; end if;
  perform private.audit('user_verification.reopen', 'user', p_user::text, jsonb_build_object('reason', btrim(p_reason)));
end;
$$;

-- (user_verification_reveal) The admin reveals a document number; every reveal is audited.
create or replace function public.admin_reveal_user_doc(p_user uuid, p_purpose text)
returns text language plpgsql security definer set search_path to '' as $$
declare admin uuid := private.require_admin(); key text := private.verification_key(); out text;
begin
  if char_length(btrim(coalesce(p_purpose, ''))) < 3 then raise exception 'purpose' using errcode = 'check_violation', hint = 'reason_required'; end if;
  select extensions.pgp_sym_decrypt(v.doc_number_encrypted, key) into out from private.user_verifications v where v.user_id = p_user;
  if out is null then raise exception 'none' using errcode = 'no_data_found', hint = 'not_found'; end if;
  perform private.audit('user_verification.reveal', 'user', p_user::text, jsonb_build_object('purpose', btrim(p_purpose)));
  return out;
end;
$$;

-- (user_verification_rules) Guards on orders, withdrawals and listings.
create or replace function private.kyc_order_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
declare slug_ text;
begin
  select c.slug into slug_ from public.categories c where c.id = new.category_id;
  if (slug_ = 'accounts' or (coalesce(slug_, '') <> 'metro' and new.total > 100))
     and not private.kyc_approved(new.buyer_id) then
    raise exception 'verification required' using errcode = 'insufficient_privilege', hint = 'kyc_required_buy';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_kyc_guard on public.orders;
create trigger orders_kyc_guard before insert on public.orders for each row execute function private.kyc_order_guard();

create or replace function private.kyc_withdraw_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if not private.kyc_approved(new.user_id) then
    raise exception 'verification required' using errcode = 'insufficient_privilege', hint = 'kyc_required_withdraw';
  end if;
  return new;
end;
$$;
drop trigger if exists withdrawals_kyc_guard on public.withdrawals;
create trigger withdrawals_kyc_guard before insert on public.withdrawals for each row execute function private.kyc_withdraw_guard();

create or replace function private.kyc_listing_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
declare slug_ text; owner uuid;
begin
  if new.status <> 'active' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'active' and new.price_usdt <= old.price_usdt and new.category_id = old.category_id then
    return new;
  end if;
  select c.slug into slug_ from public.categories c where c.id = new.category_id;
  if slug_ = 'accounts' or (coalesce(slug_, '') <> 'metro' and new.price_usdt > 50) then
    select s.owner_id into owner from public.stores s where s.id = new.store_id;
    if not private.kyc_approved(owner) then
      raise exception 'verification required' using errcode = 'insufficient_privilege', hint = 'kyc_required_sell';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists listings_kyc_guard on public.listings;
create trigger listings_kyc_guard before insert or update of status, price_usdt, category_id on public.listings
  for each row execute function private.kyc_listing_guard();
revoke all on function private.kyc_order_guard(), private.kyc_withdraw_guard(), private.kyc_listing_guard() from public, anon, authenticated;

-- (user_verification_rules) Username (unique, shown as @name) and a private phone number.
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists username_changed_at timestamptz;
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format check (username is null or username ~ '^[a-z0-9_.]{3,20}$');
create unique index if not exists profiles_username_unique on public.profiles (username) where username is not null;
grant select (username) on public.profiles to anon, authenticated;

create table if not exists private.user_contacts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text check (phone ~ '^\+?[0-9]{8,15}$'),
  updated_at timestamptz not null default now()
);
alter table private.user_contacts enable row level security;
revoke all on private.user_contacts from public, anon, authenticated;

create or replace function public.set_username(p_username text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  u text := lower(btrim(coalesce(p_username, '')));
  cur text; changed timestamptz;
begin
  if u !~ '^[a-z0-9_.]{3,20}$' then raise exception 'format' using errcode = 'check_violation', hint = 'username_format'; end if;
  select username, username_changed_at into cur, changed from public.profiles where id = uid for update;
  if cur = u then return; end if;
  if cur is not null and changed > now() - interval '30 days' then
    raise exception 'cooldown' using errcode = 'check_violation', hint = 'username_cooldown';
  end if;
  if exists (select 1 from public.profiles where username = u and id <> uid) then
    raise exception 'taken' using errcode = 'unique_violation', hint = 'username_taken';
  end if;
  update public.profiles set username = u, username_changed_at = now() where id = uid;
end;
$$;

create or replace function public.set_my_phone(p_phone text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  ph text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
begin
  perform private.rate_limit('set_phone', 10, interval '1 day');
  if ph = '' then delete from private.user_contacts where user_id = uid; return; end if;
  if ph !~ '^\+?[0-9]{8,15}$' then raise exception 'format' using errcode = 'check_violation', hint = 'phone_format'; end if;
  insert into private.user_contacts (user_id, phone, updated_at) values (uid, ph, now())
  on conflict (user_id) do update set phone = excluded.phone, updated_at = now();
end;
$$;

create or replace function public.my_account()
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'username', p.username,
    'next_username_change', case when p.username_changed_at is null then null else p.username_changed_at + interval '30 days' end,
    'phone', (select c.phone from private.user_contacts c where c.user_id = p.id))
  from public.profiles p where p.id = (select auth.uid());
$$;

revoke execute on function public.submit_user_verification(text, text, text, text, text), public.my_verification(),
  public.admin_user_verifications(text), public.admin_review_user_verification(uuid, boolean, text),
  public.admin_reopen_user_verification(uuid, text), public.admin_reveal_user_doc(uuid, text),
  public.set_username(text), public.set_my_phone(text), public.my_account() from public, anon;
grant execute on function public.submit_user_verification(text, text, text, text, text), public.my_verification(),
  public.admin_user_verifications(text), public.admin_review_user_verification(uuid, boolean, text),
  public.admin_reopen_user_verification(uuid, text), public.admin_reveal_user_doc(uuid, text),
  public.set_username(text), public.set_my_phone(text), public.my_account() to authenticated;

-- Rollback: drop the three triggers and their functions, the functions above, private.user_verifications,
-- private.user_contacts, profiles.username/username_changed_at, and restore the notifications kind check.
