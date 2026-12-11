// Keeps Apple DeviceCheck in step with Inzal's device bans.
// The app sends its device hash and a fresh DeviceCheck token on launch:
//   * if Apple already marks the device as banned (bit0), the device hash is banned here too,
//     even after a reinstall or a full erase gave the phone a new keychain ID;
//   * if the device hash is banned here but not yet at Apple, bit0 is set at Apple.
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

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  if (!KEY_P8 || !KEY_ID) return json(200, { configured: false });
  const { device_hash: hash, token } = await req.json().catch(() => ({}));
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash) || typeof token !== 'string' || token.length < 20) {
    return json(400, { error: 'bad_request' });
  }
  try {
    const bits = await apple('query_two_bits', token);
    // Apple accepted the token, so this is a real iPhone running the real app.
    await admin.rpc('device_mark_apple_verified', { p_device_hash: hash });
    if (bits.bit0) {
      await admin.rpc('device_mark_banned_by_apple', { p_device_hash: hash });
      return json(200, { configured: true, banned: true });
    }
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
