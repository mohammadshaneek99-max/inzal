-- Phase 9a: everything the admin needs about one user, in one call. Every open is audited.
create or replace function public.admin_user_profile(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare out jsonb;
begin
  perform private.require_admin();
  select jsonb_build_object(
    'id', p.id, 'name', p.display_name, 'username', p.username, 'email', u.email, 'role', p.role, 'banned', p.is_banned,
    'joined', p.created_at, 'last_sign_in', u.last_sign_in_at, 'avatar', p.avatar_url,
    'phone', (select c.phone from private.user_contacts c where c.user_id = p.id),
    'wallet', (select jsonb_build_object('available', w.available, 'escrow', w.escrow, 'pending', w.pending, 'withdrawing', w.withdrawing)
               from public.wallets w where w.user_id = p.id),
    'player', (select jsonb_build_object('player_id', i.player_id, 'game_name', i.game_name, 'level', i.level, 'since', i.created_at,
                 'screenshot', i.screenshot_path,
                 'names', coalesce((select jsonb_agg(jsonb_build_object('name', h.game_name, 'until', h.used_until) order by h.used_until desc)
                                    from private.player_name_history h where h.user_id = p.id), '[]'::jsonb))
               from private.player_identity i where i.user_id = p.id),
    'verification', (select jsonb_build_object('status', v.status, 'legal_name', v.legal_name, 'doc_type', v.doc_type,
                       'doc_path', v.id_document_path, 'video_path', v.video_path, 'submitted_at', v.submitted_at, 'reject_reason', v.reject_reason)
                     from private.user_verifications v where v.user_id = p.id),
    'store', (select jsonb_build_object('id', s.id, 'name', s.name, 'status', s.status, 'tier', s.tier, 'deals', s.completed_deals,
                'rating', s.rating_weighted, 'country', s.country)
              from public.stores s where s.owner_id = p.id),
    'sessions', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
                  select jsonb_build_object('ip', host(se.ip), 'agent', se.user_agent, 'at', coalesce(se.refreshed_at, se.updated_at, se.created_at), 'since', se.created_at) x
                  from auth.sessions se where se.user_id = p.id order by coalesce(se.refreshed_at, se.updated_at, se.created_at) desc limit 10) q), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('platform', d.platform, 'first', d.first_seen, 'last', d.last_seen,
                  'trusted', d.apple_verified_at is not null or d.android_attested_at is not null) order by d.last_seen desc)
                from private.user_devices d where d.user_id = p.id), '[]'::jsonb),
    'counts', jsonb_build_object(
      'bought', (select count(*) from public.orders o where o.buyer_id = p.id),
      'sold', (select count(*) from public.orders o join public.stores s on s.id = o.store_id where s.owner_id = p.id),
      'disputes', (select count(*) from public.orders o left join public.stores s on s.id = o.store_id
                   where (o.buyer_id = p.id or s.owner_id = p.id) and o.disputed_at is not null),
      'reports_against', (select count(*) from public.orders o left join public.stores s on s.id = o.store_id
                          where o.fraud_reported_at is not null and o.fraud_reported_by <> p.id and (o.buyer_id = p.id or s.owner_id = p.id))),
    'on_hold', private.on_hold(p.id),
    'flags', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'detail', f.detail, 'at', f.created_at) order by f.created_at desc)
              from private.player_flags f where f.user_id = p.id and f.resolved_at is null), '[]'::jsonb)
  ) into out
  from public.profiles p join auth.users u on u.id = p.id
  where p.id = p_user;
  if out is null then raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found'; end if;
  perform private.audit('user.view', 'user', p_user::text, '{}'::jsonb);
  return out;
end;
$$;

create or replace function public.admin_user_conversations(p_user uuid)
returns table (id uuid, other_name text, order_number text, last_message_at timestamptz, as_buyer boolean)
language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.require_admin();
  return query
  select c.id,
         case when c.buyer_id = p_user then s.name else coalesce(bp.display_name, 'مشتري') end,
         (select o.number from public.orders o where o.conversation_id = c.id order by o.created_at desc limit 1),
         c.last_message_at, c.buyer_id = p_user
  from public.conversations c
  join public.stores s on s.id = c.store_id
  left join public.profiles bp on bp.id = c.buyer_id
  where c.buyer_id = p_user or s.owner_id = p_user
  order by c.last_message_at desc nulls last
  limit 100;
end;
$$;

create or replace function public.admin_user_orders(p_user uuid)
returns table (number text, title text, total numeric, status text, side text, created_at timestamptz, fraud boolean)
language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.require_admin();
  return query
  select o.number, coalesce(o.listing_snapshot ->> 'title', 'طلب'), o.total, o.status::text,
         case when o.buyer_id = p_user then 'buy' else 'sell' end, o.created_at, o.fraud_reported_at is not null
  from public.orders o join public.stores s on s.id = o.store_id
  where o.buyer_id = p_user or s.owner_id = p_user
  order by o.created_at desc limit 50;
end;
$$;

-- An admin opening someone's conversation is logged (the app calls this when the viewer isn't a member).
create or replace function public.admin_log_chat_view(p_conversation uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.require_admin();
  perform private.audit('chat.view', 'conversation', p_conversation::text, '{}'::jsonb);
end;
$$;

create or replace function public.admin_resolve_flag(p_flag bigint)
returns void language plpgsql security definer set search_path to '' as $$
declare uid uuid;
begin
  perform private.require_admin();
  update private.player_flags set resolved_at = now() where id = p_flag and resolved_at is null returning user_id into uid;
  if uid is null then raise exception 'none' using errcode = 'no_data_found', hint = 'not_found'; end if;
  perform private.audit('flag.resolve', 'user', uid::text, jsonb_build_object('flag', p_flag));
end;
$$;

revoke execute on function public.admin_user_profile(uuid), public.admin_user_conversations(uuid), public.admin_user_orders(uuid),
  public.admin_log_chat_view(uuid), public.admin_resolve_flag(bigint) from public, anon;
grant execute on function public.admin_user_profile(uuid), public.admin_user_conversations(uuid), public.admin_user_orders(uuid),
  public.admin_log_chat_view(uuid), public.admin_resolve_flag(bigint) to authenticated;

-- Rollback: drop the five functions.
