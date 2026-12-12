-- Store assistants (owner, 12/12/2026): a store owner can let up to 3 other Inzal accounts work on the store.
-- An assistant can: read the store's orders and conversations, reply to buyers, accept / decline / deliver
-- orders, answer disputes, and add or edit products. An assistant can NOT: touch the owner's wallet or
-- withdrawals (earnings always go to the owner), edit the store itself, close it, link Telegram, buy ad
-- banners, submit the store's verification, or manage assistants.
-- Joining is by a short one-time code the owner shows the assistant (no searching for people by e-mail).
-- Rollback: restore the rewritten functions and policies from their previous definitions, drop the new
--   functions and tables public.store_members / private.store_invites.

create table if not exists public.store_members (
  store_id uuid not null references public.stores (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  added_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  primary key (store_id, user_id),
  unique (user_id)
);
alter table public.store_members enable row level security;
revoke all on public.store_members from anon, authenticated;
grant select on public.store_members to authenticated;

create table if not exists private.store_invites (
  store_id uuid primary key references public.stores (id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null,
  created_by uuid not null
);
alter table private.store_invites enable row level security;

-- Does this user act for this store: its owner, or one of its assistants (store active, user not banned).
create or replace function private.acts_for_store(p_store uuid, p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_uid is not null and exists (
    select 1 from public.stores s
    where s.id = p_store and s.status = 'active'
      and not coalesce((select is_banned from public.profiles where id = p_uid), true)
      and (s.owner_id = p_uid
           or exists (select 1 from public.store_members m where m.store_id = s.id and m.user_id = p_uid)));
$$;
revoke all on function private.acts_for_store(uuid, uuid) from public, anon;
grant execute on function private.acts_for_store(uuid, uuid) to authenticated;

-- The store I work on: my own, otherwise the one I assist. (my_store_id() stays owner-only.)
create or replace function private.my_work_store_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce((select id from public.stores where owner_id = (select auth.uid())),
                  (select store_id from public.store_members where user_id = (select auth.uid())));
$$;
revoke all on function private.my_work_store_id() from public, anon;
grant execute on function private.my_work_store_id() to authenticated;

drop policy if exists store_members_read on public.store_members;
create policy store_members_read on public.store_members for select to authenticated
  using (user_id = (select auth.uid()) or store_id = (select private.my_store_id()) or (select private.is_admin()));

-- Product management and order visibility: the owner or an assistant.
create or replace function private.is_active_store_owner(target_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.acts_for_store(target_store, (select auth.uid()));
$$;

create or replace function private.is_conversation_member(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.conversations c
    join public.stores s on s.id = c.store_id
    where c.id = target
      and ((select auth.uid()) in (c.buyer_id, s.owner_id)
           or exists (select 1 from public.store_members m where m.store_id = s.id and m.user_id = (select auth.uid())))
  );
$$;

create or replace function private.conversation_other(p_conversation_id uuid, p_uid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when c.buyer_id = p_uid then s.owner_id else c.buyer_id end
  from public.conversations c join public.stores s on s.id = c.store_id
  where c.id = p_conversation_id
    and (c.buyer_id = p_uid or s.owner_id = p_uid
         or exists (select 1 from public.store_members m where m.store_id = s.id and m.user_id = p_uid));
$$;

create or replace function public.get_my_profile()
returns table(id uuid, display_name text, avatar_url text, role public.app_role, phone_verified boolean, store_id uuid, store_status public.store_status, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.avatar_url, p.role, p.phone_verified_at is not null,
         s.id, s.status, p.created_at
  from public.profiles p
  left join public.stores s on s.id = coalesce(
    (select o.id from public.stores o where o.owner_id = p.id),
    (select m.store_id from public.store_members m where m.user_id = p.id))
  where p.id = (select auth.uid());
$$;

-- One-line rewrites of existing functions: the owner check becomes "owner or assistant".
do $m$
declare r record; def text; n int;
begin
  for r in select * from (values
    ('public.seller_accept_order', 'private.store_owner(o.store_id) <> uid', 'not private.acts_for_store(o.store_id, uid)'),
    ('public.seller_decline_order', 'private.store_owner(o.store_id) <> uid', 'not private.acts_for_store(o.store_id, uid)'),
    ('public.seller_mark_delivered', 'private.store_owner(o.store_id) <> uid', 'not private.acts_for_store(o.store_id, uid)'),
    ('public.seller_respond_dispute', 'private.store_owner(o.store_id) <> uid', 'not private.acts_for_store(o.store_id, uid)'),
    ('private.orders_seller_app_guard', '(select auth.uid()) = private.store_owner(new.store_id)', 'private.acts_for_store(new.store_id, (select auth.uid()))'),
    ('public.conversation_peer_read', 'elsif uid = owner then', 'elsif uid = owner or private.acts_for_store(c.store_id, uid) then'),
    ('public.order_counterparty', 'elsif uid = seller then', 'elsif uid = seller or private.acts_for_store(o.store_id, uid) then'),
    ('public.my_unread_counts', 's.owner_id = (select auth.uid())', 'private.acts_for_store(s.id, (select auth.uid()))'),
    ('private.after_message_insert', 'select s.owner_id from public.stores s where s.id = conv.store_id',
       'select s.owner_id from public.stores s where s.id = conv.store_id union select sm.user_id from public.store_members sm where sm.store_id = conv.store_id')
  ) v(fn, a, b) loop
    select pg_get_functiondef(p.oid) into def from pg_proc p where p.oid = r.fn::regproc;
    if position(r.b in def) > 0 then continue; end if;  -- already rewritten
    n := (length(def) - length(replace(def, r.a, ''))) / length(r.a);
    if n <> 1 then raise exception 'rewrite of % expected 1 place, found %', r.fn, n; end if;
    execute replace(def, r.a, r.b);
  end loop;
end $m$;

alter policy conversations_read on public.conversations
  using ((buyer_id = (select auth.uid())) or (store_id = (select private.my_work_store_id())) or (select private.is_admin()));
alter policy deals_read on public.deals
  using ((buyer_id = (select auth.uid())) or (store_id = (select private.my_work_store_id())) or (select private.is_admin()));
alter policy offers_read on public.request_offers
  using ((store_id = (select private.my_work_store_id()))
         or exists (select 1 from public.buyer_requests r where r.id = request_offers.request_id and r.buyer_id = (select auth.uid()))
         or (select private.is_admin()));
alter policy requests_read on public.buyer_requests
  using ((buyer_id = (select auth.uid()))
         or (status = 'open'::public.request_status and expires_at > now() and private.is_active_store_owner((select private.my_work_store_id())))
         or (select private.is_admin()));
alter policy "listing media upload" on storage.objects
  with check ((bucket_id = 'listing-media') and ((storage.foldername(name))[1] = ((select auth.uid()))::text)
              and (((private.my_work_store_id() is not null) and private.is_active_store_owner(private.my_work_store_id())) or (select private.is_admin())));

-- Owner: a one-time code, valid 30 minutes, to hand to the assistant.
create or replace function public.store_member_invite() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); st public.stores; c text;
begin
  perform private.rate_limit('store_invite', 10, '1 hour');
  select * into st from public.stores where owner_id = uid;
  if st.id is null or st.status <> 'active' then
    raise exception 'no active store' using errcode = 'insufficient_privilege', hint = 'store_required';
  end if;
  if (select count(*) from public.store_members where store_id = st.id) >= 3 then
    raise exception 'too many assistants' using errcode = 'check_violation', hint = 'store_members_full';
  end if;
  c := upper(substr(translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=0O1Il', ''), 1, 8));
  insert into private.store_invites (store_id, code, expires_at, created_by)
  values (st.id, c, now() + interval '30 minutes', uid)
  on conflict (store_id) do update set code = excluded.code, expires_at = excluded.expires_at, created_by = excluded.created_by;
  return jsonb_build_object('code', c, 'expires_at', now() + interval '30 minutes');
end $$;

-- Assistant: join with the code.
create or replace function public.store_member_join(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); inv private.store_invites; st public.stores;
begin
  perform private.rate_limit('store_join', 5, '1 hour');
  select * into inv from private.store_invites where code = upper(trim(coalesce(p_code, ''))) for update;
  if inv.store_id is null or inv.expires_at < now() then
    raise exception 'bad code' using errcode = 'check_violation', hint = 'store_code_invalid';
  end if;
  select * into st from public.stores where id = inv.store_id;
  if st.status <> 'active' or st.owner_id = uid then
    raise exception 'bad code' using errcode = 'check_violation', hint = 'store_code_invalid';
  end if;
  if exists (select 1 from public.stores where owner_id = uid) or exists (select 1 from public.store_members where user_id = uid) then
    raise exception 'already in a store' using errcode = 'check_violation', hint = 'already_in_store';
  end if;
  if (select count(*) from public.store_members where store_id = st.id) >= 3 then
    raise exception 'too many assistants' using errcode = 'check_violation', hint = 'store_members_full';
  end if;
  insert into public.store_members (store_id, user_id, added_by) values (st.id, uid, inv.created_by);
  delete from private.store_invites where store_id = st.id;
  insert into public.notifications (user_id, kind, payload)
  values (st.owner_id, 'store_status', jsonb_build_object('status', 'member_joined',
          'name', (select display_name from public.profiles where id = uid)));
  perform private.audit('store.member_join', 'store', st.id::text, jsonb_build_object('user', uid));
  return st.name;
end $$;

create or replace function public.store_members_list() returns table(user_id uuid, display_name text, avatar_url text, joined_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.display_name, p.avatar_url, m.created_at
  from public.store_members m join public.profiles p on p.id = m.user_id
  where m.store_id = (select private.my_store_id())
  order by m.created_at;
$$;

-- The owner removes an assistant; an assistant removes himself (p_user null).
create or replace function public.store_member_remove(p_user uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); sid uuid; target uuid := coalesce(p_user, uid);
begin
  if target = uid then
    delete from public.store_members where user_id = uid returning store_id into sid;
  else
    select id into sid from public.stores where owner_id = uid;
    if sid is null then raise exception 'owner only' using errcode = 'insufficient_privilege', hint = 'store_required'; end if;
    delete from public.store_members where store_id = sid and user_id = target;
    if not found then raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found'; end if;
  end if;
  if sid is not null then
    perform private.audit('store.member_remove', 'store', sid::text, jsonb_build_object('user', target, 'by', uid));
  end if;
end $$;

create or replace function public.my_store_role() returns text
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.stores where owner_id = (select auth.uid())) then 'owner'
              when exists (select 1 from public.store_members where user_id = (select auth.uid())) then 'assistant'
              else null end;
$$;

revoke all on function public.store_member_invite(), public.store_member_join(text), public.store_members_list(), public.store_member_remove(uuid), public.my_store_role() from public, anon;
grant execute on function public.store_member_invite(), public.store_member_join(text), public.store_members_list(), public.store_member_remove(uuid), public.my_store_role() to authenticated;
