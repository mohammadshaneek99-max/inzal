-- Review notifications (new store application, new identity verification, new report) now also reach
-- the staff of that section: verify staff for applications and verifications, support staff for reports.
-- The person who submitted the request is never notified about their own request.
-- Top-up and withdrawal review notifications are untouched: they still go to the owner only.
-- Tested (rolled back): report by buyer -> seller(support staff), admin; verification of seller -> buyer(verify staff), admin.
-- Rollback: restore the previous body (insert ... from public.profiles p where p.role = 'admin').

create or replace function private.notify_review_queue() returns trigger language plpgsql security definer set search_path to '' as $function$
declare n jsonb := to_jsonb(new); k text; sec text;
begin
  k := case tg_table_name when 'store_applications' then 'application_review'
                          when 'user_verifications' then 'verification_review' else 'report_review' end;
  sec := case when tg_table_name = 'reports' then 'support' else 'verify' end;
  if tg_table_name <> 'reports' then
    if coalesce(n ->> 'status', '') <> 'pending' then return new; end if;
    if tg_op = 'UPDATE' and (to_jsonb(old) ->> 'status') is not distinct from (n ->> 'status') then return new; end if;
  end if;
  insert into public.notifications (user_id, kind, payload)
  select p.id, k, '{}'::jsonb from public.profiles p
  where not p.is_banned
    and (p.role = 'admin' or exists (select 1 from private.staff s where s.user_id = p.id and sec = any (s.sections)))
    and p.id::text is distinct from coalesce(n ->> 'user_id', n ->> 'reporter_id', n ->> 'applicant_id');
  return new;
end $function$;
