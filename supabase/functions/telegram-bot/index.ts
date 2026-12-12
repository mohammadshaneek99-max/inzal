// Telegram bot for Inzal sellers: webhook, store linking, ads → drafts, and (until a dedicated
// relay exists) the video relay.
//
//   POST (from Telegram)   webhook: linking with a one-time code, ads → private drafts.
//                          Checked with the secret_token Telegram sends back on every call.
//   POST {action:'setup'}  admin only (MFA): registers the webhook, commands and description.
//   POST {action:'draft_video_link', draft}   seller only: a signed 30-minute link to the draft's video
//                                             on the Cloudflare relay (cloudflare/tg-relay/worker.js).
//   GET  /telegram-bot/v/<listing>                         a listing's video (byte ranges)
//   GET  /telegram-bot/d/<draft>?f=&s=&exp=&sig=           a draft's video (signed link)
//
// Same paths as cloudflare/tg-relay/worker.js: the app reads the relay base from
// tg_relay_url(), so moving videos to Cloudflare or a VPS is one database update.
// The phone app never talks to Telegram (it is blocked in Jordan and Iraq).
// Secret: TELEGRAM_BOT_TOKEN (set by the owner in Supabase Secrets). Every other secret is derived from it.
import { createClient } from 'npm:@supabase/supabase-js@2';

const TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const URL_BASE = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(URL_BASE, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const TG = `https://api.telegram.org/bot${TOKEN}`;
const TG_FILE = `https://api.telegram.org/file/bot${TOKEN}`;
const MAX_PHOTO = 5 * 1024 * 1024; // listing-media bucket limit
const MAX_RELAY = 20 * 1024 * 1024; // Bot API getFile limit (the relay can't serve bigger files)
const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, range',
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
// Linked sellers get a keyboard of buttons under the chat; everyone else gets none.
const BTN = { drafts: 'مسوداتي', help: 'طريقة النشر', unlink: 'فك ربط المتجر' } as const;
// Keyboards sent before the wording change still carry the old labels.
const OLD_BTN = { drafts: '📋 مسوداتي', help: '❓ كيف بنشر؟', unlink: '🔌 فك ربط المتجر' } as const;
const KEYBOARD = { keyboard: [[{ text: BTN.drafts }, { text: BTN.help }], [{ text: BTN.unlink }]], resize_keyboard: true, is_persistent: true };
const NO_KEYBOARD = { remove_keyboard: true };
const say = (chatId: number, text: string, keyboard?: 'on' | 'off') => tg('sendMessage', {
  chat_id: chatId, text, disable_web_page_preview: true,
  ...(keyboard === 'on' ? { reply_markup: KEYBOARD } : keyboard === 'off' ? { reply_markup: NO_KEYBOARD } : {}),
});

async function fileUrl(fileId: string): Promise<{ url: string; size: number } | null> {
  const r = await tg('getFile', { file_id: fileId });
  if (!r.ok || !r.result?.file_path) return null;
  return { url: `${TG_FILE}/${r.result.file_path}`, size: Number(r.result.file_size ?? 0) };
}

// ---------------------------------------------------------------------------- texts
const T = {
  howToLink: 'أهلاً بك في بوت «إنزال - وصلك مضمون».\n\nهذا البوت للتجار: ينقل إعلاناتك من تيليجرام إلى متجرك في إنزال دون إعادة كتابتها.\n\nلربط متجرك (مرة واحدة):\n1. افتح تطبيق إنزال على هاتفك.\n2. المزيد ← «تيليجرام والمسودات».\n3. اضغط «ربط متجري بالبوت»، فتعود إلى هنا وقد تم الربط.\n\nالرابط صالح 15 دقيقة.',
  badCode: 'هذا الرابط منتهي الصلاحية أو مستخدم من قبل.\nافتح التطبيق ← المزيد ← «تيليجرام والمسودات» واطلب رابطاً جديداً.',
  linked: (store: string) => `تم ربط متجر «${store}».\n\nفائدة هذا البوت: ينقل إعلاناتك من تيليجرام إلى متجرك في إنزال دون إعادة كتابتها.\n\nما عليك فعله الآن:\n1. افتح قناتك في تيليجرام.\n2. اضغط مطوّلاً على أي إعلان، واختر «إعادة توجيه» (Forward)، ثم اختر هذا البوت.\n3. يصلك هنا رد «وصلت المسودة».\n4. افتح تطبيق إنزال ← المزيد ← «تيليجرام والمسودات»، ثم افتح المسودة وحدّد السعر واضغط «نشر».\n\nما يمكنك إرساله: نص الإعلان، وصوره (حتى 15 صورة)، وفيديو واحد.\nلا يُنشر أي شيء في متجرك قبل أن تراجعه وتضغط «نشر».\n\nجرّب الآن: حوّل أول إعلان.`,
  welcomeBack: (store: string) => `متجرك «${store}» مربوط.\n\nحوّل أي إعلان من قناتك إلى هنا (Forward) فيصلك مسودة في تطبيق إنزال: المزيد ← «تيليجرام والمسودات».\nاضغط «طريقة النشر» في الأسفل لعرض الخطوات كاملة.`,
  help: 'طريقة النشر:\n\n1. حوّل الإعلان من قناتك إلى هنا (Forward) كما هو.\n2. أو أرسله يدوياً: النص والصور والفيديو تباعاً خلال دقيقتين، فتُجمع في مسودة واحدة.\n3. يصلك رد «وصلت المسودة».\n4. افتح تطبيق إنزال ← المزيد ← «تيليجرام والمسودات»، ثم افتح المسودة وحدّد السعر واضغط «نشر».\n\nالصور: حتى 15 صورة للإعلان.\nالفيديو: أرسله بصيغة «فيديو» لا «ملف».\nلا يُنشر أي شيء قبل أن تراجعه وتضغط «نشر».',
  refused: {
    code: 'هذا الرابط منتهي الصلاحية أو مستخدم من قبل.\nافتح التطبيق ← المزيد ← «تيليجرام والمسودات» واطلب رابطاً جديداً.',
    store: 'يجب أن يكون لديك متجر مفعّل في إنزال لاستخدام البوت. افتح التطبيق وقدّم طلب فتح متجر.',
    banned: 'هذا الحساب محظور من البيع في إنزال.',
    flagged: 'حسابك قيد المراجعة حالياً. يمكنك ربط البوت بعد انتهائها.',
    app: 'افتح تطبيق إنزال على هاتفك مرة واحدة للتحقق من جهازك، ثم اطلب رابط الربط من التطبيق.',
  } as Record<string, string>,
  notLinked: 'هذا الحساب غير مربوط بمتجر، أو لم يعد مسموحاً للمتجر بالنشر.\nافتح التطبيق ← المزيد ← «تيليجرام والمسودات» ← «ربط متجري بالبوت».',
  unlinkAsk: 'هل تريد فك ربط متجرك بالبوت؟\nللتأكيد أرسل: /unlink_yes\n(تبقى المسودات التي وصلت محفوظة في التطبيق)',
  unlinked: 'تم فك الربط. يمكنك الربط من جديد من التطبيق.',
  drafts: (n: number) => n === 0
    ? 'لا توجد مسودات بانتظارك. حوّل إعلاناً جديداً فيصلك في التطبيق.'
    : `لديك ${n} ${n === 1 ? 'مسودة' : n <= 10 ? 'مسودات' : 'مسودة'} بانتظار النشر.\nافتح التطبيق ← المزيد ← «تيليجرام والمسودات»، ثم حدّد السعر وانشر.`,
  draft: (photos: number, video: boolean) => `وصلت المسودة${photos ? ` • ${photos} صورة` : ''}${video ? ' • فيديو' : ''}\nالخطوة التالية: افتح تطبيق إنزال ← المزيد ← «تيليجرام والمسودات»، ثم افتح المسودة وحدّد السعر واضغط «نشر».`,
  draftLimit: 'لديك 30 مسودة غير منشورة. انشر بعضها أو احذفه من التطبيق ثم أرسل.',
  videoTooBig: (mb: number, max: number) => `حجم الفيديو ${mb} ميغابايت والحد الحالي ${max} ميغابايت، لذا لم يُضف إلى المسودة.\nأرسله بصيغة «فيديو» لا «ملف» (يضغطه تيليجرام)، أو اختصره.`,
  photoTooBig: 'توجد صورة أكبر من 5 ميغابايت لم تُضف. أرسلها بصيغة «صورة» لا «ملف».',
  failed: 'حدث خطأ ولم تُحفظ الرسالة. أعد المحاولة بعد قليل.',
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

async function sendDrafts(chatId: number) {
  const { data: linked } = await admin.rpc('bot_chat_store', { p_chat_id: chatId });
  if (!linked?.length) { await say(chatId, T.notLinked, 'off'); return; }
  const { data } = await admin.rpc('bot_chat_drafts', { p_chat_id: chatId });
  await say(chatId, T.drafts(Number(data?.[0]?.pending ?? 0)));
}

async function onMessage(msg: any) {
  const chatId: number = msg.chat?.id;
  if (!chatId || msg.chat?.type !== 'private') return;
  const text: string = (msg.text ?? msg.caption ?? '').toString();

  if (msg.text && text.startsWith('/')) {
    const [cmd, arg] = text.trim().split(/\s+/, 2);
    if (cmd === '/start' || cmd.startsWith('/start@')) {
      if (arg) {
        const { data: res } = await admin.rpc('bot_link', { p_code: arg, p_chat_id: chatId, p_username: msg.from?.username ?? null });
        const r = String(res ?? 'err:code');
        if (r.startsWith('ok:')) await say(chatId, T.linked(r.slice(3)), 'on');
        else await say(chatId, T.refused[r.slice(4) as keyof typeof T.refused] ?? T.badCode, 'off');
        return;
      }
      const { data: linked } = await admin.rpc('bot_chat_store', { p_chat_id: chatId });
      if (linked?.length) await say(chatId, T.welcomeBack(linked[0].store_name), 'on');
      else await say(chatId, T.howToLink, 'off');
      return;
    }
    if (cmd === '/unlink') { await say(chatId, T.unlinkAsk); return; }
    if (cmd === '/unlink_yes') { await admin.rpc('bot_unlink_chat', { p_chat_id: chatId }); await say(chatId, T.unlinked, 'off'); return; }
    if (cmd === '/help') { await say(chatId, T.help); return; }
    if (cmd === '/drafts') { await sendDrafts(chatId); return; }
  }
  // The keyboard buttons.
  if (msg.text && !msg.forward_origin && !msg.forward_date) {
    const t = text.trim();
    if (t === BTN.help || t === OLD_BTN.help) { await say(chatId, T.help); return; }
    if (t === BTN.unlink || t === OLD_BTN.unlink) { await say(chatId, T.unlinkAsk); return; }
    if (t === BTN.drafts || t === OLD_BTN.drafts) { await sendDrafts(chatId); return; }
  }

  const { data: rows } = await admin.rpc('bot_chat_store', { p_chat_id: chatId });
  const store = rows?.[0] as { store_id: string; owner_id: string } | undefined;
  if (!store) { await say(chatId, T.notLinked, 'off'); return; }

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
    // 20 MB while videos go through this function; the Oracle relay raises it (max_video_mb).
    const { data: maxMb } = await admin.rpc('bot_max_video_mb');
    const max = Number(maxMb ?? 20);
    if (bytes > max * 1024 * 1024) await say(chatId, T.videoTooBig(Math.round(bytes / 1024 / 1024), max));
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
  // Allowed for an admin with MFA (from the app), or from the database itself (vault token, as the
  // push and metadata triggers use), so the owner never has to handle the token.
  const internal = req.headers.get('x-cleaner-token');
  let allowed = false;
  if (internal) {
    const { data } = await admin.rpc('metadata_cleaner_token_ok', { p_token: internal });
    allowed = data === true;
  }
  if (!allowed) {
    const auth = req.headers.get('Authorization') ?? '';
    const asUser = createClient(URL_BASE, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false }, global: { headers: { Authorization: auth } },
    });
    const { data: ok, error } = await asUser.rpc('admin_telegram_check');
    if (error || ok !== true) return json(403, { error: 'admin_only' });
  }

  const me = await tg('getMe', {});
  if (!me.ok) return json(400, { error: 'bad_token', detail: me.description });
  const hook = await tg('setWebhook', {
    url: `${URL_BASE}/functions/v1/telegram-bot`, secret_token: await webhookSecret(),
    allowed_updates: ['message'], drop_pending_updates: true, max_connections: 20,
  });
  if (!hook.ok) return json(400, { error: 'webhook_failed', detail: hook.description });
  await tg('setMyCommands', { commands: [
    { command: 'drafts', description: 'عدد المسودات بانتظار النشر' },
    { command: 'help', description: 'طريقة نشر إعلاناتي' },
    { command: 'unlink', description: 'فك ربط المتجر' },
  ] });
  await tg('setMyDescription', { description: 'بوت «إنزال - وصلك مضمون» للتجار: حوّل إعلاناتك إلى هنا فتصلك مسودات في التطبيق.' });
  await admin.rpc('bot_set_username', { p_username: me.result.username });
  return json(200, { username: me.result.username });
}

