// Marks an Android phone as trusted after it proves, with hardware key attestation, that it is a
// real locked phone running the genuine Inzal app. Without this, selling and Metro Royale trades
// are refused on Android, the same as on the website.
// Secret: ANDROID_CERT_SHA256 — the SHA-256 of the app signing certificate (hex, comma separated
// if there is more than one). Until it is set this answers {configured:false} and trusts nobody.
import 'npm:reflect-metadata@0.2.2'; // must load before @peculiar/x509
import { createClient } from 'npm:@supabase/supabase-js@2';
import * as x509 from 'npm:@peculiar/x509@3.1.0';
import { verifyAttestation } from './verify.ts';

const PACKAGE = 'jo.shaneek.inzal';
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const DIGESTS = (Deno.env.get('ANDROID_CERT_SHA256') ?? '')
  .split(',').map((d) => d.trim().toLowerCase().replace(/:/g, '')).filter((d) => /^[a-f0-9]{64}$/.test(d));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Google's attestation roots and revocation list, refreshed from Google's own endpoints.
let roots: { keys: Uint8Array[]; at: number } | null = null;
let revoked: { serials: Set<string>; at: number } | null = null;

async function rootKeys(): Promise<Uint8Array[]> {
  if (roots && Date.now() - roots.at < 24 * 3600_000) return roots.keys;
  const res = await fetch('https://android.googleapis.com/attestation/root');
  if (!res.ok) throw new Error('roots');
  const pems = (await res.json()) as string[];
  const keys = pems.map((p) => new Uint8Array(new x509.X509Certificate(p).publicKey.rawData));
  if (keys.length === 0) throw new Error('roots');
  roots = { keys, at: Date.now() };
  return keys;
}

async function revokedSerials(): Promise<Set<string>> {
  if (revoked && Date.now() - revoked.at < 3600_000) return revoked.serials;
  const res = await fetch('https://android.googleapis.com/attestation/status', { headers: { 'Cache-Control': 'max-age=0' } });
  if (!res.ok) throw new Error('status');
  const body = (await res.json()) as { entries?: Record<string, unknown> };
  const serials = new Set(Object.keys(body.entries ?? {}).map((s) => s.toLowerCase().replace(/^0+/, '')));
  revoked = { serials, at: Date.now() };
  return serials;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  if (DIGESTS.length === 0) return json(200, { configured: false, trusted: false });

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(jwt);
  if (!auth?.user) return json(401, { error: 'auth' });

  const { device_hash: hash, nonce, chain } = await req.json().catch(() => ({}));
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash) || typeof nonce !== 'string' || nonce.length > 100
      || !Array.isArray(chain) || chain.some((c: unknown) => typeof c !== 'string' || c.length > 20000)) {
    return json(400, { error: 'bad_request' });
  }

  let failure: string | null;
  try {
    const challenge = Uint8Array.from(atob(nonce), (c) => c.charCodeAt(0));
    failure = await verifyAttestation(chain, challenge, {
      packageName: PACKAGE, signatureDigests: DIGESTS, rootKeys: await rootKeys(), revokedSerials: await revokedSerials(),
    });
  } catch {
    failure = 'unverifiable';
  }
  if (failure) return json(200, { configured: true, trusted: false, error: failure });

  const { data: marked } = await admin.rpc('device_mark_android_attested', {
    p_user: auth.user.id, p_device_hash: hash, p_nonce: nonce,
  });
  return json(200, { configured: true, trusted: marked === true, error: marked === true ? undefined : 'challenge' });
});
