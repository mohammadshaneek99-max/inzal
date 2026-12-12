-- More of a person on the admin's profile page: money history (wallet moves, top-ups,
-- withdrawals, payout destination), the store's team, products, reviews and badge, who invited
-- them and whom they invited, support tickets and reviews they wrote. Viewing is logged.
-- Rollback: drop function public.admin_user_extra(uuid).

create or replace function public.admin_user_extra(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $f$
declare st uuid; out jsonb;
begin
  perform private.require_staff('support', 'money', 'verify', 'disputes');
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found';
  end if;
  select coalesce((select id from public.stores where owner_id = p_user),
                  (select store_id from public.store_members where user_id = p_user)) into st;
  out := jsonb_build_object(
    'ledger', coalesce((select jsonb_agg(x order by x ->> 'at' desc) from (
      select jsonb_build_object('kind', l.kind, 'bucket', l.bucket, 'amount', l.amount, 'at', l.created_at) x
      from public.wallet_ledger l where l.user_id = p_user order by l.created_at desc, l.id desc limit 20) q), '[]'::jsonb),
    'topups', coalesce((select jsonb_agg(x order by x ->> 'at' desc) from (
      select jsonb_build_object('ref', t.reference, 'method', t.method, 'amount', t.amount, 'local', t.local_amount, 'status', t.status,
        'reason', t.reject_reason, 'at', t.created_at) x
      from public.topups t where t.user_id = p_user order by t.created_at desc limit 10) q), '[]'::jsonb),
    'withdrawals', coalesce((select jsonb_agg(x order by x ->> 'at' desc) from (
      select jsonb_build_object('ref', w.reference, 'method', w.provider, 'amount', w.amount, 'fee', w.fee, 'status', w.status,
        'to', w.destination, 'reason', w.reject_reason, 'at', w.created_at) x
      from public.withdrawals w where w.user_id = p_user order by w.created_at desc limit 10) q), '[]'::jsonb),
    'payout', (select jsonb_build_object('method', d.provider, 'to', d.destination, 'since', d.set_at)
               from public.payout_destinations d where d.user_id = p_user),
    'referral', jsonb_build_object(
      'code', (select referral_code from public.profiles where id = p_user),
      'invited_by', (select jsonb_build_object('id', r.id, 'name', r.display_name) from public.profiles p
                     join public.profiles r on r.id = p.referred_by where p.id = p_user),
      'invited', (select count(*) from public.profiles where referred_by = p_user)),
    'tickets', coalesce((select jsonb_agg(x order by x ->> 'at' desc) from (
      select jsonb_build_object('id', t.id, 'number', t.number, 'subject', t.subject, 'status', t.status, 'at', t.created_at) x
      from public.support_tickets t where t.user_id = p_user order by t.created_at desc limit 5) q), '[]'::jsonb),
    'reviews_written', (select count(*) from public.reviews where buyer_id = p_user),
    'store', case when st is null then null else (select jsonb_build_object(
      'id', s.id, 'name', s.name, 'owner', s.owner_id = p_user, 'badge', s.admin_badge, 'bio', s.bio,
      'created', s.created_at, 'reviews', s.reviews_count, 'disputed', s.orders_disputed, 'completed', s.orders_completed,
      'listings', jsonb_build_object(
        'active', (select count(*) from public.listings where store_id = s.id and status = 'active'),
        'paused', (select count(*) from public.listings where store_id = s.id and status = 'paused'),
        'sold', (select count(*) from public.listings where store_id = s.id and status = 'sold')),
      'open_orders', (select count(*) from public.orders where store_id = s.id and status in ('paid', 'accepted', 'delivered', 'disputed')),
      'team', coalesce((select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', p.display_name, 'since', m.created_at))
                        from public.store_members m join public.profiles p on p.id = m.user_id where m.store_id = s.id), '[]'::jsonb))
      from public.stores s where s.id = st) end
  );
  return out;
end $f$;
revoke all on function public.admin_user_extra(uuid) from public, anon;
grant execute on function public.admin_user_extra(uuid) to authenticated;
