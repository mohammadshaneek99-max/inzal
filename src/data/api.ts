import { sectionOnIos } from '../lib/edition';
// Live data access. Every function falls back to the demo data when the app has no
// database keys (web previews), so screens work the same in both modes.
import { isLive, supabase } from '../lib/supabase';
import { publicUrl, signedUrls, uploadFile, type Picked } from '../lib/upload';
import { parseVideoUrl, type VideoLink } from '../lib/videoLinks';
import * as mock from './mock';
import type { ChatMessage, Conversation, LedgerItem, OrderRow, OrderStatus, Rank } from './mock';
import { metroImage, type MetroRarity, type MetroStash, type MetroVariant, type WeaponClass } from './metro';
import { categoryKeyFor, categorySlug, dbSort, hasAccountFilters, toDbFilters, type CatalogFilters, type PopularityType } from './filters';
import { dateLocale } from '../lib/lang';

type Img = number | { uri: string };

const categoryArt: Record<string, number> = {
  // Original art (no game artwork): shown on a listing that has no photo of its own.
  accounts: require('../../assets/x/art_accounts.png'),
  popularity: require('../../assets/x/art_popularity.png'),
  uc: require('../../assets/x/art_uc.png'),
  metro: require('../../assets/x/art_metro.png'),
  'x-suits': require('../../assets/x/art_xsuits.png'),
  cars: require('../../assets/x/art_cars.png'),
  'coop-cards': require('../../assets/x/art_cars.png'),
  conqueror: require('../../assets/x/art_conqueror.png'),
  services: require('../../assets/x/art_services.png'),
};
const defaultArt = require('../../assets/x/chest-sm.png');
const storeArt = require('../../assets/x/shop.png');
/** A store's picture: its own, else the owner's profile photo, else the default shop art. */
const storeImage = (s: { avatar_url?: string | null; owner?: { avatar_url?: string | null } | null }): Img => {
  const url = s.avatar_url || s.owner?.avatar_url;
  return url && /^https:\/\//.test(url) ? { uri: url } : storeArt;
};
const STORE_PIC = 'avatar_url, owner:profiles!stores_owner_id_fkey(avatar_url)';

/**
 * A channel name used once. The realtime client hands back an existing channel for a name it already
 * has, and adding listeners to one that is already open throws; that happened when the same chat or
 * order was open twice (chat → order → the same chat again) and took the screen down.
 */
const uniqueTopic = (name: string) => `${name}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function db() {
  if (!supabase) throw new Error('offline');
  return supabase;
}

export function mediaUrl(path: string | null | undefined, slug?: string): Img {
  if (path && supabase) return { uri: supabase.storage.from('listing-media').getPublicUrl(path).data.publicUrl };
  return (slug && categoryArt[slug]) || defaultArt;
}

/** "منذ ساعة", "أمس", "قبل 3 أيام" — short Arabic relative time. */
export function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'الآن';
  // Arabic counts: 1 → singular, 2 → dual, 3-10 → plural, 11+ → singular again.
  const n = (k: number, one: string, two: string, few: string, many: string) =>
    k === 1 ? one : k === 2 ? two : k <= 10 ? `${k} ${few}` : `${k} ${many}`;
  if (mins < 60) return `قبل ${n(mins, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة')}`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `قبل ${n(hours, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'أمس';
  if (days < 30) return `قبل ${n(days, 'يوم', 'يومين', 'أيام', 'يوم')}`;
  const months = Math.round(days / 30);
  if (months < 12) return `قبل ${n(months, 'شهر', 'شهرين', 'أشهر', 'شهر')}`;
  return `قبل ${n(Math.round(months / 12), 'سنة', 'سنتين', 'سنوات', 'سنة')}`;
}

const clock = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString(dateLocale, { hour: 'numeric', minute: '2-digit' }) : null;

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------
let categoryIds: Record<string, number> | null = null;
export async function categoryId(slug: string): Promise<number | null> {
  if (!categoryIds) {
    const { data, error } = await db().from('categories').select('id, slug');
    if (error) throw error;
    categoryIds = Object.fromEntries((data ?? []).map((c) => [c.slug, c.id]));
  }
  return categoryIds?.[slug] ?? null;
}

// ---------------------------------------------------------------------------
// Catalogue search (all eight home categories)
// ---------------------------------------------------------------------------
export type MetroSummary = {
  key: string | null; variant: MetroVariant | null; traits: string[]; rarity: MetroRarity;
  stash: MetroStash | null; hasCover: boolean;
};
export type CatalogItem = ListingCardData & {
  subcategory?: PopularityType | null;
  account: AccountSummary | null;
  metro?: MetroSummary | null;
};

export async function searchCatalog(key: string, f: CatalogFilters, offset = 0, limit = 20): Promise<CatalogItem[]> {
  const withAccount = hasAccountFilters(key);
  if (!isLive) {
    if (offset > 0) return [];
    if (key === 'metro') return demoMetroListings(f);
    if (withAccount) {
      return mock.accountListings.map((a) => ({
        id: a.id, title: a.title, price: a.price, image: a.image, href: `/listing/${a.id}`, storeName: a.store,
        storeVerified: a.verified, rating: 4.8, reviews: 120, instant: false, endsAt: null,
        account: { level: a.level, collection: a.collection, rank: a.rank, xSuits: a.xSuits, mythic: 0, guns: [], upgraded: a.upgradedGuns, maxed: 0, vehicles: 0, rares: [] },
      }));
    }
    return [];
  }
  const slug = (categorySlug as Record<string, string>)[key] ?? key;
  const cat = await categoryId(slug);
  if (cat == null) return [];
  const { data, error } = await db().rpc('search_listings', {
    p_category: cat, p_filters: toDbFilters(f, withAccount), p_sort: dbSort[f.sort], p_limit: limit, p_offset: offset,
  });
  if (error) throw error;
  // search_listings ranks verified-ownership listings first; the flag itself is read here.
  const ids = (data ?? []).map((r: Record<string, any>) => r.listing_id as string);
  const verified = new Set<string>();
  const picks = new Set<string>();
  const stock = new Map<string, number>();
  if (ids.length) {
    const { data: v } = await db().from('listings').select('id, ownership_verified, admin_pick, listing_type, stock').in('id', ids);
    for (const x of v ?? []) {
      if (withAccount && x.ownership_verified) verified.add(x.id as string);
      if (x.admin_pick) picks.add(x.id as string);
      if (x.listing_type === 'package' && x.stock != null) stock.set(x.id as string, Number(x.stock));
    }
  }
  return (data ?? []).map((r: Record<string, any>) => ({
    ownershipVerified: verified.has(r.listing_id), pick: picks.has(r.listing_id), stockLeft: stock.get(r.listing_id) ?? null,
    id: r.listing_id, title: r.title, price: Number(r.price_usdt), image: mediaUrl(r.cover_path, slug),
    href: `/listing/${r.listing_id}`, storeName: r.store_name, storeVerified: !!r.store_verified,
    rating: Number(r.store_rating ?? 0), reviews: r.store_reviews ?? 0, instant: !!r.instant, endsAt: null,
    subcategory: (r.subcategory ?? null) as PopularityType | null,
    storeIdVerified: !!r.store_id_verified,
    metro: r.metro_item_key || r.metro_stash ? {
      key: r.metro_item_key ?? null, variant: r.metro_variant ?? null, traits: r.metro_traits ?? [],
      rarity: r.metro_rarity ?? 'gold', stash: r.metro_stash ?? null, hasCover: !!r.cover_path,
    } : null,
    account: withAccount ? {
      level: r.account_level ?? 0, collection: r.collection_level ?? 0, rank: (r.highest_rank ?? null) as Rank | null,
      xSuits: r.x_suits ?? 0, mythic: r.mythic_items ?? 0, guns: r.upgraded_gun_list ?? [], upgraded: r.upgradable_guns ?? 0,
      maxed: r.maxed_guns ?? 0, vehicles: r.upgraded_vehicles ?? 0, rares: r.rare_items ?? [],
    } : null,
  }));
}

const emptyFiltersForDemo: CatalogFilters = { q: '', sort: 'new', instant: false, ranks: [], rares: [], guns: [], links: [] };
/** Offline preview data for the Metro screens. */
function demoMetroListings(f: CatalogFilters): CatalogItem[] {
  const rows: [string, string, MetroVariant | null, string[], MetroRarity, number, MetroStash | null][] = [
    ['mk14', 'Mk14', 'cobra', ['explosive_rounds', 'ext_mag', 'smart_scope', 'excellent_rounds'], 'gold', 55, null],
    ['mk14', 'Mk14', 'iron_front', ['ap_rounds', 'light_mag'], 'gold', 32, null],
    ['mk14', 'Mk14', 'plain', ['assembly'], 'red', 18, null],
    ['m416', 'M416', 'iron_front', ['explosive_rounds', 'ext_mag', 'pierce_rounds'], 'gold', 40, null],
    ['awm', 'AWM', 'cobra', [], 'gold', 25, null],
    ['armor', 'درع', 'cobra', ['protection_set', 'durable', 'lead_lined', 'limb_armor'], 'gold', 60, null],
    ['', 'مخزون مترو كامل', null, [], 'gold', 300, { weapons: 14, armor: 4, helmets: 3, backpacks: 2, mythic: 6 }],
  ];
  return rows
    .map((r, i) => [i, ...r] as const)
    .filter(([, k, , v, t, , , st]) => (f.subcategory === 'stash' ? !!st : !st)
      && (!f.metroItem || k === f.metroItem) && (!f.metroVariant || v === f.metroVariant)
      && (!f.metroTraitsMin || t.length >= f.metroTraitsMin) && (!f.metroTraits?.length || f.metroTraits.every((x) => t.includes(x))))
    .sort((a, b) => (f.sort === 'strong' ? b[4].length - a[4].length : f.sort === 'cheap' ? a[6] - b[6] : f.sort === 'expensive' ? b[6] - a[6] : 0))
    .map(([i, k, name, v, t, rarity, price, stash]) => ({
      id: `metro-${i}`, title: stash ? name : name, price, image: categoryArt.metro, href: `/listing/metro-${i}`,
      storeName: 'متجر النخبة', storeVerified: true, rating: 4.9, reviews: 88, instant: true, endsAt: null, account: null,
      metro: { key: k || null, variant: v, traits: t, rarity, stash, hasCover: false },
    }));
}

export type Season = { title: string; endsAt: string };
/** The running season of a kind (e.g. the popularity battle), if an admin has set one up. */
export async function fetchActiveSeason(kind: 'popularity_battle' | 'new_season' | 'metro_chapter' | 'ramadan' | 'custom'): Promise<Season | null> {
  if (!isLive) return null;
  const now = new Date().toISOString();
  const { data } = await db().from('seasons').select('title_ar, ends_at').eq('kind', kind)
    .lte('starts_at', now).gt('ends_at', now).order('ends_at').limit(1).maybeSingle();
  return data ? { title: data.title_ar, endsAt: data.ends_at } : null;
}

// ---------------------------------------------------------------------------
// Limited-time offers (paid "home_featured" promotions that are running right now)
// ---------------------------------------------------------------------------
export type ListingCardData = {
  id: string; title: string; price: number; image: Img; href: string;
  storeName: string; storeVerified: boolean; rating: number; reviews: number;
  instant: boolean; endsAt: string | null;
  /** The section's slug, when the query read it. */
  section?: string | null;
  /** Jordanian ID check approved («موثق بالهوية»). */
  storeIdVerified?: boolean;
  /** Account listings: an admin verified the seller owns the game account («ملكية موثّقة»). */
  ownershipVerified?: boolean;
  /** Units left on a counted listing; null when it is one of a kind or the quantity is open. */
  stockLeft?: number | null;
  /** Marked «موصى به» by the admin. */
  pick?: boolean;
  /** Account listings: the strength buyers compare at a glance (badges on the card). */
  account?: AccountSummary | null;
};
export type AccountSummary = {
  level: number; collection: number; rank: Rank | null; xSuits: number; mythic: number; guns: string[];
  upgraded: number; maxed: number; vehicles: number; rares: string[];
};
const accountSummary = (sp: Record<string, any> | null | undefined): AccountSummary | null => (sp ? {
  level: sp.account_level ?? 0, collection: sp.collection_level ?? 0, rank: (sp.highest_rank ?? null) as Rank | null,
  xSuits: sp.x_suits ?? 0, mythic: sp.mythic_items ?? 0, guns: sp.upgraded_gun_list ?? [], upgraded: sp.upgradable_guns ?? 0,
  maxed: sp.maxed_guns ?? 0, vehicles: sp.upgraded_vehicles ?? 0, rares: sp.rare_items ?? [],
} : null);

// Delivery counts as instant when the seller promises it within 15 minutes, or, with no
// promise set, when it goes straight to the buyer's player ID or as a code.
const instantMethods = ['by_player_id', 'redeem_code'];
export const isInstantDelivery = (method: string | null | undefined, etaMinutes: number | null | undefined) =>
  etaMinutes != null ? etaMinutes <= 15 : instantMethods.includes(method ?? '');

export async function fetchOffers(): Promise<ListingCardData[]> {
  if (!isLive) {
    const end = new Date(Date.now() + 5 * 3600 * 1000).toISOString();
    return mock.offers.map((o) => ({
      id: o.id, title: o.title, price: o.price, image: o.image, href: o.href, storeName: 'متجر النخبة',
      storeVerified: true, rating: 4.9, reviews: 128, instant: o.id === 'uc-deal', endsAt: end,
    }));
  }
  const now = new Date().toISOString();
  const { data, error } = await db().from('promotions')
    .select('ends_at, listing:listings!inner(id, title, price_usdt, cover_path, status, ownership_verified, admin_pick, delivery_method, delivery_eta_minutes, category:categories(slug), store:stores(name, tier, status, rating_weighted, reviews_count, id_verified), specs:account_specs(account_level, collection_level, highest_rank, x_suits, mythic_items, upgradable_guns, maxed_guns, upgraded_vehicles, upgraded_gun_list, rare_items))')
    .eq('placement', 'home_featured').lte('starts_at', now).gt('ends_at', now)
    .order('ends_at', { ascending: true }).limit(12);
  if (error) throw error;
  const seen = new Set<string>();
  const out: ListingCardData[] = [];
  for (const p of (data ?? []) as Record<string, any>[]) {
    const l = p.listing;
    if (!l || l.status !== 'active' || l.store?.status !== 'active' || seen.has(l.id)) continue;
    seen.add(l.id);
    out.push({
      id: l.id, title: l.title, price: Number(l.price_usdt), image: mediaUrl(l.cover_path, l.category?.slug),
      href: `/listing/${l.id}`, storeName: l.store?.name ?? '', storeVerified: l.store?.tier !== 'new',
      rating: Number(l.store?.rating_weighted ?? 0), reviews: l.store?.reviews_count ?? 0,
      instant: isInstantDelivery(l.delivery_method, l.delivery_eta_minutes), endsAt: p.ends_at,
      storeIdVerified: !!l.store?.id_verified, ownershipVerified: !!l.ownership_verified, pick: !!l.admin_pick,
    stockLeft: l.listing_type === 'package' && l.stock != null ? Number(l.stock) : null,
      account: accountSummary(Array.isArray(l.specs) ? l.specs[0] : l.specs),
    });
  }
  return out;
}

export type ListingReview = { id: string; rating: number; comment: string | null; when: string };
export type ListingDetail = {
  id: string; title: string; price: number; description: string | null; categorySlug: string;
  subcategory: PopularityType | null;
  subOption?: string | null;
  media: { kind: 'image'; source: Img }[];
  video: VideoLink | null;
  /** A video sent through the Telegram bot, played via the relay. */
  tgVideo: { url: string; seconds: number } | null;
  deliveryMethod: string; instant: boolean; etaMinutes: number | null; warrantyDays: number;
  storeId: string; storeName: string; storeRating: number; storeReviews: number; storeDeals: number;
  storeDisputed: number; storeVerified: boolean; storeResponseMinutes: number | null; storeSince: string | null;
  storeIdVerified: boolean; storeCountry: string; ownershipVerified?: boolean;
  pick?: boolean;
  metro?: (MetroSummary & { name: string | null; kind: string | null }) | null;
  status?: string; listingType?: 'single' | 'package'; stock?: number | null; storeOwnerId?: string | null; storeActive?: boolean; storeLastActive?: string | null;
  reviews: ListingReview[];
  specs: null | {
    region: string | null; level: number; collection: number; rank: Rank | null; xSuits: number; mythic: number; rares: string[];
    upgradedGuns: number; maxedGuns: number; guns: string[]; vehicles: number; killMessages: number; popularity: number;
    links: { email: string; phone: string; facebook: string; twitter: string }; thirdLinkFree: boolean; firstLink?: string | null;
  };
};

export async function fetchListing(id: string): Promise<ListingDetail | null> {
  if (!isLive && id.startsWith('metro-')) {
    const row = demoMetroListings({ ...emptyFiltersForDemo, subcategory: id === 'metro-6' ? 'stash' : undefined })
      .find((r) => r.id === id) ?? demoMetroListings(emptyFiltersForDemo)[0];
    const pic = metroImage(row.metro?.key, row.metro?.variant);
    return {
      id: row.id, title: row.title, price: row.price, description: 'سلاح نظيف، وجميع الميزات مثبتة في اللعبة. التسليم داخل المباراة.',
      categorySlug: 'metro', subcategory: 'gear', media: [{ kind: 'image', source: pic ?? categoryArt.metro }], video: null, tgVideo: null,
      deliveryMethod: 'in_match', instant: true, etaMinutes: 15, warrantyDays: 0, storeId: 'nakhba', storeName: 'متجر النخبة',
      storeRating: 4.9, storeReviews: 88, storeDeals: 312, storeDisputed: 1, storeVerified: true, storeResponseMinutes: 4,
      storeSince: '2026-01-01', reviews: [], storeIdVerified: true, storeCountry: 'JO', specs: null,
      metro: row.metro ? { ...row.metro, name: row.title, kind: row.metro.key === 'armor' ? 'armor' : 'weapon' } : null,
    } as ListingDetail;
  }
  if (!isLive) {
    const a = mock.accountListings.find((x) => x.id === id) ?? mock.accountListings[0];
    return {
      id: a.id, title: a.title, price: a.price, description: null, categorySlug: 'accounts', subcategory: null,
      media: [{ kind: 'image', source: a.image }], video: null, tgVideo: null, deliveryMethod: 'account_handover', instant: false, etaMinutes: 60, warrantyDays: 7,
      storeId: 'nakhba', storeName: a.store, storeRating: 4.9, storeReviews: 320, storeDeals: 1284, storeDisputed: 3,
      storeVerified: a.verified, storeResponseMinutes: 6, storeSince: '2026-01-01', reviews: [], storeIdVerified: false, storeCountry: 'JO',
      specs: {
        region: 'global', level: a.level, collection: a.collection, rank: a.rank, xSuits: a.xSuits, mythic: 4, rares: [],
        upgradedGuns: a.upgradedGuns, maxedGuns: 2, guns: ['m416_glacier'], vehicles: 0, killMessages: 0, popularity: a.popularity,
        links: { email: 'changeable', phone: 'changeable', facebook: 'none', twitter: 'none' }, thirdLinkFree: true,
      },
    };
  }
  const { data, error } = await db().from('listings')
    .select('id, title, price_usdt, description, subcategory, sub_option, cover_path, video_url, tg_video_seconds, ownership_verified, admin_pick, status, listing_type, stock, delivery_method, delivery_eta_minutes, warranty_days, metro_item_key, metro_variant, metro_traits, metro_rarity, metro_stash, metro:metro_items(name_ar, kind), category:categories(slug, default_warranty_days), store:stores(id, owner_id, status, last_active_at, name, tier, rating_weighted, reviews_count, completed_deals, orders_disputed, avg_response_minutes, created_at, id_verified, country), specs:account_specs(*), media:listing_media(storage_path, sort_order)')
    .eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const d = data as Record<string, any>;
  const s = Array.isArray(d.specs) ? d.specs[0] : d.specs;
  const slug = d.category?.slug;
  const relay = d.tg_video_seconds != null ? await tgRelayBase() : null;

  // Cover first, then the extra photos in the seller's order.
  const media: ListingDetail['media'] = [];
  const paths = new Set<string>();
  if (d.cover_path) { media.push({ kind: 'image', source: mediaUrl(d.cover_path, slug) }); paths.add(d.cover_path); }
  for (const m of [...(d.media ?? [])].sort((x: any, y: any) => x.sort_order - y.sort_order)) {
    if (!paths.has(m.storage_path)) { media.push({ kind: 'image', source: mediaUrl(m.storage_path, slug) }); paths.add(m.storage_path); }
  }
  // Metro gear without photos shows the catalogue picture of its item and skin.
  const metroPic = d.metro_item_key ? metroImage(d.metro_item_key, d.metro_variant) : null;
  if (metroPic != null) media.unshift({ kind: 'image', source: metroPic });
  if (!media.length) media.push({ kind: 'image', source: mediaUrl(null, slug) });

  const { data: rv } = d.store?.id
    ? await db().from('reviews').select('id, rating, comment, created_at').eq('store_id', d.store.id)
        .order('created_at', { ascending: false }).limit(5)
    : { data: [] as Record<string, any>[] };

  return {
    id: d.id, title: d.title, price: Number(d.price_usdt), description: d.description, categorySlug: slug, media,
    subcategory: (d.subcategory ?? null) as PopularityType | null,
    subOption: d.sub_option ?? null,
    video: parseVideoUrl(d.video_url),
    tgVideo: d.tg_video_seconds != null && relay ? { url: `${relay}/v/${d.id}`, seconds: d.tg_video_seconds } : null,
    deliveryMethod: d.delivery_method, etaMinutes: d.delivery_eta_minutes,
    instant: isInstantDelivery(d.delivery_method, d.delivery_eta_minutes),
    warrantyDays: d.warranty_days ?? d.category?.default_warranty_days ?? 0,
    storeId: d.store?.id, storeName: d.store?.name ?? '', storeRating: Number(d.store?.rating_weighted ?? 0),
    storeReviews: d.store?.reviews_count ?? 0, storeDeals: d.store?.completed_deals ?? 0, storeDisputed: d.store?.orders_disputed ?? 0,
    storeVerified: d.store?.tier !== 'new', storeResponseMinutes: d.store?.avg_response_minutes ?? null, storeSince: d.store?.created_at ?? null,
    storeIdVerified: !!d.store?.id_verified, storeCountry: d.store?.country ?? 'JO', ownershipVerified: !!d.ownership_verified, pick: !!d.admin_pick,
    status: d.status, listingType: d.listing_type ?? 'single', stock: d.stock ?? null, storeOwnerId: d.store?.owner_id ?? null,
    storeActive: d.store?.status === 'active', storeLastActive: d.store?.last_active_at ?? null,
    metro: d.metro_item_key || d.metro_stash ? {
      key: d.metro_item_key ?? null, variant: d.metro_variant ?? null, traits: d.metro_traits ?? [], rarity: d.metro_rarity ?? 'gold',
      stash: d.metro_stash ?? null, hasCover: !!d.cover_path, name: d.metro?.name_ar ?? null, kind: d.metro?.kind ?? null,
    } : null,
    reviews: (rv ?? []).map((r: Record<string, any>) => ({ id: r.id, rating: r.rating, comment: r.comment, when: ago(r.created_at) })),
    specs: s ? {
      region: s.region, level: s.account_level ?? 0, collection: s.collection_level ?? 0, rank: s.highest_rank, xSuits: s.x_suits ?? 0,
      mythic: s.mythic_items ?? 0, rares: s.rare_items ?? [], upgradedGuns: s.upgradable_guns ?? 0, maxedGuns: s.maxed_guns ?? 0, guns: s.upgraded_gun_list ?? [],
      vehicles: s.upgraded_vehicles ?? 0, killMessages: s.kill_messages ?? 0, popularity: Number(s.popularity ?? 0),
      links: { email: s.link_email, phone: s.link_phone, facebook: s.link_facebook, twitter: s.link_twitter },
      thirdLinkFree: !!s.third_link_free, firstLink: s.first_link ?? null,
    } : null,
  };
}

export async function placeOrder(listingId: string, opts: { playerUid?: string; popularityOpen?: boolean; quantity?: number; expectedPrice?: number; key: string }) {
  const { data, error } = await db().rpc('place_order', {
    p_listing_id: listingId, p_quantity: opts.quantity ?? 1, p_player_uid: opts.playerUid ?? null,
    p_popularity_open: opts.popularityOpen ?? false, p_idempotency_key: opts.key,
    p_expected_price: opts.expectedPrice ?? null,
  });
  if (error) throw error;
  return (data as { order_id: string; order_number: string }[])[0];
}

/** Current price and availability of the listings in the cart. */
export type CartListingState = { id: string; price: number; available: boolean; ownStore: boolean };
export async function fetchCartListings(ids: string[], userId: string | undefined): Promise<Record<string, CartListingState>> {
  if (!ids.length || !isLive) return {};
  const { data, error } = await db().from('listings')
    .select('id, price_usdt, status, store_id, store:stores(status, owner_id)').in('id', ids);
  if (error) throw error;
  // An assistant can't buy from the store they work for, same as the owner.
  const workStore = userId ? await fetchMyWorkStoreId(userId) : null;
  const out: Record<string, CartListingState> = {};
  for (const l of (data ?? []) as Record<string, any>[]) {
    out[l.id] = {
      id: l.id, price: Number(l.price_usdt), ownStore: !!userId && (l.store?.owner_id === userId || l.store_id === workStore),
      available: l.status === 'active' && l.store?.status === 'active',
    };
  }
  return out;
}

export type WalletSummary = {
  available: number; escrow: number; pending: number; withdrawing: number;
  nextReleaseAt: string | null; nextReleaseAmount: number; international: boolean;
};
export const emptyWalletSummary: WalletSummary = {
  available: 0, escrow: 0, pending: 0, withdrawing: 0, nextReleaseAt: null, nextReleaseAmount: 0, international: false,
};
/** Balances split the way the wallet screen explains them (from my_wallet_summary on the server). */
export async function fetchWalletSummary(userId: string | undefined): Promise<WalletSummary> {
  if (!isLive) return { ...emptyWalletSummary, available: 128.5, escrow: 40, pending: 36, nextReleaseAt: new Date(Date.now() + 3 * 864e5).toISOString(), nextReleaseAmount: 36 };
  if (!userId) return emptyWalletSummary;
  const { data, error } = await db().rpc('my_wallet_summary');
  if (error) throw error;
  const r = (data as Record<string, any>[] | null)?.[0];
  if (!r) return emptyWalletSummary;
  return {
    available: Number(r.available ?? 0), escrow: Number(r.escrow ?? 0), pending: Number(r.pending ?? 0),
    withdrawing: Number(r.withdrawing ?? 0), nextReleaseAt: r.next_release_at ?? null,
    nextReleaseAmount: Number(r.next_release_amount ?? 0), international: !!r.international,
  };
}

export type CheckoutItem = { listingId: string; quantity?: number; playerUid?: string; popularityOpen?: boolean; expectedPrice?: number };
export type CheckoutResult = { orderId: string; number: string; total: number };
/**
 * Pays for the whole cart at once. The server prices every item, checks the balance for the
 * total, and creates one escrow order per item in a single transaction: all or nothing.
 */
export async function checkoutCart(items: CheckoutItem[], key: string): Promise<CheckoutResult[]> {
  const { data, error } = await db().rpc('checkout_cart', {
    p_items: items.map((i) => ({
      listing_id: i.listingId, quantity: i.quantity ?? 1, player_uid: i.playerUid ?? null, popularity_open: !!i.popularityOpen,
      expected_price: i.expectedPrice ?? null,
    })),
    p_idempotency_key: key,
  });
  if (error) throw error;
  return ((data ?? []) as { order_id: string; order_number: string; total: number }[])
    .map((r) => ({ orderId: r.order_id, number: r.order_number, total: Number(r.total) }));
}

// ---------------------------------------------------------------------------
// Wallet
// ---------------------------------------------------------------------------
const ledgerTitles: Record<string, string> = {
  topup: 'شحن رصيد', agent_transfer: 'شحن رصيد', order_hold: 'شراء', order_refund: 'استرجاع مبلغ',
  order_release: 'إيراد بيع', adjustment: 'تسوية', pending_release: 'أرباح صُرفت', withdrawal_hold: 'طلب سحب',
  withdrawal_return: 'سحب مرفوض (أُعيد الرصيد)', withdrawal_fee: 'رسوم سحب', bond_claim: 'تعويض نزاع', fund_payout: 'تعويض من صندوق الحماية',
  commission: 'عمولة المنصة', protection_fund: 'صندوق الحماية', bond_deposit: 'تأمين المتجر',
};
const ledgerItem = (r: { id: number | string; amount: number | string; kind: string; created_at: string }): LedgerItem => ({
  id: String(r.id), title: ledgerTitles[r.kind] ?? 'حركة', when: ago(r.created_at), amount: Number(r.amount),
  kind: Number(r.amount) > 0 ? 'topup' : 'purchase',
});

/** Every movement of the spendable balance, newest first, one page at a time. */
export async function fetchLedger(userId: string | undefined, offset: number, limit: number): Promise<LedgerItem[]> {
  if (!userId) return [];
  if (!isLive) return offset === 0 ? mock.wallet.ledger : [];
  const { data, error } = await db().from('wallet_ledger').select('id, amount, kind, created_at').eq('user_id', userId)
    .eq('bucket', 'available').order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + limit - 1);
  if (error) throw error;
  return (data ?? []).map(ledgerItem);
}

