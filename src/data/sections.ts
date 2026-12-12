// The store's sections (حسابات، شدات…) and their sub-sections, as the admin sets them in the
// database: name, picture, hint, order, shown or hidden. The app ships with today's list so it
// shows something before the first answer arrives and when offline.
import { categoryIcons, categoryOrder, type CategoryKey } from './mock';
import { categoryKeyFor, categorySlug, subTypes as builtInSubTypes, type SubType } from './filters';
import { ar } from '../i18n/ar';
import { isLive, supabase } from '../lib/supabase';

type Img = number | { uri: string };
/** A known section's app key (e.g. 'xsuits'), or the database slug of a section the admin added. */
export type SectionKey = string;
export type SectionSub = SubType & { imagePath?: string | null };
export type Section = {
  key: SectionKey; slug: string; name: string; iconPath: string | null; hint: string | null;
  open: boolean; onHome: boolean; delivery: string; subs: SectionSub[];
};

const fallbackIcon = require('../../assets/x/chest-sm.png');
const builtInDelivery: Record<CategoryKey, string> = {
  accounts: 'account_handover', uc: 'by_player_id', popularity: 'by_player_id', cars: 'gift_friendship',
  services: 'service_session', conqueror: 'service_session', metro: 'in_match', xsuits: 'by_player_id',
};

export const builtInSections: Section[] = categoryOrder.map((k) => ({
  key: k, slug: categorySlug[k], name: ar.categories[k], iconPath: null, hint: null,
  open: true, onHome: true, delivery: builtInDelivery[k], subs: builtInSubTypes[k] ?? [],
}));

let current: Section[] = builtInSections;

const publicUrl = (path: string) => ({ uri: supabase!.storage.from('listing-media').getPublicUrl(path).data.publicUrl });

/** Reads sections and sub-sections; people see open ones, the admin sees all. */
export async function fetchSections(): Promise<Section[]> {
  if (!isLive || !supabase) return builtInSections;
  const [{ data: cats, error }, { data: subs, error: e2 }] = await Promise.all([
    supabase.from('categories').select('id, slug, name_ar, icon_path, hint, is_active, show_on_home, sort_order, default_delivery').order('sort_order'),
    supabase.from('subcategories').select('category_id, key, label, icon, image_path, hint, sort_order, is_active').order('sort_order'),
  ]);
  if (error) throw error;
  if (e2) throw e2;
  const list: Section[] = (cats ?? []).map((c: Record<string, any>) => {
    const key = categoryKeyFor(c.slug) ?? c.slug;
    const builtIn = builtInSections.find((s) => s.key === key);
    return {
      key, slug: c.slug, name: c.name_ar ?? builtIn?.name ?? c.slug,
      iconPath: c.icon_path ?? null,
      hint: c.hint ?? null, open: !!c.is_active, onHome: !!c.is_active && c.show_on_home !== false,
      delivery: c.default_delivery ?? builtIn?.delivery ?? 'by_player_id',
      subs: (subs ?? []).filter((s: Record<string, any>) => s.category_id === c.id && s.is_active).map((s: Record<string, any>) => {
        const known = builtIn?.subs.find((b) => b.key === s.key);
        return {
          key: s.key, label: s.label, icon: s.icon ?? known?.icon ?? 'pricetag', hint: s.hint ?? undefined,
          imagePath: s.image_path ?? null,
        };
      }),
    };
  });
  current = list;
  return list;
}

/** The picture of a section: the admin's upload, else the one shipped with the app. Computed at
 * render time because the device cache keeps only the path. */
export function sectionIcon(s: Pick<Section, 'key' | 'iconPath'>): Img {
  if (s.iconPath && supabase) return publicUrl(s.iconPath);
  return (categoryIcons as Record<string, number>)[s.key] ?? fallbackIcon;
}
export const subImage = (t: SectionSub): Img | null => (t.imagePath && supabase ? publicUrl(t.imagePath) : null);

/** Remembers the latest list so plain helpers (labels on cards, links) read the admin's names. */
export function rememberSections(list: Section[]) { if (list.length) current = list; }

export const sectionFor = (keyOrSlug: string | null | undefined): Section | null =>
  (keyOrSlug ? current.find((s) => s.key === keyOrSlug || s.slug === keyOrSlug) : null) ?? null;
export const sectionName = (k: string | null | undefined) => sectionFor(k)?.name ?? '';
export const subTypesFor = (k: string | null | undefined): SectionSub[] | undefined => {
  const subs = sectionFor(k)?.subs;
  return subs && subs.length ? subs : undefined;
};
/** The label of a sub-section by its key, wherever it is. */
export function subLabel(key: string | null | undefined): string | null {
  if (!key) return null;
  for (const s of current) { const hit = s.subs.find((t) => t.key === key); if (hit) return hit.label; }
  return null;
}
/** A section key from a link: a known key, a database slug, or a section the admin added. */
export const sectionKeyFor = (slug: string | undefined): SectionKey | null =>
  categoryKeyFor(slug) ?? (slug && current.some((s) => s.slug === slug) ? slug : null);
export const slugOf = (k: SectionKey) => (categorySlug as Record<string, string>)[k] ?? k;
