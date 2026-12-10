// Called by a database trigger right after a photo lands in storage. Downloads it, removes
// location/EXIF metadata and writes the clean copy back in place. Videos are left alone.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { stripMetadata } from './strip.ts';

const BUCKETS = new Set(['listing-media', 'avatars', 'chat-media', 'evidence', 'verification']);
const IMAGE = /\.(jpe?g|png|webp)$/i;

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  // The trigger signs each call with a token kept in the database vault; anything else is refused.
  const token = req.headers.get('x-cleaner-token') ?? '';
  const { data: ok } = await admin.rpc('metadata_cleaner_token_ok', { p_token: token });
  if (ok !== true) return json(401, { error: 'unauthorized' });

  const { bucket, name } = await req.json().catch(() => ({}));
  if (typeof bucket !== 'string' || typeof name !== 'string' || !BUCKETS.has(bucket) || !IMAGE.test(name)) {
    return json(400, { error: 'bad_request' });
  }

  const { data: file, error } = await admin.storage.from(bucket).download(name);
  if (error || !file) return json(404, { error: 'not_found' });
  const clean = stripMetadata(new Uint8Array(await file.arrayBuffer()));
  if (!clean) return json(200, { cleaned: false });

  const { error: upErr } = await admin.storage.from(bucket).update(name, clean, {
    contentType: file.type || undefined,
    upsert: true,
  });
  if (upErr) return json(500, { error: 'upload_failed' });
  return json(200, { cleaned: true, removedBytes: file.size - clean.length });
});