export type WalletView = { available: number; escrow: number; pending: number; withdrawing: number; ledger: LedgerItem[] };
export const emptyWallet: WalletView = { available: 0, escrow: 0, pending: 0, withdrawing: 0, ledger: [] };

// Anything tied to an account returns nothing for a guest: demo data is only for the
// key-less web preview, never shown to a visitor of the real app.
export async function fetchWallet(userId: string | undefined): Promise<WalletView> {
  if (!userId) return emptyWallet;
  if (!isLive) return { ...mock.wallet, pending: 0, withdrawing: 0 };
  const [{ data: w, error }, { data: rows }] = await Promise.all([
    db().from('wallets').select('available, escrow, pending, withdrawing').eq('user_id', userId).maybeSingle(),
    db().from('wallet_ledger').select('id, amount, kind, bucket, created_at').eq('user_id', userId)
      .eq('bucket', 'available').order('created_at', { ascending: false }).limit(5),
  ]);
  if (error) throw error;
  const ledger: LedgerItem[] = (rows ?? []).map(ledgerItem);
  return {
    available: Number(w?.available ?? 0), escrow: Number(w?.escrow ?? 0), pending: Number(w?.pending ?? 0),
    withdrawing: Number(w?.withdrawing ?? 0), ledger,
  };
}

/** Just the balance buckets (no history), for the home screen: one small read. */
export async function fetchBalance(userId: string | undefined): Promise<WalletView> {
  if (!userId) return emptyWallet;
  if (!isLive) return { ...mock.wallet, pending: 0, withdrawing: 0, ledger: [] };
  const { data: w, error } = await db().from('wallets').select('available, escrow, pending, withdrawing').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return { available: Number(w?.available ?? 0), escrow: Number(w?.escrow ?? 0), pending: Number(w?.pending ?? 0),
    withdrawing: Number(w?.withdrawing ?? 0), ledger: [] };
}

export type Agent = { id: string; name: string; country: string; methods: string[]; instructions?: string; online: boolean };
export async function fetchAgents(): Promise<Agent[]> {
  if (!isLive) return mock.agents;
  const { data, error } = await db().from('topup_agents').select('id, display_name, country, methods, payment_instructions, is_active').eq('is_active', true);
  if (error) throw error;
  return (data ?? []).map((a) => ({ id: a.id, name: a.display_name, country: a.country, methods: a.methods, instructions: a.payment_instructions, online: a.is_active }));
}

export async function fetchDepositAddress(userId: string | undefined): Promise<string | null> {
  if (!userId) return null;
  if (!isLive) return mock.usdtAddress;
  const { data } = await db().from('deposit_addresses').select('address').eq('user_id', userId).maybeSingle();
  return data?.address ?? null;
}

export async function requestAgentTopup(p: { agentId: string; amount: number; method: string; ref: string; sender: string; key: string }) {
  const { data, error } = await db().rpc('request_agent_topup', {
    p_agent_id: p.agentId, p_amount: p.amount, p_local_method: p.method, p_local_amount: null,
    p_transfer_ref: p.ref, p_sender_name: p.sender, p_proof_path: null, p_idempotency_key: p.key,
  });
  if (error) throw error;
  return data as string;
}

export type PayoutDestination = { method: string; provider: string | null; destination: string; ready: boolean; readyAt: string };
export async function fetchPayoutDestination(userId: string | undefined): Promise<PayoutDestination | null> {
  if (!userId) return null;
  if (!isLive) return { method: 'usdt_trc20', provider: 'usdt_trc20', destination: 'TQ8f7hK2m9vYp4zR3nW6cB1xT5uJ8aZ4hN', ready: true, readyAt: new Date().toISOString() };
  const { data } = await db().from('payout_destinations').select('method, provider, destination, set_at').eq('user_id', userId).maybeSingle();
  if (!data) return null;
  // A destination is usable as soon as it is saved (the 48-hour wait was removed on 12/12/2026).
  return {
    method: data.method, provider: data.provider ?? (data.method === 'usdt_trc20' ? 'usdt_trc20' : null),
    destination: data.destination, ready: true, readyAt: data.set_at,
  };
}

/** provider is a payment_methods key: 'usdt_trc20' or a local one such as 'cliq'. */
export async function setPayoutDestination(provider: string, destination: string) {
  const usdt = provider === 'usdt_trc20';
  const { error } = await db().rpc('set_payout_destination', {
    p_method: usdt ? 'usdt_trc20' : 'local_transfer', p_destination: destination, p_provider: usdt ? null : provider,
  });
  if (error) throw error;
}

export type WithdrawalQuote = { amount: number; platformFee: number; providerFee: number; totalFee: number; net: number; min: number };
/** Fees come from the same database function the real request uses, so the preview always matches. */
export async function quoteWithdrawal(amount: number): Promise<WithdrawalQuote | null> {
  if (!isLive || !(amount > 0)) return null;
  const { data, error } = await db().rpc('quote_withdrawal', { p_amount: amount });
  if (error) throw error;
  const q = (data as Record<string, any>[])?.[0];
  return q ? {
    amount: Number(q.amount), platformFee: Number(q.platform_fee), providerFee: Number(q.provider_fee),
    totalFee: Number(q.total_fee), net: Number(q.net), min: Number(q.min_amount),
  } : null;
}

export async function requestWithdrawal(amount: number, key: string) {
  const { data, error } = await db().rpc('request_withdrawal', { p_amount: amount, p_idempotency_key: key });
  if (error) throw error;
  return data as string;
}

// ---------------------------------------------------------------------------
// Payment methods and transaction history
// ---------------------------------------------------------------------------
export type PaymentMethod = {
  key: string; name: string; channel: 'local' | 'usdt' | 'card'; topup: boolean; withdraw: boolean;
  topupFeePercent: number; topupMin: number; withdrawFeePercent: number; withdrawFeeFixed: number; withdrawMin: number;
  eta: string | null; note: string | null; active: boolean;
};
const demoMethods: PaymentMethod[] = [
  { key: 'cliq', name: 'كليك (CliQ)', channel: 'local', topup: true, withdraw: true, topupFeePercent: 0, topupMin: 5, withdrawFeePercent: 0, withdrawFeeFixed: 0, withdrawMin: 20, eta: 'خلال ساعة', note: null, active: true },
  { key: 'usdt_trc20', name: 'USDT (TRC20)', channel: 'usdt', topup: true, withdraw: true, topupFeePercent: 0, topupMin: 10, withdrawFeePercent: 0, withdrawFeeFixed: 1, withdrawMin: 20, eta: 'خلال 24 ساعة', note: null, active: true },
  { key: 'card', name: 'بطاقة بنكية', channel: 'card', topup: true, withdraw: false, topupFeePercent: 3, topupMin: 5, withdrawFeePercent: 0, withdrawFeeFixed: 0, withdrawMin: 20, eta: 'فوري', note: null, active: true },
];
export async function fetchPaymentMethods(): Promise<PaymentMethod[]> {
  if (!isLive) return demoMethods;
  const { data, error } = await db().from('payment_methods').select('*').order('sort');
  if (error) throw error;
  return (data ?? []).map((m: Record<string, any>) => ({
    key: m.key, name: m.name_ar, channel: m.channel, topup: m.topup_enabled, withdraw: m.withdraw_enabled,
    topupFeePercent: Number(m.topup_fee_percent), topupMin: Number(m.topup_min), withdrawFeePercent: Number(m.withdraw_fee_percent),
    withdrawFeeFixed: Number(m.withdraw_fee_fixed), withdrawMin: Number(m.withdraw_min), eta: m.eta_ar, note: m.note_ar, active: m.is_active,
  }));
}

export type TxStatus = 'pending' | 'done' | 'rejected';
export type Transaction = {
  id: string; kind: 'topup' | 'withdrawal'; reference: string; amount: number; fee: number; method: string;
  status: TxStatus; reason: string | null; when: string; at: string;
};
export async function fetchTransactions(userId: string | undefined, offset = 0, limit = 50): Promise<Transaction[]> {
  if (!userId || !isLive) return [];
  const [t, w] = await Promise.all([
    db().from('topups').select('id, user_id, reference, amount, method, local_method, status, reject_reason, created_at')
      .eq('user_id', userId).order('created_at', { ascending: false }).range(offset, offset + limit - 1),
    db().from('withdrawals').select('id, reference, amount, fee, method, provider, status, reject_reason, created_at')
      .eq('user_id', userId).order('created_at', { ascending: false }).range(offset, offset + limit - 1),
  ]);
  if (t.error) throw t.error;
  if (w.error) throw w.error;
  const rows: Transaction[] = [
    ...(t.data ?? []).map((x: Record<string, any>) => ({
      id: x.id, kind: 'topup' as const, reference: x.reference, amount: Number(x.amount), fee: 0,
      method: x.method === 'usdt_trc20' ? 'usdt_trc20' : x.local_method ?? 'agent',
      status: (x.status === 'confirmed' ? 'done' : x.status) as TxStatus, reason: x.reject_reason, when: ago(x.created_at), at: x.created_at,
    })),
    ...(w.data ?? []).map((x: Record<string, any>) => ({
      id: x.id, kind: 'withdrawal' as const, reference: x.reference, amount: Number(x.amount), fee: Number(x.fee),
      method: x.provider ?? x.method, status: (x.status === 'paid' ? 'done' : x.status) as TxStatus,
      reason: x.reject_reason, when: ago(x.created_at), at: x.created_at,
    })),
  ];
  return rows.sort((a, b) => b.at.localeCompare(a.at));
}

// ---------------------------------------------------------------------------
// Display currencies
// ---------------------------------------------------------------------------
export async function fetchFxRates(): Promise<Record<string, number>> {
  if (!isLive) return { USD: 1, JOD: 0.709, SAR: 3.75 };
  const { data, error } = await db().from('fx_rates').select('code, per_usd');
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r) => [r.code, Number(r.per_usd)]));
}
/** Rates the admin typed by hand; the daily update leaves them alone until he unpins them. */
export async function fetchFxPinned(): Promise<Record<string, boolean>> {
  if (!isLive) return { JOD: true, SAR: false };
  const { data, error } = await db().from('fx_rates').select('code, pinned');
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r) => [r.code, !!r.pinned]));
}
export const unpinFxRate = (code: 'JOD' | 'SAR') => rpc('admin_unpin_fx_rate', { p_code: code });
export const setFxRate = (code: 'JOD' | 'SAR', perUsd: number) => rpc('admin_set_fx_rate', { p_code: code, p_per_usd: perUsd });

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------
type OrderDb = Record<string, any>;
function toRow(o: OrderDb, side: 'buy' | 'sell'): OrderRow & { id: string } {
  return {
    id: o.id, number: o.number, title: o.listing_snapshot?.title ?? 'طلب', total: Number(o.total), status: o.status as OrderStatus,
    when: ago(o.created_at), image: mediaUrl(o.listing_snapshot?.cover_path, o.listing_snapshot?.category) as never, side,
  };
}

/** One page of the buyer's and the store's orders (each side paged with the same offset). */
export async function fetchMyOrders(userId: string | undefined, storeId: string | null | undefined, offset = 0, limit = 50) {
  if (!userId) return [];
  if (!isLive) return offset > 0 ? [] : mock.myOrders.map((o) => ({ ...o, id: o.number }));
  const cols = 'id, number, listing_snapshot, total, status, created_at, buyer_id, store_id';
  const to = offset + limit - 1;
  const [buy, sell] = await Promise.all([
    db().from('orders').select(cols).eq('buyer_id', userId).order('created_at', { ascending: false }).range(offset, to),
    storeId ? db().from('orders').select(cols).eq('store_id', storeId).order('created_at', { ascending: false }).range(offset, to)
            : Promise.resolve({ data: [] as OrderDb[], error: null }),
  ]);
  if (buy.error) throw buy.error;
  if (sell.error) throw sell.error;
  return [...(buy.data ?? []).map((o) => toRow(o, 'buy')), ...((sell.data ?? []) as OrderDb[]).map((o) => toRow(o, 'sell'))];
}

export type OrderDetail = {
  id: string; number: string; title: string; subtitle: string; total: number; status: OrderStatus; isBuyer: boolean;
  image: Img; conversationId: string | null; listingId: string | null; deliveryMethod: string;
  /** The running clock for the current stage: the seller's accept window, or the buyer's inspection window. */
  deadline: string | null;
  inspectionHours: number | null; accepted: boolean; disputeUntil: string | null; disputeReason: string | null;
  sellerResponse: string | null; resolutionNote: string | null; refunded: number; inspectedAt: string | null;
  deliveryNote: string | null; proofCount: number; proofPaths: string[]; deliveredAt: string | null;
  timeline: { key: 'paid' | 'accepted' | 'delivered' | 'completed'; at: string | null; done: boolean }[];
  /** The store owner viewing; admins and anyone else get a read-only screen. */
  isSeller: boolean;
  playerUid: string | null; quantity: number; deliverDeadline: string | null; reviewed: boolean;
  /** A fraud report was filed on this disputed order (the other side is on hold). */
  fraudReported?: boolean;
};

export async function fetchOrder(number: string, userId: string | undefined): Promise<OrderDetail | null> {
  if (!isLive) {
    const o = mock.order;
    return {
      id: o.number, number: o.number, title: o.title, subtitle: o.subtitle, total: o.total, status: 'delivered', isBuyer: true,
      image: require('../../assets/x/chest-sm.png'), conversationId: 'c1', listingId: null, deliveryMethod: 'account_handover',
      deadline: new Date(Date.now() + o.autoConfirmSeconds * 1000).toISOString(), inspectionHours: 24, accepted: true,
      disputeUntil: null, disputeReason: null, sellerResponse: null, resolutionNote: null, refunded: 0, inspectedAt: null,
      deliveryNote: 'بيانات الحساب في المحادثة', proofCount: 0, proofPaths: [], deliveredAt: null,
      timeline: [...o.timeline], isSeller: false, playerUid: null, quantity: 1, deliverDeadline: null, reviewed: false,
    };
  }
  if (!userId) return null;
  const { data, error } = await db().from('orders').select('*, store:stores(owner_id)').eq('number', number).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const o = data as OrderDb & { store?: { owner_id: string } | null; player_uid?: string | null; quantity?: number; deliver_deadline?: string | null; fraud_reported_at?: string | null };
  const isBuyer = o.buyer_id === userId;
  let reviewed = false;
  if (isBuyer && o.status === 'completed') {
    const { count } = await db().from('reviews').select('id', { count: 'exact', head: true }).eq('order_id', o.id);
    reviewed = (count ?? 0) > 0;
  }
  const deadline = o.status === 'paid' ? o.accept_deadline : o.status === 'delivered' ? o.auto_complete_at : null;
  const inspectionHours = o.delivered_at && o.auto_complete_at
    ? Math.round((new Date(o.auto_complete_at).getTime() - new Date(o.delivered_at).getTime()) / 3_600_000) : null;
  return {
    id: o.id, number: o.number, title: o.listing_snapshot?.title ?? 'طلب', subtitle: o.listing_snapshot?.store_name ?? '',
    total: Number(o.total), status: o.status, isBuyer, isSeller: !isBuyer && !!userId && (o.store?.owner_id === userId || (await fetchMyWorkStoreId(userId)) === (o as { store_id?: string }).store_id),
    playerUid: o.player_uid ?? null, quantity: Number(o.quantity ?? 1), deliverDeadline: o.deliver_deadline ?? null, reviewed,
    fraudReported: !!o.fraud_reported_at,
    image: mediaUrl(o.listing_snapshot?.cover_path, o.listing_snapshot?.category), conversationId: o.conversation_id, listingId: o.listing_id,
    deliveryMethod: o.delivery_method, deadline, inspectionHours, accepted: !!o.accepted_at,
    disputeUntil: o.dispute_until, disputeReason: o.dispute_reason, sellerResponse: o.seller_response,
    resolutionNote: o.resolution_note, refunded: Number(o.refunded_amount ?? 0), inspectedAt: o.inspected_at,
    deliveryNote: o.delivery_note ?? null, deliveredAt: o.delivered_at,
    proofCount: (o.delivery_proof_paths ?? []).filter((p: string) => p !== 'chat').length,
    proofPaths: (o.delivery_proof_paths ?? []).filter((p: string) => p !== 'chat'),
    timeline: [
      { key: 'paid', at: clock(o.created_at), done: true },
      { key: 'accepted', at: clock(o.accepted_at), done: !!o.accepted_at },
      { key: 'delivered', at: clock(o.delivered_at), done: !!o.delivered_at },
      { key: 'completed', at: clock(o.completed_at), done: !!o.completed_at },
    ],
  };
}

async function rpc(name: string, args: Record<string, unknown>) {
  const { error } = await db().rpc(name, args);
  if (error) throw error;
}
export const confirmOrder = (id: string, checklist: string[]) => rpc('buyer_confirm_order', { p_order_id: id, p_checklist: checklist });
export const cancelOrder = (id: string) => rpc('buyer_cancel_order', { p_order_id: id });
export const acceptOrder = (id: string) => rpc('seller_accept_order', { p_order_id: id });
export const declineOrder = (id: string) => rpc('seller_decline_order', { p_order_id: id });
export const markDelivered = (id: string, note: string, proof: string[] = []) =>
  rpc('seller_mark_delivered', { p_order_id: id, p_proof_paths: proof, p_note: note });

