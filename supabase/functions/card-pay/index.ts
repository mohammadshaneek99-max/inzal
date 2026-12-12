// Card top-up through PayPal (sandbox until PAYPAL_ENV=live).
//
//   GET  /card-pay/status   whether the two gateway keys are set (yes/no only, never the values)
//   POST /card-pay/create   signed-in user: { net } -> a pending top-up and the gateway payment page
//   GET  /card-pay/return   the gateway sends the payer back here: the payment is captured and checked
//                           against the stored amount, and only then is the wallet credited
//   GET  /card-pay/cancel   the payer backed out
//
// The wallet is credited by public.card_topup_confirm, which only the service role can call and
// which refuses a wrong amount, a wrong currency, and a second use of the same payment.
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL_BASE = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(URL_BASE, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CLIENT_ID = (Deno.env.get('PAYPAL_CLIENT_ID') ?? '').trim();
const SECRET = (Deno.env.get('PAYPAL_SECRET') ?? '').trim();
const LIVE = Deno.env.get('PAYPAL_ENV') === 'live';
const API = LIVE ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
const SELF = `${URL_BASE}/functions/v1/card-pay`;
const APP = 'inzal://topup';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const back = (result: string) => new Response(null, { status: 302, headers: { Location: `${APP}?card=${result}` } });

async function token(): Promise<string> {
  const res = await fetch(`${API}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${CLIENT_ID}:${SECRET}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`gateway_auth_${res.status}`);
  return (await res.json()).access_token as string;
}

/** The completed capture of an order: how much was really paid, in which currency. */
function paid(order: Record<string, any>): { value: number; currency: string } | null {
  const cap = order?.purchase_units?.[0]?.payments?.captures?.[0];
  if (order?.status !== 'COMPLETED' || cap?.status !== 'COMPLETED') return null;
  return { value: Number(cap.amount?.value), currency: String(cap.amount?.currency_code ?? '') };
}

Deno.serve(async (req) => {
  const path = new URL(req.url).pathname.replace(/^.*\/card-pay/, '') || '/';
  const configured = CLIENT_ID.length > 20 && SECRET.length > 20;

  if (req.method === 'GET' && path === '/status') {
    let gateway = 'not_checked';
    if (configured) { try { await token(); gateway = 'ok'; } catch (e) { gateway = String((e as Error).message); } }
    return json(200, { client_id: CLIENT_ID.length > 0, secret: SECRET.length > 0, mode: LIVE ? 'live' : 'sandbox', gateway });
  }

  if (req.method === 'POST' && path === '/create') {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: who } = await admin.auth.getUser(jwt);
    if (!who?.user) return json(401, { hint: 'auth_required' });
    if (!configured) return json(503, { hint: 'method_unavailable' });
    const body = await req.json().catch(() => ({}));
    const net = Number(body?.net);
    if (!Number.isFinite(net) || net <= 0 || net > 300) return json(400, { hint: 'invalid_amount' });

    const { data: begun, error } = await admin.rpc('card_topup_begin', { p_user: who.user.id, p_net: net });
    if (error) return json(400, { hint: error.hint ?? 'service_unavailable' });
    try {
      const res = await fetch(`${API}/v2/checkout/orders`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': begun.topup_id },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [{
            reference_id: begun.topup_id, custom_id: begun.reference, description: 'Inzal wallet top-up',
            amount: { currency_code: 'USD', value: Number(begun.charge).toFixed(2) },
          }],
          // The payer lands on the card form (name, card number, expiry), not on the gateway's sign-in page.
          application_context: {
            brand_name: 'Inzal', user_action: 'PAY_NOW', shipping_preference: 'NO_SHIPPING', landing_page: 'BILLING',
            return_url: `${SELF}/return`, cancel_url: `${SELF}/cancel`,
          },
        }),
      });
      const order = await res.json();
      const link = (order?.links ?? []).find((l: any) => l.rel === 'payer-action' || l.rel === 'approve')?.href;
      if (!res.ok || !order?.id || !link) throw new Error(`gateway_order_${res.status}`);
      const { error: refError } = await admin.rpc('card_topup_set_ref', { p_topup: begun.topup_id, p_ref: order.id });
      if (refError) throw new Error('ref');
      return json(200, { url: link, reference: begun.reference, charge: begun.charge, credit: begun.credit });
    } catch (e) {
      console.error('card create', (e as Error).message);
      return json(502, { hint: 'service_unavailable' });
    }
  }

  if (req.method === 'GET' && path === '/return') {
    const id = new URL(req.url).searchParams.get('token') ?? '';
    if (!/^[A-Z0-9]{10,30}$/.test(id) || !configured) return back('fail');
    try {
      const auth = { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' };
      let res = await fetch(`${API}/v2/checkout/orders/${id}/capture`, { method: 'POST', headers: { ...auth, 'PayPal-Request-Id': `cap-${id}` } });
      let order = await res.json();
      // Already captured (the payer reloaded the page): read the order instead of charging again.
      if (!res.ok) { res = await fetch(`${API}/v2/checkout/orders/${id}`, { headers: auth }); order = await res.json(); }
      const got = paid(order);
      if (!got) return back('fail');
      const { data: result, error } = await admin.rpc('card_topup_confirm', { p_ref: id, p_paid: got.value, p_currency: got.currency });
      if (error) { console.error('card confirm', error.message); return back('fail'); }
      return back(result === 'mismatch' || result === 'unknown' || result === 'closed' ? 'fail' : 'ok');
    } catch (e) {
      console.error('card return', (e as Error).message);
      return back('fail');
    }
  }

  if (req.method === 'GET' && path === '/cancel') return back('cancel');
  return json(404, { hint: 'not_found' });
});
