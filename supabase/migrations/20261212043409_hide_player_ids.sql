-- Player IDs are no longer public: a store's page shows the game name and level only, and game IDs
-- typed into listings or into chats before payment are hidden like phone numbers.

create or replace function public.store_player_identity(p_store uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  -- The Player ID is deliberately left out: showing it lets people find each other in the game and deal
  -- outside the app. Each side sees the other's ID only inside a paid order (order_counterparty).
  select jsonb_build_object(
    'game_name', p.game_name, 'level', p.level, 'since', p.created_at,
    'names', coalesce((select jsonb_agg(jsonb_build_object('name', h.game_name, 'until', h.used_until) order by h.used_until desc)
                       from private.player_name_history h where h.user_id = p.user_id), '[]'::jsonb))
  from public.stores s
  join private.player_identity p on p.user_id = s.owner_id
  where s.id = p_store and s.status = 'active';
$$;

create or replace function private.redact_contact_info(input text, out redacted text, out changed boolean)
returns record language plpgsql immutable set search_path to '' as $$
declare
  normalized text;
begin
  if input is null then
    redacted := null;
    changed := false;
    return;
  end if;

  normalized := translate(input, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  redacted := normalized;

  redacted := regexp_replace(
    redacted,
    '(https?://[^[:space:]]+|www\.[^[:space:]]+|[A-Za-z0-9-]+\.(com|net|org|me|io|gg|ly|link|app|co)(/[^[:space:]]*)?)',
    '[رابط مخفي]', 'gi');
  redacted := regexp_replace(redacted, '@[A-Za-z0-9_.]{3,}', '[معرّف مخفي]', 'g');
  redacted := regexp_replace(redacted, '(\+|00)[0-9][0-9 -]{7,15}[0-9]', '[رقم مخفي]', 'g');
  redacted := regexp_replace(redacted, '(^|[^0-9])0[0-9][0-9 -]{6,12}[0-9]', '\1[رقم مخفي]', 'g');
  -- Game IDs (9 to 12 digits in a row): hidden so buyers and sellers cannot meet outside the app.
  redacted := regexp_replace(redacted, '(^|[^0-9])[1-9][0-9]{8,11}(?![0-9])', '\1[معرّف مخفي]', 'g');

  changed := redacted <> normalized;
end;
$$;

-- Rollback: restore both functions from their previous definitions (store_player_identity returned
-- 'player_id' as well; redact_contact_info had no game ID rule).
