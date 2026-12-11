// TRON helpers: base58check addresses and reading a solidified USDT (TRC-20) transfer.

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/** Decodes a TRON base58 address ("T...") to its 20-byte hex form (no 41 prefix), lower case. */
export async function tronToHex20(addr: string): Promise<string> {
  let n = 0n;
  for (const ch of addr) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error('bad_address');
    n = n * 58n + BigInt(v);
  }
  let hex = n.toString(16);
  if (hex.length % 2) hex = '0' + hex;
  const bytes = Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));
  if (bytes.length !== 25 || bytes[0] !== 0x41) throw new Error('bad_address');
  const payload = bytes.subarray(0, 21);
  const d1 = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
  const d2 = new Uint8Array(await crypto.subtle.digest('SHA-256', d1));
  for (let i = 0; i < 4; i++) if (d2[i] !== bytes[21 + i]) throw new Error('bad_checksum');
  return [...bytes.subarray(1, 21)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Encodes a 20-byte hex address back to "T..." for display and storage. */
export async function hex20ToTron(hex20: string): Promise<string> {
  const bytes = new Uint8Array(21);
  bytes[0] = 0x41;
  for (let i = 0; i < 20; i++) bytes[i + 1] = parseInt(hex20.slice(i * 2, i * 2 + 2), 16);
  const d1 = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const d2 = new Uint8Array(await crypto.subtle.digest('SHA-256', d1));
  const full = new Uint8Array(25);
  full.set(bytes);
  full.set(d2.subarray(0, 4), 21);
  let n = BigInt('0x' + [...full].map((b) => b.toString(16).padStart(2, '0')).join(''));
  let out = '';
  while (n > 0n) { out = ALPHABET[Number(n % 58n)] + out; n /= 58n; }
  return out;
}

export const USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const TRANSFER_TOPIC = 'ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

export type Transfer =
  | { state: 'pending' }                      // not on a solidified (final) block yet
  | { state: 'invalid'; reason: string }      // final, but not a successful USDT transfer
  | { state: 'ok'; to: string; from: string; amount: number; blockTime: number };

/**
 * Looks the transaction up on the solidity node, which only answers once the block is final
 * (irreversible), and extracts the USDT transfer from its logs.
 */
export async function readUsdtTransfer(txid: string, apiKey?: string, recipientHex20?: string): Promise<Transfer> {
  const res = await fetch('https://api.trongrid.io/walletsolidity/gettransactioninfobyid', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {}) },
    body: JSON.stringify({ value: txid }),
  });
  if (!res.ok) throw new Error(`trongrid_${res.status}`);
  const info = await res.json();
  if (!info || !info.id) return { state: 'pending' };
  if (info.receipt?.result !== 'SUCCESS') return { state: 'invalid', reason: 'tx_failed' };
  const contract = await tronToHex20(USDT_CONTRACT);
  const logs: { address: string; topics: string[]; data: string }[] = info.log ?? [];
  // Exchanges batch many withdrawals into one transaction: keep only the USDT transfers to the
  // address we care about (or the first one when no address is given), and add them up.
  const transfers = logs.filter((l) => l.address?.toLowerCase() === contract
    && Array.isArray(l.topics) && l.topics.length >= 3 && l.topics[0] === TRANSFER_TOPIC
    && typeof l.data === 'string' && /^[0-9a-f]+$/i.test(l.data)
    && (!recipientHex20 || l.topics[2].slice(-40).toLowerCase() === recipientHex20));
  if (transfers.length === 0) return { state: 'invalid', reason: recipientHex20 ? 'wrong_recipient' : 'not_usdt_transfer' };
  const mine = recipientHex20 ? transfers : transfers.slice(0, 1);
  const from = mine[0].topics[1].slice(-40).toLowerCase();
  const to = mine[0].topics[2].slice(-40).toLowerCase();
  const raw = mine.reduce((sum, l) => sum + BigInt('0x' + l.data), 0n);
  const amount = Number(raw) / 1_000_000; // USDT has 6 decimals
  return { state: 'ok', to, from, amount, blockTime: Number(info.blockTimeStamp) };
}
