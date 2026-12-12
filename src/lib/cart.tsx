import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './auth';

// The cart lives on the phone, one per account. It only remembers what the buyer picked; prices, stock and the
// balance are re-checked by the server at checkout (checkout_cart), which is the only place money moves.

export type CartLine = {
  listingId: string;
  title: string;
  /** USD at the time it was added; the cart screen refreshes it from the server. */
  price: number;
  storeId: string;
  storeName: string;
  categorySlug: string;
  coverUri: string | null;
  deliveryMethod: string;
  addedAt: number;
};

export const MAX_CART_LINES = 20;
const KEY = 'inzal.cart.v1';

/** Delivery methods where the seller needs the buyer's PUBG ID (mirrors private.create_order). */
export const needsPlayerId = (method: string) => ['by_player_id', 'gift_friendship', 'in_match', 'clan_transfer'].includes(method);

type State = {
  lines: CartLine[];
  count: number;
  has: (listingId: string) => boolean;
  add: (line: Omit<CartLine, 'addedAt'>) => 'added' | 'exists' | 'full';
  remove: (listingId: string) => void;
  removeMany: (listingIds: string[]) => void;
  clear: () => void;
};

const Ctx = createContext<State | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  // Each account has its own cart on this phone; before signing in it's the guest cart.
  // On signing in, what the guest picked moves into the account's cart.
  const { session } = useAuth();
  const uid = session?.user.id ?? null;
  const keyFor = (id: string | null) => `${KEY}:${id ?? 'guest'}`;
  const activeKey = useRef(keyFor(uid));
  const read = (k: string) => AsyncStorage.getItem(k)
    .then((raw) => { const v = raw ? JSON.parse(raw) : []; return Array.isArray(v) ? (v as CartLine[]).filter((l) => l && typeof l.listingId === 'string') : []; })
    .catch(() => [] as CartLine[]);

  useEffect(() => {
    let alive = true;
    const k = keyFor(uid);
    activeKey.current = k;
    (async () => {
      // The old shared cart (before carts were per account) is dropped, never handed to a new account.
      AsyncStorage.removeItem(KEY).catch(() => {});
      let mine = await read(k);
      if (uid) {
        const guest = await read(keyFor(null));
        if (guest.length) {
          const known = new Set(mine.map((l) => l.listingId));
          mine = [...mine, ...guest.filter((l) => !known.has(l.listingId))].slice(0, MAX_CART_LINES);
          AsyncStorage.setItem(k, JSON.stringify(mine)).catch(() => {});
          AsyncStorage.removeItem(keyFor(null)).catch(() => {});
        }
      }
      if (alive && activeKey.current === k) setLines(mine);
    })();
    return () => { alive = false; };
  }, [uid]);

  const save = useCallback((next: CartLine[]) => {
    setLines(next);
    AsyncStorage.setItem(activeKey.current, JSON.stringify(next)).catch(() => {});
  }, []);

  const value = useMemo<State>(() => ({
    lines,
    count: lines.length,
    has: (id) => lines.some((l) => l.listingId === id),
    add: (line) => {
      if (lines.some((l) => l.listingId === line.listingId)) return 'exists';
      if (lines.length >= MAX_CART_LINES) return 'full';
      save([...lines, { ...line, addedAt: Date.now() }]);
      return 'added';
    },
    remove: (id) => save(lines.filter((l) => l.listingId !== id)),
    removeMany: (ids) => save(lines.filter((l) => !ids.includes(l.listingId))),
    clear: () => save([]),
  }), [lines, save]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): State {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCart must be used inside CartProvider');
  return v;
}
