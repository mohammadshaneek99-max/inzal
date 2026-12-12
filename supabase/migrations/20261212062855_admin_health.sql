-- Admin health check (read-only): are the scheduled jobs running, do the books balance
-- (all wallet buckets + all platform accounts must sum to zero), how full is the free plan.
-- Rollback: drop function public.admin_health().
create or replace function public.admin_health() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare w numeric; p numeric; jobs jsonb; store jsonb; total_bytes bigint;
begin
  perform private.require_admin();
  select coalesce(sum(available + escrow + pending + bond + withdrawing), 0) into w from public.wallets;
  select coalesce(sum(balance), 0) into p from private.platform_accounts;
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', j.jobname, 'every_minute', j.schedule = '* * * * *',
           'last_ok', (select max(d.end_time) from cron.job_run_details d where d.jobid = j.jobid and d.status = 'succeeded'),
           'last_status', (select d.status from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1),
           'last_error', (select left(d.return_message, 200) from cron.job_run_details d where d.jobid = j.jobid and d.status = 'failed' and d.start_time > now() - interval '1 day' order by d.start_time desc limit 1)
         ) order by j.jobname), '[]'::jsonb) into jobs
  from cron.job j where j.jobname like 'inzal-%' and j.active;
  select coalesce(jsonb_object_agg(bucket_id, bytes), '{}'::jsonb), coalesce(sum(bytes), 0) into store, total_bytes
  from (select o.bucket_id, sum(coalesce((o.metadata ->> 'size')::bigint, 0)) as bytes from storage.objects o group by o.bucket_id) s;
  return jsonb_build_object(
    'now', now(),
    'books', jsonb_build_object('wallets', w, 'platform', p, 'difference', w + p),
    'debts', (select coalesce(sum(amount - paid), 0) from private.user_debts where settled_at is null),
    'timer_errors_24h', (select count(*) from private.audit_log a where a.action = 'timer.error' and a.created_at > now() - interval '1 day'),
    'jobs', jobs,
    'storage', jsonb_build_object('total_bytes', total_bytes, 'limit_bytes', 1073741824, 'buckets', store),
    'database_bytes', pg_database_size(current_database()), 'database_limit_bytes', 524288000);
end $$;
revoke all on function public.admin_health() from public, anon;
grant execute on function public.admin_health() to authenticated;