/** Calls back whenever this order row changes (the other side accepted, delivered, disputed...). */
export function subscribeOrder(orderId: string, onChange: () => void) {
  if (!supabase) return () => {};
  const ch = supabase.channel(uniqueTopic(`order:${orderId}`))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` }, onChange)
    .subscribe();
  return () => { supabase?.removeChannel(ch); };
}
async function uploadEvidence(files: Picked[]) {
  const paths: string[] = [];
  for (const f of files.slice(0, 6)) paths.push(await uploadFile('evidence', 'dispute', f));
  return paths;
}
export const openDispute = async (id: string, reason: string, files: Picked[] = []) =>
  rpc('open_dispute', { p_order_id: id, p_reason: reason, p_evidence_paths: await uploadEvidence(files) });
/** Fraud report on a disputed order: the other side is put on hold until the dispute is decided. */
export const reportFraud = (orderId: string, details: string) => rpc('report_fraud', { p_order: orderId, p_details: details });

export type Counterparty = PlayerIdentity & { role: 'buyer' | 'seller'; verified: boolean; onHold: boolean };
/** The other side of my order: their locked PUBG identity, to match in the game before delivering or confirming. */
export async function fetchOrderCounterparty(orderId: string): Promise<Counterparty | null> {
  if (!isLive) return { ...demoIdentity, role: 'seller', verified: true, onHold: false };
  const { data, error } = await db().rpc('order_counterparty', { p_order: orderId });
  if (error || !data) return null;
  const d = data as Record<string, any>;
  return { ...toIdentity(d)!, role: d.role, verified: !!d.verified, onHold: !!d.on_hold };
}
export const respondDispute = async (id: string, response: string, files: Picked[] = []) =>
  rpc('seller_respond_dispute', { p_order_id: id, p_response: response, p_evidence_paths: await uploadEvidence(files) });
/** The game account's Player ID, shown to the buyer once the seller has accepted. */
export async function fetchOrderAccountPlayerId(orderId: string): Promise<string | null> {
  if (!isLive) return null;
  const { data } = await db().rpc('order_account_player_id', { p_order_id: orderId });
  return (data as string | null) ?? null;
}

// Reports and blocking
export type ReportReason = 'account_reclaimed' | 'not_delivered' | 'not_as_described' | 'fake_listing' | 'abuse' | 'other';
export const reportReasonNames: Record<ReportReason, string> = {
  fake_listing: 'إعلان وهمي أو احتيال', not_as_described: 'مختلف عن الوصف', account_reclaimed: 'استرجاع الحساب بعد البيع',
  not_delivered: 'عدم التسليم', abuse: 'إساءة أو تهديد', other: 'سبب آخر',
};
export const createReport = (p: { storeId: string; reason: ReportReason; details: string; listingId?: string | null }) =>
  rpc('create_report', { p_store_id: p.storeId, p_reason: p.reason, p_details: p.details, p_listing_id: p.listingId ?? null, p_deal_id: null, p_evidence_paths: [] });
export async function fetchBlockState(conversationId: string): Promise<{ iBlocked: boolean; blockedMe: boolean }> {
  if (!isLive) return { iBlocked: false, blockedMe: false };
  const { data } = await db().rpc('conversation_block_state', { p_conversation_id: conversationId });
  const d = (data ?? {}) as Record<string, boolean>;
  return { iBlocked: !!d.i_blocked, blockedMe: !!d.blocked_me };
}
export const setBlocked = (conversationId: string, block: boolean) => rpc('set_conversation_block', { p_conversation_id: conversationId, p_block: block });

// Banned store: the owner may appeal once within the appeal window.
export type MyBan = { reason: string; appealUntil: string | null; appealedAt: string | null; final: boolean };
export async function fetchMyBan(storeId: string | null | undefined): Promise<MyBan | null> {
  if (!isLive || !storeId) return null;
  const { data } = await db().from('store_bans').select('public_reason, appeal_until, appealed_at, is_final').eq('store_id', storeId).maybeSingle();
  if (!data) return null;
  return { reason: data.public_reason ?? '', appealUntil: data.appeal_until ?? null, appealedAt: data.appealed_at ?? null, final: !!data.is_final };
}
export const appealBan = (note: string) => rpc('appeal_ban', { p_note: note });

export const submitOrderReview = (orderId: string, rating: number, tags: string[], comment: string) =>
  rpc('submit_order_review', { p_order_id: orderId, p_rating: rating, p_tags: tags, p_comment: comment || null });

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------
export type ChatKind = 'order' | 'private';
export type ChatRow = Conversation & { kind: ChatKind; pinned: boolean; muted: boolean };
export async function fetchConversations(userId: string | undefined): Promise<ChatRow[]> {
  if (!isLive) return mock.conversations.map((c) => ({ ...c, kind: c.order ? 'order' : 'private', pinned: false, muted: false }));
  if (!userId) return [];
  // Only chats I am part of (as buyer, or for my store). Admins can read every chat, but those are
  // opened from the admin panel, not listed here as if they were theirs.
  const [{ data: owned }, { data: member }] = await Promise.all([
    db().from('stores').select('id').eq('owner_id', userId).maybeSingle(),
    db().from('store_members').select('store_id').eq('user_id', userId).maybeSingle(),
  ]);
  const myStore = (owned?.id ?? member?.store_id ?? null) as string | null;
  const [{ data, error }, { data: prefs }] = await Promise.all([
    db().from('conversations')
      .select(`id, buyer_id, last_message_at, created_at, store:stores(name, owner_id, ${STORE_PIC}), buyer:profiles!conversations_buyer_id_fkey(display_name, avatar_url)`)
      .or(myStore ? `buyer_id.eq.${userId},store_id.eq.${myStore}` : `buyer_id.eq.${userId}`)
      .order('last_message_at', { ascending: false, nullsFirst: false }).limit(60),
    db().from('conversation_prefs').select('conversation_id, pinned, muted, hidden_at'),
  ]);
  if (error) throw error;
  const pref: Record<string, { pinned: boolean; muted: boolean; hidden_at: string | null }> = {};
  for (const p of prefs ?? []) pref[p.conversation_id] = p;
  // A chat hidden from my list comes back by itself once a newer message arrives.
  const rows = (data ?? []).filter((c) => {
    const h = pref[c.id]?.hidden_at;
    return !h || (c.last_message_at ?? c.created_at) > h;
  });
  const ids = rows.map((c) => c.id);
  const lastByConv: Record<string, string> = {};
  const orderByConv: Record<string, string> = {};
  const unreadByConv: Record<string, number> = {};
  if (ids.length) {
    const [{ data: unread }, { data: msgs }, { data: ords }] = await Promise.all([
      db().rpc('my_unread_counts'),
      db().from('messages').select('conversation_id, body, id').in('conversation_id', ids).order('id', { ascending: false }).limit(200),
      db().from('orders').select('conversation_id, number, created_at').in('conversation_id', ids).order('created_at', { ascending: false }),
    ]);
    for (const u of (unread ?? []) as { conversation_id: string; unread: number }[]) unreadByConv[u.conversation_id] = u.unread;
    for (const m of msgs ?? []) if (!lastByConv[m.conversation_id]) lastByConv[m.conversation_id] = m.body ?? 'صورة';
    for (const o of ords ?? []) if (!orderByConv[o.conversation_id]) orderByConv[o.conversation_id] = o.number;
  }
  const list = rows.map((c: Record<string, any>): ChatRow => {
    const iAmBuyer = c.buyer_id === userId;
    return {
      id: c.id, name: iAmBuyer ? c.store?.name : c.buyer?.display_name ?? 'مشترٍ', last: lastByConv[c.id] ?? '',
      when: ago(c.last_message_at ?? c.created_at), unread: unreadByConv[c.id] ?? 0, online: false,
      image: (iAmBuyer ? storeImage(c.store ?? {}) : storeImage({ avatar_url: c.buyer?.avatar_url })) as never, order: orderByConv[c.id],
      kind: orderByConv[c.id] ? 'order' : 'private', pinned: !!pref[c.id]?.pinned, muted: !!pref[c.id]?.muted,
    };
  });
  return [...list.filter((c) => c.pinned), ...list.filter((c) => !c.pinned)];
}

export type ChatPrefAction = 'pin' | 'unpin' | 'mute' | 'unmute' | 'hide' | 'unhide';
export const setConversationPref = (id: string, action: ChatPrefAction) =>
  rpc('set_conversation_pref', { p_conversation_id: id, p_action: action });

/** Open orders (as buyer or for my store), for the strip above the chat list. */
export type ActiveOrder = {
  id: string; number: string; status: OrderStatus; role: 'buyer' | 'seller'; title: string; image: Img;
  peer: string; conversationId: string | null; deadline: string | null;
};
export async function fetchActiveOrders(): Promise<ActiveOrder[]> {
  if (!isLive) return [
    { id: 'a1', number: 'INZ-482915', status: 'accepted', role: 'buyer', title: 'حساب كونكر 7 بدلات X', image: mediaUrl(null, 'conqueror'), peer: 'متجر النخبة', conversationId: 'c1', deadline: new Date(Date.now() + 18 * 3600e3).toISOString() },
    { id: 'a2', number: 'INZ-551204', status: 'delivered', role: 'buyer', title: 'شدات 660', image: mediaUrl(null, 'uc'), peer: 'متجر الأسطورة', conversationId: 'c2', deadline: new Date(Date.now() + 40 * 3600e3).toISOString() },
  ];
  const { data, error } = await db().rpc('my_active_orders');
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((o) => ({
    id: o.id, number: o.number, status: o.status, role: o.role, title: o.title ?? 'منتج', image: mediaUrl(o.cover_path, o.category),
    peer: o.peer ?? '', conversationId: o.conversation_id ?? null, deadline: o.deadline ?? null,
  }));
}

/** The newest open order inside a chat, with its deadline, the reminder state and (for the seller) the buyer's details. */
export type ChatOrderPanel = {
  id: string; number: string; status: OrderStatus; role: 'buyer' | 'seller'; listingId: string | null; title: string; image: Img;
  total: number; quantity: number; deadline: string | null;
  remind: { allowed: boolean; hours: number; nextAt: string | null };
  buyer: { playerUid: string | null; gameName: string | null; level: number | null; verified: boolean; purchases: number; disputes: number; since: string } | null;
};
export async function fetchChatOrderPanel(conversationId: string): Promise<ChatOrderPanel | null> {
  if (!isLive) {
    const seller = conversationId === 'seller';
    return {
      id: 'a1', number: 'INZ-482915', status: 'accepted', role: seller ? 'seller' : 'buyer', listingId: null, title: 'حساب كونكر 7 بدلات X',
      image: mediaUrl(null, 'conqueror'), total: 120, quantity: 1, deadline: new Date(Date.now() + 18 * 3600e3).toISOString(),
      remind: { allowed: !seller, hours: 3, nextAt: null },
      buyer: seller ? { playerUid: '5123456789', gameName: 'INZ・Mohd', level: 64, verified: true, purchases: 7, disputes: 0, since: '2026-03-01T00:00:00Z' } : null,
    };
  }
  const { data, error } = await db().rpc('chat_order_panel', { p_conversation_id: conversationId });
  if (error) throw error;
  const o = data as Record<string, any> | null;
  if (!o) return null;
  const b = o.buyer as Record<string, any> | null;
  return {
    id: o.id, number: o.number, status: o.status, role: o.role, listingId: o.listing_id ?? null, title: o.title ?? 'منتج',
    image: mediaUrl(o.cover_path, o.category), total: Number(o.total), quantity: Number(o.quantity ?? 1), deadline: o.deadline ?? null,
    remind: { allowed: !!o.remind?.allowed, hours: Number(o.remind?.hours ?? 0), nextAt: o.remind?.next_at ?? null },
    buyer: b ? {
      playerUid: b.player_uid ?? null, gameName: b.game_name ?? null, level: b.level != null ? Number(b.level) : null, verified: !!b.verified,
      purchases: Number(b.purchases ?? 0), disputes: Number(b.disputes ?? 0), since: b.since,
    } : null,
  };
}
export async function remindOrder(orderId: string): Promise<string | null> {
  const { data, error } = await db().rpc('remind_order', { p_order_id: orderId });
  if (error) throw error;
  return ((data as Record<string, any> | null)?.next_at as string | null) ?? null;
}

/** Who is on the other side of a chat: the store (for the buyer) or the buyer as a person (for the store). */
export type PeerProfile = {
  kind: 'store' | 'person'; storeId: string; pinned: boolean; muted: boolean; iBlocked: boolean; media: number;
  orders: { number: string; title: string; status: OrderStatus; total: number; when: string }[];
  person: {
    id: string; name: string; image: Img; since: string; verified: boolean; purchases: number; disputes: number;
    gameName: string | null; level: number | null; store: { id: string; name: string } | null;
  } | null;
};
export async function fetchPeerProfile(conversationId: string): Promise<PeerProfile | null> {
  if (!isLive) {
    const person = conversationId === 'seller';
    return {
      kind: person ? 'person' : 'store', storeId: 'nakhba', pinned: true, muted: false, iBlocked: false, media: 4,
      orders: [{ number: 'INZ-482915', title: 'حساب كونكر 7 بدلات X', status: 'accepted', total: 120, when: 'أمس' }],
      person: person ? { id: 'u1', name: 'محمد', image: storeArt, since: '2026-03-01T00:00:00Z', verified: true, purchases: 7, disputes: 0,
        gameName: 'INZ・Mohd', level: 64, store: null } : null,
    };
  }
  const { data, error } = await db().rpc('conversation_peer_profile', { p_conversation_id: conversationId });
  if (error) throw error;
  const d = data as Record<string, any> | null;
  if (!d) return null;
  const p = d.person as Record<string, any> | null;
  return {
    kind: d.kind, storeId: d.store_id, pinned: !!d.pinned, muted: !!d.muted, iBlocked: !!d.i_blocked, media: Number(d.media ?? 0),
    orders: ((d.orders ?? []) as Record<string, any>[]).map((o) => ({ number: o.number, title: o.title ?? 'منتج', status: o.status, total: Number(o.total), when: ago(o.created_at) })),
    person: p ? {
      id: p.id, name: p.name, image: storeImage({ avatar_url: p.avatar_url }), since: p.since, verified: !!p.verified,
      purchases: Number(p.purchases ?? 0), disputes: Number(p.disputes ?? 0), gameName: p.game_name ?? null,
      level: p.level != null ? Number(p.level) : null, store: p.store ?? null,
    } : null,
  };
}

/** Every photo sent in a chat, newest first (paths in the private chat bucket). */
export async function fetchChatMedia(conversationId: string): Promise<string[]> {
  if (!isLive) return [];
  const { data, error } = await db().from('messages').select('attachment_paths').eq('conversation_id', conversationId)
    .not('attachment_paths', 'eq', '{}').order('id', { ascending: false }).limit(60);
  if (error) throw error;
  return (data ?? []).flatMap((m) => (m.attachment_paths ?? []) as string[]);
}

/** A store's latest reviews and the numbers shown under «عن المتجر» on the chat profile. */
export type StoreAbout = { disputed: number; responseMinutes: number | null; since: string | null; reviews: (ListingReview & { tags: string[] })[] };
export async function fetchStoreAbout(storeId: string): Promise<StoreAbout> {
  if (!isLive) return { disputed: 0, responseMinutes: 5, since: null, reviews: [] };
  const [{ data: st }, { data: rv }] = await Promise.all([
    db().from('stores').select('orders_disputed, avg_response_minutes, created_at').eq('id', storeId).maybeSingle(),
    db().from('reviews').select('id, rating, comment, tags, created_at').eq('store_id', storeId).order('created_at', { ascending: false }).limit(5),
  ]);
  return {
    disputed: Number(st?.orders_disputed ?? 0), responseMinutes: st?.avg_response_minutes ?? null, since: st?.created_at ?? null,
    reviews: (rv ?? []).map((r) => ({ id: r.id, rating: Number(r.rating), comment: r.comment ?? null, tags: (r.tags ?? []) as string[], when: ago(r.created_at) })),
  };
}

// Team chat: one private room for a store's owner and assistants.
export type TeamInfo = { storeId: string; storeName: string; members: { id: string; name: string; owner: boolean }[]; last: string | null; lastAt: string | null; unread: number };
export async function fetchTeamInfo(): Promise<TeamInfo | null> {
  if (!isLive) return { storeId: 'nakhba', storeName: 'متجر النخبة', members: [{ id: 'u0', name: 'محمد', owner: true }, { id: 'u2', name: 'أحمد', owner: false }], last: 'استلمت طلب الكونكر، أسلّمه الآن', lastAt: new Date(Date.now() - 600e3).toISOString(), unread: 1 };
  const { data, error } = await db().rpc('my_team_info');
  if (error) throw error;
  const d = data as Record<string, any> | null;
  if (!d) return null;
  return {
    storeId: d.store_id, storeName: d.store_name, members: d.members ?? [], last: d.last?.body ?? null,
    lastAt: d.last?.at ?? null, unread: Number(d.unread ?? 0),
  };
}
export type TeamMessage = { id: string; mine: boolean; sender: string; body: string; at: string };
export async function fetchTeamMessages(storeId: string, userId: string | undefined, names: Record<string, string>): Promise<TeamMessage[]> {
  if (!isLive || !userId) return [];
  const { data, error } = await db().from('team_messages').select('id, sender_id, body, created_at').eq('store_id', storeId)
    .order('id', { ascending: false }).limit(100);
  if (error) throw error;
  return (data ?? []).reverse().map((m) => ({
    id: String(m.id), mine: m.sender_id === userId, sender: names[m.sender_id] ?? 'عضو', body: m.body, at: clock(m.created_at) ?? '',
  }));
}
export async function sendTeamMessage(storeId: string, body: string) {
  const { error } = await db().from('team_messages').insert({ store_id: storeId, body });
  if (error) throw error;
}
export const markTeamRead = () => (isLive ? rpc('mark_team_read', {}) : Promise.resolve());
export function subscribeTeam(storeId: string, onNew: () => void) {
  if (!supabase) return () => {};
  const ch = supabase.channel(uniqueTopic(`team:${storeId}`))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'team_messages', filter: `store_id=eq.${storeId}` }, onNew)
    .subscribe();
  return () => { supabase?.removeChannel(ch); };
}

/** One conversation by id, whatever its age (the list only loads the latest 50). */
export type ConversationDetail = {
  id: string; name: string; storeId: string; iAmBuyer: boolean; order: string | null;
  listingId: string | null; listingTitle: string | null;
};
export async function fetchConversation(id: string, userId: string | undefined): Promise<ConversationDetail | null> {
  if (!isLive) return { id, name: 'متجر النخبة', storeId: 'nakhba', iAmBuyer: true, order: 'INZ-482915', listingId: null, listingTitle: null };
  if (!userId) return null;
  const { data, error } = await db().from('conversations')
    .select('id, buyer_id, store_id, listing_id, store:stores(name), buyer:profiles!conversations_buyer_id_fkey(display_name), listing:listings(title)')
    .eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const c = data as Record<string, any>;
  const { data: ord } = await db().from('orders').select('number').eq('conversation_id', id).order('created_at', { ascending: false }).limit(1);
  const iAmBuyer = c.buyer_id === userId;
  return {
    id: c.id, name: iAmBuyer ? c.store?.name ?? '' : c.buyer?.display_name ?? 'مشترٍ', storeId: c.store_id, iAmBuyer,
    order: ord?.[0]?.number ?? null, listingId: c.listing_id ?? null, listingTitle: c.listing?.title ?? null,
  };
}
export const markConversationRead = (id: string) => (isLive ? rpc('mark_conversation_read', { p_conversation_id: id }) : Promise.resolve());

export const MESSAGES_PAGE = 50;
/** The newest messages (oldest first on screen); pass `beforeId` to load the page above. */
export async function fetchMessages(conversationId: string, userId: string | undefined, beforeId?: number): Promise<ChatMessage[]> {
  if (!isLive) return mock.chatMessages;
  if (!userId) return [];
  let q = db().from('messages').select('id, sender_id, body, created_at, kind, attachment_paths, reply_to, reply:messages!reply_to(body, sender_id)')
    .eq('conversation_id', conversationId).order('id', { ascending: false }).limit(MESSAGES_PAGE);
  if (beforeId) q = q.lt('id', beforeId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).reverse().map((m: Record<string, any>) => {
    const r = Array.isArray(m.reply) ? m.reply[0] : m.reply;
    return {
      id: String(m.id), mine: m.sender_id === userId, body: m.body ?? 'صورة', at: clock(m.created_at) ?? '', createdAt: m.created_at,
      system: m.kind === 'system', support: m.kind === 'support', attachments: m.attachment_paths ?? [],
      replyTo: m.reply_to != null ? String(m.reply_to) : null, replyBody: r?.body ?? null, replyMine: r ? r.sender_id === userId : false,
    };
  });
}

export async function sendMessage(conversationId: string, body: string, attachments: string[] = [], replyTo?: string | null) {
  const { error } = await db().from('messages').insert({
    conversation_id: conversationId, body, ...(attachments.length ? { attachment_paths: attachments } : {}),
    ...(replyTo ? { reply_to: Number(replyTo) } : {}),
  });
  if (error) throw error;
}

/** When the other side last read this conversation (null if never), for the ✓✓ ticks. */
export async function fetchPeerRead(conversationId: string): Promise<string | null> {
  if (!isLive) return new Date().toISOString();
  const { data } = await db().rpc('conversation_peer_read', { p_conversation: conversationId });
  return (data as string | null) ?? null;
}

/**
 * «يكتب الآن»: an ephemeral broadcast on the conversation's channel (nothing is stored). Returns
 * a function to announce my typing, and the unsubscribe.
 */
export function typingChannel(conversationId: string, me: string, onPeerTyping: () => void) {
  if (!supabase) return { ping: () => {}, close: () => {} };
  // Both sides must share this name, so it cannot be made unique: if this chat is already open
  // underneath (same name in use), typing is simply not shown in this second copy.
  if (supabase.getChannels().some((c) => c.topic === `realtime:typing:${conversationId}`)) return { ping: () => {}, close: () => {} };
  let ch: ReturnType<NonNullable<typeof supabase>['channel']>;
  try {
    ch = supabase.channel(`typing:${conversationId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'typing' }, (msg) => { if ((msg.payload as { u?: string })?.u !== me) onPeerTyping(); })
      .subscribe();
  } catch { return { ping: () => {}, close: () => {} }; }
  let last = 0;
  return {
    ping: () => {
      const now = Date.now();
      if (now - last < 2500) return;
      last = now;
      ch.send({ type: 'broadcast', event: 'typing', payload: { u: me } }).catch(() => {});
    },
    close: () => { supabase!.removeChannel(ch); },
  };
}

export function subscribeMessages(conversationId: string, onNew: () => void) {
  if (!supabase) return () => {};
  const ch = supabase.channel(uniqueTopic(`messages:${conversationId}`))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, onNew)
    .subscribe();
  return () => { supabase?.removeChannel(ch); };
}

export async function startConversation(storeId: string, listingId?: string) {
  const { data, error } = await db().rpc('start_conversation', { p_store_id: storeId, p_listing_id: listingId ?? null, p_request_id: null });
  if (error) throw error;
  return data as string;
}

// ---------------------------------------------------------------------------
// Seller
// ---------------------------------------------------------------------------
export type SellerStats = { pending: number; available: number; ordersToday: number; rating: number; toAccept: number };
export const emptySellerStats: SellerStats = { pending: 0, available: 0, ordersToday: 0, rating: 0, toAccept: 0 };

export async function fetchSellerStats(userId: string | undefined, storeId: string | null | undefined): Promise<SellerStats> {
  if (!userId || !storeId) return emptySellerStats;
  if (!isLive) return mock.sellerStats;
  const since = new Date(); since.setHours(0, 0, 0, 0);
  const [{ data: w }, { data: st }, { count: today }, { count: toAccept }] = await Promise.all([
    db().from('wallets').select('available, pending').eq('user_id', userId).maybeSingle(),
    db().from('stores').select('rating_weighted').eq('id', storeId).maybeSingle(),
    db().from('orders').select('id', { count: 'exact', head: true }).eq('store_id', storeId).gte('created_at', since.toISOString()),
    db().from('orders').select('id', { count: 'exact', head: true }).eq('store_id', storeId).eq('status', 'paid'),
  ]);
  return {
    pending: Number(w?.pending ?? 0), available: Number(w?.available ?? 0), ordersToday: today ?? 0,
    rating: Number(st?.rating_weighted ?? 0), toAccept: toAccept ?? 0,
  };
}

type ListingSpecsInput = {
  rank: Rank; level: number; collection: number; xSuits: number; guns: number; region: 'global' | 'korea';
  mythic: number; gunList: string[]; links: Record<'email' | 'phone' | 'facebook' | 'twitter', 'changeable' | 'delayed' | 'locked' | 'none'>;
  maxed: number; vehicles: number; rares: string[];
  /** How the account was first created (its founding link). */
  firstLink?: FirstLink | null;
};
export type FirstLink = 'email' | 'facebook' | 'twitter' | 'google' | 'game_center' | 'apple' | 'phone' | 'vk' | 'guest' | 'other';
export const firstLinkNames: Record<FirstLink, string> = {
  email: 'بريد إلكتروني', facebook: 'فيسبوك', twitter: 'تويتر', google: 'Google Play', game_center: 'Game Center', apple: 'Apple',
  phone: 'رقم هاتف', vk: 'VK', guest: 'ضيف (Guest)', other: 'غير ذلك',
};
export type ListingInput = {
  storeId: string; categorySlug: string; title: string; price: number; description?: string;
  warrantyDays?: number; etaMinutes?: number; specs?: ListingSpecsInput;
  photos?: Picked[];
  /** YouTube/TikTok link; '' removes it, undefined leaves it unchanged. */
  videoUrl?: string;
  /** The sub-type inside the category. */
  subcategory?: PopularityType;
  /** The option inside the sub-type, where it has options (see filters.subOptions). */
  subOption?: string | null;
  /** UC packs (self top-up and codes): how many UC, so offers can be ranked by price per UC. */
  ucAmount?: number | null;
  deliveryMethod?: string;
  /** single = one item (sold after one order); package = several units with an optional stock. */
  listingType?: 'single' | 'package';
  stock?: number | null;
  /** Account listings: saved privately before the listing goes live. */
  playerId?: string;
  /** Metro Royale gear: the catalog item being sold (null clears it). */
  metroItemKey?: string | null;
  /** Metro gear: skin, special traits and rarity colour; a full stash: its counts. */
  metro?: { variant: MetroVariant | null; traits: string[]; rarity: MetroRarity; stash: MetroStash | null };
};

const specsRow = (s: ListingSpecsInput) => ({
  account_level: s.level, collection_level: s.collection, highest_rank: s.rank,
  x_suits: s.xSuits, upgradable_guns: Math.max(s.guns, s.gunList.length), region: s.region,
  mythic_items: s.mythic, upgraded_gun_list: s.gunList, maxed_guns: s.maxed, upgraded_vehicles: s.vehicles, rare_items: s.rares,
  link_email: s.links.email, link_phone: s.links.phone, link_facebook: s.links.facebook, link_twitter: s.links.twitter,
  third_link_free: Object.values(s.links).some((v) => v === 'none'),
  first_link: s.firstLink ?? null,
});

/** Photos go to listing-media/<uid>/<listing id>/…; the first one becomes the cover. */
export const MAX_LISTING_PHOTOS = 15;

async function attachMedia(listingId: string, photos: Picked[], videoUrl: string | undefined, replaceCover: boolean) {
  const paths: string[] = [];
  for (const ph of photos) paths.push(await uploadFile('listing-media', listingId, ph));
  if (paths.length) {
    const { count } = await db().from('listing_media').select('id', { count: 'exact', head: true }).eq('listing_id', listingId);
    const { error } = await db().from('listing_media').insert(paths.map((storage_path, i) => ({ listing_id: listingId, storage_path, sort_order: (count ?? 0) + i })));
    if (error) throw error;
  }
  const patch: Record<string, unknown> = {};
  if (paths[0] && replaceCover) patch.cover_path = paths[0];
  if (videoUrl !== undefined) patch.video_url = parseVideoUrl(videoUrl)?.url ?? null;
  if (Object.keys(patch).length) {
    const { error } = await db().from('listings').update(patch).eq('id', listingId);
    if (error) throw error;
  }
}

export async function createListing(p: ListingInput, onCreated?: (id: string) => void) {
  const cat = await categoryId(p.categorySlug);
  const { data, error } = await db().from('listings').insert({
    store_id: p.storeId, category_id: cat, title: p.title, price_usdt: p.price, description: p.description ?? null, status: 'draft',
    ...(p.deliveryMethod ? { delivery_method: p.deliveryMethod } : {}),
    ...(p.listingType ? { listing_type: p.listingType, stock: p.listingType === 'package' ? p.stock ?? null : null } : {}),
    ...(p.subcategory ? { subcategory: p.subcategory, sub_option: p.subOption ?? null, uc_amount: p.ucAmount ?? null } : {}),
    ...(p.warrantyDays != null ? { warranty_days: p.warrantyDays } : {}),
    ...(p.etaMinutes != null ? { delivery_eta_minutes: p.etaMinutes } : {}),
    ...(p.metroItemKey !== undefined ? { metro_item_key: p.metroItemKey } : {}),
    ...(p.metro ? { metro_variant: p.metro.variant, metro_traits: p.metro.traits, metro_rarity: p.metro.rarity, metro_stash: p.metro.stash } : {}),
  }).select('id').single();
  if (error) throw error;
  // From here on a retry must edit this draft, not create another one.
  onCreated?.(data.id);
  if (p.specs) {
    const { error: e2 } = await db().from('account_specs').insert({ listing_id: data.id, ...specsRow(p.specs) });
    if (e2) throw e2;
  }
  if (p.playerId) await setListingPlayerId(data.id, p.playerId);
  await attachMedia(data.id, p.photos ?? [], p.videoUrl, true);
  const { error: e3 } = await db().from('listings').update({ status: 'active' }).eq('id', data.id);
  if (e3) throw e3;
  return data.id as string;
}

