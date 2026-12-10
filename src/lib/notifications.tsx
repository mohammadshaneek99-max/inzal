import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { fetchNotifications, markNotificationsRead, subscribeNotifications, type AppNotification } from '../data/api';
import { useAuth } from './auth';

type State = { items: AppNotification[]; unread: number; reload: () => Promise<void>; markRead: () => Promise<void> };
const Ctx = createContext<State>({ items: [], unread: 0, reload: async () => {}, markRead: async () => {} });

/** In-app notification centre, kept live over Supabase Realtime while the app is open. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const uid = session?.user.id;
  const [items, setItems] = useState<AppNotification[]>([]);

  const reload = useCallback(async () => {
    try { setItems(await fetchNotifications(uid)); } catch { /* keep what we have */ }
  }, [uid]);

  useEffect(() => {
    setItems([]);
    if (!uid) return;
    reload();
    return subscribeNotifications(uid, reload);
  }, [uid, reload]);

  const markRead = useCallback(async () => {
    setItems((list) => list.map((n) => ({ ...n, read: true })));
    try { await markNotificationsRead(); } catch { /* best effort */ }
  }, []);

  return <Ctx.Provider value={{ items, unread: items.filter((n) => !n.read).length, reload, markRead }}>{children}</Ctx.Provider>;
}

export const useNotifications = () => useContext(Ctx);
