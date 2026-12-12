-- Arabic-aware search (applied as arabic_search + arabic_search_suggest_strip).
-- أ/إ/آ = ا, ة = ه, ى = ي, no diacritics or tatweel, «ال» (and وال/بال/فال/كال/لل) ignored at the start of a word;
-- the typed word also matches without a final «ه» or «ات» («بدلة» finds «بدلات»).
-- Used by: listings.search_text (regenerated), search_listings (inside a section), search_suggest (while typing, ar_strip),
-- and the new search_listing_ids (the «البحث» page across every section; RLS hides closed sections).
-- Tested: «الثلجي» and «كونكر m416» find the test listing; «الحساب» suggests the two «حساب» listings; «الحساب» inside accounts = 2.
-- Rollback: restore plainto_tsquery in search_listings and plain ilike in search_suggest, regenerate search_text as
--   to_tsvector('simple', title || ' ' || description), drop search_listing_ids and the private.ar_* functions.

-- Arabic-aware search: أ/إ/آ = ا, ة = ه, ى = ي, no diacritics or tatweel, and «ال» (also وال/بال/فال/كال/لل)
-- ignored at the start of a word, so «اسطوري» finds «أسطورية» and «المخلب» finds «مخلب».
-- The typed word is also matched without a final «ه» or «ات», so «بدلة» finds «بدلات».
create or replace function private.ar_norm(t text) returns text language sql immutable parallel safe set search_path to '' as $f$
  select translate(regexp_replace(lower(coalesce(t, '')), '[ًٌٍَُِّْـ]', '', 'g'), 'أإآٱةى', 'ااااهي');
$f$;
create or replace function private.ar_strip(t text) returns text language sql immutable parallel safe set search_path to '' as $f$
  select regexp_replace(private.ar_norm(t), '(^|[^ء-ي])(وال|بال|فال|كال|لل|ال)([ء-ي]{2,})', '\1\3', 'g');
$f$;
create or replace function private.ar_tsquery(q text) returns tsquery language sql immutable parallel safe set search_path to '' as $f$
  select nullif(string_agg(w || ':*', ' & '), '')::tsquery
  from (select case when length(w) >= 4 and w like '%ات' then left(w, -2)
                    when length(w) >= 4 and w like '%ه' then left(w, -1) else w end as w
        from (select regexp_replace(w, '[^a-z0-9ء-ي]', '', 'g') w
              from unnest(regexp_split_to_array(private.ar_strip(left(q, 80)), '\s+')) w) a) x
  where w <> '' and w is not null;
$f$;
grant execute on function private.ar_norm(text), private.ar_strip(text), private.ar_tsquery(text) to anon, authenticated;

-- The listing's search words: the normalized text plus the same text without «ال».
alter table public.listings drop column search_text;
alter table public.listings add column search_text tsvector generated always as (
  to_tsvector('simple', private.ar_norm(coalesce(title, '') || ' ' || coalesce(description, '')) || ' ' ||
                        private.ar_strip(coalesce(title, '') || ' ' || coalesce(description, '')))) stored;
create index if not exists listings_search_idx on public.listings using gin (search_text);

do $m$
declare def text;
begin
  -- Search inside a section.
  select pg_get_functiondef('public.search_listings'::regproc) into def;
  if position('ar_tsquery' in def) = 0 then
    if position($a$l.search_text @@ plainto_tsquery('simple', p_filters ->> 'q')$a$ in def) = 0 then raise exception 'search_listings pattern'; end if;
    execute replace(def, $a$l.search_text @@ plainto_tsquery('simple', p_filters ->> 'q')$a$,
      $a$coalesce(l.search_text @@ private.ar_tsquery(p_filters ->> 'q'), true)$a$);
  end if;
  -- Suggestions while typing.
  select pg_get_functiondef('public.search_suggest'::regproc) into def;
  if position('ar_norm' in def) = 0 then
    if position($a$pat := q || '%';$a$ in def) = 0 then raise exception 'search_suggest pattern'; end if;
    def := replace(def, $a$pat := q || '%';$a$, $a$pat := private.ar_norm(q) || '%';$a$);
    def := replace(def, 'l.title ilike', 'private.ar_norm(l.title) ilike');
    def := replace(def, 'mi.name_ar ilike', 'private.ar_norm(mi.name_ar) ilike');
    def := replace(def, 's.name ilike', 'private.ar_norm(s.name) ilike');
    execute def;
  end if;
end $m$;

-- Search across every section (the app's «البحث» page).
create or replace function public.search_listing_ids(p_q text, p_limit integer default 20, p_offset integer default 0)
returns setof uuid language sql stable set search_path to '' as $f$
  select l.id from public.listings l
  join public.stores s on s.id = l.store_id and s.status = 'active'
  where l.status = 'active' and l.search_text @@ private.ar_tsquery(p_q)
  order by l.ownership_verified desc, l.published_at desc
  limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0);
$f$;
grant execute on function public.search_listing_ids(text, integer, integer) to anon, authenticated;
-- then in search_suggest: private.ar_norm( -> private.ar_strip(
