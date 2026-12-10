-- Phase 3: per-user rate limits on actions that create data, move money or reach other people.
-- Supabase Auth already limits sign-in, sign-up, OTP and password-reset attempts; these limits
-- cover what happens after sign-in. A blocked call fails with hint 'rate_limited'.
--
-- private.rate_limit(action, max, window) counts the caller's recent calls of that action and
-- refuses once the limit is reached. Old rows are cleaned daily by cron.
-- Rollback: remove the "perform private.rate_limit(...)" first line from each listed function
-- (recreate from the previous migration), drop the two triggers, select cron.unschedule('inzal-rate-cleanup'),
-- drop function private.rate_limit, private.rate_limit_trigger; drop table private.rate_events.

create table if not exists private.rate_events (
  user_id uuid not null,
  action text not null,
  at timestamptz not null default now()
);
create index if not exists rate_events_lookup on private.rate_events (user_id, action, at desc);

create or replace function private.rate_limit(p_action text, p_max integer, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    return; -- server jobs and anonymous calls are covered elsewhere
  end if;
  -- Serialise this user's checks for this action so parallel calls cannot slip past the count.
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || p_action, 0));
  if (select count(*) from private.rate_events
      where user_id = uid and action = p_action and at > now() - p_window) >= p_max then
    raise exception 'too many requests' using errcode = 'check_violation', hint = 'rate_limited';
  end if;
  insert into private.rate_events (user_id, action) values (uid, p_action);
end;
$$;
revoke all on function private.rate_limit(text, integer, interval) from public, anon, authenticated;

-- Adds the limit as the first statement of each existing function, once.
do $$
declare
  spec record;
  def text;
begin
  for spec in select * from (values
    ('public.place_order(uuid,integer,text,timestamp with time zone,boolean,uuid)', 'place_order', 20, '10 minutes'),
    ('public.checkout_cart(jsonb,uuid)', 'checkout_cart', 10, '10 minutes'),
    ('public.start_conversation(uuid,uuid,uuid)', 'start_conversation', 30, '1 hour'),
    ('public.propose_deal(uuid,numeric)', 'propose_deal', 30, '1 hour'),
    ('public.create_report(uuid,report_reason,text,uuid,uuid,text[])', 'create_report', 10, '1 day'),
    ('public.open_ticket(text,text,text,text)', 'open_ticket', 5, '1 hour'),
    ('public.reply_ticket(uuid,text)', 'reply_ticket', 30, '1 hour'),
    ('public.submit_verification(text,text,text,text,text)', 'submit_verification', 5, '1 day'),
    ('public.submit_store_application(text,text,jsonb,text[],category_kind[],text,text)', 'submit_store_application', 5, '1 day'),
    ('public.request_usdt_topup(numeric,text,uuid)', 'topup_request', 10, '1 hour'),
    ('public.request_agent_topup(uuid,numeric,text,numeric,text,text,text,uuid)', 'topup_request', 10, '1 hour'),
    ('public.request_withdrawal(numeric,uuid)', 'withdrawal_request', 10, '1 hour'),
    ('public.set_payout_destination(withdrawal_method,text,text)', 'payout_destination', 5, '1 day'),
    ('public.submit_review(uuid,smallint,text[],text)', 'review', 20, '1 hour'),
    ('public.submit_order_review(uuid,smallint,text[],text)', 'review', 20, '1 hour'),
    ('public.open_dispute(uuid,text,text[])', 'open_dispute', 10, '1 day')
  ) as t(fn, action, max_calls, win)
  loop
    def := pg_get_functiondef(spec.fn::regprocedure);
    continue when def like '%private.rate_limit(%';
    def := regexp_replace(def, E'\nbegin\n',
      format(E'\nbegin\n  perform private.rate_limit(%L, %s, %L);\n', spec.action, spec.max_calls, spec.win));
    execute def;
  end loop;
end $$;

-- Chat messages and new listings are plain inserts, so they are limited by triggers.
create or replace function private.rate_limit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.rate_limit(tg_argv[0], tg_argv[1]::integer, tg_argv[2]::interval);
  return new;
end;
$$;
revoke all on function private.rate_limit_trigger() from public, anon, authenticated;

drop trigger if exists messages_rate_limit on public.messages;
create trigger messages_rate_limit before insert on public.messages
  for each row execute function private.rate_limit_trigger('message', '40', '1 minute');

drop trigger if exists listings_rate_limit on public.listings;
create trigger listings_rate_limit before insert on public.listings
  for each row execute function private.rate_limit_trigger('listing_create', '30', '1 hour');

select cron.unschedule('inzal-rate-cleanup') where exists (select 1 from cron.job where jobname = 'inzal-rate-cleanup');
select cron.schedule('inzal-rate-cleanup', '17 3 * * *', $$delete from private.rate_events where at < now() - interval '2 days'$$);
