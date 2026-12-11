import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { fetchNotifications, markNotificationsRead, subscribeNotifications, touchActivity, type AppNotification } from '../data/api';
import { useAuth } from './auth';
import { clearBadge, listenForPushTaps, syncPushToken } from './push';

type State = {
  items: AppNotification[]; unread: number; hasMore: boolean;
  reload: () => Promise<void>; loadMore: () => Promise<void>; markRead: () => Promise<void>;
};
const Ctx = createContext<State>({ items: [], unread: 0, hasMore: false, reload: async () => {}, loadMore: async () => {}, markRead: async () => {} });
const PAGE = 30;

/** In-app notification centre, kept live over Supabase Realtime while the app is open. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { session, refreshProfile } = useAuth();
  const uid = session?.user.id;
  const [items, setItems] = useState<AppNotification[]>([]);
  const [hasMore, setHasMore] = useState(false);

  // The badge counts unread among the newest page; older pages load on demand.
  const reload = useCallback(async () => {
    try { const page = await fetchNotifications(uid, 0, PAGE); setItems(page); setHasMore(page.length >= PAGE); } catch { /* keep what we have */ }
  }, [uid]);
  const loadMore = useCallback(async () => {
    try {
      const page = await fetchNotifications(uid, items.length, PAGE);
      setItems((prev) => { const seen = new Set(prev.map((n) => n.id)); return [...prev, ...page.filter((n) => !seen.has(n.id))]; });
      setHasMore(page.length >= PAGE);
    } catch { /* keep what we have */ }
  }, [uid, items.length]);

  useEffect(() => {
    setItems([]);
    if (!uid) return;
    reload();
    syncPushToken();
    touchActivity();
    return subscribeNotifications(uid, reload);
  }, [uid, reload]);

  useEffect(() => listenForPushTaps(), []);

  // A store approval changes the profile (store_id): pick it up as soon as the notice arrives.
  const approvalSeen = items.some((n) => (n.kind === 'application_update' || n.kind === 'store_status') && !n.read);
  useEffect(() => { if (approvalSeen) refreshProfile(); }, [approvalSeen, refreshProfile]);

  const markRead = useCallback(async () => {
    setItems((list) => list.map((n) => ({ ...n, read: true })));
    try { await markNotificationsRead(); } catch { /* best effort */ }
    clearBadge();
  }, []);

  return <Ctx.Provider value={{ items, unread: items.filter((n) => !n.read).length, hasMore, reload, loadMore, markRead }}>{children}</Ctx.Provider>;
}

export const useNotifications = () => useContext(Ctx);
