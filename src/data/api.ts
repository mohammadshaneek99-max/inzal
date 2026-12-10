// Live data access. Every function falls back to the demo data when the app has no
// database keys (web previews), so screens work the same in both modes.
import { isLive, supabase } from '../lib/supabase';
import * as mock from './mock';
import type { AccountListing, ChatMessage, Conversation, LedgerItem, OrderRow, OrderStatus, Rank } from './mock';

type Img = number | { uri: string };

const categoryArt: Record<string, number> = {
  accounts: require('../../assets/x/chest-sm.png'),
  popularity: require('../../assets/p/heli.webp'),
  uc: require('../../assets/x/promo.png'),
  metro: require('../../assets/p/karambit.webp'),
  'x-suits': require('../../assets/p/xsuits.webp'),
  cars: require('../../assets/p/coop.webp'),
  'coop-cards': require('../../assets/p/coop.webp'),
  conqueror: require('../../assets/x/n_conqueror.png'),
};
const defaultArt = require('../../assets/x/chest-sm.png');
const storeArt = require('../../assets/x/shop.png');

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
  if (mins < 60) return `قبل ${mins} دقيقة`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? 'منذ ساعة' : `قبل ${hours} ساعات`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'أمس';
  return `قبل ${days} أيام`;
}

const clock = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('ar-JO', { hour: 'numeric', minute: '2-digit' }) : null;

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

export type ListingFilters = { rank?: Rank | null; xSuitsOnly?: boolean; q?: string; sort?: 'new' | 'cheap' | 'expensive' };

export async function fetchAccountListings(f: ListingFilters): Promise<AccountListing[]> {
  if (!isLive) return mock.accountListings;
  const cat = await categoryId('accounts');
  const filters: Record<string, unknown> = {};
  if (f.rank) filters.ranks = [f.rank];
  if (f.xSuitsOnly) filters.x_suits_min = 1;
  if (f.q) filters.q = f.q;
  const sort = f.sort === 'cheap' ? 'price_asc' : f.sort === 'expensive' ? 'price_desc' : 'newest';
  const { data, error } = await db().rpc('search_listings', { p_category: cat, p_filters: filters, p_sort: sort, p_limit: 40 });
  if (error) throw error;
  return (data ?? []).map((r: Record<string, any>) => ({
    id: r.listing_id, title: r.title, price: Number(r.price_usdt), level: r.account_level ?? 0,
    collection: r.collection_level ?? 0, rank: (r.highest_rank ?? 'ace') as Rank, xSuits: r.x_suits ?? 0,
    upgradedGuns: r.upgradable_guns ?? 0, popularity: 0, image: mediaUrl(r.cover_path, 'accounts') as never,
    store: r.store_name, verified: !!r.store_verified,
  }));
}

// ---------------------------------------------------------------------------
// Limited-time offers (paid "home_featured" promotions that are running right now)
// ---------------------------------------------------------------------------
export type ListingCardData = {
  id: string; title: string; price: number; image: Img; href: string;
  storeName: string; storeVerified: boolean; rating: number; reviews: number;
  instant: boolean; endsAt: string | null;
};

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
    .select('ends_at, listing:listings!inner(id, title, price_usdt, cover_path, status, delivery_method, delivery_eta_minutes, category:categories(slug), store:stores(name, tier, status, rating_weighted, reviews_count))')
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
    });
  }
  return out;
}

export type ListingDetail = {
  id: string; title: string; price: number; description: string | null; image: Img; categorySlug: string;
  deliveryMethod: string; storeId: string; storeName: string; storeRating: number | null; storeDeals: number;
  storeVerified: boolean; specs: null | {
    level: number; collection: number; rank: Rank | null; xSuits: number; upgradedGuns: number;
    popularity: number; vehicles: number; linkEmail: string; linkPhone: string;
  };
};

