-- Adds 'card' to the top-up methods (applied 12/12). Rollback: not removable; harmless if unused.
alter type public.topup_method add value if not exists 'card';
