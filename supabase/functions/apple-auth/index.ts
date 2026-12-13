// Sign in with Apple: link (store refresh token) and revoke (on account deletion).
// Apple App Review Guideline 5.1.1(v): deleting the account must revoke the Apple token.
//
// Secrets (set in Supabase → Edge Functions):
//   APPLE_TEAM_ID     — Apple Developer Team ID (10 chars)
//   APPLE_KEY_ID      — the Key ID of the "Sign in with Apple" key
//   APPLE_PRIVATE_KEY — contents of the .p8 key (PEM, with BEGIN/END lines)
//   APPLE_CLIENT_ID   — the app's bundle id, e.g. jo.shaneek.inzal
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const TEAM_ID = Deno.env.get('APPLE_TEAM_ID') ?? '';
const KEY_ID = Deno.env.get('APPLE_KEY_ID') ?? '';
const PRIVATE_KEY = Deno.env.get('APPLE_PRIVATE_KEY') ?? '';
const CLIENT_ID = Deno.env.get('APPLE_CLIENT_ID') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const b64url = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

function pemToDer(pem: string): Uint8Array {
  const body = pem.replace(/-----BEGIN [^-]+-----/, '').replace(/-----END [^-]+-----/, '').replace(/\s+/g, '');
  const raw = atob(body);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

// Apple client_secret: an ES256 JWT signed with the .p8 key.
async function clientSecret(): Promise<string> {
  const key = await crypto.subtle.importKey(
    'pkcs8', pemToDer(PRIVATE_KEY),
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'],
  );
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'ES256', kid: KEY_ID };
  const payload = { iss: TEAM_ID, iat: now, exp: now + 3600, aud: 'https://appleid.apple.com', sub: CLIENT_ID };
  const data = `${b64url(new TextEncoder().encode(JSON.stringify(header)))}.${b64url(new TextEncoder().encode(JSON.stringify(payload)))}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(data));
  return `${data}.${b64url(sig)}`;
}

async function appleForm(url: string, params: Record<string, string>): Promise<Response> {
  return await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  if (!TEAM_ID || !KEY_ID || !PRIVATE_KEY || !CLIENT_ID) {
    return new Response(JSON.stringify({ error: 'apple_not_configured' }), { status: 503 });
  }
  const authHeader = req.headers.get('Authorization') ?? '';
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

  // Identify the caller from their JWT.
  const { data: userData, error: userErr } = await admin.auth.getUser(authHeader.replace('Bearer ', ''));
  if (userErr || !userData?.user) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  const uid = userData.user.id;

  let body: { action?: string; code?: string };
  try { body = await req.json(); } catch { return new Response(JSON.stringify({ error: 'bad_body' }), { status: 400 }); }

  try {
    const secret = await clientSecret();

    if (body.action === 'link') {
      if (!body.code) return new Response(JSON.stringify({ error: 'no_code' }), { status: 400 });
      const res = await appleForm('https://appleid.apple.com/auth/token', {
        client_id: CLIENT_ID, client_secret: secret,
        grant_type: 'authorization_code', code: body.code,
      });
      const json = await res.json();
      if (!res.ok || !json.refresh_token) {
        return new Response(JSON.stringify({ error: 'exchange_failed' }), { status: 200 });
      }
      await admin.rpc('apple_token_store', { p_user: uid, p_refresh: json.refresh_token });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }

    if (body.action === 'revoke') {
      const { data: tok } = await admin.rpc('apple_token_take', { p_user: uid });
      if (tok) {
        await appleForm('https://appleid.apple.com/auth/revoke', {
          client_id: CLIENT_ID, client_secret: secret,
          token: tok, token_type_hint: 'refresh_token',
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }

    return new Response(JSON.stringify({ error: 'bad_action' }), { status: 400 });
  } catch (_e) {
    return new Response(JSON.stringify({ error: 'server_error' }), { status: 200 });
  }
});
