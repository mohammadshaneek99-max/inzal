// Telegram bot for Inzal sellers, and the video relay the app plays Telegram videos through.
//
//   POST (from Telegram)   webhook: linking with a one-time code, ads → private drafts.
//                          Checked with the secret_token Telegram sends back on every call.
//   POST {action:'setup'}  admin only (MFA): registers the webhook, commands and description.
//   POST {action:'draft_video_link', draft}   seller only: a signed 30-minute link to preview a draft video.
//   GET  ?listing=<uuid>                      a listing's video (public, like the listing itself).
//   GET  ?draft=<uuid>&u=<owner>&exp=<ts>&sig=<hex>   a draft's video, with a link from draft_video_link.
//
// The phone app never talks to Telegram (it is blocked in Jordan and Iraq): everything goes through here.
// Secret: TELEGRAM_BOT_TOKEN (set by the owner in Supabase Secrets). Every other secret is derived from it.
import { createClient } from 'npm:@supabase/supabase-js@2';

const TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const URL_BASE = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(URL_BASE, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const TG = `https://api.telegram.org/bot${TOKEN}`;
const TG_FILE = `https://api.telegram.org/file/bot${TOKEN}`;
const MAX_PHOTO = 5 * 1024 * 1024; // listing-media bucket limit
const MAX_RELAY = 20 * 1024 * 1024; // Bot API getFile limit
const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, range',
  'Access-Control-Expose-Headers': 'content-range, content-length, accept-ranges',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// ---------------------------------------------------------------------------- crypto helpers
const enc = new TextEncoder();
async function hmacHex(message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(TOKEN), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}
const webhookSecret = () => hmacHex('inzal-telegram-webhook');
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------- Telegram API
async function tg(method: string, body: Record<string, unknown>) {
  const r = await fetch(`${TG}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({ ok: false }));
  return data as { ok: boolean; result?: any; description?: string };
}
const say = (chatId: number, text: string) => tg('sendMessage', { chat_id: chatId, text, disable_web_page_preview: true });

async function fileUrl(fileId: string): Promise<{ url: string; size: number } | null> {
  const r = await tg('getFile', { file_id: fileId });
  if (!r.ok || !r.result?.file_path) return null;
  return { url: `${TG_FILE}/${r.result.file_path}`, size: Number(r.result.file_size ?? 0) };
}

// ---------------------------------------------------------------------------- texts
const T = {
  howToLink: 'أهلاً! هاد بوت «إنزال - وصلك مضمون» للتجار.\nعشان تربط متجرك: افتح تطبيق إنزال ← لوحة البائع ← «ربط تليجرام»، واكبس الزر. الرابط صالح 15 دقيقة.',
  badCode: 'الرابط منتهي أو مستعمل. افتح التطبيق ← لوحة البائع ← «ربط تليجرام» واطلب رابط جديد.',
  linked: (store: string) => `تم ربط متجر «${store}» ✅\n\nهلأ ابعتلي أو حوّللي إعلاناتك (نص، صور، فيديو) وبتوصلك بالتطبيق كمسودات. بتفتحها من: لوحة البائع ← مسودات تليجرام، بتراجعها وبتحط السعر وبتنشر.\n\nالأوامر: /help المساعدة • /unlink فك الربط`,
  help: 'ابعتلي الإعلان زي ما هو: نص وصور وفيديو، أو حوّله من قناتك. كل إعلان بيصير مسودة بالتطبيق.\n\n• الصور: لحد 15 صورة للإعلان.\n• الفيديو: ابعته كفيديو (مش كملف) عشان تليجرام يضغطه. الحد حالياً 20 ميغا.\n• الرسائل اللي بتكتبها ورا بعض خلال دقيقتين بتنضم لنفس المسودة.\n\nبعدين افتح التطبيق ← لوحة البائع ← مسودات تليجرام.\n/unlink لفك ربط المتجر.',
  notLinked: 'هالحساب مش مربوط بمتجر، أو المتجر موقوف. افتح التطبيق ← لوحة البائع ← «ربط تليجرام».',
  unlinked: 'تم فك الربط. بتقدر تربط من جديد من التطبيق.',
  draft: (photos: number, video: boolean) => `وصلت المسودة ✅${photos ? ` • ${photos} صورة` : ''}${video ? ' • فيديو' : ''}\nكمّلها من التطبيق: لوحة البائع ← مسودات تليجرام.`,
  draftLimit: 'عندك 30 مسودة مش منشورة. انشر أو احذف من التطبيق وبعدين ابعت.',
  videoTooBig: (mb: number) => `الفيديو حجمه ${mb} ميغا، والحد حالياً 20 ميغا، فما انضاف للمسودة. ابعته كفيديو مش كملف (تليجرام بيضغطه)، أو قصّره، أو حط رابط يوتيوب/تيك توك بالتطبيق.`,
  photoTooBig: 'في صورة أكبر من 5 ميغا ما انضافت. ابعتها كصورة مش كملف.',
  failed: 'صار خطأ وما انحفظت الرسالة. جرّب مرة ثانية بعد شوي.',
};

// ---------------------------------------------------------------------------- webhook
async function savePhoto(ownerId: string, fileId: string, uniqueId: string, ext: string): Promise<string | null> {
  const f = await fileUrl(fileId);
  if (!f || f.size > MAX_PHOTO) return null;
  const r = await fetch(f.url);
  if (!r.ok) return null;
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > MAX_PHOTO) return null;
  const safeId = uniqueId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || crypto.randomUUID();
  const path = `${ownerId}/tg/${safeId}.${ext}`;
  const contentType = Object.keys(IMAGE_TYPES).find((k) => IMAGE_TYPES[k] === ext) ?? 'image/jpeg';
  const { error } = await admin.storage.from('listing-media').upload(path, bytes, { contentType, upsert: true });
  return error ? null : path;
}

async function onMessage(msg: any) {
  const chatId: number = msg.chat?.id;
  if (!chatId || msg.chat?.type !== 'private') return;
  const text: string = (msg.text ?? msg.caption ?? '').toString();

  if (msg.text && text.startsWith('/')) {
    const [cmd, arg] = text.trim().split(/\s+/, 2);
    if (cmd === '/start' || cmd.startsWith('/start@')) {
      if (arg) {
        const { data: store } = await admin.rpc('bot_link', { p_code: arg, p_chat_id: chatId, p_username: msg.from?.username ?? null });
        await say(chatId, store ? T.linked(store as string) : T.badCode);
        return;
      }
      const { data: linked } = await admin.rpc('bot_chat_store', { p_chat_id: chatId });
      await say(chatId, linked?.length ? T.help : T.howToLink);
      return;
    }
    if (cmd === '/unlink') { await admin.rpc('bot_unlink_chat', { p_chat_id: chatId }); await say(chatId, T.unlinked); return; }
    if (cmd === '/help') { await say(chatId, T.help); return; }
  }

  const { data: rows } = await admin.rpc('bot_chat_store', { p_chat_id: chatId });
  const store = rows?.[0] as { store_id: string; owner_id: string } | undefined;
  if (!store) { await say(chatId, T.notLinked); return; }

  let photoPath: string | null = null;
  let photoFailed = false;
  if (Array.isArray(msg.photo) && msg.photo.length) {
    const big = msg.photo[msg.photo.length - 1];
    photoPath = await savePhoto(store.owner_id, big.file_id, big.file_unique_id, 'jpg');
    photoFailed = !photoPath;
  } else if (msg.document && IMAGE_TYPES[msg.document.mime_type]) {
    if (Number(msg.document.file_size ?? 0) > MAX_PHOTO) photoFailed = true;
    else {
      photoPath = await savePhoto(store.owner_id, msg.document.file_id, msg.document.file_unique_id, IMAGE_TYPES[msg.document.mime_type]);
      photoFailed = !photoPath;
    }
  }

  let video: Record<string, unknown> | null = null;
  const v = msg.video ?? (msg.document?.mime_type?.startsWith('video/') ? msg.document : null);
  if (v) {
    const bytes = Number(v.file_size ?? 0);
    if (bytes > MAX_RELAY) await say(chatId, T.videoTooBig(Math.round(bytes / 1024 / 1024)));
    else video = { file_id: v.file_id, seconds: v.duration ?? null, bytes: bytes || null, vertical: v.height && v.width ? v.height > v.width : null };
  }
  if (photoFailed) await say(chatId, T.photoTooBig);
  if (!photoPath && !video && !text.trim()) return;

  const forwarded = !!(msg.forward_origin ?? msg.forward_from ?? msg.forward_from_chat ?? msg.forward_date);
  const { data, error } = await admin.rpc('bot_add_draft', {
    p_chat_id: chatId, p_media_group: msg.media_group_id ?? null, p_body: text || null,
    p_photo_path: photoPath, p_video: video, p_merge: !forwarded && !msg.media_group_id,
  });
  if (error) {
    const hint = (error as { hint?: string }).hint;
    await say(chatId, hint === 'draft_limit' ? T.draftLimit : hint === 'telegram_not_linked' ? T.notLinked : T.failed);
    return;
  }
  const r = data?.[0] as { created: boolean; photos: number } | undefined;
  if (r?.created) await say(chatId, T.draft(r.photos, !!video));
}

// ---------------------------------------------------------------------------- admin setup
async function setup(req: Request) {
  const auth = req.headers.get('Authorization') ?? '';
  const asUser = createClient(URL_BASE, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false }, global: { headers: { Authorization: auth } },
  });
  const { data: ok, error } = await asUser.rpc('admin_telegram_check');
  if (error || ok !== true) return json(403, { error: 'admin_only' });

  const me = await tg('getMe', {});
  if (!me.ok) return json(400, { error: 'bad_token', detail: me.description });
  const hook = await tg('setWebhook', {
    url: `${URL_BASE}/functions/v1/telegram-bot`, secret_token: await webhookSecret(),
    allowed_updates: ['message'], drop_pending_updates: true, max_connections: 20,
  });
  if (!hook.ok) return json(400, { error: 'webhook_failed', detail: hook.description });
  await tg('setMyCommands', { commands: [
    { command: 'help', description: 'كيف بنشر إعلاناتي' },
    { command: 'unlink', description: 'فك ربط المتجر' },
  ] });
  await tg('setMyDescription', { description: 'بوت «إنزال - وصلك مضمون» للتجار: حوّل إعلاناتك هون وبتوصلك مسودات بالتطبيق.' });
  await admin.rpc('bot_set_username', { p_username: me.result.username });
  return json(200, { username: me.result.username });
}

async function draftVideoLink(req: Request, draft: string) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: u } = await admin.auth.getUser(token);
  if (!u?.user || !UUID.test(draft)) return json(403, { error: 'forbidden' });
  const { data: fileId } = await admin.rpc('bot_draft_video', { p_draft: draft, p_owner: u.user.id });
  if (!fileId) return json(404, { error: 'not_found' });
  const exp = Math.floor(Date.now() / 1000) + 30 * 60;
  const owner = u.user.id;
  const sig = await hmacHex(`draft:${draft}:${owner}:${exp}`);
  return json(200, { url: `${URL_BASE}/functions/v1/telegram-bot?draft=${draft}&u=${owner}&exp=${exp}&sig=${sig}` });
}

// ---------------------------------------------------------------------------- video relay
function parseRange(h: string | null, size: number): [number, number] | null {
  const m = h?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null;
  let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  let end = m[1] && m[2] ? Number(m[2]) : size - 1;
  if (!m[1]) end = size - 1;
  end = Math.min(end, size - 1);
  if (start > end || start >= size) return null;
  return [start, end];
}

async function relay(req: Request, fileId: string, cache: string) {
  const f = await fileUrl(fileId);
  if (!f) return new Response('video unavailable', { status: 404, headers: CORS });
  if (f.size > MAX_RELAY) return new Response('video too large', { status: 413, headers: CORS });
  const range = req.headers.get('Range');
  const up = await fetch(f.url, { headers: range ? { Range: range } : {} });
  if (!up.ok || !up.body) return new Response('upstream error', { status: 502, headers: CORS });
  const base = { ...CORS, 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': cache };

  if (up.status === 206 || !range) {
    const h: Record<string, string> = { ...base };
    for (const k of ['content-length', 'content-range']) { const v = up.headers.get(k); if (v) h[k] = v; }
    return new Response(up.body, { status: up.status, headers: h });
  }
  // Telegram ignored the Range header: serve the requested slice ourselves (files are ≤ 20 MB).
  const all = new Uint8Array(await up.arrayBuffer());
  const r = parseRange(range, all.length);
  if (!r) return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${all.length}` } });
  const [s, e] = r;
  return new Response(all.slice(s, e + 1), {
    status: 206, headers: { ...base, 'Content-Range': `bytes ${s}-${e}/${all.length}`, 'Content-Length': String(e - s + 1) },
  });
}

