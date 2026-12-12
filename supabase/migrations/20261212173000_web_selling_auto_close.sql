-- Web selling is a 14-day start: on 26/12/2026 20:25 Amman (17:25 UTC) it switches itself off.
-- The owner can still switch it on or off any time from the admin panel; this job runs once and removes itself.
-- Rollback: select cron.unschedule('web_selling_auto_close');
select cron.schedule('web_selling_auto_close', '25 17 26 12 *', $job$
  update private.app_settings set value = 0, updated_at = now() where key = 'web_selling_open';
  select cron.unschedule('web_selling_auto_close');
$job$);
