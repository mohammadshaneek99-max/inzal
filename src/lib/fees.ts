/**
 * Inzal's only commission is on top-ups (it mirrors private.topup_fee on the server).
 * Wanting N in the wallet, the user sends N + fee: $0.5 under $10, then $1 for each started $100.
 * For an amount G actually sent, the fee is 0.5 below $10.5, otherwise ceil(G / 101).
 */
const cents = (n: number) => Math.round(n * 100) / 100;

export function feeForNet(net: number): number {
  if (!(net > 0)) return 0;
  return net < 10 ? 0.5 : Math.ceil(cents(net) / 100);
}

export function grossForNet(net: number): number {
  return cents(net + feeForNet(net));
}

export function feeForGross(gross: number): number {
  if (!(gross > 0)) return 0;
  return gross < 10.5 ? Math.min(0.5, gross) : Math.ceil(cents(gross) / 101);
}

export function creditForGross(gross: number): number {
  return cents(Math.max(0, gross - feeForGross(gross)));
}
