-- When a screen breaks on a phone, the app records what broke (the error text and where), so the
-- cause can be found without guessing. Only the signed-in person's own rows can be added; only
-- admins read them. No message content or personal data is stored, only the technical error.
create table public.client_errors (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid() references public.profiles(id) on delete set null,
  screen text check (char_length(screen) <= 200),
  message text not null check (char_length(message) <= 600),
  stack text check (char_length(stack) <= 3000),
  platform text check (platform in ('ios', 'android', 'web')),
  app_version text check (char_length(app_version) <= 60),
  created_at timestamptz not null default now()
);
create index client_errors_recent on public.client_errors (created_at desc);
alter table public.client_errors enable row level security;
create policy client_errors_add on public.client_errors for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy client_errors_admin_read on public.client_errors for select to authenticated
  using ((select private.is_admin()));
grant insert (screen, message, stack, platform, app_version) on public.client_errors to authenticated;
grant select on public.client_errors to authenticated;
create trigger client_errors_rate_limit before insert on public.client_errors for each row
  execute function private.rate_limit_trigger('client_error', '20', '1 hour');
