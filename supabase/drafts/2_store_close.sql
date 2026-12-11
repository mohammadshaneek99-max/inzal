-- NOT APPLIED YET (waiting for the owner's approval). Apply after 1_store_status_closed.sql.
-- Closing a store: the owner asks, the admin decides; the admin can also close or reopen any store.
-- Closing hides the store and pauses its listings. Orders, ledger and wallet balance are untouched.

create table private.store_close_requests (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  requested_by uuid not null references auth.users (id),
  reason text not null check (char_length(reason) between 10 and 500),
  status public.application_status not null default 'pending',
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);
create unique index store_close_one_pending_idx on private.store_close_requests (store_id) where status = 'pending';
alter table private.store_close_requests enable row level security;

-- Closed stores are hidden from everyone but the owner and the admin, like suspended ones.
drop policy stores_read on public.stores;
create policy stores_read on public.stores for select using (
  status not in ('suspended', 'closed') or owner_id = (select auth.uid()) or (select private.is_admin())
);

create or replace function private.store_open_orders(p_store uuid) returns int
language sql stable security definer set search_path to '' as $$
  select count(*)::int from public.orders where store_id = p_store and status in ('paid', 'accepted', 'delivered', 'disputed');
$$;

create or replace function private.close_store(p_store uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare st public.stores;
begin
  select * into st from public.stores where id = p_store for update;
  if st.id is null then raise exception 'store not found' using errcode = 'check_violation', hint = 'store_not_found'; end if;
  if st.status <> 'active' then raise exception 'store not active' using errcode = 'check_violation', hint = 'store_unavailable'; end if;
  if private.store_open_orders(p_store) > 0 then
    raise exception 'store has open orders' using errcode = 'check_violation', hint = 'store_has_open_orders';
  end if;
  update public.stores set status = 'closed' where id = p_store;
  update public.listings set status = 'paused' where store_id = p_store and status = 'active';
end;
$$;

create or replace function public.request_store_close(p_reason text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare uid uuid := private.require_user(); st public.stores; rid uuid; reason_ text := trim(coalesce(p_reason, ''));
begin
  select * into st from public.stores where owner_id = uid;
  if st.id is null then raise exception 'store not found' using errcode = 'check_violation', hint = 'store_not_found'; end if;
  if st.status <> 'active' then raise exception 'store not active' using errcode = 'check_violation', hint = 'store_unavailable'; end if;
  if char_length(reason_) < 10 then raise exception 'reason required' using errcode = 'check_violation', hint = 'reason_required'; end if;
  if private.store_open_orders(st.id) > 0 then
    raise exception 'store has open orders' using errcode = 'check_violation', hint = 'store_has_open_orders';
  end if;
  if exists (select 1 from private.store_close_requests where store_id = st.id and status = 'pending') then
    raise exception 'already pending' using errcode = 'check_violation', hint = 'close_pending';
  end if;
  perform private.rate_limit('store_close', 3, interval '1 day');
  insert into private.store_close_requests (store_id, requested_by, reason) values (st.id, uid, left(reason_, 500)) returning id into rid;
  return rid;
end;
$$;

create or replace function public.cancel_store_close() returns void
language plpgsql security definer set search_path to '' as $$
declare uid uuid := private.require_user();
begin
  update private.store_close_requests r set status = 'rejected', decided_at = now(), note = 'cancelled by owner'
  from public.stores s where s.id = r.store_id and s.owner_id = uid and r.status = 'pending';
  if not found then raise exception 'nothing pending' using errcode = 'check_violation', hint = 'not_pending'; end if;
end;
$$;

create or replace function public.my_store_close_request()
returns table (status public.application_status, reason text, note text, created_at timestamptz)
language sql stable security definer set search_path to '' as $$
  select r.status, r.reason, r.note, r.created_at
  from private.store_close_requests r join public.stores s on s.id = r.store_id
  where s.owner_id = (select auth.uid())
  order by r.created_at desc limit 1;
$$;

create or replace function public.admin_store_close_requests()
returns table (id uuid, store_id uuid, store_name text, store_slug text, reason text, created_at timestamptz, open_orders int)
language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.require_admin();
  return query
    select r.id, s.id, s.name, s.slug, r.reason, r.created_at, private.store_open_orders(s.id)
    from private.store_close_requests r join public.stores s on s.id = r.store_id
    where r.status = 'pending' order by r.created_at;
end;
$$;

create or replace function public.admin_decide_store_close(p_request uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare admin_id uuid := private.require_admin(); r private.store_close_requests;
begin
  select * into r from private.store_close_requests where id = p_request for update;
  if r.id is null or r.status <> 'pending' then
    raise exception 'not pending' using errcode = 'check_violation', hint = 'not_pending';
  end if;
  if p_approve then perform private.close_store(r.store_id); end if;
  update private.store_close_requests
  set status = case when p_approve then 'approved'::public.application_status else 'rejected' end,
      decided_by = admin_id, decided_at = now(), note = nullif(trim(p_note), '')
  where id = r.id;
  insert into public.notifications (user_id, kind, payload)
  values (r.requested_by, 'store_status', jsonb_build_object(case when p_approve then 'closed' else 'close_rejected' end, true,
                                                             'reason', nullif(trim(p_note), '')));
  perform private.audit(case when p_approve then 'store.close_approve' else 'store.close_reject' end, 'store', r.store_id::text,
                        jsonb_build_object('request', r.id, 'note', p_note));
end;
$$;

create or replace function public.admin_close_store(p_store uuid, p_reason text) returns void
language plpgsql security definer set search_path to '' as $$
declare admin_id uuid := private.require_admin(); owner_ uuid; reason_ text := trim(coalesce(p_reason, ''));
begin
  if char_length(reason_) < 5 then raise exception 'reason required' using errcode = 'check_violation', hint = 'reason_required'; end if;
  perform private.close_store(p_store);
  select owner_id into owner_ from public.stores where id = p_store;
  update private.store_close_requests set status = 'approved', decided_by = admin_id, decided_at = now(), note = reason_
  where store_id = p_store and status = 'pending';
  insert into public.notifications (user_id, kind, payload)
  values (owner_, 'store_status', jsonb_build_object('closed', true, 'reason', reason_));
  perform private.audit('store.close', 'store', p_store::text, jsonb_build_object('reason', reason_));
end;
$$;

create or replace function public.admin_reopen_store(p_store uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare owner_ uuid;
begin
  perform private.require_admin();
  update public.stores set status = 'active' where id = p_store and status = 'closed' returning owner_id into owner_;
  if owner_ is null then raise exception 'store not closed' using errcode = 'check_violation', hint = 'store_not_closed'; end if;
  insert into public.notifications (user_id, kind, payload) values (owner_, 'store_status', jsonb_build_object('reopened', true));
  perform private.audit('store.reopen', 'store', p_store::text, '{}'::jsonb);
end;
$$;

revoke execute on function public.request_store_close(text), public.cancel_store_close(), public.my_store_close_request(),
  public.admin_store_close_requests(), public.admin_decide_store_close(uuid, boolean, text),
  public.admin_close_store(uuid, text), public.admin_reopen_store(uuid) from public, anon;
grant execute on function public.request_store_close(text), public.cancel_store_close(), public.my_store_close_request(),
  public.admin_store_close_requests(), public.admin_decide_store_close(uuid, boolean, text),
  public.admin_close_store(uuid, text), public.admin_reopen_store(uuid) to authenticated;
revoke execute on function private.store_open_orders(uuid), private.close_store(uuid) from public, anon, authenticated;

-- Rollback: drop the seven public functions and the two private ones, drop private.store_close_requests,
-- restore stores_read as (status <> 'suspended' or owner or admin), and set any 'closed' store back to 'active'.
