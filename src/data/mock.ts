// Demo data for the design review. Replaced by Supabase queries when the backend is connected.
// Local assets resolve to numeric module ids.
type ImageSourcePropType = number;

export type CategoryKey = 'accounts' | 'uc' | 'popularity' | 'cars' | 'services' | 'conqueror' | 'metro' | 'xsuits';

export const categoryIcons: Record<CategoryKey, ImageSourcePropType> = {
  accounts: require('../../assets/x/n_accounts.png'),
  uc: require('../../assets/x/n_uc.png'),
  popularity: require('../../assets/x/n_popularity.png'),
  cars: require('../../assets/x/n_cars.png'),
  services: require('../../assets/x/n_services.png'),
  conqueror: require('../../assets/x/n_conqueror.png'),
  metro: require('../../assets/x/n_metro.png'),
  xsuits: require('../../assets/x/n_xsuits.png'),
};

// Read right to left: first row حسابات … سيارات, second row خدمات … بدلات X.
export const categoryOrder: CategoryKey[] = ['accounts', 'uc', 'popularity', 'cars', 'services', 'conqueror', 'metro', 'xsuits'];

export const featuredStores = [
  { id: 'nakhba', name: 'متجر النخبة', rating: 4.9, reviews: '12.5K', online: true, image: require('../../assets/x/shop.png') as ImageSourcePropType },
];

export type Offer = { id: string; title: string; price: number; was?: number; image: ImageSourcePropType; href: string };
export const offers: Offer[] = [
  { id: 'xsuits', title: 'بدلات X أسطورية', price: 149.99, was: 189.99, image: require('../../assets/p/xsuits.webp'), href: '/category/xsuits' },
  { id: 'karambit', title: 'مخلب الميترو', price: 39.99, image: require('../../assets/p/karambit.webp'), href: '/category/metro' },
  { id: 'coop', title: 'كرت سيارة تعاون', price: 24.99, was: 29.99, image: require('../../assets/p/coop.webp'), href: '/category/cars' },
  { id: 'uc-deal', title: 'شدات بخصم خاص', price: 19.99, was: 29.99, image: require('../../assets/x/promo.png'), href: '/category/uc' },
];

export type LedgerItem = { id: string; title: string; when: string; amount: number; kind: 'topup' | 'purchase' };
export const wallet = {
  available: 245.75,
  escrow: 24,
  ledger: [
    { id: '1', title: 'شحن رصيد', when: 'منذ ساعة', amount: 50, kind: 'topup' },
    { id: '2', title: 'شراء حساب', when: 'منذ يوم', amount: -89.99, kind: 'purchase' },
    { id: '3', title: 'شحن رصيد', when: 'منذ 3 أيام', amount: 100, kind: 'topup' },
    { id: '4', title: 'شراء شدات', when: 'منذ 5 أيام', amount: -19.99, kind: 'purchase' },
  ] as LedgerItem[],
};

export type PopularityPack = { id: string; title: string; points: number; price: number; image: ImageSourcePropType };
// Demo prices only; real prices come from each store's listing.
export const popularityPacks: PopularityPack[] = [
  { id: 'jet', title: 'طائرة خاصة ذهبية', points: 500000, price: 109.99, image: require('../../assets/p/jet.webp') },
  { id: 'car', title: 'سيارة رياضية ذهبية', points: 400000, price: 99.99, image: require('../../assets/p/car.webp') },
  { id: 'heli', title: 'مروحية ذهبية', points: 225000, price: 86.99, image: require('../../assets/p/heli.webp') },
];

export const listing = {
  id: 'acc-7741',
  title: 'حساب مميز',
  level: 75,
  outfits: 52,
  upgradedGuns: 18,
  binding: 'بريد + هاتف',
  price: 89.99,
  store: featuredStores[0],
};

export const order = {
  number: 'INZ-482915',
  title: listing.title,
  subtitle: `المستوى ${listing.level}`,
  total: listing.price,
  autoConfirmSeconds: 59 * 60 + 12,
  timeline: [
    { key: 'paid', at: '10:24 م', done: true },
    { key: 'accepted', at: '10:30 م', done: true },
    { key: 'delivered', at: '11:05 م', done: true },
    { key: 'completed', at: null, done: false },
  ] as const,
};

export const agents = [
  { id: 'jo1', name: 'وكيل عمّان', country: 'الأردن', methods: ['كليك', 'زين كاش'], online: true },
  { id: 'eg1', name: 'وكيل القاهرة', country: 'مصر', methods: ['فودافون كاش', 'إنستاباي'], online: true },
  { id: 'sa1', name: 'وكيل الرياض', country: 'السعودية', methods: ['STC Pay'], online: false },
];

export const usdtAddress = 'TQ8f7hK2m9vYp4zR3nW6cB1xT5uJ8aZ4hN';

export const conquerorModes = [
  { id: 'classic', title: 'كونكر الكلاسيكي', sub: 'الوضع العادي، من أي رتبة لحد الكونكر', from: 79.99 },
  { id: 'ultimate', title: 'كونكر Ultimate Royale', sub: 'رفع رتبة الألتيميت رويال لحد الأسطوري', from: 99.99 },
];

export type Rank = 'conqueror' | 'ace_dominator' | 'ace_master' | 'ace' | 'crown' | 'diamond';
export const rankNames: Record<Rank, string> = {
  conqueror: 'كونكر', ace_dominator: 'إيس دومينيتر', ace_master: 'إيس ماستر', ace: 'إيس', crown: 'كراون', diamond: 'دايموند',
};