export async function updateListing(id: string, p: Omit<ListingInput, 'storeId' | 'categorySlug'> & { hasCover: boolean }) {
  const { error } = await db().from('listings').update({
    title: p.title, price_usdt: p.price, description: p.description ?? null,
    warranty_days: p.warrantyDays ?? null, delivery_eta_minutes: p.etaMinutes ?? null,
    ...(p.subcategory ? { subcategory: p.subcategory, sub_option: p.subOption ?? null, uc_amount: p.ucAmount ?? null } : {}),
    ...(p.deliveryMethod ? { delivery_method: p.deliveryMethod } : {}),
    ...(p.listingType ? { listing_type: p.listingType, stock: p.listingType === 'package' ? p.stock ?? null : null } : {}),
    ...(p.metroItemKey !== undefined ? { metro_item_key: p.metroItemKey } : {}),
    ...(p.metro ? { metro_variant: p.metro.variant, metro_traits: p.metro.traits, metro_rarity: p.metro.rarity, metro_stash: p.metro.stash } : {}),
  }).eq('id', id);
  if (error) throw error;
  if (p.specs) {
    const { error: e2 } = await db().from('account_specs').upsert({ listing_id: id, ...specsRow(p.specs) });
    if (e2) throw e2;
  }
  if (p.playerId) await setListingPlayerId(id, p.playerId);
  await attachMedia(id, p.photos ?? [], p.videoUrl, !p.hasCover);
  // A draft left behind by a failed first publish goes live once everything is saved.
  await db().from('listings').update({ status: 'active' }).eq('id', id).eq('status', 'draft');
}

export type MyListing = { id: string; title: string; price: number; status: string; stock: number | null; views: number; image: Img; isAccount: boolean; ownershipVerified: boolean };
export async function fetchMyListings(storeId: string | null | undefined): Promise<MyListing[]> {
  if (!storeId || !isLive) return [];
  const { data, error } = await db().from('listings')
    .select('id, title, price_usdt, status, stock, views_count, cover_path, ownership_verified, category:categories(slug)')
    .eq('store_id', storeId).neq('status', 'removed').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((l: Record<string, any>) => ({
    id: l.id, title: l.title, price: Number(l.price_usdt), status: l.status, stock: l.stock, views: l.views_count ?? 0,
    image: mediaUrl(l.cover_path, l.category?.slug), isAccount: l.category?.slug === 'accounts', ownershipVerified: !!l.ownership_verified,
  }));
}
/** Puts units back on a counted listing; a sold-out one returns to the market by itself. */
export async function setListingStock(id: string, stock: number) {
  const { error } = await db().from('listings').update({ stock: Math.floor(stock) }).eq('id', id);
  if (error) throw error;
}

export async function setListingStatus(id: string, status: 'active' | 'paused' | 'removed') {
  const { error } = await db().from('listings').update({ status }).eq('id', id);
  if (error) throw error;
}

/** Raw listing fields for the edit form. */
export async function fetchListingForEdit(id: string) {
  const { data, error } = await db().from('listings')
    .select('id, title, price_usdt, description, warranty_days, delivery_eta_minutes, cover_path, video_url, subcategory, sub_option, uc_amount, delivery_method, listing_type, stock, metro_item_key, metro_variant, metro_traits, metro_rarity, metro_stash, category:categories(slug), specs:account_specs(*), media:listing_media(id)')
    .eq('id', id).maybeSingle();
  if (error) throw error;
  return data as Record<string, any> | null;
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
/** Why the automatic USDT check handed a top-up to the admin, in plain Arabic. */
export function usdtReviewNote(note: string): string {
  const key = note.replace(/^review:/, '').split(':')[0];
  return ({
    wrong_recipient: 'التحويل ليس إلى عنوان المنصة',
    amount_mismatch: 'المبلغ المحوّل يختلف عن المبلغ المكتوب',
    tx_failed: 'التحويل فاشل على الشبكة',
    not_usdt_transfer: 'التحويل ليس بعملة USDT',
    tx_too_old: 'التحويل قديم',
    tx_after_claim: 'تاريخ التحويل بعد الطلب',
    sender_tied_to_another_user: 'المحفظة المرسِلة مربوطة بحساب آخر',
    not_found_on_chain: 'لم يُعثر عليه على الشبكة بعد ساعتين',
  } as Record<string, string>)[key] ?? note;
}

export type AppNotification = { id: string; kind: string; title: string; body: string; href: string | null; read: boolean; when: string };
function describeNotification(kind: string, p: Record<string, any>): { title: string; body: string; href: string | null } {
  const order = p?.number ? `/order/${p.number}` : null;
  switch (kind) {
    case 'order_new': return { title: 'طلب جديد على متجرك', body: `الطلب ${p.number} بانتظار قبولك.`, href: order };
    case 'order_update': {
      const n = p.number ?? '';
      if (p.reminder === 'buyer') return { title: 'تذكير من المشتري', body: `المشتري بانتظار تسليم الطلب ${n}.`, href: p.conversation_id ? `/chat/${p.conversation_id}` : order };
      if (p.reminder === 'seller') return { title: 'تذكير من البائع', body: `سلّم البائع الطلب ${n}. افحصه وأكّد الاستلام.`, href: p.conversation_id ? `/chat/${p.conversation_id}` : order };
      const byStatus: Record<string, [string, string]> = {
        accepted: ['قبل البائع طلبك', `الطلب ${n} قيد التنفيذ.`],
        delivered: ['سلّم البائع طلبك', `افحص الطلب ${n} وأكّد الاستلام.`],
        completed: ['اكتمل الطلب', `الطلب ${n}`],
        cancelled: ['أُلغي الطلب', `الطلب ${n} أُلغي وعاد مبلغك إلى محفظتك.`],
        declined: ['رفض البائع الطلب', `الطلب ${n} أُلغي وعاد مبلغك إلى محفظتك.`],
        accept_soon: ['طلب بانتظار قبولك', `بقي أقل من 10 دقائق لقبول الطلب ${n}، ثم يُلغى.`],
        inspect_last: ['بقيت 15 دقيقة على نهاية الفحص', `الطلب ${n} سيُؤكَّد تلقائياً ويتحوّل المبلغ إلى البائع. إن لم تستلم فافتح نزاعاً الآن.`],
        inspect_soon: ['بقيت ساعة على نهاية الفحص', `افحص الطلب ${n}؛ إن لم تؤكد أو تفتح نزاعاً فسيُؤكَّد تلقائياً.`],
        auto_confirmed: ['أُكّد طلبك تلقائياً', `انتهت مدة الفحص للطلب ${n}. إن وُجدت مشكلة يمكنك فتح نزاع خلال فترة الضمان.`],
        late: ['تأخر البائع في التسليم', `انتهت مهلة التسليم للطلب ${n}. يمكنك إلغاؤه واسترداد مبلغك.`],
        late_seller: ['تأخرت في التسليم', `انتهت مهلة التسليم للطلب ${n}، وأصبح بإمكان المشتري الإلغاء. سلّم في أسرع وقت.`],
        cancelled_late: ['ألغى المشتري الطلب', `الطلب ${n} أُلغي لانتهاء مهلة التسليم.`],
        released: ['صُرفت أرباحك', `أرباح الطلب ${n} أصبحت متاحة للسحب.`],
      };
      const [title, body] = byStatus[p.status] ?? ['تحديث على طلبك', `الطلب ${n}`];
      return { title, body, href: order };
    }
    case 'application_update': return {
      title: p.status === 'approved' ? 'قُبل طلب فتح متجرك' : p.status === 'rejected' ? 'رُفض طلب فتح المتجر' : 'تحديث على طلب فتح المتجر',
      body: p.reason ?? '', href: p.status === 'approved' ? '/seller' : '/apply' };
    case 'store_status':
      if (p.closed) return { title: 'أُغلق متجرك', body: p.reason ?? 'رصيدك باقٍ لك ويمكنك سحبه.', href: '/seller' };
      if (p.close_rejected) return { title: 'رُفض طلب إغلاق المتجر', body: p.reason ?? '', href: '/seller' };
      if (p.reopened) return { title: 'عاد متجرك إلى العمل', body: 'منتجاتك موقوفة. فعّلها من «منتجاتي».', href: '/seller' };
      if (p.sold_out) return { title: 'نفدت كمية منتجك', body: `${p.title ?? ''}: اختفى من السوق. زِد الكمية من «منتجاتي» ليعود.`, href: '/seller/listings' };
      if (p.status === 'member_joined') return { title: 'انضم مساعد إلى متجرك', body: p.name ?? '', href: '/seller/team' };
      if (p.tier) return { title: 'تغيّر مستوى متجرك', body: ({ new: 'جديد', verified: 'موثوق', elite: 'نخبة' } as Record<string, string>)[p.tier] ?? '', href: '/seller' };
      if (p.badge) return { title: 'حصل متجرك على شارة من إنزال', body: storeBadgeNames[p.badge as StoreBadge] ?? '', href: '/seller' };
      return { title: p.banned ? 'حُظر متجرك' : 'تحديث على متجرك', body: p.banned ? 'يمكنك الاعتراض خلال 3 أيام.' : '', href: '/seller' };
    case 'new_review': return { title: 'تقييم جديد على متجرك', body: p.rating ? `${p.rating} من 5` : '', href: '/seller' };
    case 'report_update': return { title: 'تحديث على بلاغك', body: p.reference_code ?? '', href: null };
    case 'dispute_update': if (p.false_fraud) {
      return p.blocked
        ? { title: 'أُوقف بلاغ الاحتيال لديك 30 يوماً', body: `قرر الدعم أن بلاغك على الطلب ${p.order_number ?? ''} غير صحيح، وهذه المرة الثانية. البلاغ الكاذب يضرّ بأشخاص أبرياء.`, href: p.order_number ? `/order/${p.order_number}` : order }
        : { title: 'تنبيه: بلاغ احتيال غير صحيح', body: `قرر الدعم أن بلاغك على الطلب ${p.order_number ?? ''} غير صحيح. إن تكرر ذلك فسيُوقف بلاغ الاحتيال لديك 30 يوماً.`, href: p.order_number ? `/order/${p.order_number}` : order };
    }
    if (p.fraud_hold) return { title: 'جُمّد حسابك مؤقتاً', body: `قرر الدعم تجميد السحب والشراء والبيع الجديد في حسابك إلى أن يصدر القرار في الطلب ${p.order_number ?? ''}. ردّ بالأدلة.`, href: p.order_number ? `/order/${p.order_number}` : order };
    if (p.fraud_hold_lifted) return { title: 'رُفع التجميد عن حسابك', body: `الطلب ${p.order_number ?? ''}`, href: p.order_number ? `/order/${p.order_number}` : order };
    if (p.fraud_reported) return { title: 'فُتح بلاغ احتيال على طلب', body: `يراجع الدعم البلاغ على الطلب ${p.order_number ?? ''}. حسابك يعمل كالمعتاد. ردّ بالأدلة.`, href: p.order_number ? `/order/${p.order_number}` : order };
    if (p.status === 'fraud_report') return { title: 'بلاغ احتيال جديد', body: `الطلب ${p.number ?? ''}. قرّر هل تجمّد الحساب المبلَّغ عنه.`, href: p.number ? `/admin-dispute/${p.number}` : order };
    if (Number(p.debt) > 0) return { title: 'صدر قرار النزاع وعليك مبلغ مستحق', body: `أُعيد إلى المشتري مبلغ لم يغطّه رصيدك في الطلب ${p.number ?? ''}. المستحق عليك $${Number(p.debt).toFixed(2)}، ويُخصم من أرباحك القادمة. السحب والشراء موقوفان إلى أن يُسدَّد.`, href: order };
    return { title: p.status === 'opened' ? 'فُتح نزاع' : 'تحديث على النزاع', body: `الطلب ${p.number ?? ''}`, href: order };
    case 'new_message': return { title: 'رسالة جديدة', body: 'لديك رسالة جديدة في المحادثات.', href: p?.conversation_id ? `/chat/${p.conversation_id}` : null };
    case 'topup_update': return { title: p.status === 'confirmed' ? 'أُضيف الرصيد' : p.status === 'rejected' ? 'رُفض طلب الشحن' : 'طلب شحن',
      body: p.status === 'rejected' && p.reason ? `السبب: ${p.reason}` : (p.reference ?? ''), href: '/transactions' };
    case 'application_review': return { title: 'طلب فتح متجر جديد للمراجعة', body: '', href: '/admin' };
    case 'verification_review': return { title: 'طلب توثيق هوية جديد للمراجعة', body: '', href: '/admin' };
    case 'report_review': return { title: 'بلاغ جديد للمراجعة', body: '', href: '/admin' };
    case 'withdrawal_review': return {
      title: 'طلب سحب للمراجعة',
      body: `${p.reference ?? ''} • $${p.amount ?? ''}${p.new_destination ? ' • تنبيه: وجهة السحب جديدة، تأكد من صاحبها' : ''}`, href: '/admin' };
    case 'withdrawal_update': return p.status === 'rejected'
      ? { title: 'رُفض طلب السحب وعاد المبلغ إلى رصيدك', body: p.reason ? `السبب: ${p.reason}` : (p.reference ?? ''), href: '/transactions' }
      : { title: p.status === 'paid' ? 'حُوّل السحب' : 'تحديث على السحب', body: p.reference ?? '', href: '/transactions' };
    case 'ticket_reply': return { title: 'ردّ الدعم على تذكرتك', body: p.number ?? '', href: p?.ticket_id ? `/support/${p.ticket_id}` : '/support' };
    case 'ticket_new': return { title: 'تذكرة دعم جديدة', body: p.number ?? '', href: p?.ticket_id ? `/support/${p.ticket_id}` : null };
    case 'topup_review': return p.method === 'cliq'
      ? { title: 'طلب شحن كليك للمراجعة', body: `${p.reference ?? ''} • ${p.local_amount ?? ''} دينار ($${p.amount ?? ''})`, href: '/admin' }
      : { title: 'طلب شحن USDT للمراجعة', body: `${p.reference ?? ''} • $${p.amount ?? ''}${p.note ? ` • ${usdtReviewNote(p.note)}` : ''}`, href: '/admin' };
    case 'ownership_review': return { title: 'إثبات ملكية للمراجعة', body: p.title ?? '', href: '/admin' };
    case 'verification_update':
      if (p.reopened) return { title: 'مطلوب توثيق هويتك من جديد', body: p.reason ? `السبب: ${p.reason}. ارفع الهوية والفيديو مرة أخرى.` : 'ارفع الهوية والفيديو مرة أخرى.', href: '/verify' };
      if (p.level != null) return { title: 'حدّث الدعم بيانات حسابك في اللعبة', body: `المستوى: ${p.level}${p.game_name ? ` • الاسم: ${p.game_name}` : ''}`, href: '/verify' };
      if (p.player_id_changed) return { title: 'حدّث الدعم معرّف اللاعب (ID)', body: p.reason ? `السبب: ${p.reason}` : 'راجع بيانات حسابك في اللعبة.', href: '/verify' };
      if (p.unbanned) return { title: 'أُعيد تفعيل حسابك', body: 'يمكنك استخدام إنزال كالمعتاد.', href: '/' };
      return p.approved
      ? { title: 'وُثّقت هويتك', body: 'أصبح بإمكانك شراء الحسابات والسحب والبيع دون حدود.', href: '/verify' }
      : { title: 'رُفض طلب التوثيق', body: p.reason ? `السبب: ${p.reason}` : 'يمكنك إرسال طلب جديد.', href: '/verify' };
    case 'player_id_conflict': return { title: 'معرّف لاعب مكرر بين متجرين', body: 'الحساب نفسه معروض لدى بائعين. راجعه في تبويب «الملكية».', href: '/admin' };
    case 'ownership_update': return {
      title: p.status === 'verified' ? 'وُثّقت ملكية حسابك' : 'رُفض إثبات الملكية',
      body: `${p.title ?? ''}${p.reason ? ` — ${p.reason}` : ''}`, href: p?.listing_id ? `/seller/ownership/${p.listing_id}` : null };
    case 'listing_moderated': return { title: 'عدّلت الإدارة منتجك', body: `${p.title ?? ''}${p.reason ? ` — ${p.reason}` : ''}`, href: p?.listing_id ? `/listing/${p.listing_id}` : null };
    case 'large_order': return { title: 'طلب كبير', body: `${p.number} • $${p.total}`, href: order };
    case 'saved_search_match': return { title: 'منتج جديد يطابق بحثك المحفوظ', body: 'اضغط لعرضه قبل أن يُباع.', href: p?.listing_id ? `/listing/${p.listing_id}` : null };
    case 'request_offer': return { title: 'عرض جديد على طلبك', body: 'عرض أحد التجار منتجاً لطلبك.', href: p?.listing_id ? `/listing/${p.listing_id}` : null };
    case 'deal_proposed': return { title: 'عرض صفقة جديد', body: 'أرسل لك البائع عرضاً في المحادثة.', href: p?.conversation_id ? `/chat/${p.conversation_id}` : null };
    case 'deal_completed': return { title: 'اكتملت الصفقة', body: '', href: '/seller' };
    default: return { title: 'إشعار', body: '', href: null };
  }
}
// ---------------------------------------------------------------------------
// Account trust: ownership proof, private Player ID, sales history
// ---------------------------------------------------------------------------
export type OwnershipState = { code: string; status: 'code_issued' | 'pending' | 'verified' | 'rejected'; reason: string | null; playerId: string | null };
export async function fetchMyOwnership(listingId: string): Promise<OwnershipState> {
  const { data, error } = await db().rpc('my_listing_ownership', { p_listing_id: listingId });
  if (error) throw error;
  const d = data as Record<string, any>;
  return { code: d.code, status: d.status, reason: d.reason ?? null, playerId: d.player_id ?? null };
}
export async function submitOwnershipProof(listingId: string, proof: Picked) {
  const path = await uploadFile('evidence', 'ownership', proof);
  await rpc('submit_ownership_proof', { p_listing_id: listingId, p_proof_path: path });
}
export const setListingPlayerId = (listingId: string, playerId: string) =>
  rpc('set_listing_player_id', { p_listing_id: listingId, p_player_id: playerId });

export async function recordListingView(listingId: string): Promise<void> {
  if (!isLive) return;
  await db().rpc('record_listing_view', { p_listing_id: listingId }).then(() => undefined, () => undefined);
}

export type ListingHistory = { known: boolean; soldCount: number; hadDispute: boolean };
export async function fetchListingHistory(listingId: string): Promise<ListingHistory | null> {
  if (!isLive) return { known: true, soldCount: 1, hadDispute: false };
  const { data, error } = await db().rpc('listing_history', { p_listing_id: listingId });
  if (error || !data) return null;
  const d = data as Record<string, any>;
  return { known: !!d.known, soldCount: Number(d.sold_count ?? 0), hadDispute: !!d.had_dispute };
}
export type AdminListingHistory = {
  playerId: string | null; ownership: { code: string; status: string } | null;
  listings: { id: string; title: string; status: string; store: string }[];
  orders: { number: string; status: string; total: number; store: string; disputed: boolean; disputeReason: string | null; resolution: string | null; when: string }[];
};
export async function fetchAdminListingHistory(listingId: string): Promise<AdminListingHistory> {
  const { data, error } = await db().rpc('admin_listing_history', { p_listing_id: listingId });
  if (error) throw error;
  const d = data as Record<string, any>;
  return {
    playerId: d.player_id ?? null, ownership: d.ownership ?? null,
    listings: (d.listings ?? []).map((l: Record<string, any>) => ({ id: l.id, title: l.title, status: l.status, store: l.store })),
    orders: (d.orders ?? []).map((o: Record<string, any>) => ({
      number: o.number, status: o.status, total: Number(o.total), store: o.store, disputed: !!o.disputed_at,
      disputeReason: o.dispute_reason ?? null, resolution: o.resolution_note ?? null, when: ago(o.created_at),
    })),
  };
}
export type OwnershipReview = { listingId: string; title: string; store: string; code: string; proofPath: string; playerId: string | null; when: string };
export async function fetchOwnershipQueue(): Promise<OwnershipReview[]> {
  if (!isLive) return [];
  const { data, error } = await db().rpc('admin_ownership_queue');
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((x) => ({
    listingId: x.listing_id, title: x.title, store: x.store, code: x.code, proofPath: x.proof_path, playerId: x.player_id ?? null, when: ago(x.submitted_at),
  }));
}
export type PlayerIdConflict = { playerId: string; listings: { id: string; title: string; store: string }[] };
export async function fetchPlayerIdConflicts(): Promise<PlayerIdConflict[]> {
  if (!isLive) return [];
  const { data, error } = await db().rpc('admin_player_id_conflicts');
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((g) => ({
    playerId: g.player_id, listings: (g.listings ?? []).map((l: Record<string, any>) => ({ id: l.id, title: l.title, store: l.store })),
  }));
}
export const reviewOwnership = (listingId: string, approve: boolean, reason?: string) =>
  rpc('admin_review_ownership', { p_listing_id: listingId, p_approve: approve, p_reason: reason ?? null });

export async function fetchNotifications(userId: string | undefined, offset = 0, limit = 30): Promise<AppNotification[]> {
  if (!userId || !isLive) return [];
  const { data, error } = await db().from('notifications').select('id, kind, payload, read_at, created_at')
    .eq('user_id', userId).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  if (error) throw error;
  return (data ?? []).map((n) => ({ id: String(n.id), kind: n.kind, read: !!n.read_at, when: ago(n.created_at), ...describeNotification(n.kind, n.payload ?? {}) }));
}
export async function markNotificationsRead() {
  if (!isLive) return;
  await db().rpc('mark_all_notifications_read');
}
export function subscribeNotifications(userId: string, onNew: () => void) {
  if (!supabase) return () => {};
  const ch = supabase.channel(uniqueTopic(`notifications:${userId}`))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, onNew)
    .subscribe();
  return () => { supabase?.removeChannel(ch); };
}

// ---------------------------------------------------------------------------
// Support tickets
// ---------------------------------------------------------------------------
export type Ticket = { id: string; number: string; topic: string; subject: string; status: 'open' | 'answered' | 'closed'; when: string };
export type TicketMessage = { id: string; body: string; image: string | null; fromSupport: boolean; mine: boolean; when: string };
export async function fetchTickets(userId: string | undefined): Promise<Ticket[]> {
  if (!userId || !isLive) return [];
  const { data, error } = await db().from('support_tickets').select('id, number, topic, subject, status, updated_at')
    .order('updated_at', { ascending: false }).limit(50);
  if (error) throw error;
  return (data ?? []).map((t) => ({ id: t.id, number: t.number, topic: t.topic, subject: t.subject, status: t.status, when: ago(t.updated_at) }));
}
export async function fetchTicket(id: string, userId: string | undefined) {
  if (!userId || !isLive) return null;
  const [{ data: t }, { data: m }] = await Promise.all([
    db().from('support_tickets').select('id, number, subject, status, order_number, user_id, report_id').eq('id', id).maybeSingle(),
    db().from('support_messages').select('id, body, image_path, from_support, sender_id, created_at').eq('ticket_id', id).order('id'),
  ]);
  if (!t) return null;
  const rows = (m ?? []) as Record<string, any>[];
  const paths = rows.map((x) => x.image_path).filter(Boolean) as string[];
  const urls = await signedUrls('chat-media', paths);
  const urlOf = new Map(paths.map((p, i) => [p, urls[i]]));
  return {
    id: t.id, number: t.number, subject: t.subject, status: t.status as Ticket['status'], orderNumber: t.order_number as string | null,
    ownerId: t.user_id as string, reportId: (t.report_id ?? null) as string | null,
    messages: rows.map((x) => ({
      id: String(x.id), body: x.image_path && x.body === 'صورة' ? '' : x.body, image: x.image_path ? urlOf.get(x.image_path) || null : null,
      fromSupport: x.from_support, mine: x.sender_id === userId, when: ago(x.created_at),
    })) as TicketMessage[],
  };
}
export async function openTicket(topic: string, subject: string, body: string, orderNumber?: string) {
  const { data, error } = await db().rpc('open_ticket', { p_topic: topic, p_subject: subject, p_body: body, p_order_number: orderNumber ?? null });
  if (error) throw error;
  return data as string;
}
export const replyTicket = (id: string, body: string) => rpc('reply_ticket', { p_ticket_id: id, p_body: body });
/** «تكلم مع الدعم الآن»: opens a conversation-style ticket and returns its id to open it straight away. */
export async function openLiveSupport(body: string): Promise<string | null> {
  const number = await openTicket('other', 'محادثة مباشرة مع الدعم', body);
  const { data } = await db().from('support_tickets').select('id').eq('number', number).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}
/** Calls back on every new message in a support ticket (support replies arrive live). */
export function subscribeTicket(ticketId: string, onNew: () => void) {
  if (!supabase) return () => {};
  const ch = supabase.channel(uniqueTopic(`ticket:${ticketId}`))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_messages', filter: `ticket_id=eq.${ticketId}` }, onNew)
    .subscribe();
  return () => { supabase!.removeChannel(ch); };
}
export const closeTicket = (id: string) => rpc('close_ticket', { p_ticket_id: id });
/** Writes into a ticket, with an optional photo (proof of level, a screenshot). */
export async function sendTicketMessage(ticketId: string, body: string, photo?: Picked | null) {
  const image = photo ? await uploadFile('chat-media', ticketId, photo) : null;
  return rpc('send_ticket_message', { p_ticket_id: ticketId, p_body: body, p_image: image });
}

