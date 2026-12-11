-- Owner's decision (2026-12-11): both fees apply. The top-up fee stays, and every sale pays 10%
-- commission from the seller's side (the buyer pays the listed price). Editable per category from
-- the admin «الأقسام» tab.
-- Rollback: set the earlier rates again (uc 0.06, passes 0.08, the rest 0.10).
update public.categories set commission_rate = 0.10 where commission_rate is distinct from 0.10;
