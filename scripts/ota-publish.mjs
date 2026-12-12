// Publishes the exported update in ./dist to Inzal's own update server (Supabase edge function `ota`).
// Runs inside GitHub Actions only: it proves who it is with the run's OIDC token, so no secret is stored.
// The server checks the token, stores the files, and signs the manifest with a key that never leaves it.
// DRY_RUN=1 builds the manifest and prints a summary without sending anything.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SERVER = 'https://dliyimzbwjzokspgaxcv.supabase.co/functions/v1/ota';
const FILES = 'https://dliyimzbwjzokspgaxcv.supabase.co/storage/v1/object/public/ota/';
const DIST = process.env.OTA_DIST ?? 'dist';
const DRY = process.env.DRY_RUN === '1';
const runtimeVersion = process.env.OTA_RUNTIME_VERSION;
if (!runtimeVersion) throw new Error('OTA_RUNTIME_VERSION is not set');

const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  ttf: 'font/ttf', otf: 'font/otf', json: 'application/json', mp4: 'video/mp4', mp3: 'audio/mpeg', wav: 'audio/wav',
};

/** One file of the update: where it goes on the server and how the phone checks it. */
function describe(file, ext, folder) {
  const bytes = fs.readFileSync(path.join(DIST, file));
  const sha = crypto.createHash('sha256').update(bytes);
  const hex = crypto.createHash('sha256').update(bytes).digest('hex');
  const cleanExt = String(ext).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
  const remote = `${folder}/${hex}${cleanExt ? `.${cleanExt}` : ''}`;
  return {
    bytes, remote,
    contentType: folder === 'bundles' ? 'application/javascript' : MIME[cleanExt] ?? 'application/octet-stream',
    entry: {
      hash: sha.digest('base64url'),
      key: crypto.createHash('md5').update(bytes).digest('hex'),
      contentType: folder === 'bundles' ? 'application/javascript' : MIME[cleanExt] ?? 'application/octet-stream',
      ...(folder === 'assets' ? { fileExtension: `.${cleanExt}` } : {}),
      url: FILES + remote,
    },
  };
}

async function token() {
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const bearer = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !bearer) throw new Error('No GitHub OIDC token: the job needs `permissions: id-token: write`.');
  const res = await fetch(`${url}&audience=inzal-ota`, { headers: { Authorization: `Bearer ${bearer}` } });
  if (!res.ok) throw new Error(`OIDC token request failed: ${res.status}`);
  return (await res.json()).value;
}

async function send(file, auth) {
  // Files are named by their content, so one that is already there never needs sending again.
  const have = await fetch(FILES + file.remote, { method: 'HEAD' });
  if (have.ok) return false;
  const res = await fetch(`${SERVER}/upload?path=${encodeURIComponent(file.remote)}`, {
    method: 'POST', headers: { Authorization: `Bearer ${auth}`, 'Content-Type': file.contentType }, body: file.bytes,
  });
  if (!res.ok) throw new Error(`Upload of ${file.remote} failed: ${res.status} ${await res.text()}`);
  return true;
}

const meta = JSON.parse(fs.readFileSync(path.join(DIST, 'metadata.json'), 'utf8')).fileMetadata.ios;
const bundle = describe(meta.bundle, 'hbc', 'bundles');
const assets = meta.assets.map((a) => describe(a.path, a.ext, 'assets'));
const expoClient = JSON.parse(fs.readFileSync(path.join(DIST, 'expoConfig.json'), 'utf8'));
const manifest = {
  id: crypto.randomUUID(), platform: 'ios', runtimeVersion,
  launchAsset: bundle.entry, assets: assets.map((a) => a.entry), expoClient,
  message: (process.env.OTA_MESSAGE ?? '').slice(0, 300),
};
const mb = (n) => (n / 1024 / 1024).toFixed(1);
console.log(`Update ${manifest.id} for runtime ${runtimeVersion}: bundle ${mb(bundle.bytes.length)} MB, ${assets.length} assets.`);

if (DRY) {
  console.log(JSON.stringify({ ...manifest, assets: manifest.assets.slice(0, 2), expoClient: Object.keys(expoClient) }, null, 2));
  process.exit(0);
}

let auth = await token();
let sent = 0;
const queue = [bundle, ...assets];
for (let i = 0; i < queue.length; i += 6) {
  if (i > 0 && i % 60 === 0) auth = await token(); // tokens are short-lived
  const results = await Promise.all(queue.slice(i, i + 6).map((f) => send(f, auth)));
  sent += results.filter(Boolean).length;
}
console.log(`Sent ${sent} new files (${queue.length - sent} were already on the server).`);

auth = await token();
const res = await fetch(`${SERVER}/commit`, {
  method: 'POST', headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' }, body: JSON.stringify(manifest),
});
if (!res.ok) throw new Error(`Publishing failed: ${res.status} ${await res.text()}`);

// Read it back the way a phone does and make sure the signed answer is there.
const check = await fetch(`${SERVER}/manifest`, {
  headers: { 'expo-platform': 'ios', 'expo-runtime-version': runtimeVersion, 'expo-protocol-version': '1' },
});
const served = check.ok ? await check.json() : null;
if (served?.id !== manifest.id || !check.headers.get('expo-signature')) throw new Error('The server is not serving the new update.');
console.log('Published and served with a signature.');