// ---------------------------------------------------------------------------
// Support as a case file (staff): the person, their reports and orders, and actions in one place
// ---------------------------------------------------------------------------
export type AdminCase = {
  user: { id: string; name: string; username: string | null; avatar: string | null; banned: boolean; role: string; joined: string; onHold: boolean };
  player: { playerId: string; gameName: string; level: number } | null;
  verification: string | null;
  wallet: { available: number; escrow: number } | null;
  store: { id: string; name: string; status: string; slug: string } | null;
  report: { id: string; code: string; reason: string; status: string; details: string | null } | null;
  order: { number: string; status: string; total: number; title: string; buyer: boolean; reason: string | null } | null;
  reports: { id: string; code: string; reason: string; status: string; against: boolean; when: string }[];
  orders: { number: string; status: string; total: number; seller: boolean; when: string }[];
  openTickets: number;
};
export async function fetchAdminCase(ticketId: string): Promise<AdminCase | null> {
  if (!isLive) return null;
  const { data, error } = await db().rpc('admin_case', { p_ticket: ticketId });
  if (error) throw error;
  const d = data as Record<string, any>;
  return {
    user: { id: d.user.id, name: d.user.name ?? '', username: d.user.username ?? null, avatar: d.user.avatar ?? null, banned: !!d.user.banned,
      role: d.user.role ?? 'user', joined: ago(d.user.joined), onHold: !!d.user.on_hold },
    player: d.player ? { playerId: d.player.player_id, gameName: d.player.game_name, level: Number(d.player.level) } : null,
    verification: d.verification ?? null,
    wallet: d.wallet ? { available: Number(d.wallet.available), escrow: Number(d.wallet.escrow) } : null,
    store: d.store ?? null,
    report: d.report ? { id: d.report.id, code: d.report.code, reason: d.report.reason, status: d.report.status, details: d.report.details ?? null } : null,
    order: d.order ? { number: d.order.number, status: d.order.status, total: Number(d.order.total), title: d.order.title ?? '',
      buyer: !!d.order.buyer, reason: d.order.reason ?? null } : null,
    reports: (d.reports ?? []).map((r: Record<string, any>) => ({ id: r.id, code: r.code, reason: r.reason, status: r.status, against: !!r.against, when: ago(r.at) })),
    orders: (d.orders ?? []).map((o: Record<string, any>) => ({ number: o.number, status: o.status, total: Number(o.total), seller: !!o.seller, when: ago(o.at) })),
    openTickets: Number(d.open_tickets ?? 0),
  };
}
/** Staff start (or continue) a conversation with someone; returns the ticket id to open. */
export async function adminOpenTicketFor(userId: string, subject: string, body: string, reportId?: string | null): Promise<string> {
  const { data, error } = await db().rpc('admin_open_ticket_for', { p_user: userId, p_subject: subject, p_body: body, p_report_id: reportId ?? null });
  if (error) throw error;
  return data as string;
}
/** From a dispute file: message the buyer or the seller; the conversation is tied to the order. */
export async function adminDisputeMessage(orderId: string, party: 'buyer' | 'seller', body: string): Promise<string> {
  const { data, error } = await db().rpc('admin_dispute_message', { p_order: orderId, p_party: party, p_body: body });
  if (error) throw error;
  return data as string;
}
export type OrderTicket = { id: string; number: string; buyer: boolean; status: string; when: string };
/** Support conversations about one order (staff only, by RLS). */
export async function fetchOrderTickets(orderNumber: string, buyerId: string | null): Promise<OrderTicket[]> {
  if (!isLive) return [];
  const { data, error } = await db().from('support_tickets').select('id, number, user_id, status, updated_at')
    .eq('order_number', orderNumber).order('updated_at', { ascending: false }).limit(20);
  if (error) throw error;
  return (data ?? []).map((t: Record<string, any>) => ({ id: t.id, number: t.number, buyer: t.user_id === buyerId, status: t.status, when: ago(t.updated_at) }));
}
export const adminSetPlayerLevel = (userId: string, level: number, gameName: string | null, reason: string) =>
  rpc('admin_set_player_level', { p_user: userId, p_level: level, p_game_name: gameName, p_reason: reason });
export const adminReopenVerification = (userId: string, reason: string) => rpc('admin_reopen_user_verification', { p_user: userId, p_reason: reason });

// ---------------------------------------------------------------------------
// Profile, referrals, verification
// ---------------------------------------------------------------------------
export async function updateProfile(userId: string, p: { displayName?: string; avatar?: Picked | null; removeAvatar?: boolean }) {
  const patch: Record<string, unknown> = {};
  if (p.displayName != null) patch.display_name = p.displayName.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (p.removeAvatar) patch.avatar_url = null;
  if (p.avatar) patch.avatar_url = publicUrl('avatars', await uploadFile('avatars', '', p.avatar));
  if (!Object.keys(patch).length) return;
  const { error } = await db().from('profiles').update(patch).eq('id', userId);
  if (error) throw error;
}
export async function fetchReferral() {
  if (!isLive) return { code: 'INZ123', invited: 0, buyers: 0 };
  const { data, error } = await db().rpc('my_referral');
  if (error) throw error;
  const r = (data as Record<string, any>[])?.[0];
  return { code: r?.code as string, invited: r?.invited ?? 0, buyers: r?.invited_buyers ?? 0 };
}
export const applyReferral = (code: string) => rpc('apply_referral_code', { p_code: code });
export type DocType = 'national_id' | 'passport' | 'driving_license';
export const docTypeNames: Record<DocType, string> = { national_id: 'الهوية الوطنية', passport: 'جواز السفر', driving_license: 'رخصة القيادة' };
export type MyVerification = { status: 'pending' | 'approved' | 'rejected'; legalName: string | null; docType: DocType; rejectReason: string | null } | null;

/** The person's identity check: status, and the locked legal name once approved. */
export async function fetchMyVerification(): Promise<MyVerification> {
  if (!isLive) return null;
  const { data, error } = await db().rpc('my_verification');
  if (error) throw error;
  const d = data as Record<string, any> | null;
  return d ? { status: d.status, legalName: d.legal_name ?? null, docType: d.doc_type, rejectReason: d.reject_reason ?? null } : null;
}

/**
 * Identity check: a photo of the document and a video of the person holding it and reading the
 * pledge, both taken with the camera, in the private «verification» bucket (owner and admins only).
 */
export async function submitVerification(p: { docType: DocType; docNumber: string; legalName: string; idDoc: Picked; video: Picked }) {
  const doc = await uploadFile('verification', 'kyc', p.idDoc);
  const video = await uploadFile('verification', 'kyc', p.video);
  await rpc('submit_user_verification', {
    p_doc_type: p.docType, p_doc_number: p.docNumber, p_legal_name: p.legalName, p_id_document_path: doc, p_video_path: video,
  });
}

export type MyAccount = { username: string | null; nextUsernameChange: string | null; phone: string | null };
export async function fetchMyAccount(): Promise<MyAccount> {
  if (!isLive) return { username: 'shaneek', nextUsernameChange: null, phone: null };
  const { data, error } = await db().rpc('my_account');
  if (error) throw error;
  const d = (data ?? {}) as Record<string, any>;
  return { username: d.username ?? null, nextUsernameChange: d.next_username_change ?? null, phone: d.phone ?? null };
}
export const setUsername = (u: string) => rpc('set_username', { p_username: u });
export const setMyPhone = (phone: string) => rpc('set_my_phone', { p_phone: phone });

/** The seller's own store: name, country and whether it is ID-verified (for the verify screen). */
export async function fetchMyStoreIdentity(storeId: string | null | undefined) {
  if (!storeId || !isLive) return null;
  const { data, error } = await db().from('stores').select('name, country, id_verified').eq('id', storeId).maybeSingle();
  if (error) throw error;
  return data ? { name: data.name as string, country: data.country as string, idVerified: !!data.id_verified } : null;
}

// ---------------------------------------------------------------------------
// USDT top-up to the platform address
// ---------------------------------------------------------------------------
export async function fetchUsdtDeposit(): Promise<{ address: string; min: number } | null> {
  if (!isLive) return { address: mock.usdtAddress, min: 10 };
  const { data } = await db().from('payment_methods').select('deposit_address, topup_min, is_active, topup_enabled').eq('key', 'usdt_trc20').maybeSingle();
  return data?.deposit_address && data.is_active && data.topup_enabled ? { address: data.deposit_address, min: Number(data.topup_min) } : null;
}
// ---------------------------------------------------------------------------
// CliQ top-up: JOD to the platform alias, then amount + transfer reference + screenshot.
// Stays pending until an admin confirms it. The alias is set from the admin panel.
// ---------------------------------------------------------------------------
export type CliqDeposit = { alias: string | null; min: number; jodPerUsd: number; note: string | null };
export async function fetchCliqDeposit(): Promise<CliqDeposit | null> {
  if (!isLive) return { alias: 'INZAL', min: 5, jodPerUsd: 0.709, note: null };
  const [m, fx] = await Promise.all([
    db().from('payment_methods').select('deposit_address, topup_min, is_active, topup_enabled, note_ar').eq('key', 'cliq').maybeSingle(),
    db().from('fx_rates').select('per_usd').eq('code', 'JOD').maybeSingle(),
  ]);
  const d = m.data;
  if (!d || !d.is_active || !d.topup_enabled || !fx.data) return null;
  return { alias: d.deposit_address ?? null, min: Number(d.topup_min), jodPerUsd: Number(fx.data.per_usd), note: d.note_ar ?? null };
}
/** wantUsd: what the customer asked to land in the wallet; the server credits exactly that when the dinars cover it. */
export async function requestCliqTopup(p: { jod: number; ref: string; proof: Picked; sender: string; key: string; wantUsd?: number | null }) {
  const proofPath = await uploadFile('evidence', 'cliq', p.proof);
  const { data, error } = await db().rpc('request_cliq_topup_v2', {
    p_jod_amount: p.jod, p_transfer_ref: p.ref, p_proof_path: proofPath, p_sender_name: p.sender || null, p_idempotency_key: p.key,
    p_want_usd: p.wantUsd ?? null,
  });
  if (error) throw error;
  return data as string;
}
export const adminSetCliqAlias = (alias: string) => rpc('admin_set_cliq_alias', { p_alias: alias });

/**
 * USDT top-up by reserved amount: the user says how much should reach the wallet, the server
 * reserves a unique amount to send (credit + fee + cents) for 60 minutes, and the transfer with
 * exactly that amount is credited automatically. No TXID to type.
 */
export type UsdtIntent = { reference: string; amount: number; address: string; expiresAt: string; credit: number };
const toIntent = (r: Record<string, any>): UsdtIntent => ({
  reference: r.reference, amount: Number(r.amount), address: r.address,
  expiresAt: r.expires_at, credit: Number(r.credit),
});
export async function createUsdtIntent(credit: number, key: string): Promise<UsdtIntent> {
  if (!isLive) return { reference: 'TP-DEMO', amount: credit + 1, address: mock.usdtAddress, expiresAt: new Date(Date.now() + 3600_000).toISOString(), credit };
  const { data, error } = await db().rpc('create_usdt_intent', { p_amount: credit, p_idempotency_key: key });
  if (error) throw error;
  return toIntent(data as Record<string, any>);
}
/** Where one of my top-ups stands (pending, confirmed, rejected…), by its reference. */
export type TopupState = { status: string; hasProof: boolean; reason: string | null };
export async function fetchTopupStatus(reference: string): Promise<TopupState | null> {
  if (!isLive) return { status: 'pending', hasProof: false, reason: null };
  const { data, error } = await db().from('topups').select('status, proof_path, reject_reason').eq('reference', reference).maybeSingle();
  if (error) throw error;
  return data ? { status: String(data.status), hasProof: !!data.proof_path, reason: (data.reject_reason ?? null) as string | null } : null;
}
/** USDT: drop a reserved amount before any receipt was sent, to start again with another one. */
export const cancelUsdtIntent = (reference: string) => rpc('cancel_usdt_intent', { p_reference: reference });
/** USDT: attach the screenshot of the transfer and send the request to the admin. */
export async function submitUsdtProof(reference: string, proof: Picked) {
  if (!isLive) return;
  const proofPath = await uploadFile('evidence', 'usdt', proof);
  await rpc('submit_usdt_proof', { p_reference: reference, p_proof_path: proofPath });
}

