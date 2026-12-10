import { randomUUID } from 'expo-crypto';
import { useCallback, useState } from 'react';

/**
 * One key per payment intent. Repeated taps or a retry after a dropped connection send the
 * same key, and the server returns the first result instead of charging twice. Call
 * `renew` once the action has succeeded, so the next, separate action gets a fresh key.
 * (A request the server refused is rolled back with its key, so retrying it is safe.)
 */
export function useIdempotencyKey() {
  const [key, setKey] = useState(() => randomUUID());
  const renew = useCallback(() => setKey(randomUUID()), []);
  return [key, renew] as const;
}
