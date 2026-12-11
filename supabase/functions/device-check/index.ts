// Keeps Apple DeviceCheck in step with Inzal's device bans.
// The app sends its device hash and a fresh DeviceCheck token on launch:
//   * if Apple already marks the device as banned (bit0), the device hash is banned here too,
//     even after a reinstall or a full erase gave the phone a new keychain ID;
//   * if the device hash is banned here but not yet at Apple, bit0 is set at Apple.
// Signed-in calls mark only the caller's own (account, device) row as Apple-verified and keep the
// token, so a ban can later be pushed to that physical iPhone ({action:'sync'} from the database).
// Until the DeviceCheck key is added to Supabase secrets this returns {configured:false}.
// Secrets: DEVICECHECK_KEY_P8 (contents of the .p8 file), DEVICECHECK_KEY_ID, optional
// APPLE_TEAM_ID (defaults to the Inzal team) and DEVICECHECK_ENV ('development' for debug builds).
import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const KEY_P8 = Deno.env.get('DEVICECHECK_KEY_P8') ?? '';
const KEY_ID = Deno.env.get('DEVICECHECK_KEY_ID') ?? '';
const TEAM_ID = Deno.env.get('APPLE_TEAM_ID') ?? 'TM4F2HT4N6';
const HOST = Deno.env.get('DEVICECHECK_ENV') === 'development'
  ? 'https://api.development.devicecheck.apple.com' : 'https://api.devicecheck.apple.com';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let cached: { jwt: string; at: number } | null = null;
async function appleJwt(): Promise<string> {
  if (cached && Date.now() - cached.at < 30 * 60_000) return cached.jwt;
  const pem = KEY_P8.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = new TextEncoder();
  const head = b64url(enc.encode(JSON.stringify({ alg: 'ES256', kid: KEY_ID })));
  const body = b64url(enc.encode(JSON.stringify({ iss: TEAM_ID, iat: Math.floor(Date.now() / 1000) })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`)));
  cached = { jwt: `${head}.${body}.${b64url(sig)}`, at: Date.now() };
  return cached.jwt;
}

async function apple(path: 'query_two_bits' | 'update_two_bits', token: string, extra: Record<string, unknown> = {}) {
  const res = await fetch(`${HOST}/v1/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await appleJwt()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_token: token, transaction_id: crypto.randomUUID(), timestamp: Date.now(), ...extra }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`apple_${res.status}`);
  try { return JSON.parse(text) as { bit0?: boolean; bit1?: boolean }; } catch { return {}; } // "Bit State Not Found"
}

// Internal call from the database (signed with the vault token): push queued ban / unban bits to Apple.
// Rows are claimed, and deleted only once Apple accepted them; anything unfinished is retried.
async function syncQueue(): Promise<Response> {
  let done = 0;
  for (let round = 0; round < 10; round++) {
    const { data } = await admin.rpc('apple_bit_queue_take', { p_limit: 50 });
    const rows = (data ?? []) as { id: number; token: string; banned: boolean }[];
    if (rows.length === 0) break;
    const ok: number[] = [];
    const retry: number[] = [];
    for (const r of rows) {
      try {
        await apple('update_two_bits', r.token, { bit0: r.banned, bit1: false });
        ok.push(r.id);
      } catch (e) {
        // 400 means Apple no longer accepts this token: nothing left to do with it.
        (e instanceof Error && e.message === 'apple_400' ? ok : retry).push(r.id);
      }
    }
    if (ok.length) await admin.rpc('apple_bit_queue_ack', { p_ids: ok, p_done: true });
    if (retry.length) await admin.rpc('apple_bit_queue_ack', { p_ids: retry, p_done: false });
    done += ok.length;
    if (retry.length) break;
  }
  return json(200, { synced: done });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  if (!KEY_P8 || !KEY_ID) return json(200, { configured: false });
  const body = await req.json().catch(() => ({}));

  if (body.action === 'sync') {
    const { data: ok } = await admin.rpc('metadata_cleaner_token_ok', { p_token: req.headers.get('x-cleaner-token') ?? '' });
    if (ok !== true) return json(401, { error: 'unauthorized' });
    return syncQueue();
  }

  const { device_hash: hash, token } = body;
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash) || typeof token !== 'string' || token.length < 20 || token.length > 10000) {
    return json(400, { error: 'bad_request' });
  }
  // Only a signed-in caller's own (account, device) row can be marked verified.
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = jwt ? await admin.auth.getUser(jwt) : { data: null };
  const userId = auth?.user?.id ?? null;

  try {
    const bits = await apple('query_two_bits', token);
    if (bits.bit0) {
      await admin.rpc('device_mark_banned_by_apple', { p_device_hash: hash, p_user: userId });
      return json(200, { configured: true, banned: true });
    }
    if (userId) await admin.rpc('device_mark_apple_verified', { p_user: userId, p_device_hash: hash, p_token: token });
    const { data: bannedHere } = await admin.rpc('device_is_banned', { p_device_hash: hash });
    if (bannedHere === true) {
      await apple('update_two_bits', token, { bit0: true, bit1: false });
      return json(200, { configured: true, banned: true });
    }
    return json(200, { configured: true, banned: false });
  } catch (e) {
    // Only the error tag (e.g. apple_401) is returned: enough to tell a bad key from a bad device token.
    const tag = e instanceof Error && /^apple_\d{3}$/.test(e.message) ? e.message : 'apple_unreachable';
    return json(200, { configured: true, banned: false, error: tag });
  }
});
