// Catalogue filters: what each of the eight home categories can be filtered by, and how a
// filter set is sent to the database's search_listings function.
import type { CategoryKey, Rank } from './mock';

export type LinkKind = 'email' | 'phone' | 'facebook' | 'twitter';
export type Region = 'global' | 'korea';
export type Sort = 'new' | 'cheap' | 'expensive' | 'rating';

export type CatalogFilters = {
  q: string;
  sort: Sort;
  priceMin?: number;
  priceMax?: number;
  instant: boolean;
  warrantyMin?: number;
  // Accounts only
  ranks: Rank[];
  levelMin?: number;
  levelMax?: number;
  region?: Region;
  mythicMin?: number;
  xSuitsMin?: number;
  guns: string[];
  links: LinkKind[];
};

export const emptyFilters: CatalogFilters = { q: '', sort: 'new', instant: false, ranks: [], guns: [], links: [] };

/** Home grid keys → database category slugs. */
export const categorySlug: Record<CategoryKey, string> = {
  accounts: 'accounts', uc: 'uc', popularity: 'popularity', cars: 'cars', services: 'services',
  conqueror: 'conqueror', metro: 'metro', xsuits: 'x-suits',
};

/** Accepts a home key or a database slug (e.g. 'x-suits') from a link. */
export function categoryKeyFor(slug: string | undefined): CategoryKey | null {
  if (!slug) return null;
  const hit = (Object.keys(categorySlug) as CategoryKey[]).find((k) => k === slug || categorySlug[k] === slug);
  return hit ?? null;
}

export const hasAccountFilters = (k: CategoryKey) => k === 'accounts';

export const sorts: { key: Sort; label: string }[] = [
  { key: 'new', label: 'الأحدث' }, { key: 'cheap', label: 'الأرخص' },
  { key: 'expensive', label: 'الأغلى' }, { key: 'rating', label: 'الأعلى تقييماً' },
];

export const filterRanks: Rank[] = ['conqueror', 'ace_dominator', 'ace_master', 'ace', 'crown', 'diamond'];
export const regions: { key: Region; label: string }[] = [{ key: 'global', label: 'عالمي' }, { key: 'korea', label: 'كوري' }];
export const linkLabels: Record<LinkKind, string> = { email: 'إيميل', phone: 'هاتف', facebook: 'فيسبوك', twitter: 'تويتر' };
export const warrantySteps = [7, 14, 30];
export const mythicSteps = [1, 3, 5, 10];
export const xSuitSteps = [1, 3, 5];

/**
 * Upgradable gun skins buyers search for. The key is stored on the account's specs
 * (account_specs.upgraded_gun_list), so keys must not change once sellers use them;
 * labels can be renamed freely.
 */
export const gunCatalog: { key: string; label: string }[] = [
  { key: 'm416_glacier', label: 'M416 الثلجي' },
  { key: 'm416_fool', label: 'M416 المهرّج' },
  { key: 'm416_imperial', label: 'M416 الإمبراطوري' },
  { key: 'm416_lizard', label: 'M416 السحلية' },
  { key: 'akm_glacier', label: 'AKM الثلجي' },
  { key: 'akm_desert', label: 'AKM الصحراوي' },
  { key: 'ump45_glacier', label: 'UMP45 الثلجي' },
  { key: 'awm_godzilla', label: 'AWM غودزيلا' },
  { key: 'm24_pharaoh', label: 'M24 الفراعنة' },
  { key: 'scarl_pumpkin', label: 'SCAR-L اليقطين' },
  { key: 'groza_upgraded', label: 'جروزا مطوّرة' },
  { key: 'm762_upgraded', label: 'M762 مطوّر' },
  { key: 'uzi_upgraded', label: 'UZI مطوّر' },
  { key: 'kar98_upgraded', label: 'Kar98K مطوّر' },
  { key: 'awm_upgraded', label: 'AWM مطوّر' },
];
export const gunLabel = (key: string) => gunCatalog.find((g) => g.key === key)?.label ?? key;

/** How many filters (beyond search and sort) are on, for the badge on the filter button. */
export function activeFilterCount(f: CatalogFilters) {
  return [f.priceMin != null || f.priceMax != null, f.instant, f.warrantyMin != null, f.ranks.length > 0,
    f.levelMin != null || f.levelMax != null, f.region != null, f.mythicMin != null, f.xSuitsMin != null,
    f.guns.length > 0, f.links.length > 0].filter(Boolean).length;
}

/** The JSON filter object search_listings expects (see private.listing_matches). */
export function toDbFilters(f: CatalogFilters, withAccountFilters: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (f.q.trim()) out.q = f.q.trim();
  if (f.priceMin != null) out.price_min = f.priceMin;
  if (f.priceMax != null) out.price_max = f.priceMax;
  if (f.instant) out.instant = true;
  if (f.warrantyMin != null) out.warranty_min = f.warrantyMin;
  if (withAccountFilters) {
    if (f.ranks.length) out.ranks = f.ranks;
    if (f.levelMin != null) out.account_level_min = f.levelMin;
    if (f.levelMax != null) out.account_level_max = f.levelMax;
    if (f.region) out.region = f.region;
    if (f.mythicMin != null) out.mythic_items_min = f.mythicMin;
    if (f.xSuitsMin != null) out.x_suits_min = f.xSuitsMin;
    if (f.guns.length) out.guns = f.guns;
    if (f.links.length) out.changeable_links = f.links;
  }
  return out;
}

export const dbSort: Record<Sort, string> = { new: 'newest', cheap: 'price_asc', expensive: 'price_desc', rating: 'rating' };