async function draftVideoLink(req: Request, draft: string) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: u } = await admin.auth.getUser(token);
  if (!u?.user || !UUID.test(draft)) return json(403, { error: 'forbidden' });
  const { data: rows } = await admin.rpc('bot_draft_video_info', { p_draft: draft, p_owner: u.user.id });
  const v = rows?.[0] as { file_id: string; bytes: number | null } | undefined;
  if (!v) return json(404, { error: 'not_found' });
  const { data: relayUrl } = await admin.rpc('bot_relay_url');
  if (!relayUrl) return json(503, { error: 'relay_not_configured' });
  const exp = Math.floor(Date.now() / 1000) + 30 * 60;
  const size = v.bytes ? String(v.bytes) : '';
  const sig = await hmacHex(`draft:${draft}:${v.file_id}:${size}:${exp}`);
  const q = new URLSearchParams({ f: v.file_id, s: size, exp: String(exp), sig });
  return json(200, { url: `${String(relayUrl).replace(/\/$/, '')}/d/${draft}?${q}` });
}

// ---------------------------------------------------------------------------- video relay
function parseRange(h: string | null, size: number): [number, number] | null {
  const m = h?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? [start, end] : null;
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
  // Telegram ignored Range: cut the slice here (files are at most 20 MB).
  const all = new Uint8Array(await up.arrayBuffer());
  const r = parseRange(range, all.length);
  if (!r) return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${all.length}` } });
  return new Response(all.subarray(r[0], r[1] + 1), {
    status: 206, headers: { ...base, 'Content-Range': `bytes ${r[0]}-${r[1]}/${all.length}`, 'Content-Length': String(r[1] - r[0] + 1) },
  });
}

async function serveVideo(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const parts = url.pathname.split('/').filter(Boolean);
  const i = parts.indexOf('telegram-bot');
  const [kind, id] = [parts[i + 1], parts[i + 2] ?? ''];
  if (kind === 'v' && UUID.test(id)) {
    const { data: fileId } = await admin.rpc('listing_tg_file', { p_listing: id });
    // Phones keep the bytes for a day, so a replay costs nothing.
    return fileId ? relay(req, fileId as string, 'public, max-age=86400') : json(404, { error: 'not_found' });
  }
  if (kind === 'd' && UUID.test(id)) {
    const f = url.searchParams.get('f') ?? '';
    const exp = Number(url.searchParams.get('exp') ?? 0);
    const size = url.searchParams.get('s') ?? '';
    const sig = url.searchParams.get('sig') ?? '';
    if (!f || exp < Date.now() / 1000 || !sameText(sig, await hmacHex(`draft:${id}:${f}:${size}:${exp}`))) return json(403, { error: 'forbidden' });
    return relay(req, f, 'private, max-age=600');
  }
  return json(404, { error: 'not_found' });
}

// ---------------------------------------------------------------------------- entry
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!TOKEN) return json(503, { error: 'telegram_not_configured' });

  if (req.method === 'GET' || req.method === 'HEAD') return serveVideo(req);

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
