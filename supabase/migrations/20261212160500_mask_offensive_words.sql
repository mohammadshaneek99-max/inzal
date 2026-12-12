-- App Store guideline 1.2: automatic filter for objectionable words in user content.
-- Common Arabic and English insults become *** in chat messages, listing title/description and store name/bio.
-- Whole words only (also with a leading «و»), so «نيكون», «كسرة», «Dickens», «shitake» stay as they are.
-- Tested (rolled back): «يلعن ابوك يا كلب» -> «*** يا كلب»; «انت شرموطه وعرص» -> «انت *** و***»;
--   a chat message «انت عرص ورقمي 0791234567» stored as «انت *** ورقمي [رقم مخفي]».
-- Rollback: drop trigger b_mask_offensive on public.messages; on public.listings; on public.stores;
--           drop function private.mask_offensive_trigger(); drop function private.mask_offensive(text);

-- Hides common offensive words (Arabic and English) with *** in chat messages, listing texts and store texts.
-- Whole words only, so ordinary words that contain the same letters are untouched.
create or replace function private.mask_offensive(input text) returns text language plpgsql immutable set search_path to '' as $f$
declare
  t text;
  ar constant text := '(كس|كسم|كسمك|كسختك|كسخت|شرموط|شرموطة|شرموطه|شراميط|عرص|معرص|عرصة|منيك|منيوك|منايك|نيك|انيك|ينيك|نايك|متناك|زب|زبي|زبك|طيز|طيزك|قحبة|قحبه|قحاب|لوطي|خول|ديوث|ابن الشرموطة|ابن الشرموطه|يلعن ابوك|يلعن امك|كس امك|كس اختك)';
  en constant text := '(fuck|fucking|fucker|fucked|motherfucker|shit|bitch|cunt|dick|pussy|asshole|whore|slut|nigger|nigga|faggot|bastard)';
begin
  if input is null then return null; end if;
  t := regexp_replace(input, '[ًٌٍَُِّْـ]', '', 'g');
  t := regexp_replace(t, '(^|[^ء-ي])(و?)' || ar || '(?=[^ء-ي]|$)', '\1\2***', 'g');
  t := regexp_replace(t, '(^|[^a-z0-9])' || en || '(?=[^a-z0-9]|$)', '\1***', 'gi');
  if t = regexp_replace(input, '[ًٌٍَُِّْـ]', '', 'g') then return input; end if;
  return t;
end $f$;

create or replace function private.mask_offensive_trigger() returns trigger language plpgsql set search_path to '' as $f$
begin
  if tg_table_name = 'messages' then
    new.body := private.mask_offensive(new.body);
  elsif tg_table_name = 'listings' then
    new.title := private.mask_offensive(new.title);
    new.description := private.mask_offensive(new.description);
  elsif tg_table_name = 'stores' then
    new.name := private.mask_offensive(new.name);
    new.bio := private.mask_offensive(new.bio);
  end if;
  return new;
end $f$;

do $m$
begin
  if not exists (select 1 from pg_trigger where tgname = 'b_mask_offensive' and tgrelid = 'public.messages'::regclass) then
    create trigger b_mask_offensive before insert on public.messages for each row execute function private.mask_offensive_trigger();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'b_mask_offensive' and tgrelid = 'public.listings'::regclass) then
    create trigger b_mask_offensive before insert or update of title, description on public.listings for each row execute function private.mask_offensive_trigger();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'b_mask_offensive' and tgrelid = 'public.stores'::regclass) then
    create trigger b_mask_offensive before insert or update of name, bio on public.stores for each row execute function private.mask_offensive_trigger();
  end if;
end $m$;
