-- Fraud batch 2 (from the four outside reviews, 12/12).
-- 1) Chat: phone numbers, messaging links, @handles and game IDs stay hidden during an open order
--    too (pay, swap numbers, decline, deal outside). E-mail addresses pass during an open order
--    because an account handover needs them.
-- 2) Nobody but an admin can name a profile or a store like Inzal or its support team.
-- 3) A last call to the buyer 15 minutes before an order completes by itself.
-- Rollback: restore before_message_insert from 20261210174529; drop the two name triggers and
-- private.reserved_name; unschedule 'inzal-order-last-call'; drop orders.final_reminded_at.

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
  -- A handle (@name) is hidden; the @ inside an e-mail address is not.
  redacted := regexp_replace(redacted, '(^|[^A-Za-z0-9._-])@[A-Za-z0-9_.]{3,}', '\1[معرّف مخفي]', 'g');
  redacted := regexp_replace(redacted, '(\+|00)[0-9][0-9 -]{7,15}[0-9]', '[رقم مخفي]', 'g');
  redacted := regexp_replace(redacted, '(^|[^0-9])0[0-9][0-9 -]{6,12}[0-9]', '\1[رقم مخفي]', 'g');
  redacted := regexp_replace(redacted, '(^|[^0-9])[1-9][0-9]{8,11}(?![0-9])', '\1[معرّف مخفي]', 'g');
  changed := redacted <> normalized;
end $$;

create or replace function private.before_message_insert() returns trigger
language plpgsql set search_path to '' as $$
declare
  result record;
  open_order boolean;
  other uuid;
begin
  new.created_at := now();
  new.kind := case
    when new.sender_id is null then 'system'
    when not private.is_conversation_member(new.conversation_id) and private.is_admin() then 'support'
    else 'user'
  end;
  if new.kind = 'user' then
    other := private.conversation_other(new.conversation_id, new.sender_id);
    if other is not null and private.blocked_between(other, new.sender_id) then
      raise exception 'blocked' using errcode = 'insufficient_privilege', hint = 'conversation_blocked';
    end if;
  end if;
  select exists (
    select 1 from public.orders o
    where o.conversation_id = new.conversation_id
      and o.status in ('paid', 'accepted', 'delivered', 'disputed')
  ) into open_order;
  if new.kind = 'user' then
    if open_order then
      select * into result from private.redact_in_order(new.body);
    else
      select * into result from private.redact_contact_info(new.body);
    end if;
    new.body := result.redacted;
    new.contained_contact_info := result.changed;
  else
    new.contained_contact_info := false;
  end if;
  return new;
end $$;

create or replace function private.reserved_name(p_name text) returns boolean
language plpgsql immutable set search_path to '' as $$
declare n text;
begin
  if p_name is null then return false; end if;
  n := lower(p_name);
  n := regexp_replace(n, '[ًٌٍَُِّْـ]', '', 'g');
  n := translate(n, 'أإآٱةى', 'ااااهي');
  n := regexp_replace(n, '[^a-z0-9ء-ي]', '', 'g');
  n := translate(n, '0134', 'oiea');
  return n ~ '(انزال|inzal|enzal|inzaal)'
      or n ~ '(الدعمالفني|دعمفني|خدمهالعملاء|فريقالدعم|وسيطمضمون|الوسيطالمضمون)'
      or n ~ '(support|admin|moderator|helpdesk|customerservice)';
end $$;

create or replace function private.guard_reserved_names() returns trigger
language plpgsql security definer set search_path to '' as $$
declare is_admin boolean;
begin
  if coalesce((select auth.role()), '') not in ('authenticated', 'anon') then return new; end if;
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin') into is_admin;
  if is_admin then return new; end if;
  if tg_table_name = 'profiles' then
    if (new.display_name is distinct from old.display_name and private.reserved_name(new.display_name))
       or (new.username is distinct from old.username and private.reserved_name(new.username)) then
      raise exception 'reserved name' using errcode = 'check_violation', hint = 'name_reserved';
    end if;
  elsif tg_table_name = 'stores' then
    if new.name is distinct from old.name and private.reserved_name(new.name) then
      raise exception 'reserved name' using errcode = 'check_violation', hint = 'name_reserved';
    end if;
  elsif tg_table_name = 'store_applications' then
    if private.reserved_name(new.store_name) then
      raise exception 'reserved name' using errcode = 'check_violation', hint = 'name_reserved';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_reserved_names on public.profiles;
create trigger profiles_reserved_names before update on public.profiles for each row execute function private.guard_reserved_names();
drop trigger if exists stores_reserved_names on public.stores;
create trigger stores_reserved_names before update on public.stores for each row execute function private.guard_reserved_names();
drop trigger if exists store_applications_reserved_names on public.store_applications;
create trigger store_applications_reserved_names before insert on public.store_applications for each row execute function private.guard_reserved_names();

alter table public.orders add column if not exists final_reminded_at timestamptz;

create or replace function public.process_order_last_call() returns integer
language plpgsql security definer set search_path to '' as $$
declare o public.orders; n integer := 0;
begin
  for o in select * from public.orders where status = 'delivered' and final_reminded_at is null
           and auto_complete_at between now() and now() + interval '15 minutes'
           limit 200 for update skip locked loop
    update public.orders set final_reminded_at = now() where id = o.id;
    insert into public.notifications (user_id, kind, payload)
    values (o.buyer_id, 'order_update', jsonb_build_object('order_id', o.id, 'number', o.number, 'status', 'inspect_last'));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.process_order_last_call() from public, anon, authenticated;
grant execute on function public.process_order_last_call() to service_role;

select cron.schedule('inzal-order-last-call', '* * * * *', 'select public.process_order_last_call()');
