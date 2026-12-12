// Card top-up is switched off: no payment gateway is connected.
// This function reads no keys and calls no outside service. When a gateway is chosen, its
// integration goes here and credits the wallet through public.card_topup_confirm only.
Deno.serve(() =>
  new Response(JSON.stringify({ hint: 'method_unavailable' }), { status: 410, headers: { 'Content-Type': 'application/json' } }));
