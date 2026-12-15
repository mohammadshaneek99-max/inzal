// Sends one in-app notification as an iOS push, straight to Apple (APNs over HTTP/2).
// Called by the notifications_push trigger (pg_net) with { notification_id }.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   APNS_KEY_P8   full text of AuthKey_XXXXXXXXXX.p8 (BEGIN/END lines included)
//   APNS_KEY_ID   the 10-character Key ID
//   APNS_TEAM_ID  optional, defaults to the Inzal team
// Without the key the function does nothing and says so; the in-app notification still exists.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { describeIn } from './text.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const TEAM_ID = Deno.env.get('APNS_TEAM_ID') ?? 'TM4F2HT4N6';
const KEY_ID = Deno.env.get('APNS_KEY_ID') ?? '';
const KEY_P8 = Deno.env.get('APNS_KEY_P8') ?? '';
const TOPIC = Deno.env.get('APNS_BUNDLE_ID') ?? 'jo.shaneek.inzal';
const HOSTS = { production: 'https://api.push.apple.com', sandbox: 'https://api.sandbox.push.apple.com' } as const;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = new TextEncoder();

// Apple accepts the same provider token for up to an hour; refresh it well before that.
let cached: { jwt: string; at: number } | null = null;
async function providerToken(): Promise<string> {
  if (cached && Date.now() - cached.at < 40 * 60_000) return cached.jwt;
  const der = Uint8Array.from(atob(KEY_P8.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const iat = Math.floor(Date.now() / 1000);
  const head = b64url(enc.encode(JSON.stringify({ alg: 'ES256', kid: KEY_ID })));
  const body = b64url(enc.encode(JSON.stringify({ iss: TEAM_ID, iat })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`)));
  cached = { jwt: `${head}.${body}.${b64url(sig)}`, at: Date.now() };
  return cached.jwt;
}

type Payload = { kind: string; payload: Record<string, unknown>; badge: number; tokens: { token: string; env: 'production' | 'sandbox'; lang?: string }[] };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const { data: ok } = await admin.rpc('metadata_cleaner_token_ok', { p_token: req.headers.get('x-cleaner-token') ?? '' });
  if (ok !== true) return json(401, { error: 'unauthorized' });
  if (!KEY_P8 || !KEY_ID) return json(200, { skipped: 'apns_key_not_set' });

  const { notification_id } = await req.json().catch(() => ({}));
  if (!Number.isInteger(notification_id)) return json(400, { error: 'notification_id' });
  const { data, error } = await admin.rpc('push_payload', { p_notification_id: notification_id });
  if (error || !data) return json(404, { error: 'not_found' });
  const p = data as Payload;
  if (!p.tokens.length) return json(200, { sent: 0 });

  // Each phone gets the text in the language it shows the app in.
  const messageIn = (lang: string) => {
    const text = describeIn(lang, p.kind, p.payload ?? {});
    return JSON.stringify({
      // Inzal's own two-tone bell, bundled in the app (assets/sounds/inzal.wav). A build without the file plays the system sound.
      aps: { alert: { title: text.title, body: text.body }, sound: 'inzal.wav', badge: p.badge, 'thread-id': p.kind },
      href: text.href,
    });
  };

  let jwt: string;
  try { jwt = await providerToken(); } catch { return json(500, { error: 'bad_apns_key' }); }

  const dead: string[] = [];
  let sent = 0;
  await Promise.all(p.tokens.map(async ({ token, env, lang }) => {
    try {
      const res = await fetch(`${HOSTS[env] ?? HOSTS.production}/3/device/${token}`, {
        method: 'POST',
        headers: {
          authorization: `bearer ${jwt}`, 'apns-topic': TOPIC, 'apns-push-type': 'alert', 'apns-priority': '10',
          'content-type': 'application/json',
        },
        body: messageIn(lang ?? 'ar'),
      });
      if (res.ok) { sent++; return; }
      const reason = (await res.json().catch(() => ({}))).reason ?? '';
      // Apple says this device will never accept pushes again: forget the token.
      if (res.status === 410 || ['BadDeviceToken', 'Unregistered', 'DeviceTokenNotForTopic'].includes(reason)) dead.push(token);
      else console.error('apns', res.status, reason);
    } catch (e) {
      console.error('apns_fetch', String(e));
    }
  }));
  if (dead.length) await admin.rpc('push_drop_tokens', { p_tokens: dead });
  return json(200, { sent, dropped: dead.length });
});
