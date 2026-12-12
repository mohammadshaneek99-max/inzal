-- The admin's replacements for any text in the app: a whole text («تصفّح الأقسام» → «تسوّق الآن»)
-- or a word wherever it appears (every «شدات» → «UC»). Everyone reads them; only the admin writes.
-- Rollback: drop the two functions below and drop table public.text_overrides.

create table if not exists public.text_overrides (
  id uuid primary key default gen_random_uuid(),
  from_text text not null check (char_length(from_text) between 1 and 400),
  to_text text not null check (char_length(to_text) <= 400),
  whole boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique (from_text, whole)
);
alter table public.text_overrides enable row level security;
do $c$ begin
  if not exists (select 1 from pg_policy where polname = 'text_overrides_read') then
    create policy text_overrides_read on public.text_overrides for select using (true);
  end if;
end $c$;
grant select on public.text_overrides to anon, authenticated;

create or replace function public.admin_save_text_override(p_from text, p_to text, p_whole boolean) returns uuid
language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); out_id uuid; old text;
begin
  if p_from is null or char_length(p_from) not between 1 and 400 or p_to is null or char_length(p_to) > 400 then
    raise exception 'bad text' using errcode = 'check_violation', hint = 'invalid_input';
  end if;
  -- A word replaced everywhere must be at least two letters, or it would break unrelated texts.
  if not coalesce(p_whole, true) and char_length(btrim(p_from)) < 2 then
    raise exception 'too short' using errcode = 'check_violation', hint = 'text_word_too_short';
  end if;
  select to_text into old from public.text_overrides where from_text = p_from and whole = coalesce(p_whole, true);
  insert into public.text_overrides (from_text, to_text, whole, updated_by) values (p_from, p_to, coalesce(p_whole, true), admin_id)
  on conflict (from_text, whole) do update set to_text = excluded.to_text, updated_at = now(), updated_by = admin_id
  returning id into out_id;
  perform private.audit('text.save', 'text_override', out_id::text, jsonb_build_object('from', p_from, 'to', p_to, 'whole', p_whole, 'before', old));
  return out_id;
end $f$;

create or replace function public.admin_delete_text_override(p_id uuid) returns void
language plpgsql security definer set search_path to '' as $f$
declare admin_id uuid := private.require_admin(); r public.text_overrides;
begin
  delete from public.text_overrides where id = p_id returning * into r;
  if r.id is null then raise exception 'no text' using errcode = 'no_data_found', hint = 'not_found'; end if;
  perform private.audit('text.delete', 'text_override', p_id::text, to_jsonb(r));
end $f$;

revoke all on function public.admin_save_text_override(text, text, boolean) from public, anon;
revoke all on function public.admin_delete_text_override(uuid) from public, anon;
grant execute on function public.admin_save_text_override(text, text, boolean) to authenticated;
grant execute on function public.admin_delete_text_override(uuid) to authenticated;
