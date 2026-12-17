import { STORE_EDITION } from '../lib/edition';
// Catalogue filters: what each of the eight home categories can be filtered by, and how a
// filter set is sent to the database's search_listings function.
import type { CategoryKey, Rank } from './mock';

export type LinkKind = 'email' | 'phone' | 'facebook' | 'twitter';
export type Sort = 'new' | 'cheap' | 'expensive' | 'rating' | 'strong';

export type CatalogFilters = {
  q: string;
  sort: Sort;
  priceMin?: number;
  priceMax?: number;
  instant: boolean;
  warrantyMin?: number;
  /** The sub-type inside the tile (listings.subcategory). */
  subcategory?: PopularityType;
  /** The option inside that sub-type, where it has options (listings.sub_option). */
  subOption?: string;
  /** Metro Royale: one catalog item (e.g. a rare melee weapon). */
  metroItem?: string;
  /** Metro Royale: skin, rarity colour, traits that must all be on the item, and a minimum trait count. */
  metroVariant?: 'iron_front' | 'cobra' | 'plain';
  metroRarity?: 'gold' | 'red' | 'purple';
  metroTraits?: string[];
  metroTraitsMin?: number;
  // Accounts only
  ranks: Rank[];
  levelMin?: number;
  levelMax?: number;
  collectionMin?: number;
  collectionMax?: number;
  mythicMin?: number;
  xSuitsMin?: number;
  maxedMin?: number;
  upgradedMin?: number;
  vehiclesMin?: number;
  rares: string[];
  guns: string[];
  links: LinkKind[];
};

/**
 * Sub-types inside each home tile. Keys are stored on listings.subcategory and checked by the
 * database against categories.subcategory_keys, so they must not change.
 */
export type PopularityType = string;
export type SubType = { key: string; label: string; icon: string; hint?: string };
export const subTypes: Partial<Record<CategoryKey, SubType[]>> = {
  popularity: [
    { key: 'planes', label: 'طيارات', icon: 'airplane', hint: 'تظهر الطائرات للمشتري مع وسم «دعم فوري»، أي يجب أن ترد على الطلبات بسرعة.' },
    { key: 'cars_gifts', label: 'سيارات وهدايا كبيرة', icon: 'car-sport' },
    { key: 'misc', label: 'متفرقات', icon: 'sparkles' },
  ],
  uc: [
    { key: 'uc_topup', label: 'اشحن بنفسك', icon: 'flash', hint: 'يعطيك المشتري معرّفه (ID) فتشحن له الشدات على حسابه مباشرة.' },
    { key: 'uc_code', label: 'رمز شحن', icon: 'qr-code', hint: 'تسلّم المشتري رمز شحن رسمياً يستخدمه بنفسه. يصل الرمز بعد الدفع فقط.' },
    { key: 'royal_pass', label: 'رويال باس', icon: 'ribbon' },
    { key: 'prime', label: 'برايم وبرايم بلس', icon: 'star' },
  ],
  cars: [
    { key: 'coop_card', label: 'كروت تعاون', icon: 'card' },
    { key: 'car_skin', label: 'مظاهر السيارات', icon: 'car-sport' },
    { key: 'car_seasonal', label: 'موسمية ومحدودة', icon: 'time', hint: 'سيارات تُطرح لفترة محدودة مع موسم أو تعاون.' },
  ],
  xsuits: [
    { key: 'x_suit', label: 'بدلات X', icon: 'shirt' },
    { key: 'seasonal', label: 'محتوى الموسم', icon: 'calendar', hint: 'أزياء وأطقم الموسم الحالي والأحداث المحدودة.' },
    { key: 'outfit_skin', label: 'ملابس وأزياء', icon: 'body' },
    { key: 'gun_skin', label: 'مظاهر الأسلحة', icon: 'flame' },
  ],
  services: [
    { key: 'level_up', label: 'رفع المستوى', icon: 'trending-up' },
    { key: 'rank_push', label: 'رفع رتبة', icon: 'medal', hint: 'رفع الرتبة حتى الإيس. لرفع الكونكر قسم خاص.' },
    { key: 'achievements', label: 'إنجازات وألقاب', icon: 'trophy' },
    { key: 'names', label: 'أسماء', icon: 'text' },
    { key: 'clans', label: 'كلانات', icon: 'people' },
    { key: 'channels', label: 'قنوات وصفحات', icon: 'megaphone' },
    { key: 'coaching', label: 'تدريب وإعدادات', icon: 'school' },
    { key: 'design', label: 'تصميم ومونتاج', icon: 'color-palette' },
    { key: 'merchant', label: 'خدمات تجار', icon: 'briefcase' },
    { key: 'other', label: 'غير ذلك', icon: 'construct' },
  ],
  conqueror: [
    { key: 'conq_classic', label: 'كونكر', icon: 'trophy', hint: 'كونكر الكلاسيك: أعلى رتبة، لأول 500 لاعب في الخادم.' },
    { key: 'conq_ultimate', label: 'كونكر ألتيميت', icon: 'diamond', hint: 'ألتيميت رويال: رتبه من فانغارد إلى ليجند، وأعلى 500 لاعب يدخلون قائمة التوب.' },
    { key: 'conq_metro', label: 'كونكر مترو', icon: 'cube', hint: 'رفع تصنيف مترو رويال.' },
  ],
  metro: [
    { key: 'gear', label: 'سلاح أو عتاد', icon: 'cube' },
    { key: 'stash', label: 'مخزون كامل', icon: 'albums' },
  ],
};

/**
 * The second level, inside a sub-type (listings.sub_option). The database requires one of these
 * when a sub-type has them (categories.sub_options), so keys must match it.
 */