export async function fetchListing(id: string): Promise<ListingDetail | null> {
  if (!isLive) {
    const a = mock.accountListings.find((x) => x.id === id) ?? mock.accountListings[0];
    return {
      id: a.id, title: a.title, price: a.price, description: null, image: a.image, categorySlug: 'accounts',
      deliveryMethod: 'account_handover', storeId: 'nakhba', storeName: a.store, storeRating: 4.9, storeDeals: 1284,
      storeVerified: a.verified, specs: {
        level: a.level, collection: a.collection, rank: a.rank, xSuits: a.xSuits, upgradedGuns: a.upgradedGuns,
        popularity: a.popularity, vehicles: 0, linkEmail: 'changeable', linkPhone: 'changeable',
      },
    };
  }
  const { data, error } = await db().from('listings')
    .select('id, title, price_usdt, description, cover_path, delivery_method, category:categories(slug), store:stores(id, name, tier, rating_weighted, completed_deals), specs:account_specs(*)')
    .eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const d = data as Record<string, any>;
  const s = Array.isArray(d.specs) ? d.specs[0] : d.specs;
  return {
    id: d.id, title: d.title, price: Number(d.price_usdt), description: d.description,
    image: mediaUrl(d.cover_path, d.category?.slug), categorySlug: d.category?.slug, deliveryMethod: d.delivery_method,
    storeId: d.store?.id, storeName: d.store?.name, storeRating: d.store?.rating_weighted, storeDeals: d.store?.completed_deals ?? 0,
    storeVerified: d.store?.tier !== 'new',
    specs: s ? {
      level: s.account_level, collection: s.collection_level, rank: s.highest_rank, xSuits: s.x_suits,
      upgradedGuns: s.upgradable_guns, popularity: Number(s.popularity), vehicles: s.upgraded_vehicles,
      linkEmail: s.link_email, linkPhone: s.link_phone,
    } : null,
  };
}

export async function placeOrder(listingId: string, opts: { playerUid?: string; popularityOpen?: boolean; quantity?: number } = {}) {
  const { data, error } = await db().rpc('place_order', {
    p_listing_id: listingId, p_quantity: opts.quantity ?? 1, p_player_uid: opts.playerUid ?? null,
    p_popularity_open: opts.popularityOpen ?? false,
  });
  if (error) throw error;
  return (data as { order_id: string; order_number: string }[])[0];
}

// ---------------------------------------------------------------------------
// Wallet
// ---------------------------------------------------------------------------
const ledgerTitles: Record<string, string> = {
  topup: 'شحن رصيد', agent_transfer: 'شحن رصيد', order_hold: 'شراء', order_refund: 'استرجاع مبلغ',
  order_release: 'إيراد بيع', pending_release: 'أرباح انفكت', withdrawal_hold: 'طلب سحب',
  withdrawal_return: 'سحب مرفوض (رجع الرصيد)', withdrawal_fee: 'رسوم سحب', bond_claim: 'تعويض نزاع', fund_payout: 'تعويض من صندوق الحماية',
};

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
      .eq('bucket', 'available').order('created_at', { ascending: false }).limit(20),
  ]);
  if (error) throw error;
  const ledger: LedgerItem[] = (rows ?? []).map((r) => ({
    id: String(r.id), title: ledgerTitles[r.kind] ?? 'حركة', when: ago(r.created_at), amount: Number(r.amount),
    kind: Number(r.amount) > 0 ? 'topup' : 'purchase',
  }));
  return {
    available: Number(w?.available ?? 0), escrow: Number(w?.escrow ?? 0), pending: Number(w?.pending ?? 0),
    withdrawing: Number(w?.withdrawing ?? 0), ledger,
  };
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

export async function requestAgentTopup(p: { agentId: string; amount: number; method: string; ref: string; sender: string }) {
  const { data, error } = await db().rpc('request_agent_topup', {
    p_agent_id: p.agentId, p_amount: p.amount, p_local_method: p.method, p_local_amount: null,
    p_transfer_ref: p.ref, p_sender_name: p.sender, p_proof_path: null,
  });
  if (error) throw error;
  return data as string;
}

export async function fetchPayoutDestination(userId: string | undefined) {
  if (!userId) return null;
  if (!isLive) return { method: 'usdt_trc20', destination: 'TQ8f7hK2m9vYp4zR3nW6cB1xT5uJ8aZ4hN', ready: true };
  const { data } = await db().from('payout_destinations').select('method, destination, set_at').eq('user_id', userId).maybeSingle();
  if (!data) return null;
  return { method: data.method, destination: data.destination, ready: Date.now() - new Date(data.set_at).getTime() > 48 * 3600 * 1000 };
}

export async function setPayoutDestination(address: string) {
  const { error } = await db().rpc('set_payout_destination', { p_method: 'usdt_trc20', p_destination: address });
  if (error) throw error;
}

