import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isLive } from './supabase';

/**
 * Remembered answers, so a screen opens with what it showed last time and refreshes quietly behind it.
 * "memory" lasts until the app is closed; "disk" also survives closing the app and is only for public
 * content (stores, offers, banners) — never balances, orders or messages.
 */
type Cache = { key: string | null | undefined; disk?: boolean };
export const memory = new Map<string, unknown>();
const DISK_PREFIX = 'inzal.q1.';
const DISK_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const RETRY_AFTER_MS = 1500;

async function readDisk<T>(key: string): Promise<T | undefined> {
  try {
    const raw = await AsyncStorage.getItem(DISK_PREFIX + key);
    if (!raw) return undefined;
    const saved = JSON.parse(raw) as { at: number; value: T };
    return Date.now() - saved.at < DISK_MAX_AGE_MS ? saved.value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Small fetch hook: loads on mount and when deps change, exposes reload for pull-to-refresh and after
 * actions. A failed load is tried once more (weak networks drop the first request often). With a cache
 * key, the last answer is shown at once while the fresh one loads.
 */
export function useQuery<T>(load: () => Promise<T>, fallback: T, deps: unknown[] = [], cache?: Cache) {
  const key = cache?.key ?? null;
  const onDisk = !!cache?.disk && isLive;
  const [data, setData] = useState<T>(() => (key && memory.has(key) ? memory.get(key) as T : fallback));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const alive = useRef(true);
  const fresh = useRef(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      let value: T;
      try {
        value = await load();
      } catch {
        await new Promise((r) => setTimeout(r, RETRY_AFTER_MS));
        value = await load();
      }
      fresh.current = true;
      if (key) {
        memory.set(key, value);
        if (onDisk) AsyncStorage.setItem(DISK_PREFIX + key, JSON.stringify({ at: Date.now(), value })).catch(() => {});
      }
      if (alive.current) { setData(value); setError(null); }
    } catch (e) {
      if (alive.current) setError(e);
    } finally {
      if (alive.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, key]);

  useEffect(() => {
    alive.current = true;
    fresh.current = false;
    if (key && memory.has(key)) setData(memory.get(key) as T);
    else if (key && onDisk) {
      readDisk<T>(key).then((saved) => {
        if (saved !== undefined && alive.current && !fresh.current) { memory.set(key, saved); setData(saved); }
      });
    }
    reload();
    return () => { alive.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload]);

  return { data, loading, error, reload };
}
