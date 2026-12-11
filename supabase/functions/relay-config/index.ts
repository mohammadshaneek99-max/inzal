// Hands the Telegram secrets to the Inzal video relay VM (server/tg-relay) and records the VM's
// public address as the app's video relay. Only a caller with the VM key (checked against its hash
// in the database) gets anything. Secrets live in Supabase Secrets, set by the owner:
//   TELEGRAM_BOT_TOKEN                     required: Bot API streaming, videos up to 20 MB
//   TELEGRAM_API_ID, TELEGRAM_API_HASH     optional: MTProto streaming, videos up to 2 GB
// The bot's accepted video size follows what the relay can serve.
import { createClient } from 'npm:@supabase/supabase-js@2';

// sha256 of the one relay.py build the VM may install from GitHub. A push to the repository alone
// never reaches the VM: change this (and redeploy this function) together with relay.py.
const RELAY_SHA256 = '75aa3948bd270aa74413dfc1652b2e1b2136f377e7652ddd614dd6bc4175cba0';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const key = req.headers.get('x-relay-key') ?? '';
  const { host, v } = await req.json().catch(() => ({ host: '', v: 0 }));
  // The first relay build could not run on the bot token alone; it must not be handed secrets.
  if (v !== 2) return json(410, { error: 'relay_outdated' });
  const bot_token = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
  const api_id = Deno.env.get('TELEGRAM_API_ID') ?? '';
  const api_hash = Deno.env.get('TELEGRAM_API_HASH') ?? '';
  const maxMb = api_id && api_hash ? 1900 : 20;
  const { data: ok } = await admin.rpc('relay_register', {
    p_key: key, p_host: bot_token && typeof host === 'string' ? host : '', p_max_mb: maxMb,
  });
  if (ok !== true) return json(401, { error: 'unauthorized' });
  if (!bot_token) return json(503, { error: 'secrets_missing' });
  return json(200, { bot_token, api_id: api_id || null, api_hash: api_hash || null, relay_sha256: RELAY_SHA256 });
});
