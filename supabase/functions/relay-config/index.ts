// Hands the Telegram secrets to the Inzal video relay VM (server/tg-relay) at start-up, and records
// the VM's public address as the app's video relay. Only a caller with the VM key (checked against
// its hash in the database) gets anything. The secrets live in Supabase Secrets, set by the owner:
// TELEGRAM_BOT_TOKEN, TELEGRAM_API_ID, TELEGRAM_API_HASH.
import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const key = req.headers.get('x-relay-key') ?? '';
  const { host } = await req.json().catch(() => ({ host: '' }));
  const { data: ok } = await admin.rpc('relay_register', { p_key: key, p_host: typeof host === 'string' ? host : '' });
  if (ok !== true) return json(401, { error: 'unauthorized' });

  const bot_token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const api_id = Deno.env.get('TELEGRAM_API_ID');
  const api_hash = Deno.env.get('TELEGRAM_API_HASH');
  if (!bot_token || !api_id || !api_hash) return json(503, { error: 'secrets_missing' });
  return json(200, { bot_token, api_id, api_hash });
});
