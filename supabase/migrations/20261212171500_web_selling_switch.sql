-- Selling from the web version (inzal.unimate.my) until the Android app is on Google Play.
-- Owner switch in the admin panel: setting web_selling_open (1 = Android/computer browsers may sell, 0 = phone app only).
-- A web visit from an iPhone or iPad is recorded as platform 'web_ios' and never counts (the website also
-- shows iPhone users a notice to use the App Store app).
-- Tested (rolled back): iphone_platform=web_ios iphone_trusted=f android_web_trusted=t switched_off=f bad_value=bad_setting
-- Rollback: set web_selling_open to 0 (or restore the old has_trusted_device without the web line).

-- Selling from the web version (inzal.unimate.my) until the Android app is on Google Play.
-- Owner switch: setting web_selling_open (1 = open, 0 = phone app only, as before).
-- iPhones are never counted: a web visit from an iPhone/iPad is recorded as platform 'web_ios'.
alter table private.user_devices drop constraint if exists user_devices_platform_check;
alter table private.user_devices add constraint user_devices_platform_check
  check (platform = any (array['ios', 'android', 'web', 'web_ios']));

insert into private.app_settings (key, value) values ('web_selling_open', 1)
on conflict (key) do nothing;

create or replace function private.has_trusted_device(p_user uuid) returns boolean
language sql stable security definer set search_path to '' as $f$
  select exists (
    select 1 from private.user_devices
    where user_id = p_user
      and last_seen > now() - interval '30 days'
      and (apple_verified_at is not null or android_attested_at > now() - interval '30 days'
           or (platform = 'web' and private.setting('web_selling_open') = 1))
  );
$f$;

do $m$
declare def text;
begin
  -- device_gate: a web visit from an iPhone or iPad counts as 'web_ios', never as a trusted web device.
  select pg_get_functiondef('public.device_gate'::regproc) into def;
  if position('web_ios' in def) = 0 then
    if position($a$  if dev !~ '^[a-f0-9]{64}$' then$a$ in def) = 0 then raise exception 'device_gate pattern missing'; end if;
    def := replace(def, $a$  if dev !~ '^[a-f0-9]{64}$' then$a$,
      $a$  if plat = 'web' and coalesce(hdrs ->> 'user-agent', '') ~* '(iphone|ipad|ipod)' then
    plat := 'web_ios';
  end if;
  if dev !~ '^[a-f0-9]{64}$' then$a$);
    execute def;
  end if;
  -- admin_set_setting: web_selling_open takes 0 or 1.
  select pg_get_functiondef('public.admin_set_setting'::regproc) into def;
  if position('web_selling_open' in def) = 0 then
    if position($a$     or (p_key = 'cross_method_fee_percent'$a$ in def) = 0 then raise exception 'setting pattern missing'; end if;
    execute replace(def, $a$     or (p_key = 'cross_method_fee_percent'$a$,
      $a$     or (p_key = 'web_selling_open' and p_value not in (0, 1))
     or (p_key = 'cross_method_fee_percent'$a$);
  end if;
end $m$;
