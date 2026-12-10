// Demo data for the design review. Replaced by Supabase queries when the backend is connected.
// Local assets resolve to numeric module ids.
type ImageSourcePropType = number;

export type CategoryKey = 'accounts' | 'uc' | 'popularity' | 'skins' | 'services' | 'metro' | 'passes' | 'more';

export const categoryIcons: Record<CategoryKey, ImageSourcePropType> = {
  accounts: require('../../assets/img/l3.webp'),
  uc: require('../../assets/ic/uc.webp'),
  popularity: require('../../assets/ic/pop.webp'),
  skins: require('../../assets/ic/skins.webp'),
  services: require('../../assets/ic/svc.webp'),
  metro: require('../../assets/ic/metro.webp'),
  passes: require('../../assets/ic/gem.webp'),
  more: require('../../assets/ic/box.webp'),
};

export const categoryOrder: CategoryKey[] = ['accounts', 'uc', 'popularity', 'skins', 'services', 'metro', 'passes', 'more'];

export type LedgerItem = { id: string; title: string; when: string; amount: number; icon: 'uc' | 'sale' | 'skin' | 'topup' };
export const wallet = {
  available: 245.75,
  escrow: 24,
  pending: 0,
  ledger: [
    { id: '1', title: 'شراء شدات', when: '2026/12/10 - 14:32', amount: -25, icon: 'uc' },
    { id: '2', title: 'إيراد من بيع حساب', when: '2026/12/09 - 20:17', amount: 120, icon: 'sale' },
    { id: '3', title: 'شراء سكنات', when: '2026/12/08 - 16:20', amount: -18.5, icon: 'skin' },
  ] as LedgerItem[],
};

export type PopularityPack = { id: string; title: string; price: number; image: ImageSourcePropType };
export const popularityPacks: PopularityPack[] = [
  { id: 'heli', title: 'هليكوبتر ذهبية', price: 49.99, image: require('../../assets/img/pop-heli.webp') },
  { id: 'car', title: 'سيارة رياضية', price: 39.99, image: require('../../assets/img/pop-car.webp') },
  { id: 'jet', title: 'طائرة خاصة', price: 59.99, image: require('../../assets/img/pop-jet.webp') },
];

export const order = {
  number: 'INZ-482915',
  status: 'accepted' as const,
  title: 'هليكوبتر ذهبية • ١٢٥ ألف شعبية',
  store: 'متجر الأسطورة',
  total: 49.99,
  etaSeconds: 4 * 60 + 12,
  timeline: [
    { key: 'paid', at: '14:28' },
    { key: 'accepted', at: '14:30' },
    { key: 'delivered', at: null },
  ] as const,
};

export const agents = [
  { id: 'jo1', name: 'وكيل عمّان', country: 'الأردن', methods: ['كليك', 'زين كاش'], fee: 1, online: true },
  { id: 'eg1', name: 'وكيل القاهرة', country: 'مصر', methods: ['فودافون كاش', 'إنستاباي'], fee: 1.5, online: true },
  { id: 'sa1', name: 'وكيل الرياض', country: 'السعودية', methods: ['STC Pay'], fee: 1, online: false },
];

export const usdtAddress = 'TQ8f7eK3mP2vX9aZ4hN6bW1cR5tY8uJ9zMv2Q';
