// Checks pending USDT (TRC-20) top-ups against the TRON chain once a minute and credits the
// ones that are provably correct. Anything doubtful is left pending, with a note, for the admin.
//
// Auto-approval needs all of: the transfer is on a final (solidified) block and succeeded, it is
// real USDT, it went to the platform's own deposit address, the amount equals what the user
// declared, it was sent no more than 72 hours before the claim, and the sending wallet is not
// already tied to another user. The TXID itself can only ever be claimed once (unique column).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { hex20ToTron, readUsdtTransfer, tronToHex20 } from './tron.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const API_KEY = Deno.env.get('TRONGRID_API_KEY') ?? undefined;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type Pending = { id: string; tx: string; amount: number; created_at: string; deposit_address: string };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const token = req.headers.get('x-cleaner-token') ?? '';
  const { data: ok } = await admin.rpc('metadata_cleaner_token_ok', { p_token: token });
  if (ok !== true) return json(401, { error: 'unauthorized' });

  const body = await req.json().catch(() => ({}));
  // Dry run: read one transaction and report what the checker sees, without touching any data.
  if (typeof body.dry_txid === 'string') {
    try {
      const t = await readUsdtTransfer(body.dry_txid, API_KEY);
      return json(200, t.state === 'ok' ? { ...t, to: await hex20ToTron(t.to), from: await hex20ToTron(t.from) } : t);
    } catch (e) {
      return json(502, { error: String(e) });
    }
  }

  const { data: rows, error } = await admin.rpc('usdt_pending_for_check');
  if (error) return json(500, { error: 'list_failed' });
  const summary = { checked: 0, approved: 0, review: 0, waiting: 0, api_errors: 0 };

  for (const p of (rows ?? []) as Pending[]) {
    summary.checked++;
    let t;
    try {
      t = await readUsdtTransfer(p.tx, API_KEY);
    } catch {
      summary.api_errors++; // TronGrid down: leave it for the next run or for the admin
      continue;
    }
    let decision: 'approve' | 'review' | 'wait' = 'wait';
    let note = '';
    let from: string | null = null;
    if (t.state === 'pending') {
      note = 'not_final_yet';
    } else if (t.state === 'invalid') {
      decision = 'review'; note = t.reason;
    } else {
      from = await hex20ToTron(t.from);
      const platform = await tronToHex20(p.deposit_address);
      const claimedAt = Date.parse(p.created_at);
      if (t.to !== platform) { decision = 'review'; note = 'wrong_recipient'; }
      else if (Math.abs(t.amount - Number(p.amount)) > 0.000001) { decision = 'review'; note = `amount_mismatch:${t.amount}`; }
      else if (t.blockTime < claimedAt - 72 * 3600_000) { decision = 'review'; note = 'tx_too_old'; }
      else if (t.blockTime > claimedAt + 3600_000) { decision = 'review'; note = 'tx_after_claim'; }
      else { decision = 'approve'; }
    }
    const { data: result } = await admin.rpc('usdt_auto_decide', {
      p_topup_id: p.id, p_decision: decision, p_from: from, p_note: note,
    });
    if (result === 'approved') summary.approved++;
    else if (result === 'review') summary.review++;
    else summary.waiting++;
  }
  return json(200, summary);
});
