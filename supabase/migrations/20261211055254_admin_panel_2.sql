-- Admin panel additions: numbers at a glance, user search, and banning/unbanning a user.
-- Role changes are deliberately not exposed here: making someone an admin stays a manual
-- step in the SQL editor.

create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare r jsonb;
begin
  perform private.require_admin();
  with periods(label, since) as (values ('day', now() - interval '1 day'), ('week', now() - interval '7 days'), ('month', now() - interval '30 days'))
  select jsonb_build_object(
    'periods', (select jsonb_object_agg(p.label, jsonb_build_object(
        'orders', (select count(*) from public.orders o where o.created_at >= p.since),
        'completed', (select count(*) from public.orders o where o.completed_at >= p.since and o.status = 'completed'),
        'gmv', (select coalesce(sum(o.total), 0) from public.orders o where o.completed_at >= p.since and o.status = 'completed'),
        'commission', (select coalesce(sum(o.commission), 0) from public.orders o where o.completed_at >= p.since and o.status = 'completed'),
        'disputes', (select count(*) from public.orders o where o.disputed_at >= p.since),
        'signups', (select count(*) from public.profiles x where x.created_at >= p.since),
        'topups', (select coalesce(sum(t.amount), 0) from public.topups t where t.status = 'confirmed' and t.reviewed_at >= p.since)))
      from periods p),
    'now', jsonb_build_object(
      'users', (select count(*) from public.profiles),
      'stores', (select count(*) from public.stores where status = 'active'),
      'listings', (select count(*) from public.listings where status = 'active'),
      'open_orders', (select count(*) from public.orders where status in ('paid', 'accepted', 'delivered')),
      'open_disputes', (select count(*) from public.orders where status = 'disputed'),
      'pending_topups', (select count(*) from public.topups where status = 'pending'),
      'pending_withdrawals', (select count(*) from public.withdrawals where status = 'pending'),
      'open_tickets', (select count(*) from public.support_tickets where status = 'open'),
      'open_reports', (select count(*) from public.reports where status in ('open', 'under_review')),
      'escrow_held', (select coalesce(sum(escrow), 0) from public.wallets),
      'user_balances', (select coalesce(sum(available), 0) from public.wallets)),
    'top_categories', coalesce((select jsonb_agg(x order by x.gmv desc) from (
        select c.name_ar as name, count(*) as orders, coalesce(sum(o.total), 0) as gmv
        from public.orders o join public.categories c on c.id = o.category_id
        where o.status = 'completed' and o.completed_at >= now() - interval '30 days'
        group by c.name_ar order by 3 desc limit 5) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;

create or replace function public.admin_search_users(p_query text default '')
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare q text := '%' || replace(replace(trim(coalesce(p_query, '')), '%', ''), '_', '') || '%';
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(u order by u.created_at desc) from (
    select p.id, a.email, p.display_name, p.role, coalesce(p.is_banned, false) as is_banned, p.created_at,
      a.last_sign_in_at, coalesce(w.available, 0) as available, coalesce(w.escrow, 0) as escrow,
      s.name as store_name, s.id as store_id
    from public.profiles p
    join auth.users a on a.id = p.id
    left join public.wallets w on w.user_id = p.id
    left join public.stores s on s.owner_id = p.id
    where a.email ilike q or p.display_name ilike q or p.id::text = trim(coalesce(p_query, ''))
    order by p.created_at desc limit 30) u), '[]'::jsonb);
end $$;

create or replace function public.admin_set_user_banned(p_user uuid, p_banned boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare admin_id uuid := private.require_admin();
begin
  if p_user = admin_id or exists (select 1 from public.profiles where id = p_user and role = 'admin') then
    raise exception 'cannot ban an admin' using errcode = 'check_violation', hint = 'invalid_decision';
  end if;
  update public.profiles set is_banned = p_banned where id = p_user;
  if not found then raise exception 'user not found' using errcode = 'check_violation', hint = 'invalid_input'; end if;
  perform private.audit(case when p_banned then 'user.ban' else 'user.unban' end, 'profile', p_user::text, jsonb_build_object('by', admin_id));
end $$;

revoke all on function public.admin_stats(), public.admin_search_users(text), public.admin_set_user_banned(uuid, boolean) from public, anon;
grant execute on function public.admin_stats(), public.admin_search_users(text), public.admin_set_user_banned(uuid, boolean) to authenticated;
