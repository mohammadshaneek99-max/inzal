// Credits USDT (TRC-20) top-ups by reserved amount, once a minute while any reservation is open.
//
// The user reserves a unique amount in the app (create_usdt_intent). This function lists the
// platform address's incoming, confirmed USDT transfers from TronGrid, double-checks each one on
// the solidity node (final block, succeeded, real USDT, really to our address, exact amount), and
// hands it to usdt_match_transfer, which credits the reservation with that exact amount whose
// window covers the transfer's block time. A transfer that matches nothing waits for the admin.
// Nobody can claim a transfer by typing its TXID any more.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { hex20ToTron, readUsdtTransfer, tronToHex20, USDT_CONTRACT } from './tron.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const API_KEY = Deno.env.get('TRONGRID_API_KEY') ?? undefined;
const HEADERS: Record<string, string> = API_KEY ? { 'TRON-PRO-API-KEY': API_KEY } : {};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type Incoming = {
  transaction_id: string; block_timestamp: number; from: string; to: string; type: string; value: string;
  token_info?: { address?: string; decimals?: number };
};

async function incoming(address: string, sinceMs: number): Promise<Incoming[]> {
  const out: Incoming[] = [];
  let url = `https://api.trongrid.io/v1/accounts/${address}/transactions/trc20?only_confirmed=true&only_to=true`
    + `&contract_address=${USDT_CONTRACT}&min_timestamp=${sinceMs}&limit=200&order_by=block_timestamp,asc`;
  for (let page = 0; page < 5 && url; page++) {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error(`trongrid_${res.status}`);
    const body = await res.json();
    out.push(...((body?.data ?? []) as Incoming[]));
    url = body?.meta?.links?.next ?? '';
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const { data: ok } = await admin.rpc('metadata_cleaner_token_ok', { p_token: req.headers.get('x-cleaner-token') ?? '' });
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

  const summary = { seen: 0, credited: 0, unmatched: 0, skipped: 0, api_errors: 0, expired: 0 };
  const { data: info } = await admin.rpc('usdt_scan_info');
  const address = String(info?.address ?? '');
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return json(200, { ...summary, error: 'no_address' });
  const platform = await tronToHex20(address);

  let list: Incoming[] = [];
  try {
    list = await incoming(address, Date.parse(String(info.since)));
  } catch {
    summary.api_errors++;
  }
  for (const tx of list) {
    if (tx.type !== 'Transfer' || tx.to !== address || tx.token_info?.address !== USDT_CONTRACT) { summary.skipped++; continue; }
    // Never trust the index alone: re-read the transaction from a final block.
    let t;
    try {
      t = await readUsdtTransfer(tx.transaction_id, API_KEY, platform);
    } catch {
      summary.api_errors++;
      continue;
    }
    if (t.state !== 'ok' || t.to !== platform) { summary.skipped++; continue; }
    const { data: result } = await admin.rpc('usdt_match_transfer', {
      p_txid: tx.transaction_id, p_amount: t.amount, p_from: await hex20ToTron(t.from),
      p_block_time: new Date(t.blockTime).toISOString(),
    });
    if (result === 'credited') summary.credited++;
    else if (result === 'unmatched') summary.unmatched++;
    else summary.seen++;
  }
  const { data: expired } = await admin.rpc('usdt_expire_intents');
  summary.expired = Number(expired ?? 0);
  return json(200, summary);
});
