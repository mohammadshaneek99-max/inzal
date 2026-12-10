-- Account-category anti-fraud:
-- 1) Ownership proof: the seller gets a short code, puts it in the in-game bio or name, uploads
--    a screenshot; an admin approves and the listing shows «ملكية موثّقة» and ranks first.
-- 2) Delivery checklist for accounts: unbind the seller's socials, change email and phone, no old links.
-- 3) Account history: the Player ID is stored privately per listing. Buyers only see how many times
--    this account sold on Inzal before and whether it had a dispute; admins see everything.

alter table public.listings add column if not exists ownership_verified boolean not null default false;
-- Not in the owner's column grants: only admin_review_ownership can set it.

create table if not exists private.listing_ownership (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  code text not null,
  proof_path text,
  status text not null default 'code_issued' check (status in ('code_issued', 'pending', 'verified', 'rejected')),
  reject_reason text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid
);
alter table private.listing_ownership enable row level security;

create table if not exists private.listing_player_ids (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  player_id text not null check (player_id ~ '^[0-9]{5,15}$'),
  updated_at timestamptz not null default now()
);
create index if not exists listing_player_ids_player_idx on private.listing_player_ids (player_id);
alter table private.listing_player_ids enable row level security;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'new_message', 'saved_search_match', 'request_offer', 'deal_proposed', 'deal_completed', 'new_review', 'report_update',
  'application_update', 'store_status', 'order_new', 'order_update', 'dispute_update', 'topup_update', 'withdrawal_update',
  'large_order', 'topup_review', 'ticket_new', 'ticket_reply', 'listing_moderated', 'ownership_review', 'ownership_update']));

-- The caller's own account listing (raises otherwise).
create or replace function private.my_account_listing(p_listing_id uuid)
returns public.listings language plpgsql stable security definer set search_path to '' as $$
declare l public.listings;
begin
  select l2.* into l from public.listings l2
  join public.categories c on c.id = l2.category_id
  where l2.id = p_listing_id and l2.store_id = private.my_store_id() and c.kind = 'account';
  if l.id is null then
    raise exception 'not your account listing' using errcode = 'insufficient_privilege', hint = 'not_owner';
  end if;
  return l;
end $$;

-- Returns the ownership code (creating it on first call) and the current state.
create or replace function public.my_listing_ownership(p_listing_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  l public.listings := private.my_account_listing(p_listing_id);
  o private.listing_ownership;
  alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text := 'INZ';
begin
  select * into o from private.listing_ownership where listing_id = l.id;
  if o.listing_id is null then
    for i in 1..5 loop c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); end loop;
    insert into private.listing_ownership (listing_id, code) values (l.id, c) returning * into o;
  end if;
  return jsonb_build_object('code', o.code, 'status', o.status, 'reason', o.reject_reason,
    'player_id', (select player_id from private.listing_player_ids where listing_id = l.id));
end $$;

create or replace function public.submit_ownership_proof(p_listing_id uuid, p_proof_path text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  l public.listings := private.my_account_listing(p_listing_id);
  o private.listing_ownership;
begin
  perform private.rate_limit('ownership_proof', 10, '1 hour');
  select * into o from private.listing_ownership where listing_id = l.id for update;
  if o.listing_id is null then
    raise exception 'ask for a code first' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  if o.status in ('pending', 'verified') then
    raise exception 'already submitted' using errcode = 'check_violation', hint = 'not_pending';
  end if;
  if coalesce(p_proof_path, '') !~ ('^' || uid::text || '/ownership/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$')
     or not exists (select 1 from storage.objects s where s.bucket_id = 'evidence' and s.name = p_proof_path) then
    raise exception 'proof required' using errcode = 'check_violation', hint = 'transfer_proof_required';
  end if;
  update private.listing_ownership set proof_path = p_proof_path, status = 'pending', reject_reason = null,
    submitted_at = now() where listing_id = l.id;
  insert into public.notifications (user_id, kind, payload)
  select p.id, 'ownership_review', jsonb_build_object('listing_id', l.id, 'title', l.title)
  from public.profiles p where p.role = 'admin';
end $$;

create or replace function public.admin_ownership_queue()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'listing_id', l.id, 'title', l.title, 'store', s.name, 'code', o.code, 'proof_path', o.proof_path,
      'submitted_at', o.submitted_at, 'player_id', pi.player_id) order by o.submitted_at)
    from private.listing_ownership o
    join public.listings l on l.id = o.listing_id
    join public.stores s on s.id = l.store_id
    left join private.listing_player_ids pi on pi.listing_id = l.id
    where o.status = 'pending'), '[]'::jsonb);
end $$;

