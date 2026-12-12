// Over-the-air updates for the Inzal app, served from this project (no outside service).
//
//   GET  /ota/manifest      the phone asks for the newest update of its runtime version. The answer is
//                           the stored manifest with its RSA signature; the app refuses anything that is
//                           not signed by the certificate built into it.
//   GET  /ota/native        the runtime version of the last store build (public, read by the workflow).
//   GET  /ota/certificate   the public signing certificate.
//   POST /ota/upload?path=  a bundle or picture of an update            } only the repository's own
//   POST /ota/commit        the manifest of an update: signed here      } GitHub workflows on main
//   POST /ota/native        records the runtime of a new store build    } (GitHub OIDC token, no secret)
//   POST /ota/init          database only: creates the signing key once. The private key is written
//                           straight to the vault and is never returned to anyone.
import 'npm:reflect-metadata@0.2.2'; // must load before @peculiar/x509
import { createClient } from 'npm:@supabase/supabase-js@2';
import * as x509 from 'npm:@peculiar/x509@3.1.0';
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5.9.6';

const URL_BASE = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(URL_BASE, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const REPO = 'mohammadshaneek99-max/inzal';
const WORKFLOWS = [
  `${REPO}/.github/workflows/ota.yml@refs/heads/main`,
  `${REPO}/.github/workflows/testflight.yml@refs/heads/main`,
];
const AUDIENCE = 'inzal-ota';
const ASSET_BASE = `${URL_BASE}/storage/v1/object/public/ota/`;
const ASSET_PATH = /^(bundles|assets)\/[a-f0-9]{16,64}(\.[a-z0-9]{1,8})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;
const MAX_FILE = 30 * 1024 * 1024;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const b64 = (bytes: Uint8Array) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ---------------------------------------------------------------------------- who is calling
const githubKeys = createRemoteJWKSet(new URL('https://token.actions.githubusercontent.com/.well-known/jwks'));

/** A run of one of this repository's own workflows on main, proven by GitHub's signed OIDC token. */
async function fromWorkflow(req: Request): Promise<{ sha: string } | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, githubKeys, {
      issuer: 'https://token.actions.githubusercontent.com', audience: AUDIENCE,
    });
    if (payload.repository !== REPO || payload.ref !== 'refs/heads/main') return null;
    if (!WORKFLOWS.includes(String(payload.workflow_ref))) return null;
    return { sha: String(payload.sha ?? '') };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------- signing
let signingKey: CryptoKey | null = null;
async function sign(text: string): Promise<string> {
  if (!signingKey) {
    const { data } = await admin.rpc('ota_key_get');
    if (typeof data !== 'string' || !data) throw new Error('no_signing_key');
    signingKey = await crypto.subtle.importKey('pkcs8', unb64(data), RSA, false, ['sign']);
  }
  return b64(new Uint8Array(await crypto.subtle.sign(RSA, signingKey, new TextEncoder().encode(text))));
}

/** Creates the key pair once. The private key goes to the vault; only the certificate is returned. */
async function init(): Promise<Response> {
  const { data: existing } = await admin.rpc('ota_config_get', { p_key: 'certificate' });
  if (existing) return json(200, { created: false });
  const alg = { ...RSA, publicExponent: new Uint8Array([1, 0, 1]), modulusLength: 2048 };
  const keys = await crypto.subtle.generateKey(alg, true, ['sign', 'verify']);
  const notBefore = new Date(Date.now() - 24 * 3600_000);
  const notAfter = new Date(notBefore.getTime() + 20 * 365 * 24 * 3600_000);
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: '01', name: 'CN=Inzal OTA', notBefore, notAfter, signingAlgorithm: alg, keys,
    extensions: [
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
      new x509.ExtendedKeyUsageExtension(['1.3.6.1.5.5.7.3.3'], true), // code signing
    ],
  });
  const pkcs8 = b64(new Uint8Array(await crypto.subtle.exportKey('pkcs8', keys.privateKey)));
  const { data: stored, error } = await admin.rpc('ota_key_store', { p_private_pkcs8: pkcs8, p_certificate: cert.toString('pem') });
  if (error) return json(500, { error: 'store_failed' });
  return json(200, { created: stored === true });
}

// ---------------------------------------------------------------------------- phone
async function manifest(req: Request, url: URL): Promise<Response> {
  const platform = req.headers.get('expo-platform') ?? url.searchParams.get('platform') ?? '';
  const runtime = req.headers.get('expo-runtime-version') ?? url.searchParams.get('runtime-version') ?? '';
  if (platform !== 'ios' && platform !== 'android') return json(400, { error: 'platform' });
  if (!runtime || runtime.length > 100) return json(400, { error: 'runtime_version' });
  const common = { 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'private, max-age=0' };
  const { data, error } = await admin.rpc('ota_latest', { p_platform: platform, p_runtime: runtime });
  if (error) return json(500, { error: 'lookup_failed' });
  const row = (data ?? [])[0] as { id: string; manifest: string; signature: string } | undefined;
  if (!row) return new Response(null, { status: 204, headers: common });
  return new Response(row.manifest, {
    status: 200,
    headers: {
      ...common, 'content-type': 'application/json; charset=utf-8',
      'expo-signature': `sig="${row.signature}", keyid="main", alg="rsa-v1_5-sha256"`,
    },
  });
}

