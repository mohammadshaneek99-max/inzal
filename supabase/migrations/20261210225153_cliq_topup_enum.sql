-- Must run before 20261210225302_cliq_topup.sql (a new enum value can't be used in the same transaction).
alter type public.topup_method add value if not exists 'cliq';