// ---------------------------------------------------------------------------- entry
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!TOKEN) return json(503, { error: 'telegram_not_configured' });
  const url = new URL(req.url);

  if (req.method === 'GET' || req.method === 'HEAD') {
    const listing = url.searchParams.get('listing');
    if (listing) {
      if (!UUID.test(listing)) return json(400, { error: 'bad_request' });
      const { data: fileId } = await admin.rpc('bot_listing_video', { p_listing: listing });
      if (!fileId) return json(404, { error: 'not_found' });
      return relay(req, fileId as string, 'public, max-age=3600');
    }
    const draft = url.searchParams.get('draft') ?? '';
    const owner = url.searchParams.get('u') ?? '';
    const exp = Number(url.searchParams.get('exp') ?? 0);
    const sig = url.searchParams.get('sig') ?? '';
    if (UUID.test(draft) && UUID.test(owner) && exp > Date.now() / 1000
        && sameText(sig, await hmacHex(`draft:${draft}:${owner}:${exp}`))) {
      const { data: fileId } = await admin.rpc('bot_draft_video', { p_draft: draft, p_owner: owner });
      if (!fileId) return json(404, { error: 'not_found' });
      return relay(req, fileId as string, 'private, max-age=600');
    }
    return json(400, { error: 'bad_request' });
  }

  if (req.method !== 'POST') return json(405, { error: 'method' });

  // Telegram webhook.
  const given = req.headers.get('X-Telegram-Bot-Api-Secret-Token');
  if (given !== null) {
    if (!sameText(given, await webhookSecret())) return json(401, { error: 'unauthorized' });
    const update = await req.json().catch(() => null);
    // Always answer 200 so Telegram does not retry a message forever; failures are told to the seller.
    try { if (update?.message) await onMessage(update.message); } catch (e) { console.error('telegram update failed', e); }
    return json(200, { ok: true });
  }

  const body = await req.json().catch(() => ({}));
  if (body?.action === 'setup') return setup(req);
  if (body?.action === 'draft_video_link' && typeof body.draft === 'string') return draftVideoLink(req, body.draft);
  return json(400, { error: 'bad_request' });
});
