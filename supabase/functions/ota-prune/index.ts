// Deletes the files of old over-the-air updates so the free storage does not fill up.
// Called once a day by the database (x-cleaner-token). public.ota_prune keeps the newest updates
// of every runtime and returns only the files no remaining update still uses.
import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const SAFE = /^(bundles|assets)\/[a-f0-9]{16,64}(\.[a-z0-9]{1,8})?$/;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const { data: ok } = await admin.rpc('metadata_cleaner_token_ok', { p_token: req.headers.get('x-cleaner-token') ?? '' });
  if (ok !== true) return json(401, { error: 'unauthorized' });
  const { data, error } = await admin.rpc('ota_prune', { p_keep: 3 });
  if (error) return json(500, { error: error.message });
  const paths = ((data ?? []) as string[]).filter((p) => SAFE.test(p));
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const { data: gone } = await admin.storage.from('ota').remove(paths.slice(i, i + 100));
    removed += gone?.length ?? 0;
  }
  return json(200, { candidates: paths.length, removed });
});