export async function fetchMyUsdtIntents(): Promise<UsdtIntent[]> {
  if (!isLive) return [];
  const { data, error } = await db().rpc('my_usdt_intents');
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map(toIntent);
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------
export async function fetchAdminQueues() {
  if (!isLive) return mock.adminQueues;
  const [t, w, d, l, rp, tk] = await Promise.all([
    db().from('topups').select('id, reference, amount, method, local_method, local_amount, transfer_ref, chain_tx_hash, sender_name, proof_path, auto_note, created_at, owner:profiles!topups_user_id_fkey(display_name)').eq('status', 'pending').or('expires_at.is.null,proof_path.not.is.null').order('created_at'),
    db().from('withdrawals').select('id, user_id, reference, amount, fee, method, provider, destination, holder_name, created_at, user:profiles(display_name)').eq('status', 'pending').order('created_at'),
    db().from('orders').select('id, number, dispute_reason, total, disputed_at, conversation_id').eq('status', 'disputed').order('disputed_at'),
    db().from('orders').select('id, number, total, listing_snapshot, created_at').gte('total', 1000).in('status', ['paid', 'accepted', 'delivered']).order('created_at', { ascending: false }),
    db().from('reports').select('id', { count: 'exact', head: true }).in('status', ['open', 'under_review']),
    // Only tickets waiting for a reply; answered ones are not work any more.
    db().from('support_tickets').select('id', { count: 'exact', head: true }).eq('status', 'open'),
  ]);
  return {
    topups: (t.data ?? []).map((x: Record<string, any>) => ({ id: x.id, userId: (x.user_id ?? null) as string | null,
      user: x.method === 'cliq' ? `${x.owner?.display_name ?? ''}${x.sender_name ? ` (المحوّل: ${x.sender_name})` : ''}` : x.method === 'usdt_trc20' ? x.owner?.display_name ?? 'USDT TRC20' : x.sender_name ?? '',
      method: x.method === 'usdt_trc20'
        ? x.proof_path
          ? `USDT TRC20 • حوّل ${Number(x.amount)} USDT`
          : `TXID ${x.chain_tx_hash ?? ''}${String(x.auto_note ?? '').startsWith('review:') ? ` • تنبيه: ${usdtReviewNote(x.auto_note)}` : ' • الفحص التلقائي يعمل'}`
        : x.method === 'cliq' ? `كليك • ${Number(x.local_amount ?? 0).toFixed(2)} دينار` : x.local_method ?? '',
      amount: Number(x.amount), ref: x.transfer_ref ?? x.reference, when: ago(x.created_at), proofPath: (x.proof_path ?? null) as string | null })),
    withdrawals: (w.data ?? []).map((x: Record<string, any>) => ({ id: x.id, userId: (x.user_id ?? null) as string | null, reference: String(x.reference ?? ''), destination: String(x.destination ?? ''), holder: (x.holder_name ?? null) as string | null, user: x.user?.display_name ?? '', amount: Number(x.amount), fee: Number(x.fee ?? 0), method: String(x.provider ?? x.method), address: x.holder_name ? `${x.destination} • باسم ${x.holder_name}` : String(x.destination), when: ago(x.created_at) })),
    disputes: (d.data ?? []).map((x: Record<string, any>) => ({ id: x.id, order: x.number, reason: x.dispute_reason ?? '', amount: Number(x.total), when: ago(x.disputed_at), conversationId: (x.conversation_id ?? null) as string | null })),
    largeOrders: (l.data ?? []).map((x: Record<string, any>) => ({ id: x.id, order: x.number, amount: Number(x.total), title: x.listing_snapshot?.title ?? '', when: ago(x.created_at) })),
    openReports: rp.count ?? 0,
    openTickets: tk.count ?? 0,
  };
}

export const decideWithdrawal = (id: string, paid: boolean, txRef?: string) =>
  rpc('admin_decide_withdrawal', { p_withdrawal_id: id, p_paid: paid, p_tx_ref: txRef ?? null, p_reason: paid ? null : 'رفض من الإدارة' });
export const resolveDispute = (id: string, refund: number, note: string) =>
  rpc('admin_resolve_dispute', { p_order_id: id, p_refund: refund, p_note: note });
export const reviewTopup = (id: string, approve: boolean) =>
  rpc('admin_review_topup', { p_topup_id: id, p_approve: approve, p_reason: approve ? null : 'لم يصل التحويل' });

// ---------------------------------------------------------------------------
// Stores
// ---------------------------------------------------------------------------
export type StoreBadge = 'featured' | 'recommended' | 'top_seller' | 'official';
export const storeBadgeNames: Record<StoreBadge, string> = {
  featured: 'متجر مميز', recommended: 'موصى به', top_seller: 'الأكثر مبيعاً', official: 'متجر رسمي',
};
export type StoreCard = { id: string; name: string; rating: number; reviews: string; deals: number; verified: boolean; image: Img; idVerified?: boolean; country?: string; lastActive?: string | null; badge?: StoreBadge | null };

export async function fetchTopStores(): Promise<StoreCard[]> {
  if (!isLive) return mock.featuredStores.map((s) => ({ ...s, deals: 1284, verified: true }));
  const { data, error } = await db().from('stores').select(`id, name, tier, rating_weighted, reviews_count, completed_deals, last_active_at, admin_badge, ${STORE_PIC}`)
    .eq('status', 'active').order('completed_deals', { ascending: false }).limit(8);
  if (error) throw error;
  return (data ?? []).map((s) => ({
    id: s.id, name: s.name, rating: Number(s.rating_weighted ?? 0), reviews: String(s.reviews_count ?? 0),
    deals: s.completed_deals ?? 0, verified: s.tier !== 'new', image: storeImage(s as never), lastActive: s.last_active_at ?? null,
    badge: (s.admin_badge ?? null) as StoreBadge | null,
  }));
}

export type StoreSort = 'all' | 'rated' | 'sales';

const demoStores: StoreCard[] = [
  { id: 'nakhba', name: 'متجر النخبة', rating: 4.9, reviews: '12.5K', deals: 1284, verified: true, image: require('../../assets/x/shop.png'), lastActive: new Date().toISOString() },
  { id: 'demo-falcon', name: 'متجر الصقر', rating: 4.7, reviews: '860', deals: 140, verified: true, image: require('../../assets/x/n_accounts.png'), lastActive: null },
  { id: 'demo-metro', name: 'مترو برو', rating: 4.5, reviews: '210', deals: 42, verified: true, image: require('../../assets/x/n_metro.png'), lastActive: null },
  { id: 'demo-uc', name: 'شدات السريع', rating: 4.0, reviews: '35', deals: 9, verified: false, image: require('../../assets/x/n_uc.png'), lastActive: null },
  { id: 'demo-new', name: 'متجر جديد', rating: 0, reviews: '0', deals: 0, verified: false, image: require('../../assets/x/shop.png'), lastActive: null },
];

/**
 * The stores directory: search by name, and three orders. «الأعلى تقييماً» only lists stores with
 * at least 3 reviews, so a single 5-star review can't top the list.
 */
export async function fetchStores(q: string, sort: StoreSort, offset = 0, limit = 20): Promise<StoreCard[]> {
  // Only letters, digits and spaces reach the filter, so typed % or , can't widen or break it.
  const term = q.replace(/[^\p{L}\p{N}\s]/gu, '').trim().slice(0, 40);
  if (!isLive) {
    if (offset > 0) return [];
    const rows = demoStores.filter((x) => (!term || x.name.includes(term)) && (sort !== 'rated' || x.deals >= 3));
    return [...rows].sort((a, b) => sort === 'rated' ? b.rating - a.rating : sort === 'sales' ? b.deals - a.deals : 0);
  }
  let query = db().from('stores').select(`id, name, tier, rating_weighted, reviews_count, completed_deals, id_verified, last_active_at, admin_badge, ${STORE_PIC}`)
    .eq('status', 'active');
  // Letters Arabic writes two ways (ا/أ/إ/آ، ة/ه، ى/ي) match either way: each becomes a one-letter wildcard.
  if (term) query = query.ilike('name', `%${term.replace(/[اأإآ]/g, '_').replace(/[ةه]/g, '_').replace(/[ىي]/g, '_')}%`);
  if (sort === 'rated') query = query.gte('reviews_count', 3).order('rating_weighted', { ascending: false, nullsFirst: false }).order('reviews_count', { ascending: false });
  else if (sort === 'sales') query = query.order('completed_deals', { ascending: false });
  else query = query.order('last_active_at', { ascending: false, nullsFirst: false });
  const { data, error } = await query.order('id').range(offset, offset + limit - 1);
  if (error) throw error;
  return (data ?? []).map((s) => ({
    id: s.id, name: s.name, rating: Number(s.rating_weighted ?? 0), reviews: String(s.reviews_count ?? 0), deals: s.completed_deals ?? 0,
    verified: s.tier !== 'new', image: storeImage(s as never), idVerified: !!s.id_verified, lastActive: s.last_active_at ?? null,
    badge: (s.admin_badge ?? null) as StoreBadge | null,
  }));
}

export type AdminReview = { id: string; rating: number; comment: string | null; tags: string[]; hidden: boolean; reason: string | null; when: string; store: string; storeId: string; buyer: string | null; order: string | null };
export async function adminListReviews(hidden: boolean, offset: number, limit: number): Promise<AdminReview[]> {
  const { data, error } = await db().rpc('admin_list_reviews', { p_hidden: hidden, p_limit: limit, p_offset: offset });
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((r) => ({
    id: r.id, rating: r.rating, comment: r.comment ?? null, tags: r.tags ?? [], hidden: !!r.hidden, reason: r.reason ?? null,
    when: ago(r.at), store: r.store, storeId: r.store_id, buyer: r.buyer ?? null, order: r.order ?? null,
  }));
}
export const adminSetReviewHidden = (id: string, hidden: boolean, reason: string | null) =>
  rpc('admin_set_review_hidden', { p_id: id, p_hidden: hidden, p_reason: reason });
export const adminSetStoreBadge = (store: string, badge: StoreBadge | null) => rpc('admin_set_store_badge', { p_store: store, p_badge: badge });
export const adminSetListingPick = (listing: string, pick: boolean) => rpc('admin_set_listing_pick', { p_listing: listing, p_pick: pick });
export async function adminFetchPicks(): Promise<ListingCardData[]> {
  const { data, error } = await db().from('listings').select(CARD_COLS).eq('admin_pick', true).neq('status', 'removed').limit(50);
  if (error) throw error;
  return (data ?? []).map((l) => toCard(l as Record<string, any>));
}

export type AdminUserExtra = {
  ledger: { kind: string; bucket: string; amount: number; at: string }[];
  topups: { ref: string; method: string; amount: number; local: number | null; status: string; reason: string | null; at: string }[];
  withdrawals: { ref: string; method: string | null; amount: number; fee: number; status: string; to: string; reason: string | null; at: string }[];
  payout: { method: string | null; to: string; since: string } | null;
  referral: { code: string | null; invitedBy: { id: string; name: string } | null; invited: number };
  tickets: { id: string; number: string; subject: string; status: string; at: string }[];
  reviewsWritten: number;
  store: null | {
    id: string; name: string; owner: boolean; badge: StoreBadge | null; bio: string | null; created: string; reviews: number;
    disputed: number; completed: number; listings: { active: number; paused: number; sold: number }; openOrders: number;
    team: { id: string; name: string; since: string }[];
  };
};
export async function adminUserExtra(userId: string): Promise<AdminUserExtra> {
  const { data, error } = await db().rpc('admin_user_extra', { p_user: userId });
  if (error) throw error;
  const d = data as Record<string, any>;
  const s = d.store as Record<string, any> | null;
  return {
    ledger: (d.ledger ?? []).map((x: Record<string, any>) => ({ ...x, amount: Number(x.amount) })),
    topups: (d.topups ?? []).map((x: Record<string, any>) => ({ ...x, amount: Number(x.amount), local: x.local == null ? null : Number(x.local) })),
    withdrawals: (d.withdrawals ?? []).map((x: Record<string, any>) => ({ ...x, amount: Number(x.amount), fee: Number(x.fee ?? 0) })),
    payout: d.payout ?? null,
    referral: { code: d.referral?.code ?? null, invitedBy: d.referral?.invited_by ?? null, invited: d.referral?.invited ?? 0 },
    tickets: d.tickets ?? [],
    reviewsWritten: d.reviews_written ?? 0,
    store: s ? {
      id: s.id, name: s.name, owner: !!s.owner, badge: s.badge ?? null, bio: s.bio ?? null, created: s.created, reviews: s.reviews ?? 0,
      disputed: s.disputed ?? 0, completed: s.completed ?? 0, listings: s.listings, openOrders: s.open_orders ?? 0, team: s.team ?? [],
    } : null,
  };
}
export const ledgerTitle = (kind: string) => ledgerTitles[kind] ?? kind;

export type StorePage = StoreCard & { status: string; bio: string | null; cover: string | null; ownerId: string };
export async function fetchStore(id: string): Promise<{ store: StorePage | null }> {
  if (!isLive) {
    const s = mock.featuredStores[0];
    return { store: { ...s, deals: 1284, verified: true, status: 'active', bio: 'حسابات ومترو وشدات، تسليم سريع وضمان.', cover: null, ownerId: 'demo' } };
  }
  const { data: s, error } = await db().from('stores')
    .select(`id, name, bio, cover_url, owner_id, status, tier, rating_weighted, reviews_count, completed_deals, id_verified, country, last_active_at, admin_badge, ${STORE_PIC}`)
    .eq('id', id).maybeSingle();
  if (error) throw error;
  if (!s) return { store: null };
  return {
    store: {
      id: s.id, name: s.name, rating: Number(s.rating_weighted ?? 0), reviews: String(s.reviews_count ?? 0), deals: s.completed_deals ?? 0,
      verified: s.tier !== 'new', image: storeImage(s as never), idVerified: !!s.id_verified, country: s.country ?? 'JO',
      lastActive: s.last_active_at ?? null, status: s.status as string, bio: (s.bio as string | null) || null,
      cover: (s.cover_url as string | null) || null, ownerId: s.owner_id as string, badge: (s.admin_badge ?? null) as StoreBadge | null,
    },
  };
}

export type Application = {
  id: string; name: string; slug: string; kinds: string[]; when: string;
  links: string[]; proofs: string[]; note: string | null; country: string;
  applicant: string; applicantEmail: string; applicantJoined: string; previousRejections: number;
};
/** Pending store applications with everything needed to decide (links, categories, note, country, applicant). */
export async function fetchApplications(): Promise<Application[]> {
  if (!isLive) return [{
    id: 'a1', name: 'متجر الصقر', slug: 'saqr', kinds: ['account', 'uc'], when: 'قبل ساعة', links: ['https://instagram.com/saqr'],
    proofs: [], note: 'أبيع الحسابات منذ 3 سنوات', country: 'JO', applicant: 'صقر', applicantEmail: 'saqr@example.com',
    applicantJoined: 'قبل شهر', previousRejections: 0,
  }];
  const { data, error } = await db().rpc('admin_pending_applications');
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((a) => ({
    id: a.id, name: a.store_name, slug: a.requested_slug, kinds: a.categories ?? [], when: ago(a.created_at),
    links: Array.isArray(a.contact_links) ? a.contact_links.map(String) : Object.values(a.contact_links ?? {}).map(String),
    proofs: a.sales_proof_paths ?? [], note: a.note, country: a.country ?? 'JO',
    applicant: a.applicant_name || '—', applicantEmail: a.applicant_email ?? '', applicantJoined: ago(a.applicant_joined),
    previousRejections: Number(a.previous_rejections ?? 0),
  }));
}
export const reviewApplication = (id: string, approve: boolean, note: string | null = null) =>
  rpc('admin_review_application', { p_application_id: id, p_approve: approve, p_note: note });

// ---------------------------------------------------------------------------
// Admin tools
// ---------------------------------------------------------------------------
export type Verification = {
  userId: string; name: string; storeName: string | null; legalName: string; docType: DocType; last4: string;
  docPath: string; videoPath: string; when: string; playerId: string | null; gameName: string | null;
};
export async function fetchVerifications(): Promise<Verification[]> {
  if (!isLive) return [];
  const { data, error } = await db().rpc('admin_user_verifications', { p_status: 'pending' });
  if (error) throw error;
  return (data ?? []).map((v: Record<string, any>) => ({
    userId: v.user_id, name: v.display_name ?? '', storeName: v.store_name ?? null, legalName: v.legal_name, docType: v.doc_type,
    last4: v.doc_last4, docPath: v.id_document_path, videoPath: v.video_path, when: ago(v.submitted_at),
    playerId: v.player_id ?? null, gameName: v.game_name ?? null,
  }));
}
export const reviewVerification = (userId: string, approve: boolean, reason?: string) =>
  rpc('admin_review_user_verification', { p_user: userId, p_approve: approve, p_reason: reason ?? null });
export async function revealNationalId(userId: string) {
  const { data, error } = await db().rpc('admin_reveal_user_doc', { p_user: userId, p_purpose: 'مراجعة طلب التوثيق' });
  if (error) throw error;
  return data as string;
}

export type AdminListing = { id: string; title: string; price: number; status: string; store: string; category: string; image: Img };
export async function adminSearchListings(q: string, offset = 0, limit = 30): Promise<AdminListing[]> {
  if (!isLive) return [];
  let query = db().from('listings').select('id, title, price_usdt, status, cover_path, category:categories(slug, name_ar), store:stores(name)')
    .neq('status', 'removed').order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  if (q.trim()) query = query.ilike('title', `%${q.trim().replace(/[%_]/g, '')}%`);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((l: Record<string, any>) => ({
    id: l.id, title: l.title, price: Number(l.price_usdt), status: l.status, store: l.store?.name ?? '',
    category: l.category?.name_ar ?? '', image: mediaUrl(l.cover_path, l.category?.slug),
  }));
}
export const adminUpdateListing = (id: string, p: { status?: 'active' | 'paused' | 'removed'; price?: number; reason?: string }) =>
  rpc('admin_update_listing', { p_listing_id: id, p_status: p.status ?? null, p_price: p.price ?? null, p_reason: p.reason ?? null });
export const adminSetPaymentMethod = (m: PaymentMethod) => rpc('admin_set_payment_method', {
  p_key: m.key, p_topup_fee_percent: m.topupFeePercent, p_topup_min: m.topupMin, p_withdraw_fee_percent: m.withdrawFeePercent,
  p_withdraw_fee_fixed: m.withdrawFeeFixed, p_withdraw_min: m.withdrawMin, p_topup_enabled: m.topup, p_withdraw_enabled: m.withdraw, p_is_active: m.active,
});

export type DisputeDetail = {
  id: string; number: string; title: string; total: number; status: OrderStatus; buyer: string; store: string;
  reason: string | null; sellerResponse: string | null; deliveryNote: string | null; proofPaths: string[]; evidencePaths: string[];
  conversationId: string | null; deliveredAt: string | null; disputedAt: string | null; resolutionNote: string | null; refunded: number;
  listingId: string | null; deliveryMethod: string; checklist: string[]; snapshotSpecs: Record<string, any> | null; snapshotDescription: string | null;
  fraudReported: boolean; buyerId: string | null;
};
export async function fetchDisputeDetail(number: string): Promise<DisputeDetail | null> {
  if (!isLive) return null;
  const { data, error } = await db().from('orders')
    .select('id, number, listing_id, delivery_method, inspection_checklist, listing_snapshot, total, status, dispute_reason, seller_response, delivery_note, delivery_proof_paths, dispute_evidence_paths, conversation_id, delivered_at, disputed_at, resolution_note, refunded_amount, fraud_reported_at, buyer_id, buyer:profiles!orders_buyer_id_fkey(display_name), store:stores(name)')
    .eq('number', number).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const o = data as Record<string, any>;
  return {
    id: o.id, number: o.number, title: o.listing_snapshot?.title ?? '', total: Number(o.total), status: o.status,
    buyer: o.buyer?.display_name ?? '', store: o.store?.name ?? '', reason: o.dispute_reason, sellerResponse: o.seller_response,
    deliveryNote: o.delivery_note, proofPaths: (o.delivery_proof_paths ?? []).filter((p: string) => p !== 'chat'),
    evidencePaths: o.dispute_evidence_paths ?? [], conversationId: o.conversation_id, deliveredAt: o.delivered_at,
    disputedAt: o.disputed_at, resolutionNote: o.resolution_note, refunded: Number(o.refunded_amount ?? 0),
    listingId: o.listing_id ?? null, deliveryMethod: o.delivery_method, checklist: o.inspection_checklist ?? [],
    snapshotSpecs: o.listing_snapshot?.specs ?? null, snapshotDescription: o.listing_snapshot?.description ?? null,
    fraudReported: !!o.fraud_reported_at, buyerId: o.buyer_id ?? null,
  };
}

// ---------------------------------------------------------------------------
// Rare items (names and pictures managed by admins)
// ---------------------------------------------------------------------------
export type RareItem = { key: string; name: string; image: string | null };
const demoRares: RareItem[] = [
  { key: 'mummy_yellow', name: 'المومياء الصفراء', image: null }, { key: 'mummy_white', name: 'المومياء البيضاء', image: null },
  { key: 'mummy_helmet', name: 'خوذة المومياء', image: null }, { key: 'bape', name: 'بدلة BAPE', image: null },
  { key: 'godzilla', name: 'بدلة غودزيلا', image: null }, { key: 'pharaoh', name: 'الفرعون', image: null },
  { key: 'season2_suit', name: 'بدلة سيزون 2', image: null }, { key: 'season3_suit', name: 'بدلة سيزون 3', image: null },
  { key: 'joker_backpack', name: 'حقيبة الجوكر', image: null },
];
let rareCache: RareItem[] | null = null;
export type AdminStore = { id: string; name: string; slug: string; country: string; idVerified: boolean; status: string; tier: string; ownerId?: string };
/** Stores by name or link, for the admin «المتاجر» tab. */
export async function adminSearchStores(q: string): Promise<AdminStore[]> {
  if (!isLive) return [{ id: 'demo', name: 'متجر النخبة', slug: 'nakhba', country: 'SA', idVerified: false, status: 'active', tier: 'verified' }];
  let query = db().from('stores').select('id, name, slug, country, id_verified, status, tier, owner_id').order('created_at', { ascending: false }).limit(30);
  const term = q.trim().replace(/[%,()]/g, '');
  if (term) query = query.or(`name.ilike.%${term}%,slug.ilike.%${term}%`);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((r: Record<string, any>) => ({
    id: r.id, name: r.name, slug: r.slug, country: r.country ?? 'JO', idVerified: !!r.id_verified, status: r.status, tier: r.tier, ownerId: r.owner_id,
  }));
}
export const setStoreCountry = (storeId: string, country: string) =>
  rpc('admin_set_store_country', { p_store_id: storeId, p_country: country });

export async function fetchRareItems(): Promise<RareItem[]> {
  if (!isLive) return demoRares;
  if (rareCache) return rareCache;
  const { data, error } = await db().from('rare_items').select('key, name_ar, image_url').eq('is_active', true).order('sort');
  if (error) throw error;
  rareCache = (data ?? []).map((r) => ({ key: r.key, name: r.name_ar, image: r.image_url }));
  return rareCache;
}
export const saveRareItem = (r: { key: string; name: string; image: string | null; sort: number; active: boolean }) =>
  rpc('admin_save_rare_item', { p_key: r.key, p_name: r.name, p_image_url: r.image, p_sort: r.sort, p_active: r.active });

// ---------------------------------------------------------------------------
// Metro Royale catalog (weapons, armour and seasonal rare items, managed by admins)
// ---------------------------------------------------------------------------
export type MetroKind = 'weapon' | 'armor' | 'helmet' | 'backpack' | 'melee' | 'other';
export type MetroItem = {
  key: string; name: string; kind: MetroKind; rare: boolean; image: string | null; active: boolean; sort: number;
  weaponClass: WeaponClass | null;
};
const demoClasses: [string, string, WeaponClass][] = [
  ['ace32', 'ACE32', 'ar'], ['asm_abakan', 'ASM Abakan', 'ar'], ['m416', 'M416', 'ar'], ['akm', 'AKM', 'ar'], ['m762', 'M762', 'ar'],
  ['groza', 'Groza', 'ar'], ['aug', 'AUG', 'ar'], ['scar_l', 'SCAR-L', 'ar'], ['famas', 'FAMAS', 'ar'], ['qbz', 'QBZ', 'ar'],
  ['g36c', 'G36C', 'ar'], ['honey_badger', 'Honey Badger', 'ar'],
  ['p90', 'P90', 'smg'], ['vector', 'Vector', 'smg'], ['uzi', 'UZI', 'smg'], ['mp5k', 'MP5K', 'smg'], ['js9', 'JS9', 'smg'],
  ['awm', 'AWM', 'sniper'], ['amr', 'AMR', 'sniper'], ['m24', 'M24', 'sniper'], ['air_rifle', 'بندقية هوائية', 'sniper'],
  ['mk14', 'Mk14', 'dmr'], ['mk12', 'Mk12', 'dmr'], ['slr', 'SLR', 'dmr'], ['sks', 'SKS', 'dmr'],
  ['m249', 'M249', 'lmg'], ['mg3', 'MG3', 'lmg'], ['s12k', 'S12K', 'shotgun'], ['dbs', 'DBS', 'shotgun'],
];
const demoMetro: MetroItem[] = [
  ...demoClasses.map(([key, name, weaponClass], i) => ({ key, name, kind: 'weapon' as const, rare: false, image: null, active: true, sort: 10 + i, weaponClass })),
  { key: 'armor', name: 'درع', kind: 'armor', rare: false, image: null, active: true, sort: 80, weaponClass: null },
  { key: 'helmet', name: 'خوذة', kind: 'helmet', rare: false, image: null, active: true, sort: 81, weaponClass: null },
  { key: 'backpack', name: 'حقيبة', kind: 'backpack', rare: false, image: null, active: true, sort: 82, weaponClass: null },
];
/** Active listing count and lowest price per Metro item, for the item grid. */
export async function fetchMetroCounts(): Promise<Record<string, { n: number; min: number }>> {
  if (!isLive) return { mk14: { n: 7, min: 18 }, m416: { n: 12, min: 9 }, awm: { n: 3, min: 40 }, armor: { n: 5, min: 12 } };
  const { data, error } = await db().rpc('metro_item_counts');
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as Record<string, any>[]).map((r) => [r.metro_item_key, { n: Number(r.listings), min: Number(r.min_price) }]));
}
export const metroKindNames: Record<MetroKind, string> = {
  melee: 'نوادر وسلاح أبيض', weapon: 'أسلحة', armor: 'دروع', helmet: 'خوذ', backpack: 'حقائب', other: 'غير ذلك',
};
/** Active items for sellers; with all = true (admin) the hidden ones too. */
export async function fetchMetroItems(all = false): Promise<MetroItem[]> {
  if (!isLive) return demoMetro;
  let q = db().from('metro_items').select('key, name_ar, kind, is_rare, image_url, is_active, sort, weapon_class').order('sort');
  if (!all) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((r: Record<string, any>) => ({
    key: r.key, name: r.name_ar, kind: r.kind, rare: !!r.is_rare, image: r.image_url, active: !!r.is_active, sort: r.sort,
    weaponClass: r.weapon_class ?? null,
  }));
}
export const saveMetroItem = (m: Omit<MetroItem, 'kind' | 'weaponClass'> & { kind: MetroKind }) =>
  rpc('admin_save_metro_item', {
    p_key: m.key, p_name: m.name, p_kind: m.kind, p_rare: m.rare, p_image_url: m.image, p_sort: m.sort, p_active: m.active,
  });

// ---------------------------------------------------------------------------
// Admin panel: numbers, users, support tickets, reports and appeals, tiers, promotions
// ---------------------------------------------------------------------------
export type AdminPeriod = { orders: number; completed: number; gmv: number; commission: number; disputes: number; signups: number; topups: number };
export type AdminStats = {
  periods: Record<'day' | 'week' | 'month', AdminPeriod>;
  now: { users: number; stores: number; listings: number; open_orders: number; open_disputes: number; pending_topups: number;
    pending_withdrawals: number; open_tickets: number; open_reports: number; escrow_held: number; user_balances: number };
  top: { name: string; orders: number; gmv: number }[];
};
export async function fetchAdminStats(): Promise<AdminStats | null> {
  if (!isLive) return null;
  const { data, error } = await db().rpc('admin_stats');
  if (error) throw error;
  const d = data as Record<string, any>;
  const num = (o: Record<string, any>) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, Number(v)]));
  return {
    periods: { day: num(d.periods?.day) as AdminPeriod, week: num(d.periods?.week) as AdminPeriod, month: num(d.periods?.month) as AdminPeriod },
    now: num(d.now) as AdminStats['now'],
    top: (d.top_categories ?? []).map((x: Record<string, any>) => ({ name: x.name, orders: Number(x.orders), gmv: Number(x.gmv) })),
  };
}

export type AdminUser = {
  id: string; email: string; name: string; role: string; banned: boolean; joined: string; lastSeen: string | null;
  available: number; escrow: number; storeName: string | null; storeId: string | null;
};
export async function adminSearchUsers(q: string): Promise<AdminUser[]> {
  if (!isLive) return [{ id: 'u1', email: 'abukhaled@example.com', name: 'أبو خالد', role: 'user', banned: false, joined: 'من شهر', lastSeen: 'اليوم', available: 42.5, escrow: 15, storeName: null, storeId: null }];
  const { data, error } = await db().rpc('admin_search_users', { p_query: q.trim() });
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((u) => ({
    id: u.id, email: u.email ?? '', name: u.display_name ?? '', role: u.role, banned: !!u.is_banned, joined: ago(u.created_at),
    lastSeen: u.last_sign_in_at ? ago(u.last_sign_in_at) : null, available: Number(u.available), escrow: Number(u.escrow),
    storeName: u.store_name ?? null, storeId: u.store_id ?? null,
  }));
}
export const adminSetUserBanned = (userId: string, banned: boolean) => rpc('admin_set_user_banned', { p_user: userId, p_banned: banned });

export type AdminTicket = { id: string; number: string; subject: string; status: string; user: string; when: string };
export async function fetchAdminTickets(): Promise<AdminTicket[]> {
  if (!isLive) return [];
  const { data, error } = await db().from('support_tickets')
    .select('id, number, subject, status, updated_at, owner:profiles!support_tickets_user_id_fkey(display_name)')
    .neq('status', 'closed').order('updated_at', { ascending: false }).limit(50);
  if (error) throw error;
  return (data ?? []).map((t: Record<string, any>) => ({
    id: t.id, number: t.number, subject: t.subject ?? '', status: t.status, user: t.owner?.display_name ?? '', when: ago(t.updated_at),
  }));
}

export type AdminReport = {
  id: string; code: string; store: string; storeId: string; storeOwnerId: string | null; storeStatus: string; reason: string; details: string; status: string; when: string;
  reporter: string; reporterId: string; listingId: string | null; listingTitle: string | null; evidence: string[];
  decisionNote: string | null; decidedWhen: string | null;
  /** History that helps judge the report: earlier reports on this store and by this reporter. */
  storeReports: number; storeFalse: number; storeBans: number; reporterReports: number; reporterFalse: number;
};
export type AdminAppeal = { storeId: string; store: string; reason: string; note: string; when: string };
/** Reports waiting for a decision ('open') or the last decided ones ('done'), plus ban appeals. */
export async function fetchAdminReports(view: 'open' | 'done' = 'open'): Promise<{ reports: AdminReport[]; appeals: AdminAppeal[] }> {
  if (!isLive) {
    const demo: AdminReport = {
      id: 'r1', code: 'RPT-48213', store: 'متجر الصقر', storeId: 'saqr', storeStatus: 'active', reason: 'account_reclaimed',
      details: 'اشتريت الحساب، وبعد يومين استرجعه البائع عن طريق البريد الأساسي.', status: view === 'open' ? 'open' : 'resolved_no_action', when: 'قبل ساعتين',
      reporter: 'أحمد', reporterId: 'u1', storeOwnerId: null, listingId: 'acc-7743', listingTitle: 'حساب أسلحة مطورة', evidence: [],
      decisionNote: view === 'open' ? null : 'لا يوجد دليل كافٍ', decidedWhen: view === 'open' ? null : 'قبل ساعة',
      storeReports: 3, storeFalse: 1, storeBans: 0, reporterReports: 2, reporterFalse: 0,
    };
    return { reports: [demo], appeals: [] };
  }
  const cols = 'id, reference_code, reason, details, status, created_at, decided_at, decision_note, evidence_paths, listing_id, store_id, reporter_id, store:stores(name, status, owner_id), reporter:profiles!reports_reporter_id_fkey(display_name), listing:listings(title)';
  const base = db().from('reports').select(cols);
  const [r, a] = await Promise.all([
    view === 'open'
      ? base.in('status', ['open', 'under_review']).order('created_at').limit(50)
      : base.in('status', ['resolved_banned', 'resolved_no_action', 'rejected_false']).order('decided_at', { ascending: false }).limit(50),
    // The appeal text is private, so staff read pending appeals through a gated function.
    db().rpc('admin_ban_appeals'),
  ]);
  if (r.error) throw r.error;
  if (a.error) throw a.error;
  const rows = (r.data ?? []) as Record<string, any>[];
  const storeIds = [...new Set(rows.map((x) => x.store_id))];
  const reporterIds = [...new Set(rows.map((x) => x.reporter_id))];
  const [byStore, byReporter] = await Promise.all([
    storeIds.length ? db().from('reports').select('store_id, status').in('store_id', storeIds).limit(1000) : Promise.resolve({ data: [] as Record<string, any>[] }),
    reporterIds.length ? db().from('reports').select('reporter_id, status').in('reporter_id', reporterIds).limit(1000) : Promise.resolve({ data: [] as Record<string, any>[] }),
  ]);
  const count = (list: Record<string, any>[] | null, key: string, id: string, status?: string) =>
    (list ?? []).filter((x) => x[key] === id && (!status || x.status === status)).length;
  return {
    reports: rows.map((x) => ({
      id: x.id, code: x.reference_code, store: x.store?.name ?? '', storeId: x.store_id, storeOwnerId: (x.store?.owner_id ?? null) as string | null, storeStatus: x.store?.status ?? '', reason: x.reason,
      details: x.details ?? '', status: x.status, when: ago(x.created_at),
      reporter: x.reporter?.display_name ?? '', reporterId: x.reporter_id, listingId: x.listing_id ?? null, listingTitle: x.listing?.title ?? null,
      evidence: x.evidence_paths ?? [], decisionNote: x.decision_note ?? null, decidedWhen: x.decided_at ? ago(x.decided_at) : null,
      storeReports: count(byStore.data, 'store_id', x.store_id), storeFalse: count(byStore.data, 'store_id', x.store_id, 'rejected_false'),
      storeBans: count(byStore.data, 'store_id', x.store_id, 'resolved_banned'),
      reporterReports: count(byReporter.data, 'reporter_id', x.reporter_id), reporterFalse: count(byReporter.data, 'reporter_id', x.reporter_id, 'rejected_false'),
    })),
    appeals: (a.data ?? []).map((x: Record<string, any>) => ({
      storeId: x.store_id, store: x.store?.name ?? '', reason: x.public_reason ?? '', note: x.appeal_note ?? '', when: ago(x.appealed_at),
    })),
  };
}
export const decideReport = (id: string, decision: 'under_review' | 'resolved_banned' | 'resolved_no_action' | 'rejected_false', note: string, publicReason?: string) =>
  rpc('admin_decide_report', { p_report_id: id, p_decision: decision, p_note: note, p_public_reason: publicReason ?? null });
export const resolveAppeal = (storeId: string, lift: boolean) => rpc('admin_resolve_appeal', { p_store_id: storeId, p_lift: lift });
export const setStoreTier = (storeId: string, tier: 'new' | 'verified' | 'elite') =>
  rpc('admin_set_store_tier', { p_store_id: storeId, p_tier: tier, p_is_founder: null });
export const promoteListing = (listingId: string, placement: 'list_top' | 'home_featured', days: number) =>
  rpc('admin_activate_promotion', { p_listing_id: listingId, p_placement: placement, p_days: days, p_payment_reference: 'ADMIN' });

// ---------------------------------------------------------------------------
// Listing cards from plain listing rows (search, favorites, store page)
// ---------------------------------------------------------------------------
const CARD_COLS = 'id, title, price_usdt, cover_path, status, ownership_verified, admin_pick, listing_type, stock, delivery_method, delivery_eta_minutes, category:categories(slug), store:stores!inner(name, tier, status, rating_weighted, reviews_count, id_verified), specs:account_specs(account_level, collection_level, highest_rank, x_suits, mythic_items, upgradable_guns, maxed_guns, upgraded_vehicles, upgraded_gun_list, rare_items)';
function toCard(l: Record<string, any>): ListingCardData {
  return {
    id: l.id, title: l.title, price: Number(l.price_usdt), image: mediaUrl(l.cover_path, l.category?.slug),
    href: `/listing/${l.id}`, storeName: l.store?.name ?? '', storeVerified: l.store?.tier !== 'new',
    rating: Number(l.store?.rating_weighted ?? 0), reviews: l.store?.reviews_count ?? 0,
    instant: isInstantDelivery(l.delivery_method, l.delivery_eta_minutes), endsAt: null, section: l.category?.slug ?? null,
    storeIdVerified: !!l.store?.id_verified, ownershipVerified: !!l.ownership_verified, pick: !!l.admin_pick,
    account: accountSummary(Array.isArray(l.specs) ? l.specs[0] : l.specs),
  };
}

export type Suggestion = { kind: 'listing' | 'metro' | 'store'; label: string; ref: string };

const demoSuggestions: Suggestion[] = [
  ...mock.accountListings.map((a) => ({ kind: 'listing' as const, label: a.title, ref: 'accounts' })),
  ...mock.featuredStores.map((s) => ({ kind: 'store' as const, label: s.name, ref: s.id })),
  { kind: 'metro', label: 'سيف حاكم الرعد', ref: 'metro' }, { kind: 'metro', label: 'المخلب', ref: 'metro' },
  { kind: 'listing', label: 'سيارة ماكلارين', ref: 'cars' }, { kind: 'listing', label: 'شدات 660', ref: 'uc' },
  { kind: 'listing', label: 'شعبية 100 ألف', ref: 'popularity' }, { kind: 'listing', label: 'سكن M416 الثلجي', ref: 'accounts' },
];

/** Up to ten suggestions while typing: titles and Metro items whose words start with the text, and stores (global only). */
export async function fetchSuggestions(q: string, category?: string | null): Promise<Suggestion[]> {
  const term = q.trim();
  if (!term) return [];
  if (!isLive) {
    const starts = (t: string) => t.startsWith(term) || t.includes(` ${term}`);
    return demoSuggestions.filter((x) => starts(x.label) && (!category || (x.kind !== 'store' && x.ref === category))).slice(0, 8);
  }
  const { data, error } = await db().rpc('search_suggest', { p_q: term, p_category: category ?? null });
  if (error) return [];
  return ((data ?? []) as Suggestion[]).filter((x) => x.kind === 'store' || sectionOnIos(x.ref));
}

