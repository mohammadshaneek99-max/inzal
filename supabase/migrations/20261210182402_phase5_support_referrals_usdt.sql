-- Phase 5: USDT top-up by TXID, contact filter until payment, support tickets, referrals,
-- live notifications.

-- 1. USDT top-up to the platform address with a mandatory, unique TXID ------------------
alter table public.payment_methods add column if not exists deposit_address text;
update public.payment_methods set deposit_address = 'TNMixbfjbo53hsvkaYK1w8AJxhZcNAisxR'
where key = 'usdt_trc20' and deposit_address is null;

-- topups.chain_tx_hash is already UNIQUE and must be 64 hex characters (a TRON TXID).
create or replace function public.request_usdt_topup(p_amount numeric, p_txid text, p_idempotency_key uuid default null)
returns text language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  pm public.payment_methods;
  txid text := lower(trim(coalesce(p_txid, '')));
  prev jsonb;
  ref text;
begin
  perform 1 from public.wallets where user_id = uid for update;
  prev := private.claim_idempotency(uid, 'usdt_topup', p_idempotency_key);
  if prev is not null then return prev ->> 'reference'; end if;

  select * into pm from public.payment_methods where key = 'usdt_trc20';
  if pm.key is null or not pm.is_active or not pm.topup_enabled or pm.deposit_address is null then
    raise exception 'method not available' using errcode = 'check_violation', hint = 'method_unavailable';
  end if;
  if txid !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid txid' using errcode = 'check_violation', hint = 'invalid_txid';
  end if;
  if p_amount is null or round(p_amount, 2) < pm.topup_min then
    raise exception 'below minimum' using errcode = 'check_violation', hint = 'topup_below_minimum';
  end if;
  if (select count(*) from public.topups where user_id = uid and status = 'pending') >= 3 then
    raise exception 'too many pending top-ups' using errcode = 'check_violation', hint = 'too_many_pending';
  end if;

  begin
    insert into public.topups (user_id, method, amount, chain_tx_hash)
    values (uid, 'usdt_trc20', round(p_amount, 2), txid)
    returning reference into ref;
  exception when unique_violation then
    raise exception 'txid already used' using errcode = 'unique_violation', hint = 'txid_used';
  end;

  insert into public.notifications (user_id, kind, payload)
  select p.id, 'topup_review', jsonb_build_object('reference', ref, 'method', 'usdt_trc20', 'amount', round(p_amount, 2))
  from public.profiles p where p.role = 'admin';
  perform private.save_idempotency(uid, 'usdt_topup', p_idempotency_key, jsonb_build_object('reference', ref));
  return ref;
end;
$$;
revoke all on function public.request_usdt_topup(numeric, text, uuid) from public, anon;
grant execute on function public.request_usdt_topup(numeric, text, uuid) to authenticated;

-- 2. Contact details are hidden until the buyer has paid --------------------------------
-- Before an order is paid in this conversation, phone numbers, links and handles are
-- replaced. Once the money is held by escrow, the parties can exchange what the delivery
-- needs (an account's email, for example).
create or replace function private.before_message_insert()
returns trigger language plpgsql set search_path to '' as $$
declare
  result record;
  paid boolean;
begin
  new.created_at := now();
  new.kind := case
    when new.sender_id is null then 'system'
    when not private.is_conversation_member(new.conversation_id) and private.is_admin() then 'support'
    else 'user'
  end;
  select exists (
    select 1 from public.orders o
    where o.conversation_id = new.conversation_id
      and o.status in ('paid', 'accepted', 'delivered', 'disputed', 'completed')
  ) into paid;
  if new.kind = 'user' and not paid then
    select * into result from private.redact_contact_info(new.body);
    new.body := result.redacted;
    new.contained_contact_info := result.changed;
  else
    new.contained_contact_info := false;
  end if;
  return new;
end;
$$;

-- 3. Support tickets ----------------------------------------------------------------------
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('TKT-' || lpad((floor(random() * 1000000))::int::text, 6, '0')),
  user_id uuid not null references public.profiles (id) default auth.uid(),
  topic text not null check (topic in ('order', 'payment', 'account', 'seller', 'other')),
  subject text not null check (char_length(subject) between 4 and 120),
  order_number text,
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.support_messages (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  sender_id uuid references public.profiles (id) default auth.uid(),
  from_support boolean not null default false,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists support_messages_ticket_idx on public.support_messages (ticket_id, id);
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;

drop policy if exists tickets_read on public.support_tickets;
create policy tickets_read on public.support_tickets for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
drop policy if exists ticket_messages_read on public.support_messages;
create policy ticket_messages_read on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id
                 and (t.user_id = (select auth.uid()) or (select private.is_admin()))));
grant select on public.support_tickets, public.support_messages to authenticated;