export type AccountListing = {
  id: string; title: string; price: number; level: number; collection: number; rank: Rank;
  xSuits: number; upgradedGuns: number; popularity: number; image: ImageSourcePropType; store: string; verified: boolean;
};
export const accountListings: AccountListing[] = [
  { id: 'acc-7741', title: 'حساب مميز', price: 89.99, level: 75, collection: 98, rank: 'conqueror', xSuits: 3, upgradedGuns: 18, popularity: 22_000_000, image: require('../../assets/x/chest-hero.png'), store: 'متجر النخبة', verified: true },
  { id: 'acc-7742', title: 'حساب بدلات X نادرة', price: 640, level: 82, collection: 140, rank: 'ace_dominator', xSuits: 7, upgradedGuns: 31, popularity: 5_400_000, image: require('../../assets/p/xsuits.webp'), store: 'متجر الأسطورة', verified: true },
  { id: 'acc-7743', title: 'حساب أسلحة مطورة', price: 215, level: 70, collection: 88, rank: 'ace_master', xSuits: 1, upgradedGuns: 24, popularity: 900_000, image: require('../../assets/p/karambit.webp'), store: 'متجر الصقر', verified: false },
  { id: 'acc-7744', title: 'حساب سيارات تعاون', price: 1250, level: 88, collection: 170, rank: 'conqueror', xSuits: 9, upgradedGuns: 40, popularity: 31_000_000, image: require('../../assets/p/coop.webp'), store: 'متجر النخبة', verified: true },
];

export type OrderStatus = 'paid' | 'accepted' | 'delivered' | 'completed' | 'disputed' | 'refunded' | 'cancelled';
export type OrderRow = { number: string; title: string; total: number; status: OrderStatus; when: string; image: ImageSourcePropType; side: 'buy' | 'sell' };
export const myOrders: OrderRow[] = [
  { number: 'INZ-482915', title: 'حساب مميز', total: 89.99, status: 'delivered', when: 'اليوم 11:05 م', image: require('../../assets/x/chest-sm.png'), side: 'buy' },
  { number: 'INZ-482771', title: 'مروحية ذهبية 225,000', total: 86.99, status: 'completed', when: 'أمس', image: require('../../assets/p/heli.webp'), side: 'buy' },
  { number: 'INZ-481940', title: 'شدات 660', total: 9.5, status: 'refunded', when: 'قبل 3 أيام', image: require('../../assets/x/promo.png'), side: 'buy' },
  { number: 'INZ-482990', title: 'رفع كونكر كلاسيكي', total: 79.99, status: 'paid', when: 'قبل 5 دقائق', image: require('../../assets/x/n_conqueror.png'), side: 'sell' },
  { number: 'INZ-482904', title: 'مخلب الميترو', total: 39.99, status: 'accepted', when: 'اليوم 9:40 م', image: require('../../assets/p/karambit.webp'), side: 'sell' },
];

export type Conversation = { id: string; name: string; last: string; when: string; unread: number; online: boolean; order?: string; image: ImageSourcePropType };
export const conversations: Conversation[] = [
  { id: 'c1', name: 'متجر النخبة', last: 'تم التسليم، تأكد من الحساب وأكّد الطلب', when: '11:06 م', unread: 2, online: true, order: 'INZ-482915', image: require('../../assets/x/shop.png') },
  { id: 'c2', name: 'متجر الأسطورة', last: 'البدلات كلها موجودة بالحساب', when: 'أمس', unread: 0, online: false, image: require('../../assets/x/chest-sm.png') },
  { id: 'c3', name: 'دعم إنزال', last: 'أهلًا، كيف بنقدر نساعدك؟', when: 'الإثنين', unread: 0, online: true, image: require('../../assets/icon.png') },
];
export type ChatMessage = { id: string; mine: boolean; body: string; at: string; system?: boolean };
export const chatMessages: ChatMessage[] = [
  { id: 'm0', mine: false, system: true, body: 'تم إنشاء الطلب INZ-482915 والمبلغ محجوز بأمان', at: '10:24 م' },
  { id: 'm1', mine: false, body: 'أهلًا، استلمت طلبك، بجهز الحساب هسه', at: '10:30 م' },
  { id: 'm2', mine: true, body: 'تمام، الربط على بريد وهاتف صح؟', at: '10:31 م' },
  { id: 'm3', mine: false, body: 'أيوا، رح أبعثلك بيانات الدخول هون بالمحادثة', at: '10:33 م' },
  { id: 'm4', mine: false, system: true, body: 'البائع سلّم الطلب. افحص الحساب وأكّد الاستلام', at: '11:05 م' },
  { id: 'm5', mine: false, body: 'تم التسليم، تأكد من الحساب وأكّد الطلب', at: '11:06 م' },
];

export const sellerStats = { pending: 312.4, available: 1840.25, ordersToday: 7, rating: 4.9, toAccept: 2 };

export const adminQueues = {
  topups: [
    { id: 't1', user: 'أبو خالد', method: 'كليك', amount: 50, ref: 'CLQ-88213', when: 'قبل 4 دقائق' },
    { id: 't2', user: 'Sniper_JO', method: 'زين كاش', amount: 25, ref: 'ZC-1102', when: 'قبل 12 دقيقة' },
  ],
  withdrawals: [{ id: 'w1', user: 'متجر النخبة', amount: 420, address: 'TQ8f...zMv2Q', when: 'قبل ساعة' }],
  disputes: [{ id: 'd1', order: 'INZ-481207', reason: 'الحساب انرجع بعد يومين', amount: 210, when: 'أمس' }],
  largeOrders: [{ id: 'l1', order: 'INZ-482950', amount: 1250, title: 'حساب سيارات تعاون', when: 'قبل 20 دقيقة' }],
};