/** Search across every section (Arabic-aware: أ/ا، ة/ه، «ال»). Closed sections never show. */
export async function searchAll(q: string, offset = 0, limit = 20): Promise<ListingCardData[]> {
  const term = q.trim();
  if (!term || !isLive) return [];
  // The database does the Arabic matching (أ/ا، ة/ه، «ال»), then the cards are read in that order.
  const { data: ids, error: e1 } = await db().rpc('search_listing_ids', { p_q: term, p_limit: limit, p_offset: offset });
  if (e1) throw e1;
  const order = ((ids ?? []) as string[]);
  if (order.length === 0) return [];
  const { data, error } = await db().from('listings').select(CARD_COLS).in('id', order);
  if (error) throw error;
  const byId = new Map((data ?? []).map((l) => [l.id as string, l]));
  return order.map((id) => byId.get(id)).filter(Boolean).map((l) => toCard(l as Record<string, any>)).filter((c) => sectionOnIos(c.section));
}

export async function fetchStoreListings(storeId: string, offset = 0, limit = 20): Promise<ListingCardData[]> {
  if (!isLive) return [];
  const { data, error } = await db().from('listings').select(CARD_COLS)
    .eq('store_id', storeId).eq('status', 'active').order('published_at', { ascending: false }).range(offset, offset + limit - 1);
  if (error) throw error;
  return (data ?? []).map(toCard).filter((c) => sectionOnIos(c.section));
}

export async function fetchFavorites(userId: string | undefined, offset = 0, limit = 20): Promise<ListingCardData[]> {
  if (!userId || !isLive) return [];
  const { data, error } = await db().from('favorites').select(`created_at, listing:listings!inner(${CARD_COLS})`)
    .eq('user_id', userId).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  if (error) throw error;
  return (data ?? []).map((f: Record<string, any>) => toCard(f.listing)).filter((c) => sectionOnIos(c.section));
}
export async function isFavorite(userId: string | undefined, listingId: string): Promise<boolean> {
  if (!userId || !isLive) return false;
  const { count } = await db().from('favorites').select('listing_id', { count: 'exact', head: true }).eq('user_id', userId).eq('listing_id', listingId);
  return (count ?? 0) > 0;
}
export async function toggleFavorite(listingId: string): Promise<boolean> {
  const { data, error } = await db().rpc('toggle_favorite', { p_listing_id: listingId });
  if (error) throw error;
  return !!data;
}

/** Marks the signed-in seller's store as active (the server keeps at most one write per 5 minutes). */
export const touchActivity = () => (isLive ? db().rpc('touch_activity').then(() => undefined, () => undefined) : Promise.resolve());

/** «نشط الآن» within 10 minutes, otherwise «آخر ظهور قبل …»; null when never seen. */
export function lastSeenText(at: string | null | undefined): string | null {
  if (!at) return null;
  return Date.now() - new Date(at).getTime() < 10 * 60_000 ? 'نشط الآن' : `آخر ظهور ${ago(at)}`;
}

export type MyApplication = { status: string; reason: string | null; when: string } | null;
export async function fetchMyApplication(userId: string | undefined): Promise<MyApplication> {
  if (!userId || !isLive) return null;
  const { data } = await db().from('store_applications').select('status, review_note, created_at')
    .eq('applicant_id', userId).order('created_at', { ascending: false }).limit(1).maybeSingle();
  return data ? { status: data.status, reason: data.review_note ?? null, when: ago(data.created_at) } : null;
}
export async function fetchMyVerificationStatus(): Promise<string | null> {
  if (!isLive) return null;
  const { data } = await db().rpc('my_verification_status');
  return (data as string | null) ?? null;
}

// ---------------------------------------------------------------------------
// Admin: category settings and the audit log

export type AdminCategory = {
  slug: string; name: string; commission: number; acceptMinutes: number; deliverMinutes: number;
  autoConfirmMinutes: number; warrantyDays: number;
  /** A switched-off category cannot be published into or bought from. */
  active: boolean;
  /** Days the seller's earnings wait before they can be withdrawn. */
  holdDays: number;
};
export async function fetchAdminCategories(): Promise<AdminCategory[]> {
  if (!isLive) return [
    { slug: 'accounts', name: 'حسابات', commission: 0.1, acceptMinutes: 60, deliverMinutes: 1440, autoConfirmMinutes: 4320, warrantyDays: 30, active: true, holdDays: 14 },
    { slug: 'uc', name: 'شدات', commission: 0.1, acceptMinutes: 10, deliverMinutes: 60, autoConfirmMinutes: 60, warrantyDays: 0, active: true, holdDays: 3 },
    { slug: 'clans', name: 'كلانات', commission: 0.1, acceptMinutes: 60, deliverMinutes: 1440, autoConfirmMinutes: 1440, warrantyDays: 0, active: false, holdDays: 3 },
  ];
  const { data, error } = await db().rpc('admin_categories');
  if (error) throw error;
  return (data ?? []).map((r: Record<string, any>) => ({
    slug: r.slug, name: r.name_ar, commission: Number(r.commission_rate), acceptMinutes: r.accept_minutes,
    deliverMinutes: r.deliver_minutes, autoConfirmMinutes: r.auto_confirm_minutes, warrantyDays: r.default_warranty_days,
    active: !!r.is_active, holdDays: Number(r.protection_days ?? 0),
  }));
}
export const adminSetCategoryActive = (slug: string, active: boolean) => rpc('admin_set_category_active', { p_slug: slug, p_active: active });

/** Sections with every sub-section, hidden ones included, for the admin's editor. */
export type AdminSub = { key: string; label: string; icon: string | null; imagePath: string | null; hint: string | null; active: boolean };
export type AdminSection = { slug: string; name: string; iconPath: string | null; hint: string | null; active: boolean; onHome: boolean; delivery: string; subs: AdminSub[] };
export async function adminFetchSections(): Promise<AdminSection[]> {
  const [{ data: cats, error }, { data: subs, error: e2 }] = await Promise.all([
    db().from('categories').select('id, slug, name_ar, icon_path, hint, is_active, show_on_home, default_delivery, sort_order').order('sort_order'),
    db().from('subcategories').select('category_id, key, label, icon, image_path, hint, is_active, sort_order').order('sort_order'),
  ]);
  if (error) throw error;
  if (e2) throw e2;
  return (cats ?? []).map((c: Record<string, any>) => ({
    slug: c.slug, name: c.name_ar, iconPath: c.icon_path ?? null, hint: c.hint ?? null, active: !!c.is_active,
    onHome: c.show_on_home !== false, delivery: c.default_delivery,
    subs: (subs ?? []).filter((s: Record<string, any>) => s.category_id === c.id).map((s: Record<string, any>) => ({
      key: s.key, label: s.label, icon: s.icon ?? null, imagePath: s.image_path ?? null, hint: s.hint ?? null, active: !!s.is_active,
    })),
  }));
}
export const adminSaveSection = (s: { slug: string; name: string; iconPath: string | null; hint: string | null; onHome: boolean }) =>
  rpc('admin_save_section', { p_slug: s.slug, p_name: s.name, p_icon_path: s.iconPath, p_hint: s.hint, p_show_on_home: s.onHome });
export const adminCreateSection = (name: string, slug: string, delivery: string) =>
  rpc('admin_create_section', { p_name: name, p_slug: slug, p_delivery: delivery });
export const adminReorderSections = (slugs: string[]) => rpc('admin_reorder_sections', { p_slugs: slugs });
export const adminSaveSubsection = (slug: string, t: AdminSub) => rpc('admin_save_subsection', {
  p_slug: slug, p_key: t.key, p_label: t.label, p_icon: t.icon, p_image_path: t.imagePath, p_hint: t.hint, p_active: t.active,
});
export const adminReorderSubsections = (slug: string, keys: string[]) => rpc('admin_reorder_subsections', { p_slug: slug, p_keys: keys });
/** A fraud report only flags the order. Freezing the reported account is the admin's decision. */
export const adminSetFraudFreeze = (orderId: string, frozen: boolean) => rpc('admin_set_fraud_freeze', { p_order: orderId, p_frozen: frozen });
export async function fetchFraudFreezeState(orderId: string): Promise<boolean> {
  if (!isLive) return false;
  const { data, error } = await db().rpc('admin_fraud_freeze_state', { p_order: orderId });
  if (error) throw error;
  return !!data;
}
/** What a seller still owes after a refund they could not cover. */
export async function fetchMyDebt(): Promise<number> {
  if (!isLive) return 0;
  const { data, error } = await db().rpc('my_debt');
  if (error) return 0;
  return Number(data ?? 0);
}
export const adminSetCategory = (c: AdminCategory) => rpc('admin_set_category', {
  p_slug: c.slug, p_commission: c.commission, p_accept_minutes: c.acceptMinutes, p_deliver_minutes: c.deliverMinutes,
  p_auto_confirm_minutes: c.autoConfirmMinutes, p_warranty_days: c.warrantyDays,
});

export type AuditEntry = { id: string; actor: string; action: string; entity: string; entityId: string; details: Record<string, unknown> | null; when: string };
export async function fetchAuditLog(offset = 0, limit = 30): Promise<AuditEntry[]> {
  if (!isLive) return [];
  const { data, error } = await db().rpc('admin_audit_log', { p_limit: limit, p_offset: offset });
  if (error) throw error;
  return (data ?? []).map((r: Record<string, any>) => ({
    id: String(r.id), actor: r.actor, action: r.action, entity: r.entity, entityId: r.entity_id ?? '', details: r.details ?? null, when: ago(r.created_at),
  }));
}

// ---------------------------------------------------------------------------
// Admin: seasons, top-up agents, suspicious orders (round E2)
// ---------------------------------------------------------------------------
export type SeasonKind = 'popularity_battle' | 'new_season' | 'metro_chapter' | 'ramadan' | 'custom';
export const seasonKindNames: Record<SeasonKind, string> = {
  popularity_battle: 'حرب الشعبية', new_season: 'سيزون جديد', metro_chapter: 'فصل مترو', ramadan: 'رمضان', custom: 'مخصّص',
};
export type AdminSeason = { id: string; kind: SeasonKind; title: string; startsAt: string; endsAt: string; banner: string | null };

/** All seasons, newest first. Admins can read past ones too (RLS). */
export async function fetchAdminSeasons(): Promise<AdminSeason[]> {
  if (!isLive) return [
    { id: 's1', kind: 'popularity_battle', title: 'حرب الشعبية - السيزون 18', startsAt: '2026-12-01T00:00:00+03:00', endsAt: '2026-12-31T23:59:59+03:00', banner: null },
    { id: 's2', kind: 'ramadan', title: 'عروض رمضان', startsAt: '2026-02-18T00:00:00+03:00', endsAt: '2026-03-19T23:59:59+03:00', banner: null },
  ];
  const { data, error } = await db().from('seasons').select('id, kind, title_ar, starts_at, ends_at, banner_path')
    .order('starts_at', { ascending: false }).limit(50);
  if (error) throw error;
  return (data ?? []).map((s) => ({ id: s.id, kind: s.kind, title: s.title_ar, startsAt: s.starts_at, endsAt: s.ends_at, banner: s.banner_path }));
}
export const adminSaveSeason = (s: { id?: string | null; kind: SeasonKind; title: string; startsAt: string; endsAt: string; banner?: string | null }) =>
  rpc('admin_save_season', { p_id: s.id ?? null, p_kind: s.kind, p_title: s.title, p_starts: s.startsAt, p_ends: s.endsAt, p_banner: s.banner ?? null, p_category: null });

export type AdminAgent = {
  id: string; userId: string; email: string; name: string; country: string; methods: string[];
  fee: number; instructions: string; active: boolean;
};
export async function fetchAdminAgents(): Promise<AdminAgent[]> {
  if (!isLive) return [{ id: 'g1', userId: 'u1', email: 'agent@example.com', name: 'أبو أحمد للشحن', country: 'JO', methods: ['cliq'], fee: 2, instructions: 'حوّل عبر CliQ إلى ABUAHMAD', active: true }];
  const { data, error } = await db().rpc('admin_list_agents');
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((a) => ({
    id: a.id, userId: a.user_id, email: a.email ?? '', name: a.display_name, country: a.country, methods: a.methods ?? [],
    fee: Number(a.fee_percent ?? 0), instructions: a.payment_instructions ?? '', active: !!a.is_active,
  }));
}
export const adminRegisterAgent = (a: { userId: string; name: string; country: string; methods: string[]; fee: number; instructions: string }) =>
  rpc('admin_register_agent', { p_user: a.userId, p_name: a.name, p_country: a.country, p_methods: a.methods, p_fee: a.fee, p_instructions: a.instructions });
export const adminSetAgentActive = (id: string, active: boolean) => rpc('admin_set_agent_active', { p_agent_id: id, p_active: active });

export type SuspiciousReason = 'high_value' | 'new_buyer' | 'new_store' | 'repeat_pair' | 'same_device';
export const suspiciousReasonNames: Record<SuspiciousReason, string> = {
  high_value: 'مبلغ مرتفع', new_buyer: 'مشترٍ جديد', new_store: 'متجر جديد', repeat_pair: 'طلبات متكررة بين الطرفين نفسيهما', same_device: 'الجهاز نفسه أو الشبكة نفسها',
};
export type SuspiciousOrder = {
  id: string; number: string; total: number; status: string; when: string;
  buyer: string; storeId: string; store: string; reasons: SuspiciousReason[];
};
export async function fetchSuspiciousOrders(days = 30): Promise<SuspiciousOrder[]> {
  if (!isLive) return [
    { id: 'o1', number: 'INZ-726469', total: 420, status: 'delivered', when: 'قبل ساعتين', buyer: 'Mohammad', storeId: 'st1', store: 'متجر الصقر', reasons: ['high_value', 'new_buyer'] },
    { id: 'o2', number: 'INZ-726470', total: 60, status: 'completed', when: 'أمس', buyer: 'Ali', storeId: 'st2', store: 'متجر النخبة', reasons: ['repeat_pair', 'same_device'] },
  ];
  const { data, error } = await db().rpc('admin_suspicious_orders', { p_days: days });
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((o) => ({
    id: o.id, number: o.number, total: Number(o.total), status: o.status, when: ago(o.created_at),
    buyer: o.buyer_name || o.buyer_email || '—', storeId: o.store_id, store: o.store_name, reasons: o.reasons ?? [],
  }));
}

// ---------------------------------------------------------------------------
// Seller: own numbers and tier limits for the dashboard card (round E2)
// ---------------------------------------------------------------------------
export type MySellerStats = {
  sales30d: number; revenue30d: number; salesTotal: number; completionRate: number | null; disputeRate: number | null;
  acceptMinutes: number | null; chatMinutes: number | null; tier: 'new' | 'verified' | 'elite';
  activeListings: number; maxActiveListings: number; maxListingPrice: number;
};
export async function fetchMySellerStats(): Promise<MySellerStats | null> {
  if (!isLive) return {
    sales30d: 23, revenue30d: 1840, salesTotal: 61, completionRate: 0.95, disputeRate: 0.03, acceptMinutes: 12, chatMinutes: 5,
    tier: 'verified', activeListings: 42, maxActiveListings: 50, maxListingPrice: 2000,
  };
  const { data, error } = await db().rpc('my_seller_stats');
  if (error) throw error;
  if (!data) return null;
  const d = data as Record<string, any>;
  const finished = Number(d.finished_total ?? 0);
  const sales = Number(d.sales_total ?? 0);
  return {
    sales30d: Number(d.sales_30d ?? 0), revenue30d: Number(d.revenue_30d ?? 0), salesTotal: sales,
    completionRate: finished > 0 ? Number(d.completed_total ?? 0) / finished : null,
    disputeRate: sales > 0 ? Number(d.disputed_total ?? 0) / sales : null,
    acceptMinutes: d.accept_minutes == null ? null : Number(d.accept_minutes),
    chatMinutes: d.chat_response_minutes == null ? null : Number(d.chat_response_minutes),
    tier: d.tier, activeListings: Number(d.active_listings ?? 0),
    maxActiveListings: Number(d.max_active_listings ?? 0), maxListingPrice: Number(d.max_listing_price ?? 0),
  };
}

// ---------------------------------------------------------------------------
// Admin: scammer bans (account, linked devices, networks, player IDs, national ID)
// ---------------------------------------------------------------------------
export type BanIncident = {
  id: string; userId: string; user: string; email: string; reason: string; orderNumber: string | null;
  when: string; lifted: boolean;
  counts: { accounts: number; devices: number; networks: number; playerIds: number; nationalIds: number };
};
export async function fetchBanIncidents(): Promise<BanIncident[]> {
  if (!isLive) return [{
    id: 'b1', userId: 'u9', user: 'Scammer99', email: 'x@example.com', reason: 'أخذ سلاح المترو ولم يدفع', orderNumber: 'INZ-726480',
    when: 'قبل ساعة', lifted: false, counts: { accounts: 2, devices: 3, networks: 1, playerIds: 2, nationalIds: 0 },
  }];
  const { data, error } = await db().rpc('admin_list_ban_incidents');
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((b) => ({
    id: b.id, userId: b.user_id, user: b.user_name || '—', email: b.user_email ?? '', reason: b.reason, orderNumber: b.order_number,
    when: ago(b.created_at), lifted: !!b.lifted_at,
    counts: {
      accounts: Number(b.summary?.accounts ?? 0), devices: Number(b.summary?.devices ?? 0), networks: Number(b.summary?.networks ?? 0),
      playerIds: Number(b.summary?.player_ids ?? 0), nationalIds: Number(b.summary?.national_ids ?? 0),
    },
  }));
}
export async function adminBanScammer(userId: string, reason: string, orderNumber?: string): Promise<void> {
  await rpc('admin_ban_scammer', { p_user: userId, p_reason: reason, p_order_number: orderNumber ?? null });
}
export const adminLiftBanIncident = (id: string) => rpc('admin_lift_ban_incident', { p_incident: id });

export type FlaggedUser = { userId: string; user: string; email: string; when: string };
export async function fetchFlaggedUsers(): Promise<FlaggedUser[]> {
  if (!isLive) return [];
  const { data, error } = await db().rpc('admin_list_flagged_users');
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((f) => ({ userId: f.user_id, user: f.user_name || '—', email: f.user_email ?? '', when: ago(f.created_at) }));
}
export const adminClearUserFlag = (userId: string) => rpc('admin_clear_user_flag', { p_user: userId });

// ---------------------------------------------------------------------------
// Telegram bot: linking a store and the drafts that arrive from it.
// The app never calls Telegram; videos play through the telegram-bot function.

export type TelegramLink = { botUsername: string | null; linked: boolean; tgUsername: string | null; linkedAt: string | null };
export async function fetchTelegramLink(): Promise<TelegramLink> {
  if (!isLive) return { botUsername: 'InzalStoreBot', linked: true, tgUsername: 'shaneek', linkedAt: 'قبل دقيقة' };
  const { data, error } = await db().rpc('my_telegram_link');
  if (error) throw error;
  const r = (data ?? [])[0] ?? {};
  return { botUsername: r.bot_username ?? null, linked: !!r.linked, tgUsername: r.tg_username ?? null, linkedAt: r.linked_at ? ago(r.linked_at) : null };
}
/** t.me link with a one-time code (15 minutes). */
export async function startTelegramLink(): Promise<string> {
  const { data, error } = await db().rpc('telegram_link_start');
  if (error) throw error;
  const r = (data ?? [])[0];
  return `https://t.me/${r.bot_username}?start=${r.code}`;
}
export const unlinkTelegram = () => rpc('telegram_unlink', {});

export type ListingDraft = { id: string; body: string; photos: string[]; photoUrls: Img[]; videoSeconds: number | null; videoMb: number | null; when: string };
export async function fetchListingDrafts(): Promise<ListingDraft[]> {
  if (!isLive) return [];
  const { data, error } = await db().rpc('my_listing_drafts');
  if (error) throw error;
  return (data ?? []).map((r: Record<string, any>) => ({
    id: r.id, body: r.body ?? '', photos: r.photo_paths ?? [], photoUrls: (r.photo_paths ?? []).map((p: string) => mediaUrl(p)),
    videoSeconds: r.video_seconds ?? (r.video_bytes ? 0 : null), videoMb: r.video_bytes ? Math.round(Number(r.video_bytes) / 104857.6) / 10 : null,
    when: ago(r.created_at),
  }));
}
export async function fetchListingDraft(id: string): Promise<ListingDraft | null> {
  return (await fetchListingDrafts()).find((d) => d.id === id) ?? null;
}
/** Discards the draft and deletes its photos from the seller's own folder. */
export async function discardListingDraft(id: string) {
  const { data, error } = await db().rpc('discard_listing_draft', { p_id: id });
  if (error) throw error;
  const paths = (data ?? []) as string[];
  if (paths.length) await db().storage.from('listing-media').remove(paths).catch(() => undefined);
}
export const attachListingDraft = (draftId: string, listingId: string) => rpc('use_listing_draft', { p_draft: draftId, p_listing: listingId });
export const removeListingTgVideo = (listingId: string) => rpc('remove_listing_tg_video', { p_listing: listingId });

