-- Search suggestions while typing (phase 2).
create index if not exists listings_title_trgm on public.listings using gin (title gin_trgm_ops);
create index if not exists stores_name_trgm on public.stores using gin (name gin_trgm_ops);

-- Suggestions while typing: product titles (and Metro item names) whose words start with what was
-- typed, plus store names on the global search. Runs as the caller, so the normal read rules apply,
-- and only active listings of active stores are offered.
create or replace function public.search_suggest(p_q text, p_category text default null)
returns table (kind text, label text, ref text)
language plpgsql
stable
security invoker
set search_path to ''
as $$
declare
  q text := left(btrim(coalesce(p_q, '')), 40);
  pat text;
begin
  if length(q) < 1 then return; end if;
  -- Escape LIKE wildcards so typed % or _ match literally.
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  pat := q || '%';
  return query
  with t as (
    select distinct on (lower(l.title)) 'listing'::text as kind, l.title as label, c.slug::text as ref,
           (case when l.title ilike pat then 0 else 1 end) as rk, l.published_at
    from public.listings l
    join public.stores s on s.id = l.store_id and s.status = 'active'
    join public.categories c on c.id = l.category_id
    where l.status = 'active'
      and (p_category is null or c.slug = p_category)
      and (l.title ilike pat or l.title ilike ('% ' || pat))
    order by lower(l.title), l.published_at desc
  ),
  m as (
    select 'metro'::text, mi.name_ar, 'metro'::text, (case when mi.name_ar ilike pat then 0 else 1 end), null::timestamptz
    from public.metro_items mi
    where (p_category is null or p_category = 'metro')
      and (mi.name_ar ilike pat or mi.name_ar ilike ('% ' || pat))
    limit 5
  ),
  st as (
    select 'store'::text, s.name, s.id::text, (case when s.name ilike pat then 0 else 1 end), null::timestamptz
    from public.stores s
    where p_category is null and s.status = 'active'
      and (s.name ilike pat or s.name ilike ('% ' || pat))
    limit 3
  )
  select x.kind, x.label, x.ref from (
    (select * from t order by rk, published_at desc nulls last limit 6)
    union all select * from m
    union all select * from st
  ) x
  order by (x.kind = 'store'), x.rk
  limit 10;
end;
$$;

revoke execute on function public.search_suggest(text, text) from public;
grant execute on function public.search_suggest(text, text) to anon, authenticated;

-- Rollback:
-- drop function public.search_suggest(text, text);
-- drop index public.listings_title_trgm; drop index public.stores_name_trgm;
