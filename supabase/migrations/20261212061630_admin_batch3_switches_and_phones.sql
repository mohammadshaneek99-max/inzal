-- Admin batch 3 (12/12): emergency switches and stronger phone-number hiding.
-- 1) Three switches the admin can flip from the phone: purchases, top-ups, withdrawals. They are
--    enforced by triggers on the tables themselves, so every path obeys them (a switched-off
--    thing cannot be reached from another screen or by calling the server directly).
--    A fourth switch, «away», only shows a notice to users.
-- 2) Phone numbers of any country are hidden however they are spaced (9 digits or more).
-- Rollback: drop the three a_switch_guard triggers, private.switch_guard, admin_set_switch,
-- platform_status, private.paused, private.platform_switches; restore the two redact functions
-- from 20261212061039 and 20261212043409.

create or replace function private.redact_contact_info(input text, out redacted text, out changed boolean)
returns record language plpgsql immutable set search_path to '' as $$
declare normalized text;
begin
  if input is null then redacted := null; changed := false; return; end if;
  normalized := translate(input, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  redacted := normalized;
  redacted := regexp_replace(
    redacted,
    '(https?://[^[:space:]]+|www\.[^[:space:]]+|[A-Za-z0-9-]+\.(com|net|org|me|io|gg|ly|link|app|co)(/[^[:space:]]*)?)',
    '[رابط مخفي]', 'gi');
  redacted := regexp_replace(redacted, '@[A-Za-z0-9_.]{3,}', '[معرّف مخفي]', 'g');
  redacted := regexp_replace(redacted, '(\+|00)[0-9][0-9 -]{7,15}[0-9]', '[رقم مخفي]', 'g');
  redacted := regexp_replace(redacted, '(^|[^0-9])0[0-9][0-9 -]{6,12}[0-9]', '\1[رقم مخفي]', 'g');
  redacted := regexp_replace(redacted, '(^|[^0-9])[1-9][0-9]{8,11}(?![0-9])', '\1[معرّف مخفي]', 'g');
  -- Any phone number of any country, however it is spaced: nine digits or more, with or without +,
  -- separated by spaces, dots, dashes, brackets or underscores.
  redacted := regexp_replace(redacted, '(^|[^0-9A-Za-z])[+]?[0-9]([ .()_-]{0,2}[0-9]){8,}', '\1[رقم مخفي]', 'g');
  changed := redacted <> normalized;
end $$;

-- private.redact_in_order: the same last rule was added (see 20261212061039 for the rest of its body).
create or replace function private.redact_in_order(input text, out redacted text, out changed boolean)
returns record language plpgsql immutable set search_path to '' as $$
declare normalized text;
begin
  if input is null then redacted := null; changed := false; return; end if;
  normalized := translate(input, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  redacted := normalized;
  redacted := regexp_replace(redacted, '(https?://[^[:space:]]+|www\.[^[:space:]]+)', '[رابط مخفي]', 'gi');
  redacted := regexp_replace(redacted,
    '[A-Za-z0-9.-]*(wa\.me|t\.me|telegram\.me|instagram\.com|facebook\.com|fb\.com|snapchat\.com|discord\.gg|discord\.com|tiktok\.com)(/[^[:space:]]*)?',
    '[رابط مخفي]', 'gi');
  redacted := regexp_replace(redacted, '(^|[^A-Za-z0-9._-])@[A-Za-z0-9_.]{3,}', '\1[معرّف مخفي]', 'g');
  redacted := regexp_replace(redacted, '(\+|00)[0-9][0-9 -]{7,15}[0-9]', '[رقم مخفي]', 'g');
  redacted := regexp_replace(redacted, '(^|[^0-9])0[0-9][0-9 -]{6,12}[0-9]', '\1[رقم مخفي]', 'g');
  redacted := regexp_replace(redacted, '(^|[^0-9])[1-9][0-9]{8,11}(?![0-9])', '\1[معرّف مخفي]', 'g');
  redacted := regexp_replace(redacted, '(^|[^0-9A-Za-z])[+]?[0-9]([ .()_-]{0,2}[0-9]){8,}', '\1[رقم مخفي]', 'g');
  changed := redacted <> normalized;
end $$;

create table if not exists private.platform_switches (
  key text primary key check (key in ('purchases', 'topups', 'withdrawals', 'away')),
  paused boolean not null default false,
  note text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table private.platform_switches enable row level security;
insert into private.platform_switches (key) values ('purchases'), ('topups'), ('withdrawals'), ('away') on conflict do nothing;

create or replace function private.paused(p_key text) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce((select paused from private.platform_switches where key = p_key), false);
$$;

create or replace function public.platform_status() returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_object_agg(key, jsonb_build_object('paused', paused, 'note', note)), '{}'::jsonb)
  from private.platform_switches;
$$;
revoke all on function public.platform_status() from public;
grant execute on function public.platform_status() to anon, authenticated;

create or replace function public.admin_set_switch(p_key text, p_paused boolean, p_note text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare admin_id uuid := private.require_admin(); was boolean;
begin
  select paused into was from private.platform_switches where key = p_key for update;
  if was is null then raise exception 'not found' using errcode = 'no_data_found', hint = 'not_found'; end if;
  update private.platform_switches set paused = coalesce(p_paused, false), note = nullif(btrim(coalesce(p_note, '')), ''),
    updated_at = now(), updated_by = admin_id where key = p_key;
  perform private.audit('switch.set', 'switch', p_key, jsonb_build_object('before', was, 'after', coalesce(p_paused, false), 'note', p_note));
end $$;
revoke all on function public.admin_set_switch(text, boolean, text) from public, anon;
grant execute on function public.admin_set_switch(text, boolean, text) to authenticated;

-- The status is read through to_jsonb so the same function serves three tables with different enums.
create or replace function private.switch_guard() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if tg_table_name = 'orders' then
    if private.paused('purchases') then
      raise exception 'purchases paused' using errcode = 'check_violation', hint = 'purchases_paused';
    end if;
  elsif tg_table_name = 'withdrawals' then
    if private.paused('withdrawals') then
      raise exception 'withdrawals paused' using errcode = 'check_violation', hint = 'withdrawals_paused';
    end if;
  elsif tg_table_name = 'topups' then
    if (to_jsonb(new) ->> 'status') = 'pending' and private.paused('topups') then
      raise exception 'top-ups paused' using errcode = 'check_violation', hint = 'topups_paused';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists a_switch_guard on public.orders;
create trigger a_switch_guard before insert on public.orders for each row execute function private.switch_guard();
drop trigger if exists a_switch_guard on public.withdrawals;
create trigger a_switch_guard before insert on public.withdrawals for each row execute function private.switch_guard();
drop trigger if exists a_switch_guard on public.topups;
create trigger a_switch_guard before insert on public.topups for each row execute function private.switch_guard();
