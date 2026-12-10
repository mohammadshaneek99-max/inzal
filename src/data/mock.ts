// Demo data for the design review. Replaced by Supabase queries when the backend is connected.
// Local assets resolve to numeric module ids.
type ImageSourcePropType = number;

export type CategoryKey = 'accounts' | 'uc' | 'popularity' | 'skins' | 'services' | 'passes' | 'metro' | 'xsuits';

export const categoryIcons: Record<CategoryKey, ImageSourcePropType> = {
  accounts: require('../../assets/x/acc.png'),
  uc: require('../../assets/x/uc.png'),
  popularity: require('../../assets/x/pop.png'),
  skins: require('../../assets/x/skins.png'),
  services: require('../../assets/x/svc.png'),
  passes: require('../../assets/x/rp.png'),
  metro: require('../../assets/x/metro.png'),
  xsuits: require('../../assets/x/xsuit.png'),
};

// Read right to left: first row حسابات … سكنات, second row خدمات … بدلات X.
export const categoryOrder: CategoryKey[] = ['accounts', 'uc', 'popularity', 'skins', 'services', 'passes', 'metro', 'xsuits'];

export const featuredStores = [
  { id: 'nakhba', name: 'متجر النخبة', rating: 4.9, reviews: '12.5K', online: true, image: require('../../assets/x/shop.png') as ImageSourcePropType },
];

export const offers = [
  { id: 'uc-deal', title: 'شدات بخصم خاص', price: 19.99, was: 29.99, image: require('../../assets/x/promo.png') as ImageSourcePropType },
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

export type PopularityPack = { id: string; title: string; price: number; image: ImageSourcePropType };
export const popularityPacks: PopularityPack[] = [
  { id: 'heli', title: 'هليكوبتر ذهبية', price: 49.99, image: require('../../assets/img/pop-heli.webp') },
  { id: 'car', title: 'سيارة رياضية', price: 39.99, image: require('../../assets/img/pop-car.webp') },
  { id: 'jet', title: 'طائرة خاصة', price: 59.99, image: require('../../assets/img/pop-jet.webp') },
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