// ---------------------------------------------------------------------------- publishing
type Asset = { hash: string; key: string; contentType: string; fileExtension?: string; url: string };
const okAsset = (a: any): a is Asset =>
  a && typeof a.hash === 'string' && /^[A-Za-z0-9_-]{43}$/.test(a.hash) && typeof a.key === 'string' && a.key.length <= 100
  && typeof a.contentType === 'string' && a.contentType.length <= 100
  && (a.fileExtension === undefined || /^\.[a-z0-9]{1,8}$/i.test(a.fileExtension))
  && typeof a.url === 'string' && a.url.startsWith(ASSET_BASE) && ASSET_PATH.test(a.url.slice(ASSET_BASE.length));

async function upload(req: Request, url: URL): Promise<Response> {
  const path = url.searchParams.get('path') ?? '';
  if (!ASSET_PATH.test(path)) return json(400, { error: 'path' });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_FILE) return json(413, { error: 'size' });
  const { error } = await admin.storage.from('ota').upload(path, bytes, {
    contentType: req.headers.get('content-type') ?? 'application/octet-stream', upsert: true,
    cacheControl: '31536000',
  });
  if (error) return json(500, { error: 'upload_failed', detail: error.message });
  return json(200, { url: ASSET_BASE + path });
}

async function commit(req: Request, sha: string): Promise<Response> {
  const body = await req.json().catch(() => null);
  if (!body || !UUID.test(body.id ?? '') || (body.platform !== 'ios' && body.platform !== 'android')
      || typeof body.runtimeVersion !== 'string' || !body.runtimeVersion || body.runtimeVersion.length > 100
      || !okAsset(body.launchAsset) || !Array.isArray(body.assets) || body.assets.length > 2000 || !body.assets.every(okAsset)) {
    return json(400, { error: 'bad_manifest' });
  }
  const text = JSON.stringify({
    id: body.id, createdAt: new Date().toISOString(), runtimeVersion: body.runtimeVersion,
    launchAsset: body.launchAsset, assets: body.assets, metadata: {},
    extra: { expoClient: body.expoClient ?? {} },
  });
  let signature: string;
  try { signature = await sign(text); } catch { return json(503, { error: 'no_signing_key' }); }
  const { error } = await admin.rpc('ota_commit', {
    p_id: body.id, p_platform: body.platform, p_runtime: body.runtimeVersion, p_manifest: text, p_signature: signature,
    p_git_sha: sha, p_message: typeof body.message === 'string' ? body.message : null,
  });
  if (error) return json(500, { error: 'commit_failed', detail: error.message });
  return json(200, { id: body.id });
}

// ---------------------------------------------------------------------------- entry
Deno.serve(async (req) => {
  const url = new URL(req.url);
  const parts = url.pathname.split('/').filter(Boolean);
  const route = parts[parts.indexOf('ota') + 1] ?? '';

  if (req.method === 'GET') {
    if (route === 'manifest') return manifest(req, url);
    if (route === 'native') {
      const { data } = await admin.rpc('ota_config_get', { p_key: 'native_runtime_ios' });
      return json(200, { runtimeVersion: data ?? null });
    }
    if (route === 'certificate') {
      const { data } = await admin.rpc('ota_config_get', { p_key: 'certificate' });
      return data ? new Response(String(data), { headers: { 'Content-Type': 'application/x-pem-file' } }) : json(404, { error: 'not_found' });
    }
    return json(404, { error: 'not_found' });
  }
  if (req.method !== 'POST') return json(405, { error: 'method' });

  if (route === 'init') {
    const { data: ok } = await admin.rpc('metadata_cleaner_token_ok', { p_token: req.headers.get('x-cleaner-token') ?? '' });
    return ok === true ? init() : json(401, { error: 'unauthorized' });
  }

  const run = await fromWorkflow(req);
  if (!run) return json(401, { error: 'unauthorized' });
  if (route === 'upload') return upload(req, url);
  if (route === 'commit') return commit(req, run.sha);
  if (route === 'native') {
    const body = await req.json().catch(() => null);
    if (typeof body?.runtimeVersion !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(body.runtimeVersion)) return json(400, { error: 'runtime_version' });
    await admin.rpc('ota_config_set', { p_key: 'native_runtime_ios', p_value: body.runtimeVersion });
    await admin.rpc('ota_config_set', { p_key: 'native_git_sha_ios', p_value: run.sha });
    return json(200, { ok: true });
  }
  return json(404, { error: 'not_found' });
});
