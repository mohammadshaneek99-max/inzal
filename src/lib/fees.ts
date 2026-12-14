/**
 * Inzal's only commission is on top-ups (it mirrors private.topup_fee_for_net / private.topup_credit).
 * Wanting N in the wallet, the user sends N + fee: $0.5 under $10, then $1 for each started $100.
 * For an amount G actually sent, what lands is the most N whose N + fee(N) fits in G.
 */
const cents = (n: number) => Math.round(n * 100) / 100;

export function feeForNet(net: number): number {
  if (!(net > 0)) return 0;
  return net < 10 ? 0.5 : Math.ceil(cents(net) / 100);
}

export function grossForNet(net: number): number {
  return cents(net + feeForNet(net));
}

export function creditForGross(gross: number): number {
  const g = cents(gross);
  if (!(g > 0)) return 0;
  let best = 0;
  const small = Math.min(g - 0.5, 9.99);
  if (small > 0) best = small;
  for (let k = 1; 100 * (k - 1) < g; k++) {
    const n = Math.min(100 * k, g - k);
    if (n > 100 * (k - 1) && n >= 10) best = Math.max(best, n);
  }
  return cents(best);
}

export function feeForGross(gross: number): number {
  return cents(Math.max(0, cents(gross) - creditForGross(gross)));
}