create or replace function public.open_ticket(p_topic text, p_subject text, p_body text, p_order_number text default null)
returns text language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  t public.support_tickets;
begin
  if (select count(*) from public.support_tickets where user_id = uid and status = 'open') >= 5 then
    raise exception 'too many open tickets' using errcode = 'check_violation', hint = 'too_many_tickets';
  end if;
  if char_length(coalesce(trim(p_body), '')) < 10 then
    raise exception 'describe the problem' using errcode = 'check_violation', hint = 'reason_required';
  end if;
  insert into public.support_tickets (user_id, topic, subject, order_number)
  values (uid, p_topic, trim(p_subject), nullif(trim(coalesce(p_order_number, '')), ''))
  returning * into t;
  insert into public.support_messages (ticket_id, sender_id, body) values (t.id, uid, trim(p_body));
  insert into public.notifications (user_id, kind, payload)
  select p.id, 'ticket_new', jsonb_build_object('ticket_id', t.id, 'number', t.number) from public.profiles p where p.role = 'admin';
  return t.number;
end;
$$;

create or replace function public.reply_ticket(p_ticket_id uuid, p_body text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  t public.support_tickets;
  staff boolean := private.is_admin();
begin
  select * into t from public.support_tickets where id = p_ticket_id for update;
  if t.id is null or (t.user_id <> uid and not staff) then
    raise exception 'ticket not found' using errcode = 'check_violation', hint = 'ticket_not_found';
  end if;
  if t.status = 'closed' then
    raise exception 'ticket closed' using errcode = 'check_violation', hint = 'ticket_closed';
  end if;
  if char_length(coalesce(trim(p_body), '')) < 1 then return; end if;
  insert into public.support_messages (ticket_id, sender_id, from_support, body)
  values (t.id, uid, staff and t.user_id <> uid, left(trim(p_body), 4000));
  update public.support_tickets set updated_at = now(),
    status = case when staff and t.user_id <> uid then 'answered' else 'open' end
  where id = t.id;
  if staff and t.user_id <> uid then
    insert into public.notifications (user_id, kind, payload)
    values (t.user_id, 'ticket_reply', jsonb_build_object('ticket_id', t.id, 'number', t.number));
  end if;
end;
$$;

create or replace function public.close_ticket(p_ticket_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
begin
  update public.support_tickets set status = 'closed', updated_at = now()
  where id = p_ticket_id and (user_id = uid or private.is_admin());
end;
$$;
revoke all on function public.open_ticket(text, text, text, text), public.reply_ticket(uuid, text), public.close_ticket(uuid) from public, anon;
grant execute on function public.open_ticket(text, text, text, text), public.reply_ticket(uuid, text), public.close_ticket(uuid) to authenticated;

-- 4. Referrals (tracking only; rewards are decided later) ----------------------------------
alter table public.profiles add column if not exists referral_code text unique;
alter table public.profiles add column if not exists referred_by uuid references public.profiles (id);

create or replace function public.my_referral()
returns table (code text, invited integer, invited_buyers integer)
language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  c text;
begin
  select referral_code into c from public.profiles where id = uid;
  while c is null loop
    begin
      c := upper(substr(md5(uid::text || clock_timestamp()::text), 1, 6));
      update public.profiles set referral_code = c where id = uid;
    exception when unique_violation then c := null;
    end;
  end loop;
  return query select c,
    (select count(*)::int from public.profiles where referred_by = uid),
    (select count(distinct o.buyer_id)::int from public.orders o join public.profiles p on p.id = o.buyer_id
      where p.referred_by = uid and o.status = 'completed');
end;
$$;

-- A new account can enter a friend's code once, within its first 7 days, and not its own.
create or replace function public.apply_referral_code(p_code text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  me public.profiles;
  inviter uuid;
begin
  select * into me from public.profiles where id = uid for update;
  if me.referred_by is not null then
    raise exception 'already referred' using errcode = 'check_violation', hint = 'referral_used';
  end if;
  if me.created_at < now() - interval '7 days' then
    raise exception 'too late' using errcode = 'check_violation', hint = 'referral_expired';
  end if;
  select id into inviter from public.profiles where referral_code = upper(trim(p_code));
  if inviter is null or inviter = uid then
    raise exception 'invalid code' using errcode = 'check_violation', hint = 'referral_invalid';
  end if;
  update public.profiles set referred_by = inviter where id = uid;
end;
$$;
revoke all on function public.my_referral(), public.apply_referral_code(text) from public, anon;
grant execute on function public.my_referral(), public.apply_referral_code(text) to authenticated;

-- 5. Live notifications in the app --------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null;
end $$;

-- 6. Listing status guard (applied as phase5b_listing_status_guard) -------------------------
-- Sellers manage their listings directly; 'sold' is only set by place_order, and a removed
-- listing stays removed.
create or replace function private.guard_listing_status()
returns trigger language plpgsql set search_path to '' as $$
begin
  if current_user in ('authenticated', 'anon') and new.status is distinct from old.status
     and (old.status in ('sold', 'removed') or new.status = 'sold') then
    raise exception 'listing status cannot change this way' using errcode = 'insufficient_privilege', hint = 'protected_field';
  end if;
  return new;
end;
$$;
drop trigger if exists listings_guard_status on public.listings;
create trigger listings_guard_status before update on public.listings
  for each row execute function private.guard_listing_status();