/** Videos stream from the Cloudflare relay (free bandwidth), never from Supabase. Its address is set by the admin. */
let relayBase: Promise<string | null> | null = null;
async function tgRelayBase(): Promise<string | null> {
  relayBase ??= Promise.resolve(db().rpc('tg_relay_url')).then(({ data }) => (data ? String(data).replace(/\/$/, '') : null), () => null);
  const v = await relayBase;
  if (!v) relayBase = null; // try again next time
  return v;
}
/** Signed 30-minute URL to preview a draft's video (seller only). */
export async function draftVideoUrl(draftId: string): Promise<string> {
  const { data, error } = await db().functions.invoke('telegram-bot', { body: { action: 'draft_video_link', draft: draftId } });
  if (error || !data?.url) throw error ?? new Error('video');
  return data.url as string;
}
/** Admin: registers the webhook with Telegram once TELEGRAM_BOT_TOKEN is in Supabase Secrets. */
export async function adminSetupTelegram(): Promise<string> {
  const { data, error } = await db().functions.invoke('telegram-bot', { body: { action: 'setup' } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const body = ctx ? await ctx.json().catch(() => null) : null;
    throw new Error(body?.error === 'telegram_not_configured' ? 'رمز البوت غير مضاف في Supabase Secrets (TELEGRAM_BOT_TOKEN).'
      : body?.error === 'bad_token' ? 'الرمز غير صحيح. انسخه من BotFather مرة أخرى.'
      : body?.error === 'admin_only' ? 'يجب أن تكون مديراً وأن يكون التحقق بخطوتين مفعّلاً.' : 'تعذّر التفعيل. حاول بعد قليل.');
  }
  return data.username as string;
}

// ---------------------------------------------------------------------------
// Admin: USDT transfers that matched no reservation (wrong amount, too late, no reservation).
// ---------------------------------------------------------------------------
export type UsdtUnmatched = { txid: string; amount: number; from: string | null; when: string };
export async function fetchUsdtUnmatched(): Promise<UsdtUnmatched[]> {
  if (!isLive) return [];
  const { data, error } = await db().rpc('admin_list_usdt_unmatched');
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((r) => ({ txid: r.txid, amount: Number(r.amount), from: r.from_address, when: ago(r.block_time) }));
}
export async function adminAssignUsdtUnmatched(txid: string, userId: string): Promise<void> {
  await rpc('admin_assign_usdt_unmatched', { p_txid: txid, p_user: userId });
}

// ---------------------------------------------------------------------------
// Player identity (PUBG ID, in-game name, level): set once at sign-up
// ---------------------------------------------------------------------------
export type PlayerIdentity = {
  playerId: string; gameName: string; level: number; since?: string; nextNameChange?: string;
  names: { name: string; until: string }[];
};

const toIdentity = (d: Record<string, any> | null): PlayerIdentity | null => d ? {
  playerId: d.player_id ?? '', gameName: d.game_name, level: Number(d.level), since: d.since, nextNameChange: d.next_name_change,
  names: (d.names ?? []) as { name: string; until: string }[],
} : null;

const demoIdentity: PlayerIdentity = {
  playerId: '5123456789', gameName: 'INZ・Shaneek', level: 72, since: new Date().toISOString(),
  nextNameChange: new Date(Date.now() + 12 * 864e5).toISOString(),
  names: [{ name: 'Shaneek', until: new Date(Date.now() - 18 * 864e5).toISOString() }],
};

/** The signed-in player's identity, or null until it's set. */
export async function fetchMyPlayerIdentity(): Promise<PlayerIdentity | null> {
  if (!isLive) return demoIdentity;
  const { data, error } = await db().rpc('my_player_identity');
  if (error) throw error;
  return toIdentity(data as Record<string, any> | null);
}

/** Sets the identity once: the screenshot goes to the private verification bucket first. */
export async function setPlayerIdentity(p: { playerId: string; confirm: string; gameName: string; level: number; screenshot: Picked }) {
  const path = await uploadFile('verification', 'player', p.screenshot);
  await rpc('set_player_identity', {
    p_player_id: p.playerId, p_player_id_confirm: p.confirm, p_game_name: p.gameName, p_level: p.level, p_screenshot_path: path,
  });
}

export const updateGameName = (name: string) => rpc('update_game_name', { p_game_name: name });

/** 'ok', or 'flagged' when the new level is lower (not saved, sent to support). */
export async function updatePlayerLevel(level: number): Promise<'ok' | 'flagged'> {
  const { data, error } = await db().rpc('update_player_level', { p_level: level });
  if (error) throw error;
  return data === 'flagged' ? 'flagged' : 'ok';
}

/** What buyers see about a store owner: ID, in-game name, level and every past name. */
export async function fetchStorePlayerIdentity(storeId: string): Promise<PlayerIdentity | null> {
  if (!isLive) return demoIdentity;
  const { data, error } = await db().rpc('store_player_identity', { p_store: storeId });
  if (error) return null;
  return toIdentity(data as Record<string, any> | null);
}

// ---------------------------------------------------------------------------
// Wallet → UC: buy a UC pack with the wallet balance, through the normal escrow
// ---------------------------------------------------------------------------
export type UcOffer = { id: string; title: string; uc: number; price: number; perHundred: number; storeName: string; instant: boolean; kind: 'uc_topup' | 'uc_code' };

const demoUcOffers: UcOffer[] = [
  { id: 'u1', title: 'شدات 660 فوري', uc: 660, price: 8.9, perHundred: 1.35, storeName: 'شدات السريع', instant: true, kind: 'uc_topup' },
  { id: 'u2', title: '325 شدة', uc: 325, price: 4.6, perHundred: 1.42, storeName: 'متجر النخبة', instant: true, kind: 'uc_topup' },
  { id: 'u3', title: 'كود 1800 شدة', uc: 1800, price: 23.5, perHundred: 1.31, storeName: 'متجر الصقر', instant: false, kind: 'uc_code' },
  { id: 'u4', title: '60 شدة', uc: 60, price: 0.95, perHundred: 1.58, storeName: 'شدات السريع', instant: true, kind: 'uc_topup' },
];

/** Active UC packs, cheapest per 100 UC first; optionally only packs of at least `minUc`. */
export async function fetchUcOffers(minUc = 0): Promise<UcOffer[]> {
  const rank = (rows: UcOffer[]) => rows.filter((r) => r.uc >= minUc).sort((a, b) => a.perHundred - b.perHundred);
  if (!isLive) return rank(demoUcOffers);
  const cat = await categoryId('uc');
  if (cat == null) return [];
  const { data, error } = await db().from('listings')
    .select('id, title, price_usdt, uc_amount, subcategory, delivery_method, delivery_eta_minutes, store:stores!inner(name, status)')
    .eq('category_id', cat).eq('status', 'active').eq('store.status', 'active').not('uc_amount', 'is', null)
    .gte('uc_amount', minUc).order('price_usdt').limit(60);
  if (error) throw error;
  return rank((data ?? []).map((r: Record<string, any>) => ({
    id: r.id, title: r.title, uc: r.uc_amount, price: Number(r.price_usdt), perHundred: Number(r.price_usdt) / r.uc_amount * 100,
    storeName: r.store?.name ?? '', instant: (r.delivery_eta_minutes ?? 999) <= 15, kind: r.subcategory,
  })));
}

// ---------------------------------------------------------------------------
// Admin: one user's full file (every open is audited)
// ---------------------------------------------------------------------------
export type AdminUserProfile = {
  id: string; name: string; username: string | null; email: string; role: string; banned: boolean; joined: string;
  lastSignIn: string | null; avatar: string | null; phone: string | null;
  wallet: { available: number; escrow: number; pending: number; withdrawing: number } | null;
  player: (PlayerIdentity & { screenshot: string }) | null;
  verification: { status: string; legalName: string; docType: DocType; docPath: string; videoPath: string; submittedAt: string; rejectReason: string | null } | null;
  store: { id: string; name: string; status: string; tier: string; deals: number; rating: number; country: string } | null;
  sessions: { ip: string | null; agent: string | null; at: string; since: string }[];
  devices: { platform: string; first: string; last: string; trusted: boolean }[];
  counts: { bought: number; sold: number; disputes: number; reportsAgainst: number };
  onHold: boolean;
  flags: { id: number; kind: string; detail: Record<string, unknown>; at: string }[];
};
export async function adminUserProfile(userId: string): Promise<AdminUserProfile | null> {
  if (!isLive) {
    return {
      id: userId, name: 'أبو خالد', username: 'abukhaled', email: 'abukhaled@example.com', role: 'user', banned: false,
      joined: '2026-11-02T10:00:00Z', lastSignIn: new Date().toISOString(), avatar: null, phone: '0791234567',
      wallet: { available: 42.5, escrow: 15, pending: 0, withdrawing: 0 },
      player: { ...demoIdentity, screenshot: '' },
      verification: { status: 'approved', legalName: 'خالد محمد أحمد', docType: 'national_id', docPath: '', videoPath: '', submittedAt: '2026-11-03T10:00:00Z', rejectReason: null },
      store: null,
      sessions: [{ ip: '188.247.75.12', agent: 'Inzal/1.0 iPhone15,2 iOS/26.1', at: new Date().toISOString(), since: '2026-12-01T09:00:00Z' }],
      devices: [{ platform: 'ios', first: '2026-11-02T10:00:00Z', last: new Date().toISOString(), trusted: true }],
      counts: { bought: 7, sold: 0, disputes: 1, reportsAgainst: 0 }, onHold: false,
      flags: [{ id: 1, kind: 'level_drop', detail: { from: 72, to: 60 }, at: new Date().toISOString() }],
    };
  }
  const { data, error } = await db().rpc('admin_user_profile', { p_user: userId });
  if (error) throw error;
  const d = data as Record<string, any>;
  return {
    id: d.id, name: d.name ?? '', username: d.username ?? null, email: d.email ?? '', role: d.role, banned: !!d.banned, joined: d.joined,
    lastSignIn: d.last_sign_in ?? null, avatar: d.avatar ?? null, phone: d.phone ?? null,
    wallet: d.wallet ? { available: Number(d.wallet.available), escrow: Number(d.wallet.escrow), pending: Number(d.wallet.pending), withdrawing: Number(d.wallet.withdrawing) } : null,
    player: d.player ? { ...toIdentity(d.player)!, screenshot: d.player.screenshot } : null,
    verification: d.verification ? { status: d.verification.status, legalName: d.verification.legal_name, docType: d.verification.doc_type,
      docPath: d.verification.doc_path, videoPath: d.verification.video_path, submittedAt: d.verification.submitted_at, rejectReason: d.verification.reject_reason } : null,
    store: d.store ? { id: d.store.id, name: d.store.name, status: d.store.status, tier: d.store.tier, deals: d.store.deals ?? 0, rating: Number(d.store.rating ?? 0), country: d.store.country } : null,
    sessions: d.sessions ?? [], devices: d.devices ?? [],
    counts: { bought: d.counts?.bought ?? 0, sold: d.counts?.sold ?? 0, disputes: d.counts?.disputes ?? 0, reportsAgainst: d.counts?.reports_against ?? 0 },
    onHold: !!d.on_hold, flags: d.flags ?? [],
  };
}
export type AdminConv = { id: string; other: string; order: string | null; when: string; asBuyer: boolean };
export async function adminUserConversations(userId: string): Promise<AdminConv[]> {
  if (!isLive) return [{ id: 'c1', other: 'متجر النخبة', order: 'INZ-482915', when: 'قبل ساعة', asBuyer: true }];
  const { data, error } = await db().rpc('admin_user_conversations', { p_user: userId });
  if (error) throw error;
  return (data ?? []).map((c: Record<string, any>) => ({ id: c.id as string, other: c.other_name as string, order: (c.order_number ?? null) as string | null, when: c.last_message_at ? ago(c.last_message_at) : '', asBuyer: !!c.as_buyer }));
}
export type AdminUserOrder = { number: string; title: string; total: number; status: string; side: 'buy' | 'sell'; when: string; fraud: boolean };
export async function adminUserOrders(userId: string): Promise<AdminUserOrder[]> {
  if (!isLive) return [{ number: 'INZ-482915', title: 'حساب مميز', total: 89.99, status: 'delivered', side: 'buy', when: 'اليوم', fraud: false }];
  const { data, error } = await db().rpc('admin_user_orders', { p_user: userId });
  if (error) throw error;
  return (data ?? []).map((o: Record<string, any>) => ({ number: o.number as string, title: o.title as string, total: Number(o.total), status: o.status as string, side: o.side as 'buy' | 'sell', when: ago(o.created_at), fraud: !!o.fraud }));
}
export const adminLogChatView = (conversationId: string) => rpc('admin_log_chat_view', { p_conversation: conversationId });
export const adminResolveFlag = (id: number) => rpc('admin_resolve_flag', { p_flag: id });
export const adminSetPlayerId = (userId: string, playerId: string, reason: string) => rpc('admin_set_player_id', { p_user: userId, p_player_id: playerId, p_reason: reason });

// ---------------------------------------------------------------------------
// Ad banners: stores ask, the admin approves for 1–30 days, the home screen shows running ones
// ---------------------------------------------------------------------------
export type Banner = {
  id: string; title: string; subtitle: string | null; titleEn: string | null; subtitleEn: string | null;
  image: Img; storeId: string; storeName: string; listingId: string | null;
  days: number; status: 'pending' | 'approved' | 'rejected'; endsAt: string | null; rejectReason: string | null; when: string;
};
const toBanner = (b: Record<string, any>): Banner => ({
  id: b.id, title: b.title, subtitle: b.subtitle ?? null, titleEn: b.title_en ?? null, subtitleEn: b.subtitle_en ?? null,
  image: mediaUrl(b.image_path, 'banners'), storeId: b.store_id,
  storeName: b.store?.name ?? '', listingId: b.listing_id ?? null, days: b.days, status: b.status, endsAt: b.ends_at ?? null,
  rejectReason: b.reject_reason ?? null, when: ago(b.created_at),
});
const BANNER_COLS = 'id, title, subtitle, title_en, subtitle_en, image_path, store_id, listing_id, days, status, ends_at, reject_reason, created_at, store:stores(name)';

/** Running banners for the home screen. */
export async function fetchActiveBanners(): Promise<Banner[]> {
  if (!isLive) {
    return [{ id: 'b1', title: 'اشترِ وأنت مطمئن', subtitle: 'مبلغك محجوز لدى إنزال حتى تستلم طلبك', titleEn: null, subtitleEn: null, image: require('../../assets/p/cover-default.jpg'),
      storeId: 'nakhba', storeName: 'متجر النخبة', listingId: null, days: 7, status: 'approved', endsAt: null, rejectReason: null, when: '' }];
  }
  const now = new Date().toISOString();
  const { data } = await db().from('banners').select(BANNER_COLS).eq('status', 'approved').lte('starts_at', now).gt('ends_at', now)
    .order('starts_at', { ascending: false }).limit(8);
  return (data ?? []).map(toBanner);
}
export async function fetchMyBanners(storeId: string | null | undefined): Promise<Banner[]> {
  if (!storeId || !isLive) return [];
  const { data } = await db().from('banners').select(BANNER_COLS).eq('store_id', storeId).order('created_at', { ascending: false }).limit(10);
  return (data ?? []).map(toBanner);
}
export async function requestBanner(p: { title: string; subtitle: string; titleEn?: string; subtitleEn?: string; image: Picked; listingId: string | null; days: number }) {
  const path = await uploadFile('listing-media', 'banners', p.image);
  const { data: id, error } = await db().rpc('request_banner', { p_title: p.title, p_subtitle: p.subtitle, p_image_path: path, p_listing: p.listingId, p_days: p.days });
  if (error) throw error;
  if (typeof id === 'string' && (p.titleEn?.trim() || p.subtitleEn?.trim())) await setBannerEnglish(id, p.titleEn ?? '', p.subtitleEn ?? '');
}
/** The ad's English text, for people who use the app in English. */
export const setBannerEnglish = (id: string, title: string, subtitle: string) =>
  rpc('set_banner_english', { p_banner: id, p_title_en: title.trim() || null, p_subtitle_en: subtitle.trim() || null });
export async function adminListBanners(status: 'pending' | 'approved'): Promise<Banner[]> {
  if (!isLive) return [];
  let q = db().from('banners').select(BANNER_COLS).eq('status', status).order('created_at', { ascending: status === 'pending' }).limit(50);
  if (status === 'approved') q = q.gt('ends_at', new Date().toISOString());
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(toBanner);
}
export const adminReviewBanner = (id: string, approve: boolean, reason?: string) => rpc('admin_review_banner', { p_banner: id, p_approve: approve, p_reason: reason ?? null });
export const adminStopBanner = (id: string) => rpc('admin_stop_banner', { p_banner: id });
export const adminEditStoreBanner = (id: string, title: string, subtitle: string | null) =>
  rpc('admin_edit_store_banner', { p_id: id, p_title: title, p_subtitle: subtitle });

/** The platform's own home banners, made by the admin. */
export type SiteBannerLink = 'none' | 'listing' | 'store' | 'section' | 'search' | 'url';
export type SiteBanner = {
  id: string; title: string | null; subtitle: string | null; imagePath: string; showText: boolean;
  linkKind: SiteBannerLink; linkValue: string | null; active: boolean; startsAt: string | null; endsAt: string | null;
};
const toSiteBanner = (b: Record<string, any>): SiteBanner => ({
  id: b.id, title: b.title ?? null, subtitle: b.subtitle ?? null, imagePath: b.image_path, showText: b.show_text !== false,
  linkKind: b.link_kind, linkValue: b.link_value ?? null, active: !!b.is_active, startsAt: b.starts_at ?? null, endsAt: b.ends_at ?? null,
});
const SITE_BANNER_COLS = 'id, title, subtitle, image_path, show_text, link_kind, link_value, is_active, starts_at, ends_at';
/** Running platform banners (people) or all of them (the admin's list), in the admin's order. */
export async function fetchSiteBanners(): Promise<SiteBanner[]> {
  if (!isLive) return [];
  const { data, error } = await db().from('site_banners').select(SITE_BANNER_COLS).order('sort_order').limit(30);
  if (error) throw error;
  return (data ?? []).map(toSiteBanner);
}
export const siteBannerImage = (b: Pick<SiteBanner, 'imagePath'>) => mediaUrl(b.imagePath, 'banners');
export const adminSaveSiteBanner = (b: Omit<SiteBanner, 'id'> & { id: string | null }) => rpc('admin_save_site_banner', {
  p_id: b.id, p_title: b.title, p_subtitle: b.subtitle, p_image_path: b.imagePath, p_show_text: b.showText,
  p_link_kind: b.linkKind, p_link_value: b.linkValue, p_active: b.active, p_starts_at: b.startsAt, p_ends_at: b.endsAt,
});
export const adminDeleteSiteBanner = (id: string) => rpc('admin_delete_site_banner', { p_id: id });
export const adminReorderSiteBanners = (ids: string[]) => rpc('admin_reorder_site_banners', { p_ids: ids });

// ---- Closing a store: the owner asks, the admin decides; the admin can also close or reopen any store.
export type StoreCloseRequest = { status: 'pending' | 'approved' | 'rejected'; reason: string; note: string | null; createdAt: string };
export async function fetchMyStoreClose(storeId: string | null | undefined): Promise<StoreCloseRequest | null> {
  if (!isLive || !storeId) return null;
  const { data, error } = await db().rpc('my_store_close_request');
  if (error) throw error;
  const r = (data ?? [])[0];
  return r ? { status: r.status, reason: r.reason, note: r.note ?? null, createdAt: r.created_at } : null;
}
/** Deletes the signed-in account for good (refused while orders, a store, money or a review are still open). */
export const deleteMyAccount = async () => {
  // Revoke the Sign in with Apple token before deleting (Apple App Review 5.1.1(v)).
  // Best-effort: a revocation failure must not stop the user deleting their account.
  try {
    await supabase?.functions.invoke('apple-auth', { body: { action: 'revoke' } });
  } catch {
    // ignore
  }
  return rpc('delete_my_account', {});
};
export const requestStoreClose = (reason: string) => rpc('request_store_close', { p_reason: reason });
export const cancelStoreClose = () => rpc('cancel_store_close', {});

export type AdminCloseRequest = { id: string; storeId: string; storeName: string; storeSlug: string; reason: string; createdAt: string; openOrders: number };
export async function adminStoreCloseRequests(): Promise<AdminCloseRequest[]> {
  if (!isLive) return [{ id: 'demo', storeId: 'demo', storeName: 'متجر الصقر', storeSlug: 'saqr', reason: 'سأسافر ولن أتمكن من متابعة الطلبات في الفترة القادمة.', createdAt: new Date().toISOString(), openOrders: 0 }];
  const { data, error } = await db().rpc('admin_store_close_requests');
  if (error) throw error;
  return (data ?? []).map((r: Record<string, any>) => ({
    id: r.id, storeId: r.store_id, storeName: r.store_name, storeSlug: r.store_slug, reason: r.reason, createdAt: r.created_at, openOrders: r.open_orders ?? 0,
  }));
}
export const adminDecideStoreClose = (requestId: string, approve: boolean, note: string) =>
  rpc('admin_decide_store_close', { p_request: requestId, p_approve: approve, p_note: note || null });
export const adminCloseStore = (storeId: string, reason: string) => rpc('admin_close_store', { p_store: storeId, p_reason: reason });
export const adminReopenStore = (storeId: string) => rpc('admin_reopen_store', { p_store: storeId });


// ---------------------------------------------------------------------------
// Card top-up: the server creates the payment at the gateway and returns its page.
// The wallet is credited by the server after the gateway confirms, never by the app.
// ---------------------------------------------------------------------------
export type CardCheckout = { url: string; reference: string; charge: number; credit: number };
export async function startCardTopup(net: number): Promise<CardCheckout> {
  if (!isLive) return { url: 'https://example.com', reference: 'TOP-DEMO', charge: net, credit: net };
  const { data: s } = await db().auth.getSession();
  const res = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/card-pay/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.session?.access_token ?? ''}` },
    body: JSON.stringify({ net }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.url) throw Object.assign(new Error('card'), { hint: body?.hint ?? 'service_unavailable' });
  return { url: body.url, reference: body.reference, charge: Number(body.charge), credit: Number(body.credit) };
}

// ---------------------------------------------------------------------------
// Emergency switches: the admin can pause purchases, top-ups or withdrawals. The server enforces
// them on every path; the app only reads them to tell the user before they try.
// ---------------------------------------------------------------------------
export type SwitchKey = 'purchases' | 'topups' | 'withdrawals' | 'away';
export type PlatformStatus = Record<SwitchKey, { paused: boolean; note: string | null }>;
export const openPlatform: PlatformStatus = {
  purchases: { paused: false, note: null }, topups: { paused: false, note: null },
  withdrawals: { paused: false, note: null }, away: { paused: false, note: null },
};
export async function fetchPlatformStatus(): Promise<PlatformStatus> {
  if (!isLive) return openPlatform;
  const { data, error } = await db().rpc('platform_status');
  if (error || !data) return openPlatform;
  return { ...openPlatform, ...(data as Partial<PlatformStatus>) };
}
export const adminSetSwitch = (key: SwitchKey, paused: boolean, note: string | null) =>
  rpc('admin_set_switch', { p_key: key, p_paused: paused, p_note: note });

// ---------------------------------------------------------------------------
// Admin: system health (timers running, books balanced, free-plan space).
// ---------------------------------------------------------------------------
export type AdminHealth = {
  jobs: { name: string; everyMinute: boolean; lastStatus: string | null; minutesSinceOk: number | null }[];
  wallets: number; difference: number; debts: number; timerErrors: number;
  storageBytes: number; storageLimit: number; databaseBytes: number; databaseLimit: number;
};
export async function fetchAdminHealth(): Promise<AdminHealth | null> {
  if (!isLive) return {
    jobs: [{ name: 'inzal-order-timers', everyMinute: true, lastStatus: 'succeeded', minutesSinceOk: 0 }],
    wallets: 100, difference: 0, debts: 0, timerErrors: 0,
    storageBytes: 38 * 1048576, storageLimit: 1024 * 1048576, databaseBytes: 22 * 1048576, databaseLimit: 500 * 1048576,
  };
  const { data, error } = await db().rpc('admin_health');
  if (error || !data) return null;
  const d = data as Record<string, any>;
  const now = new Date(d.now).getTime();
  return {
    jobs: (d.jobs ?? []).map((j: Record<string, any>) => ({
      name: j.name, everyMinute: !!j.every_minute, lastStatus: j.last_status ?? null,
      minutesSinceOk: j.last_ok ? Math.round((now - new Date(j.last_ok).getTime()) / 60000) : null,
    })),
    wallets: Number(d.books?.wallets ?? 0), difference: Number(d.books?.difference ?? 0), debts: Number(d.debts ?? 0),
    timerErrors: Number(d.timer_errors_24h ?? 0),
    storageBytes: Number(d.storage?.total_bytes ?? 0), storageLimit: Number(d.storage?.limit_bytes ?? 1),
    databaseBytes: Number(d.database_bytes ?? 0), databaseLimit: Number(d.database_limit_bytes ?? 1),
  };
}

// ---------------------------------------------------------------------------
// Admin: money rules the owner tunes from the panel.
// ---------------------------------------------------------------------------
export type AdminSetting = { key: string; value: number };
export async function fetchAdminSettings(): Promise<AdminSetting[]> {
  if (!isLive) return [{ key: 'cross_method_fee_percent', value: 2 }, { key: 'withdraw_daily_limit', value: 10000 }];
  const { data, error } = await db().rpc('admin_settings');
  if (error) throw error;
  return (data ?? []).map((r: Record<string, any>) => ({ key: r.key as string, value: Number(r.value) }));
}
export const adminSetSetting = (key: string, value: number) => rpc('admin_set_setting', { p_key: key, p_value: value });
export const adminSetCategoryHold = (slug: string, days: number) => rpc('admin_set_category_hold', { p_slug: slug, p_days: days });

// ---------------------------------------------------------------------------
// Store assistants: accounts the owner lets work on the store (orders, chats, products; never money).
// ---------------------------------------------------------------------------
export type StoreRole = 'owner' | 'assistant' | null;
export async function fetchMyStoreRole(): Promise<StoreRole> {
  if (!isLive) return 'owner';
  const { data, error } = await db().rpc('my_store_role');
  if (error) throw error;
  return (data as StoreRole) ?? null;
}
/** The store this account works for as an assistant (null for owners and everyone else). */
export async function fetchMyWorkStoreId(userId: string): Promise<string | null> {
  if (!isLive) return null;
  const { data } = await db().from('store_members').select('store_id').eq('user_id', userId).maybeSingle();
  return (data?.store_id as string | undefined) ?? null;
}
export type StoreMember = { userId: string; name: string; avatar: string | null; joinedAt: string };
export async function fetchStoreMembers(): Promise<StoreMember[]> {
  if (!isLive) return [{ userId: 'u7', name: 'خالد', avatar: null, joinedAt: new Date().toISOString() }];
  const { data, error } = await db().rpc('store_members_list');
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((m) => ({ userId: m.user_id, name: m.display_name ?? '', avatar: m.avatar_url ?? null, joinedAt: m.joined_at }));
}
/** A one-time code, valid 30 minutes, that the owner shows to the person joining. */
export async function createStoreInvite(): Promise<{ code: string; expiresAt: string }> {
  if (!isLive) return { code: 'A1B2C3D4', expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() };
  const { data, error } = await db().rpc('store_member_invite');
  if (error) throw error;
  return { code: String((data as Record<string, any>).code), expiresAt: String((data as Record<string, any>).expires_at) };
}
export async function joinStore(code: string): Promise<string> {
  if (!isLive) return 'متجر النخبة';
  const { data, error } = await db().rpc('store_member_join', { p_code: code });
  if (error) throw error;
  return String(data ?? '');
}
/** The owner removes an assistant; without an id, an assistant leaves the store. */
export const removeStoreMember = (userId?: string) => rpc('store_member_remove', { p_user: userId ?? null });

// ---------------------------------------------------------------------------
// Admin staff: accounts the owner lets into some sections of the panel.
// ---------------------------------------------------------------------------
export type StaffSection = 'owner' | 'support' | 'money' | 'verify' | 'disputes';
export async function fetchMyStaffSections(): Promise<StaffSection[]> {
  if (!isLive) return ['owner', 'support', 'money', 'verify', 'disputes'];
  const { data, error } = await db().rpc('my_staff_sections');
  if (error) throw error;
  return (data ?? []) as StaffSection[];
}
export type StaffMember = { userId: string; name: string; sections: StaffSection[] };
export async function fetchStaffList(): Promise<StaffMember[]> {
  if (!isLive) return [{ userId: 'u5', name: 'سارة', sections: ['support'] }];
  const { data, error } = await db().rpc('admin_list_staff');
  if (error) throw error;
  return ((data ?? []) as Record<string, any>[]).map((m) => ({ userId: m.user_id, name: m.display_name ?? '', sections: (m.sections ?? []) as StaffSection[] }));
}
/** An empty list removes the person from the staff. */
export const adminSetStaff = (userId: string, sections: string[]) => rpc('admin_set_staff', { p_user: userId, p_sections: sections });

// ---------------------------------------------------------------------------
// Section status: the admin can close a section or hide it from the home screen
// ---------------------------------------------------------------------------
export type SectionStatus = { open: boolean; onHome: boolean };
/** Each home section's status from the database; a section missing from the answer counts as open. */
export async function fetchSectionStatus(): Promise<Partial<Record<string, SectionStatus>>> {
  if (!isLive) return {};
  const { data, error } = await db().from('categories').select('slug, is_active, show_on_home');
  if (error) throw error;
  const out: Partial<Record<string, SectionStatus>> = {};
  for (const c of data ?? []) {
    const k = categoryKeyFor(c.slug) ?? c.slug;
    out[k] = { open: !!c.is_active, onHome: !!c.is_active && c.show_on_home !== false };
  }
  return out;
}