export const subOptions: Record<string, { key: string; label: string }[]> = {
  conq_classic: [{ key: 'normal', label: 'كونكر عادي' }, { key: 'high_kd', label: 'كونكر بمعدل قتل (KD) مرتفع' }, { key: 'top', label: 'توب (أول 100)' }],
  conq_ultimate: [{ key: 'legend', label: 'ليجند' }, { key: 'top', label: 'توب ألتيميت' }, { key: 'title', label: 'ألقاب ألتيميت' }],
  conq_metro: [{ key: 'normal', label: 'كونكر مترو' }, { key: 'top', label: 'توب مترو' }],
};
export const subOptionLabel = (sub: string | null | undefined, opt: string | null | undefined) =>
  (sub && opt ? subOptions[sub]?.find((o) => o.key === opt)?.label : null) ?? null;

export const popularityTypes = subTypes.popularity!;
const allSubTypes = Object.values(subTypes).flat() as SubType[];
export const popularityTypeLabel = (k: string | null | undefined) => allSubTypes.find((t) => t.key === k)?.label ?? null;
export const subTypeLabel = popularityTypeLabel;

export const emptyFilters: CatalogFilters = { q: '', sort: 'new', instant: false, ranks: [], rares: [], guns: [], links: [] };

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

export const hasAccountFilters = (k: string) => k === 'accounts';

// The App Store edition shows no prices, so it has no price sorts either.
export const sorts: { key: Sort; label: string }[] = ([
  { key: 'new', label: 'الأحدث' }, { key: 'cheap', label: 'الأرخص' },
  { key: 'expensive', label: 'الأغلى' }, { key: 'rating', label: 'الأعلى تقييماً' },
] as { key: Sort; label: string }[]).filter((s) => !STORE_EDITION || (s.key !== 'cheap' && s.key !== 'expensive'));

export const filterRanks: Rank[] = ['conqueror', 'ace_dominator', 'ace_master', 'ace', 'crown', 'diamond'];
export const linkLabels: Record<LinkKind, string> = { email: 'بريد إلكتروني', phone: 'هاتف', facebook: 'فيسبوك', twitter: 'تويتر' };
export const warrantySteps = [7, 14, 30];
export const mythicSteps = [100, 300, 500, 1000];
export const xSuitSteps = [1, 3, 5, 10];
export const maxedSteps = [1, 3, 5, 10];
export const upgradedSteps = [10, 30, 50, 80];
export const vehicleSteps = [1, 3, 5, 10];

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
  return [f.priceMin != null || f.priceMax != null, f.instant, f.subcategory != null, f.subOption != null, f.metroItem != null, f.metroVariant != null, f.metroRarity != null, !!f.metroTraits?.length, !!f.metroTraitsMin, f.warrantyMin != null, f.ranks.length > 0,
    f.levelMin != null || f.levelMax != null, f.collectionMin != null || f.collectionMax != null, f.mythicMin != null,
    f.xSuitsMin != null, f.maxedMin != null, f.upgradedMin != null, f.vehiclesMin != null, f.rares.length > 0,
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
  if (f.subcategory) out.subcategory = f.subcategory;
  if (f.subcategory && f.subOption) out.sub_option = f.subOption;
  if (f.metroItem) out.metro_item = f.metroItem;
  if (f.metroVariant) out.metro_variant = f.metroVariant;
  if (f.metroRarity) out.metro_rarity = f.metroRarity;
  if (f.metroTraits?.length) out.metro_traits = f.metroTraits;
  if (f.metroTraitsMin) out.metro_traits_min = f.metroTraitsMin;
  if (withAccountFilters) {
    if (f.ranks.length) out.ranks = f.ranks;
    if (f.levelMin != null) out.account_level_min = f.levelMin;
    if (f.levelMax != null) out.account_level_max = f.levelMax;
    if (f.collectionMin != null) out.collection_level_min = f.collectionMin;
    if (f.collectionMax != null) out.collection_level_max = f.collectionMax;
    if (f.mythicMin != null) out.mythic_items_min = f.mythicMin;
    if (f.xSuitsMin != null) out.x_suits_min = f.xSuitsMin;
    if (f.maxedMin != null) out.maxed_guns_min = f.maxedMin;
    if (f.upgradedMin != null) out.upgradable_guns_min = f.upgradedMin;
    if (f.vehiclesMin != null) out.vehicles_min = f.vehiclesMin;
    if (f.rares.length) out.rares = f.rares;
    if (f.guns.length) out.guns = f.guns;
    if (f.links.length) out.changeable_links = f.links;
  }
  return out;
}

export const dbSort: Record<Sort, string> = { new: 'newest', cheap: 'price_asc', expensive: 'price_desc', rating: 'rating', strong: 'strongest' };

/** What a store says it sells when applying (store_applications.categories, enum category_kind). */
export const storeKinds = [
  { key: 'account', label: 'حسابات' }, { key: 'uc', label: 'شدات' }, { key: 'popularity', label: 'شعبية' },
  { key: 'metro_gear', label: 'مترو رويال' }, { key: 'x_suit', label: 'بدلات X' }, { key: 'coop_card', label: 'سيارات' },
  { key: 'service', label: 'خدمات ورفع كونكر' },
] as const;
export const storeKindName = (key: string) => storeKinds.find((k) => k.key === key)?.label ?? key;

/** The highest collection level the game has today; anything above it is a typo or a lie. */
export const MAX_COLLECTION_LEVEL = 101;
export const COLLECTION_LEVEL_ERROR = 'مستوى المجموعات غير صحيح';
export const collectionLevelBad = (v: string | number | undefined | null) => Number(v) > MAX_COLLECTION_LEVEL;
