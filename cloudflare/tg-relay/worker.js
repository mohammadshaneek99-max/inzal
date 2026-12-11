// Inzal Telegram video relay — Cloudflare Worker (free plan; Cloudflare does not bill bandwidth).
//
// The app never talks to Telegram (blocked in Jordan and Iraq). It asks this Worker, which fetches
// the video from Telegram and streams it back with byte ranges so the iPhone player can seek.
//
//   GET /v/<listing-uuid>                                  a listing's video (public, like the listing)
//   GET /d/<draft-uuid>?f=<file_id>&s=<bytes>&exp=<unix>&sig=<hex>   a draft's video, link signed by the
//                                                          telegram-bot edge function (30 minutes)
//
// Settings (Cloudflare dashboard → Worker → Settings → Variables):
//   TELEGRAM_BOT_TOKEN   secret (Encrypt) — the owner types it; never shared in chat
//   SUPABASE_URL         plain text: https://dliyimzbwjzokspgaxcv.supabase.co
//   SUPABASE_ANON_KEY    plain text: the public anon key (same one inside the app)

const MAX = 20 * 1024 * 1024; // Telegram Bot API download limit
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'range',
  'Access-Control-Expose-Headers': 'content-range, content-length, accept-ranges',
};
const text = (status, body) => new Response(body, { status, headers: { ...CORS, 'Content-Type': 'text/plain' } });

async function hmacHex(key, message) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function listingFileId(env, listing) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/listing_tg_video`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_listing: listing }),
    cf: { cacheTtl: 300 },
  });
  if (!r.ok) return null;
  const rows = await r.json().catch(() => null);
  const v = Array.isArray(rows) && rows[0] ? rows[0].file_id : null;
  return typeof v === 'string' && v ? v : null;
}

function parseRange(h, size) {
  const m = h && h.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? [start, end] : null;
}

async function relay(env, req, fileId, cache) {
  const info = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getFile`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file_id: fileId }),
  }).then((r) => r.json()).catch(() => null);
  if (!info || !info.ok || !info.result || !info.result.file_path) return text(404, 'video unavailable');
  if (Number(info.result.file_size || 0) > MAX) return text(413, 'video too large');

  const range = req.headers.get('Range');
  const up = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${info.result.file_path}`, {
    headers: range ? { Range: range } : {},
  });
  if (!up.ok || !up.body) return text(502, 'upstream error');
  const base = { ...CORS, 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': cache };

  if (up.status === 206 || !range) {
    const h = { ...base };
    for (const k of ['content-length', 'content-range']) { const v = up.headers.get(k); if (v) h[k] = v; }
    return new Response(up.body, { status: up.status, headers: h });
  }
  // Telegram ignored Range: cut the slice here (files are at most 20 MB).
  const all = new Uint8Array(await up.arrayBuffer());
  const r = parseRange(range, all.length);
  if (!r) return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${all.length}` } });
  return new Response(all.subarray(r[0], r[1] + 1), {
    status: 206,
    headers: { ...base, 'Content-Range': `bytes ${r[0]}-${r[1]}/${all.length}`, 'Content-Length': String(r[1] - r[0] + 1) },
  });
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (req.method !== 'GET' && req.method !== 'HEAD') return text(405, 'method');
    if (!env.TELEGRAM_BOT_TOKEN || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return text(503, 'not configured');
    const url = new URL(req.url);
    const [, kind, id] = url.pathname.split('/');

    if (kind === 'v' && UUID.test(id || '')) {
      const fileId = await listingFileId(env, id);
      return fileId ? relay(env, req, fileId, 'public, max-age=3600') : text(404, 'not found');
    }
    if (kind === 'd' && UUID.test(id || '')) {
      const f = url.searchParams.get('f') || '';
      const exp = Number(url.searchParams.get('exp') || 0);
      const size = url.searchParams.get('s') || '';
      const sig = url.searchParams.get('sig') || '';
      if (!f || exp < Date.now() / 1000) return text(403, 'expired');
      if (!same(sig, await hmacHex(env.TELEGRAM_BOT_TOKEN, `draft:${id}:${f}:${size}:${exp}`))) return text(403, 'forbidden');
      return relay(env, req, f, 'private, max-age=600');
    }
    return text(404, 'not found');
  },
};
