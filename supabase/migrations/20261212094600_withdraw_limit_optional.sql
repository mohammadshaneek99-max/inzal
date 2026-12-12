-- Daily withdrawal limit: 0 now means "no limit" (owner, 12/12/2026), and that is the new value.
-- private.withdrawal_daily_guard returns early when the limit is 0; admin_set_setting accepts 0 or 20..1,000,000.
-- Rollback: restore both functions from 20261212063552 and set the value back to 10000.
update private.app_settings set value = 0, updated_at = now() where key = 'withdraw_daily_limit';
