-- The owner's rule: a person's own Player ID is visible to that person only (on the profile).
-- The other side of an order now sees the game name, level and old names, not the ID. Only the admin
-- still gets it. The ID a buyer types as the delivery target of a top-up stays on the order as before.
create or replace function public.order_counterparty(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  uid uuid := (select auth.uid());
  o public.orders;
  seller uuid;
  other uuid;
  staff boolean := false;
begin
  select * into o from public.orders where id = p_order;
  if not found then return null; end if;
  select owner_id into seller from public.stores where id = o.store_id;
  if uid = o.buyer_id then other := seller;
  elsif uid = seller then other := o.buyer_id;
  elsif private.is_admin() then other := seller; staff := true;
  else return null; end if;
  return (
    select jsonb_build_object(
      'role', case when other = seller then 'seller' else 'buyer' end,
      'player_id', case when staff then p.player_id end, 'game_name', p.game_name, 'level', p.level,
      'verified', private.kyc_approved(other),
      'names', coalesce((select jsonb_agg(jsonb_build_object('name', h.game_name, 'until', h.used_until) order by h.used_until desc)
                         from private.player_name_history h where h.user_id = other), '[]'::jsonb),
      'on_hold', private.on_hold(other))
    from private.player_identity p where p.user_id = other);
end;
$$;
-- Rollback: return 'player_id', p.player_id for everyone again.
