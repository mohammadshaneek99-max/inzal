-- Round E2: admin screens for agents, suspicious orders and full store applications, plus the
-- seller stats card. Read-only helpers except admin_set_agent_active, all admin ones behind
-- private.require_admin() (aal2) and audited where they change something.
-- Rollback: drop function public.admin_list_agents(), public.admin_set_agent_active(uuid, boolean),
--   public.admin_suspicious_orders(integer), public.admin_pending_applications(), public.my_seller_stats();

-- Every top-up agent, active or not, with the account's email so the admin knows who it is.
create or replace function public.admin_list_agents()
returns table (id uuid, user_id uuid, email text, display_name text, country text, methods text[],
               fee_percent numeric, payment_instructions text, is_active boolean, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select a.id, a.user_id, u.email::text, a.display_name, a.country, a.methods, a.fee_percent,
         a.payment_instructions, a.is_active, a.created_at
  from public.topup_agents a
  left join auth.users u on u.id = a.user_id
  order by a.is_active desc, a.created_at desc;
end;
$$;

create or replace function public.admin_set_agent_active(p_agent_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid := private.require_admin();
begin
  update public.topup_agents set is_active = p_active where id = p_agent_id;
  if not found then
    raise exception 'agent not found' using errcode = 'check_violation', hint = 'agent_unavailable';
  end if;
  perform private.audit(case when p_active then 'agent.activate' else 'agent.deactivate' end,
                        'topup_agent', p_agent_id::text, jsonb_build_object('by', admin_id));
end;
$$;

-- Orders worth a second look, newest first, each with the reasons it was flagged:
--   high_value   total of 300 USDT or more
--   new_buyer    buyer account was under 3 days old when ordering
--   new_store    store under 7 days old and the order is 100 USDT or more
--   repeat_pair  3 or more orders between the same buyer and store within 7 days
--   same_device  buyer and seller share a device or network (orders.suspicious)
create or replace function public.admin_suspicious_orders(p_days integer default 30)
returns table (id uuid, number text, total numeric, status text, created_at timestamptz,
               buyer_name text, buyer_email text, store_id uuid, store_name text, reasons text[])
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  with o as (
    select o.*, p.display_name as buyer_name, u.email::text as buyer_email, p.created_at as buyer_joined,
           s.name as store_name, s.created_at as store_created,
           (select count(*) from public.orders o2
             where o2.buyer_id = o.buyer_id and o2.store_id = o.store_id
               and o2.created_at between o.created_at - interval '7 days' and o.created_at + interval '7 days') as pair_count
    from public.orders o
    join public.profiles p on p.id = o.buyer_id
    left join auth.users u on u.id = o.buyer_id
    join public.stores s on s.id = o.store_id
    where o.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)))
  ), flagged as (
    select o.*, array_remove(array[
      case when o.total >= 300 then 'high_value' end,
      case when o.created_at - o.buyer_joined < interval '3 days' then 'new_buyer' end,
      case when o.created_at - o.store_created < interval '7 days' and o.total >= 100 then 'new_store' end,
      case when o.pair_count >= 3 then 'repeat_pair' end,
      case when o.suspicious then 'same_device' end
    ], null) as why
    from o
  )
  select f.id, f.number, f.total, f.status::text, f.created_at, f.buyer_name, f.buyer_email,
         f.store_id, f.store_name, f.why
  from flagged f
  where cardinality(f.why) > 0
  order by f.created_at desc
  limit 100;
end;
$$;

-- Pending store applications with everything the admin needs to decide.
create or replace function public.admin_pending_applications()
returns table (id uuid, store_name text, requested_slug text, contact_links jsonb, sales_proof_paths text[],
               categories text[], note text, country text, created_at timestamptz,
               applicant_id uuid, applicant_name text, applicant_email text, applicant_joined timestamptz,
               previous_rejections bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select a.id, a.store_name, a.requested_slug, a.contact_links, a.sales_proof_paths, a.categories::text[],
         a.note, a.country, a.created_at, a.applicant_id, p.display_name, u.email::text, p.created_at,
         (select count(*) from public.store_applications b
           where b.applicant_id = a.applicant_id and b.status = 'rejected')
  from public.store_applications a
  join public.profiles p on p.id = a.applicant_id
  left join auth.users u on u.id = a.applicant_id
  where a.status = 'pending'
  order by a.created_at;
end;
$$;

-- The seller's own numbers for the dashboard card, and the limits of the store's tier.
create or replace function public.my_seller_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  st public.stores;
  lim public.plan_limits;
  result jsonb;
begin
  select * into st from public.stores where owner_id = uid;
  if st.id is null then
    return null;
  end if;
  select * into lim from public.plan_limits where tier = st.tier;
  select jsonb_build_object(
    'sales_30d', count(*) filter (where o.status in ('completed', 'refunded') and o.completed_at > now() - interval '30 days'),
    'revenue_30d', coalesce(sum(o.total - o.refunded_amount) filter (
                     where o.status in ('completed', 'refunded') and o.completed_at > now() - interval '30 days'), 0),
    'sales_total', count(*) filter (where o.status in ('completed', 'refunded')),
    'finished_total', count(*) filter (where o.status in ('completed', 'refunded', 'cancelled')),
    'completed_total', count(*) filter (where o.status = 'completed'),
    'disputed_total', count(*) filter (where o.disputed_at is not null),
    'accept_minutes', round(avg(extract(epoch from (o.accepted_at - o.created_at)) / 60)
                        filter (where o.accepted_at is not null and o.created_at > now() - interval '30 days'))
  ) into result
  from public.orders o
  where o.store_id = st.id;

  return result || jsonb_build_object(
    'tier', st.tier,
    'chat_response_minutes', st.avg_response_minutes,
    'active_listings', (select count(*) from public.listings l where l.store_id = st.id and l.status = 'active'),
    'max_active_listings', lim.max_active_listings,
    'max_listing_price', lim.max_listing_price_usdt
  );
end;
$$;

revoke all on function public.admin_list_agents() from public, anon;
revoke all on function public.admin_set_agent_active(uuid, boolean) from public, anon;
revoke all on function public.admin_suspicious_orders(integer) from public, anon;
revoke all on function public.admin_pending_applications() from public, anon;
revoke all on function public.my_seller_stats() from public, anon;
grant execute on function public.admin_list_agents() to authenticated;
grant execute on function public.admin_set_agent_active(uuid, boolean) to authenticated;
grant execute on function public.admin_suspicious_orders(integer) to authenticated;
grant execute on function public.admin_pending_applications() to authenticated;
grant execute on function public.my_seller_stats() to authenticated;
