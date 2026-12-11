-- Phase E: category settings and audit log for admins. Applied live as phaseE_admin_tools,
-- phaseE_audit_triggers and phaseE_audit_triggers_fix.

create or replace function public.admin_categories()
returns table (slug text, name_ar text, commission_rate numeric, accept_minutes int, deliver_minutes int,
  auto_confirm_minutes int, default_warranty_days int, is_active boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query select c.slug::text, c.name_ar::text, c.commission_rate, c.accept_minutes::int, c.deliver_minutes::int,
    c.auto_confirm_minutes::int, c.default_warranty_days::int, c.is_active
  from public.categories c where c.is_active order by c.sort_order;
end;
$$;

create or replace function public.admin_set_category(p_slug text, p_commission numeric, p_accept_minutes int,
  p_deliver_minutes int, p_auto_confirm_minutes int, p_warranty_days int)
returns void language plpgsql security definer set search_path = '' as $$
declare old jsonb;
begin
  perform private.require_admin();
  if p_commission is null or p_commission < 0 or p_commission > 0.3
     or p_accept_minutes is null or p_accept_minutes not between 5 and 1440
     or p_deliver_minutes is null or p_deliver_minutes not between 10 and 10080
     or p_auto_confirm_minutes is null or p_auto_confirm_minutes not between 30 and 20160
     or p_warranty_days is null or p_warranty_days not between 0 and 90 then
    raise exception 'bad category settings' using errcode = 'check_violation', hint = 'bad_category_settings';
  end if;
  select to_jsonb(c) - 'subcategory_keys' into old from public.categories c where c.slug = p_slug;
  if old is null then raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found'; end if;
  update public.categories set commission_rate = p_commission, accept_minutes = p_accept_minutes,
    deliver_minutes = p_deliver_minutes, auto_confirm_minutes = p_auto_confirm_minutes, default_warranty_days = p_warranty_days
  where slug = p_slug;
  perform private.audit('category.settings', 'category', p_slug, jsonb_build_object(
    'before', jsonb_build_object('commission', old->'commission_rate', 'accept', old->'accept_minutes', 'deliver', old->'deliver_minutes',
      'auto_confirm', old->'auto_confirm_minutes', 'warranty', old->'default_warranty_days'),
    'after', jsonb_build_object('commission', p_commission, 'accept', p_accept_minutes, 'deliver', p_deliver_minutes,
      'auto_confirm', p_auto_confirm_minutes, 'warranty', p_warranty_days)));
end;
$$;

create or replace function public.admin_audit_log(p_limit int default 50, p_offset int default 0)
returns table (id bigint, actor text, action text, entity text, entity_id text, details jsonb, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query select a.id, coalesce(p.display_name, left(a.actor_id::text, 8))::text, a.action, a.entity, a.entity_id, a.details, a.created_at
  from private.audit_log a left join public.profiles p on p.id = a.actor_id
  order by a.created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke all on function public.admin_categories() from public, anon;
revoke all on function public.admin_set_category(text, numeric, int, int, int, int) from public, anon;
revoke all on function public.admin_audit_log(int, int) from public, anon;
grant execute on function public.admin_categories() to authenticated;
grant execute on function public.admin_set_category(text, numeric, int, int, int, int) to authenticated;
grant execute on function public.admin_audit_log(int, int) to authenticated;

-- Admin decisions that did not write to the audit log are recorded from the row change,
-- only when an admin made them.
create or replace function private.audit_admin_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  is_admin boolean;
  row_id text := coalesce(to_jsonb(new) ->> 'id', to_jsonb(new) ->> 'listing_id');
begin
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') into is_admin;
  if not coalesce(is_admin, false) then return new; end if;
  if tg_table_name = 'profiles' then
    if (to_jsonb(new) ->> 'is_banned') is distinct from (to_jsonb(old) ->> 'is_banned') then
      perform private.audit(case when (to_jsonb(new) ->> 'is_banned')::boolean then 'user.banned' else 'user.unbanned' end, 'user', row_id, null);
    end if;
  elsif (to_jsonb(new) ->> 'status') is distinct from (to_jsonb(old) ->> 'status') then
    perform private.audit(tg_table_name || '.' || (to_jsonb(new) ->> 'status'), tg_table_name, row_id, null);
  end if;
  return new;
end;
$$;

create trigger profiles_audit_ban after update of is_banned on public.profiles
  for each row execute function private.audit_admin_change();
create trigger topups_audit_status after update of status on public.topups
  for each row execute function private.audit_admin_change();
create trigger store_applications_audit_status after update of status on public.store_applications
  for each row execute function private.audit_admin_change();
create trigger listing_ownership_audit_status after update of status on private.listing_ownership
  for each row execute function private.audit_admin_change();
