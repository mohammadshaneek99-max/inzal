-- Settings the admin changes from the panel that shape what people see: the home screen's blocks
-- and order ('home_layout') and the app's colours ('theme'). Read by everyone, written only
-- through admin_set_site_config, which checks every value.
-- Rollback: drop function public.admin_set_site_config and drop table public.site_config.

create table if not exists public.site_config (
  key text primary key check (key in ('home_layout', 'theme')),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.site_config enable row level security;
do $c$ begin
  if not exists (select 1 from pg_policy where polname = 'site_config_read') then
    create policy site_config_read on public.site_config for select using (true);
  end if;
end $c$;
grant select on public.site_config to anon, authenticated;

create or replace function public.admin_set_site_config(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); e jsonb; ids text[] := '{}'; k text; old jsonb;
begin
  if p_key = 'home_layout' then
    if jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 12 then
      raise exception 'bad layout' using errcode = 'check_violation', hint = 'invalid_input';
    end if;
    for e in select * from jsonb_array_elements(p_value) loop
      if jsonb_typeof(e) <> 'object'
         or not (e ->> 'id' = any (array['balance', 'banners', 'sections', 'stores', 'offers', 'how']))
         or e ->> 'id' = any (ids)
         or jsonb_typeof(e -> 'on') is distinct from 'boolean'
         or (e ? 'count' and (jsonb_typeof(e -> 'count') <> 'number' or (e ->> 'count')::numeric not between 1 and 10))
         or (e ? 'columns' and (e ->> 'columns') not in ('3', '4')) then
        raise exception 'bad layout' using errcode = 'check_violation', hint = 'invalid_input';
      end if;
      ids := ids || (e ->> 'id');
    end loop;
  elsif p_key = 'theme' then
    if jsonb_typeof(p_value) <> 'object' then
      raise exception 'bad theme' using errcode = 'check_violation', hint = 'invalid_input';
    end if;
    for k in select jsonb_object_keys(p_value) loop
      if not (k = any (array['primary', 'gold', 'bg', 'surface', 'text', 'success', 'danger']))
         or coalesce(p_value ->> k, '') !~ '^#[0-9A-Fa-f]{6}$' then
        raise exception 'bad theme' using errcode = 'check_violation', hint = 'invalid_input';
      end if;
    end loop;
  else
    raise exception 'bad key' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  select value into old from public.site_config where key = p_key;
  insert into public.site_config (key, value, updated_at, updated_by) values (p_key, p_value, now(), admin_id)
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = admin_id;
  perform private.audit('site_config.set', 'site_config', p_key, jsonb_build_object('before', old, 'after', p_value));
end $f$;
revoke all on function public.admin_set_site_config(text, jsonb) from public, anon;
grant execute on function public.admin_set_site_config(text, jsonb) to authenticated;