create or replace function public.admin_review_ownership(p_listing_id uuid, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare
  admin_id uuid := private.require_admin();
  o private.listing_ownership;
  l public.listings;
begin
  select * into o from private.listing_ownership where listing_id = p_listing_id for update;
  if o.listing_id is null or o.status <> 'pending' then
    raise exception 'not pending' using errcode = 'check_violation', hint = 'not_pending';
  end if;
  update private.listing_ownership set status = case when p_approve then 'verified' else 'rejected' end,
    reject_reason = case when p_approve then null else left(coalesce(p_reason, 'الصورة ما بتثبت الملكية'), 200) end,
    reviewed_at = now(), reviewed_by = admin_id
  where listing_id = p_listing_id;
  update public.listings set ownership_verified = p_approve where id = p_listing_id returning * into l;
  insert into public.notifications (user_id, kind, payload)
  select s.owner_id, 'ownership_update', jsonb_build_object('listing_id', l.id, 'title', l.title,
    'status', case when p_approve then 'verified' else 'rejected' end,
    'reason', case when p_approve then null else left(coalesce(p_reason, 'الصورة ما بتثبت الملكية'), 200) end)
  from public.stores s where s.id = l.store_id;
  perform private.audit(case when p_approve then 'ownership.approve' else 'ownership.reject' end, 'listing', l.id::text,
    jsonb_build_object('by', admin_id));
end $$;

-- The seller saves the account's Player ID privately with the listing.
create or replace function public.set_listing_player_id(p_listing_id uuid, p_player_id text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  l public.listings := private.my_account_listing(p_listing_id);
  pid text := regexp_replace(coalesce(p_player_id, ''), '\s', '', 'g');
begin
  if pid !~ '^[0-9]{5,15}$' then
    raise exception 'invalid player id' using errcode = 'check_violation', hint = 'invalid_player_id';
  end if;
  insert into private.listing_player_ids (listing_id, player_id) values (l.id, pid)
  on conflict (listing_id) do update set player_id = excluded.player_id, updated_at = now();
end $$;

-- What a buyer may see: how often this game account sold on Inzal before, and whether it had a dispute.
create or replace function public.listing_history(p_listing_id uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  with me as (select player_id from private.listing_player_ids where listing_id = p_listing_id),
  orders as (
    select o.status, o.disputed_at from public.orders o
    join private.listing_player_ids p on p.listing_id = o.listing_id
    where p.player_id = (select player_id from me))
  select jsonb_build_object(
    'known', exists (select 1 from me),
    'sold_count', (select count(*) from orders where status = 'completed'),
    'had_dispute', exists (select 1 from orders where disputed_at is not null));
$$;

create or replace function public.admin_listing_history(p_listing_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare pid text;
begin
  perform private.require_admin();
  select player_id into pid from private.listing_player_ids where listing_id = p_listing_id;
  return jsonb_build_object(
    'player_id', pid,
    'ownership', (select jsonb_build_object('code', code, 'status', status) from private.listing_ownership where listing_id = p_listing_id),
    'listings', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'status', l.status, 'store', s.name,
        'created_at', l.created_at) order by l.created_at desc)
      from private.listing_player_ids p join public.listings l on l.id = p.listing_id join public.stores s on s.id = l.store_id
      where p.player_id = pid), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('number', o.number, 'status', o.status, 'total', o.total,
        'store', s.name, 'created_at', o.created_at, 'disputed_at', o.disputed_at, 'dispute_reason', o.dispute_reason,
        'resolution_note', o.resolution_note) order by o.created_at desc)
      from public.orders o join private.listing_player_ids p on p.listing_id = o.listing_id join public.stores s on s.id = o.store_id
      where p.player_id = pid), '[]'::jsonb));
end $$;

revoke all on function public.my_listing_ownership(uuid), public.submit_ownership_proof(uuid, text),
  public.admin_ownership_queue(), public.admin_review_ownership(uuid, boolean, text),
  public.set_listing_player_id(uuid, text), public.admin_listing_history(uuid), public.listing_history(uuid) from public, anon;
grant execute on function public.my_listing_ownership(uuid), public.submit_ownership_proof(uuid, text),
  public.admin_ownership_queue(), public.admin_review_ownership(uuid, boolean, text),
  public.set_listing_player_id(uuid, text), public.admin_listing_history(uuid), public.listing_history(uuid) to authenticated;
grant execute on function public.listing_history(uuid) to anon;
revoke all on function private.my_account_listing(uuid) from public, anon, authenticated;

-- Account delivery checklist (must match src/data/escrow.ts).
create or replace function private.required_checklist(p_method public.delivery_method)
returns text[] language sql immutable set search_path to '' as $$
  select case p_method
    when 'account_handover' then array['specs_match', 'social_unbound', 'seller_email_removed', 'email_phone_changed', 'no_old_links', 'password_changed']
    when 'service_session' then array['service_done', 'account_secured']
    else array['received', 'matches_description']
  end;
$$;

-- Verified-ownership listings come right after paid promotions.
do $$
declare
  def text := pg_get_functiondef('public.search_listings(smallint, jsonb, text, integer, integer)'::regprocedure);
  v_old text := $q$and now() between p.starts_at and p.ends_at) desc,
    case when p_sort = 'price_asc'$q$;
  v_new text := $q$and now() between p.starts_at and p.ends_at) desc,
    l.ownership_verified desc,
    case when p_sort = 'price_asc'$q$;
begin
  if position(v_old in def) = 0 then raise exception 'search_listings changed; update this migration'; end if;
  execute replace(def, v_old, v_new);
end $$;