export async function requestWithdrawal(amount: number) {
  const { data, error } = await db().rpc('request_withdrawal', { p_amount: amount });
  if (error) throw error;
  return data as string;
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------
type OrderDb = Record<string, any>;
function toRow(o: OrderDb, side: 'buy' | 'sell'): OrderRow & { id: string } {
  return {
    id: o.id, number: o.number, title: o.listing_snapshot?.title ?? 'طلب', total: Number(o.total), status: o.status as OrderStatus,
    when: ago(o.created_at), image: mediaUrl(null, o.listing_snapshot?.category) as never, side,
  };
}

export async function fetchMyOrders(userId: string | undefined, storeId: string | null | undefined) {
  if (!userId) return [];
  if (!isLive) return mock.myOrders.map((o) => ({ ...o, id: o.number }));
  const cols = 'id, number, listing_snapshot, total, status, created_at, buyer_id, store_id';
  const [buy, sell] = await Promise.all([
    db().from('orders').select(cols).eq('buyer_id', userId).order('created_at', { ascending: false }).limit(50),
    storeId ? db().from('orders').select(cols).eq('store_id', storeId).order('created_at', { ascending: false }).limit(50)
            : Promise.resolve({ data: [] as OrderDb[], error: null }),
  ]);
  if (buy.error) throw buy.error;
  return [...(buy.data ?? []).map((o) => toRow(o, 'buy')), ...((sell.data ?? []) as OrderDb[]).map((o) => toRow(o, 'sell'))];
}

export type OrderDetail = {
  id: string; number: string; title: string; subtitle: string; total: number; status: OrderStatus; isBuyer: boolean;
  image: Img; conversationId: string | null; deadline: string | null;
  timeline: { key: 'paid' | 'accepted' | 'delivered' | 'completed'; at: string | null; done: boolean }[];
};

export async function fetchOrder(number: string, userId: string | undefined): Promise<OrderDetail | null> {
  if (!userId) return null;
  if (!isLive) {
    const o = mock.order;
    return {
      id: o.number, number: o.number, title: o.title, subtitle: o.subtitle, total: o.total, status: 'delivered', isBuyer: true,
      image: require('../../assets/x/chest-sm.png'), conversationId: 'c1',
      deadline: new Date(Date.now() + o.autoConfirmSeconds * 1000).toISOString(), timeline: [...o.timeline],
    };
  }
  const { data, error } = await db().from('orders').select('*').eq('number', number).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const o = data as OrderDb;
  const deadline = o.status === 'paid' ? o.accept_deadline : o.status === 'delivered' ? o.auto_complete_at : null;
  return {
    id: o.id, number: o.number, title: o.listing_snapshot?.title ?? 'طلب', subtitle: o.listing_snapshot?.store_name ?? '',
    total: Number(o.total), status: o.status, isBuyer: o.buyer_id === userId,
    image: mediaUrl(null, o.listing_snapshot?.category), conversationId: o.conversation_id, deadline,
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
export const confirmOrder = (id: string) => rpc('buyer_confirm_order', { p_order_id: id });
export const cancelOrder = (id: string) => rpc('buyer_cancel_order', { p_order_id: id });
export const acceptOrder = (id: string) => rpc('seller_accept_order', { p_order_id: id });
export const declineOrder = (id: string) => rpc('seller_decline_order', { p_order_id: id });
export const markDelivered = (id: string, proof: string[]) => rpc('seller_mark_delivered', { p_order_id: id, p_proof_paths: proof });
export const openDispute = (id: string, reason: string) => rpc('open_dispute', { p_order_id: id, p_reason: reason, p_evidence_paths: [] });

export async function orderIdByNumber(number: string): Promise<string | null> {
  if (!isLive) return number;
  const { data } = await db().from('orders').select('id').eq('number', number).maybeSingle();
  return data?.id ?? null;
}

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------
export async function fetchConversations(userId: string | undefined): Promise<Conversation[]> {
  if (!userId) return [];
  if (!isLive) return mock.conversations;
  const { data, error } = await db().from('conversations')
    .select('id, buyer_id, last_message_at, created_at, store:stores(name, owner_id), buyer:profiles!conversations_buyer_id_fkey(display_name)')
    .order('last_message_at', { ascending: false, nullsFirst: false }).limit(50);
  if (error) throw error;
  const ids = (data ?? []).map((c) => c.id);
  const lastByConv: Record<string, string> = {};
  if (ids.length) {
    const { data: msgs } = await db().from('messages').select('conversation_id, body, id').in('conversation_id', ids).order('id', { ascending: false }).limit(200);
    for (const m of msgs ?? []) if (!lastByConv[m.conversation_id]) lastByConv[m.conversation_id] = m.body ?? '📷';
  }
  return (data ?? []).map((c: Record<string, any>) => {
    const iAmBuyer = c.buyer_id === userId;
    return {
      id: c.id, name: iAmBuyer ? c.store?.name : c.buyer?.display_name ?? 'مشتري', last: lastByConv[c.id] ?? '',
      when: ago(c.last_message_at ?? c.created_at), unread: 0, online: false, image: storeArt,
    };
  });
}

export async function fetchMessages(conversationId: string, userId: string | undefined): Promise<ChatMessage[]> {
  if (!userId) return [];
  if (!isLive) return mock.chatMessages;
  const { data, error } = await db().from('messages').select('id, sender_id, body, created_at')
    .eq('conversation_id', conversationId).order('id', { ascending: true }).limit(200);
  if (error) throw error;
  return (data ?? []).map((m) => ({ id: String(m.id), mine: m.sender_id === userId, body: m.body ?? '📷', at: clock(m.created_at) ?? '' }));
}

export async function sendMessage(conversationId: string, body: string) {
  const { error } = await db().from('messages').insert({ conversation_id: conversationId, body });
  if (error) throw error;
}

export function subscribeMessages(conversationId: string, onNew: () => void) {
  if (!supabase) return () => {};
  const ch = supabase.channel(`messages:${conversationId}`)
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

export async function createListing(p: {
  storeId: string; categorySlug: string; title: string; price: number; description?: string;
  specs?: { rank: Rank; level: number; collection: number; xSuits: number; guns: number };
}) {
  const cat = await categoryId(p.categorySlug);
  const { data, error } = await db().from('listings').insert({
    store_id: p.storeId, category_id: cat, title: p.title, price_usdt: p.price, description: p.description ?? null, status: 'draft',
  }).select('id').single();
  if (error) throw error;
  if (p.specs) {
    const { error: e2 } = await db().from('account_specs').insert({
      listing_id: data.id, account_level: p.specs.level, collection_level: p.specs.collection, highest_rank: p.specs.rank,
      x_suits: p.specs.xSuits, upgradable_guns: p.specs.guns, link_email: 'changeable', link_phone: 'changeable',
      link_facebook: 'none', link_twitter: 'none', third_link_free: true,
    });
    if (e2) throw e2;
  }
  const { error: e3 } = await db().from('listings').update({ status: 'active' }).eq('id', data.id);
  if (e3) throw e3;
  return data.id as string;
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------
export async function fetchAdminQueues() {
  if (!isLive) return mock.adminQueues;
  const [t, w, d, l] = await Promise.all([
    db().from('topups').select('id, reference, amount, local_method, transfer_ref, sender_name, created_at').eq('status', 'pending').order('created_at'),
    db().from('withdrawals').select('id, reference, amount, destination, created_at, user:profiles(display_name)').eq('status', 'pending').order('created_at'),
    db().from('orders').select('id, number, dispute_reason, total, disputed_at').eq('status', 'disputed').order('disputed_at'),
    db().from('orders').select('id, number, total, listing_snapshot, created_at').gte('total', 1000).in('status', ['paid', 'accepted', 'delivered']).order('created_at', { ascending: false }),
  ]);
  return {
    topups: (t.data ?? []).map((x: Record<string, any>) => ({ id: x.id, user: x.sender_name ?? '', method: x.local_method ?? '', amount: Number(x.amount), ref: x.transfer_ref ?? x.reference, when: ago(x.created_at) })),
    withdrawals: (w.data ?? []).map((x: Record<string, any>) => ({ id: x.id, user: x.user?.display_name ?? '', amount: Number(x.amount), address: `${String(x.destination).slice(0, 6)}...${String(x.destination).slice(-5)}`, when: ago(x.created_at) })),
    disputes: (d.data ?? []).map((x: Record<string, any>) => ({ id: x.id, order: x.number, reason: x.dispute_reason ?? '', amount: Number(x.total), when: ago(x.disputed_at) })),
    largeOrders: (l.data ?? []).map((x: Record<string, any>) => ({ id: x.id, order: x.number, amount: Number(x.total), title: x.listing_snapshot?.title ?? '', when: ago(x.created_at) })),
  };
}

export const decideWithdrawal = (id: string, paid: boolean, txRef?: string) =>
  rpc('admin_decide_withdrawal', { p_withdrawal_id: id, p_paid: paid, p_tx_ref: txRef ?? null, p_reason: paid ? null : 'رفض من الإدارة' });
export const resolveDispute = (id: string, refund: number, note: string) =>
  rpc('admin_resolve_dispute', { p_order_id: id, p_refund: refund, p_note: note });
export const reviewTopup = (id: string, approve: boolean) =>
  rpc('admin_review_topup', { p_topup_id: id, p_approve: approve, p_reason: approve ? null : 'ما وصل التحويل' });

// ---------------------------------------------------------------------------
// Stores
// ---------------------------------------------------------------------------
export type StoreCard = { id: string; name: string; rating: number; reviews: string; deals: number; verified: boolean; image: Img };

export async function fetchTopStores(): Promise<StoreCard[]> {
  if (!isLive) return mock.featuredStores.map((s) => ({ ...s, deals: 1284, verified: true }));
  const { data, error } = await db().from('stores').select('id, name, tier, rating_weighted, reviews_count, completed_deals')
    .eq('status', 'active').order('completed_deals', { ascending: false }).limit(5);
  if (error) throw error;
  return (data ?? []).map((s) => ({
    id: s.id, name: s.name, rating: Number(s.rating_weighted ?? 0), reviews: String(s.reviews_count ?? 0),
    deals: s.completed_deals ?? 0, verified: s.tier !== 'new', image: storeArt,
  }));
}

export async function fetchStore(id: string): Promise<{ store: StoreCard | null; listings: AccountListing[] }> {
  if (!isLive) {
    const s = mock.featuredStores[0];
    return { store: { ...s, deals: 1284, verified: true }, listings: mock.accountListings.filter((a) => a.store === s.name) };
  }
  const { data: s, error } = await db().from('stores').select('id, name, tier, rating_weighted, reviews_count, completed_deals').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!s) return { store: null, listings: [] };
  const { data: ls } = await db().from('listings')
    .select('id, title, price_usdt, cover_path, category:categories(slug), specs:account_specs(account_level, collection_level, highest_rank, x_suits, upgradable_guns, popularity)')
    .eq('store_id', id).eq('status', 'active').order('published_at', { ascending: false }).limit(40);
  return {
    store: { id: s.id, name: s.name, rating: Number(s.rating_weighted ?? 0), reviews: String(s.reviews_count ?? 0), deals: s.completed_deals ?? 0, verified: s.tier !== 'new', image: storeArt },
    listings: (ls ?? []).map((l: Record<string, any>) => {
      const sp = Array.isArray(l.specs) ? l.specs[0] : l.specs;
      return {
        id: l.id, title: l.title, price: Number(l.price_usdt), level: sp?.account_level ?? 0, collection: sp?.collection_level ?? 0,
        rank: (sp?.highest_rank ?? 'ace') as Rank, xSuits: sp?.x_suits ?? 0, upgradedGuns: sp?.upgradable_guns ?? 0,
        popularity: Number(sp?.popularity ?? 0), image: mediaUrl(l.cover_path, l.category?.slug) as never, store: s.name, verified: s.tier !== 'new',
      };
    }),
  };
}

export type Application = { id: string; name: string; slug: string; kinds: string[]; when: string };
export async function fetchApplications(): Promise<Application[]> {
  if (!isLive) return [{ id: 'a1', name: 'متجر الصقر', slug: 'saqr', kinds: ['account', 'uc'], when: 'قبل ساعة' }];
  const { data, error } = await db().from('store_applications').select('id, store_name, requested_slug, categories, created_at')
    .eq('status', 'pending').order('created_at');
  if (error) throw error;
  return (data ?? []).map((a) => ({ id: a.id, name: a.store_name, slug: a.requested_slug, kinds: a.categories, when: ago(a.created_at) }));
}
export const reviewApplication = (id: string, approve: boolean) =>
  rpc('admin_review_application', { p_application_id: id, p_approve: approve, p_note: null });
