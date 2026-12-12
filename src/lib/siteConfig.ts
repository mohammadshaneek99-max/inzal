// Admin-set settings that shape the screens (home blocks, colours), read by everyone.
import { isLive, supabase } from './supabase';

export type HomeBlockId = 'balance' | 'banners' | 'sections' | 'stores' | 'offers' | 'how';
export type HomeBlock = { id: HomeBlockId; on: boolean; count?: number; columns?: 3 | 4 };

export const HOME_BLOCK_NAMES: Record<HomeBlockId, string> = {
  balance: 'الرصيد (أو زر تسجيل الدخول)', banners: 'البنرات', sections: 'الأقسام', stores: 'أبرز المتاجر',
  offers: 'عروض لفترة محدودة', how: 'كيف يحميك إنزال',
};
export const defaultHomeLayout: HomeBlock[] = [
  { id: 'balance', on: true }, { id: 'banners', on: true }, { id: 'sections', on: true, columns: 4 },
  { id: 'stores', on: true, count: 4 }, { id: 'offers', on: true }, { id: 'how', on: true },
];

/** Keeps known blocks in the saved order and adds any block the saved list is missing. */
export function normalizeLayout(v: unknown): HomeBlock[] {
  const saved = Array.isArray(v) ? (v as HomeBlock[]).filter((b) => b && b.id in HOME_BLOCK_NAMES) : [];
  const seen = new Set(saved.map((b) => b.id));
  return [...saved.map((b) => ({ ...defaultHomeLayout.find((d) => d.id === b.id), ...b })),
    ...defaultHomeLayout.filter((d) => !seen.has(d.id))];
}

export type SiteConfigKey = 'home_layout' | 'theme' | 'chat_reminders';

export async function fetchSiteConfig<T>(key: SiteConfigKey): Promise<T | null> {
  if (!isLive || !supabase) return null;
  const { data, error } = await supabase.from('site_config').select('value').eq('key', key).maybeSingle();
  if (error) throw error;
  return (data?.value ?? null) as T | null;
}
export async function fetchHomeLayout(): Promise<HomeBlock[]> {
  return normalizeLayout(await fetchSiteConfig<HomeBlock[]>('home_layout'));
}
export async function adminSetSiteConfig(key: SiteConfigKey, value: unknown) {
  const { error } = await supabase!.rpc('admin_set_site_config', { p_key: key, p_value: value });
  if (error) throw error;
}

/** How often a buyer may remind the seller while waiting, and the seller the buyer after delivery (hours). */
export type ChatReminders = { buyer_hours: number; seller_hours: number };
export const defaultChatReminders: ChatReminders = { buyer_hours: 3, seller_hours: 12 };
export async function fetchChatReminders(): Promise<ChatReminders> {
  return { ...defaultChatReminders, ...(await fetchSiteConfig<ChatReminders>('chat_reminders')) };
}
