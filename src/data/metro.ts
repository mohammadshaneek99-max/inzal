// Metro Royale catalogue for the app: item pictures per skin, weapon classes, skins, traits and
// rarity colours. Keys match the database (metro_items.key, listings.metro_variant / metro_traits /
// metro_rarity, private.metro_trait_ok), so they must not change; labels can.
type ImageSourcePropType = number;

export type MetroVariant = 'iron_front' | 'cobra' | 'plain';
export type MetroRarity = 'gold' | 'red' | 'purple';
export type MetroKindKey = 'weapon' | 'armor' | 'helmet' | 'backpack' | 'melee' | 'other';
export type WeaponClass = 'ar' | 'smg' | 'sniper' | 'dmr' | 'lmg' | 'shotgun' | 'special';

type Skins = Partial<Record<'iron' | 'cobra' | 'plain', number>>;
/** Bundled pictures, so the grid shows instantly and works offline. */
const images: Record<string, Skins> = {
  ace32: { cobra: require('../../assets/metro/ace32_cobra.webp'), iron: require('../../assets/metro/ace32_iron.webp'), plain: require('../../assets/metro/ace32_plain.webp') },
  air_rifle: { plain: require('../../assets/metro/air_rifle_plain.webp') },
  akm: { cobra: require('../../assets/metro/akm_cobra.webp'), iron: require('../../assets/metro/akm_iron.webp'), plain: require('../../assets/metro/akm_plain.webp') },
  amr: { cobra: require('../../assets/metro/amr_cobra.webp'), iron: require('../../assets/metro/amr_iron.webp'), plain: require('../../assets/metro/amr_plain.webp') },
  armor: { cobra: require('../../assets/metro/armor_cobra.webp'), iron: require('../../assets/metro/armor_iron.webp'), plain: require('../../assets/metro/armor_plain.webp') },
  asm_abakan: { cobra: require('../../assets/metro/asm_abakan_cobra.webp'), iron: require('../../assets/metro/asm_abakan_iron.webp'), plain: require('../../assets/metro/asm_abakan_plain.webp') },
  aug: { cobra: require('../../assets/metro/aug_cobra.webp'), iron: require('../../assets/metro/aug_iron.webp'), plain: require('../../assets/metro/aug_plain.webp') },
  awm: { cobra: require('../../assets/metro/awm_cobra.webp'), iron: require('../../assets/metro/awm_iron.webp'), plain: require('../../assets/metro/awm_plain.webp') },
  backpack: { plain: require('../../assets/metro/backpack_plain.webp') },
  dbs: { cobra: require('../../assets/metro/dbs_cobra.webp'), iron: require('../../assets/metro/dbs_iron.webp'), plain: require('../../assets/metro/dbs_plain.webp') },
  famas: { cobra: require('../../assets/metro/famas_cobra.webp'), iron: require('../../assets/metro/famas_iron.webp'), plain: require('../../assets/metro/famas_plain.webp') },
  g36c: { cobra: require('../../assets/metro/g36c_cobra.webp'), iron: require('../../assets/metro/g36c_iron.webp'), plain: require('../../assets/metro/g36c_plain.webp') },
  groza: { cobra: require('../../assets/metro/groza_cobra.webp'), iron: require('../../assets/metro/groza_iron.webp'), plain: require('../../assets/metro/groza_plain.webp') },
  helmet: { cobra: require('../../assets/metro/helmet_cobra.webp'), iron: require('../../assets/metro/helmet_iron.webp'), plain: require('../../assets/metro/helmet_plain.webp') },
  honey_badger: { cobra: require('../../assets/metro/honey_badger_cobra.webp'), iron: require('../../assets/metro/honey_badger_iron.webp'), plain: require('../../assets/metro/honey_badger_plain.webp') },
  js9: { cobra: require('../../assets/metro/js9_cobra.webp'), iron: require('../../assets/metro/js9_iron.webp'), plain: require('../../assets/metro/js9_plain.webp') },
  m24: { cobra: require('../../assets/metro/m24_cobra.webp'), iron: require('../../assets/metro/m24_iron.webp'), plain: require('../../assets/metro/m24_plain.webp') },
  m249: { cobra: require('../../assets/metro/m249_cobra.webp'), iron: require('../../assets/metro/m249_iron.webp'), plain: require('../../assets/metro/m249_plain.webp') },
  m416: { cobra: require('../../assets/metro/m416_cobra.webp'), iron: require('../../assets/metro/m416_iron.webp'), plain: require('../../assets/metro/m416_plain.webp') },
  m762: { cobra: require('../../assets/metro/m762_cobra.webp'), iron: require('../../assets/metro/m762_iron.webp'), plain: require('../../assets/metro/m762_plain.webp') },
  mg3: { cobra: require('../../assets/metro/mg3_cobra.webp'), iron: require('../../assets/metro/mg3_iron.webp'), plain: require('../../assets/metro/mg3_plain.webp') },
  mk12: { cobra: require('../../assets/metro/mk12_cobra.webp'), iron: require('../../assets/metro/mk12_iron.webp'), plain: require('../../assets/metro/mk12_plain.webp') },
  mk14: { cobra: require('../../assets/metro/mk14_cobra.webp'), iron: require('../../assets/metro/mk14_iron.webp'), plain: require('../../assets/metro/mk14_plain.webp') },
  mp5k: { cobra: require('../../assets/metro/mp5k_cobra.webp'), iron: require('../../assets/metro/mp5k_iron.webp'), plain: require('../../assets/metro/mp5k_plain.webp') },
  p90: { cobra: require('../../assets/metro/p90_cobra.webp'), iron: require('../../assets/metro/p90_iron.webp'), plain: require('../../assets/metro/p90_plain.webp') },
  qbz: { cobra: require('../../assets/metro/qbz_cobra.webp'), iron: require('../../assets/metro/qbz_iron.webp'), plain: require('../../assets/metro/qbz_plain.webp') },
  s12k: { cobra: require('../../assets/metro/s12k_cobra.webp'), iron: require('../../assets/metro/s12k_iron.webp'), plain: require('../../assets/metro/s12k_plain.webp') },
  scar_l: { cobra: require('../../assets/metro/scar_l_cobra.webp'), iron: require('../../assets/metro/scar_l_iron.webp'), plain: require('../../assets/metro/scar_l_plain.webp') },
  sks: { cobra: require('../../assets/metro/sks_cobra.webp'), iron: require('../../assets/metro/sks_iron.webp'), plain: require('../../assets/metro/sks_plain.webp') },
  slr: { cobra: require('../../assets/metro/slr_cobra.webp'), iron: require('../../assets/metro/slr_iron.webp'), plain: require('../../assets/metro/slr_plain.webp') },
  uzi: { plain: require('../../assets/metro/uzi_plain.webp') },
  vector: { cobra: require('../../assets/metro/vector_cobra.webp'), iron: require('../../assets/metro/vector_iron.webp'), plain: require('../../assets/metro/vector_plain.webp') },
};

const skinFile: Record<MetroVariant, keyof Skins> = { iron_front: 'iron', cobra: 'cobra', plain: 'plain' };

/** The picture for an item in a given skin, falling back to any skin it has. */
export function metroImage(key: string | null | undefined, variant?: MetroVariant | null): ImageSourcePropType | null {
  const s = key ? images[key] : undefined;
  if (!s) return null;
  return (variant && s[skinFile[variant]]) ?? s.cobra ?? s.plain ?? s.iron ?? null;
}
export const hasMetroImage = (key: string) => !!images[key];

export const weaponClasses: { key: WeaponClass; label: string }[] = [
  { key: 'ar', label: 'بنادق هجومية' }, { key: 'smg', label: 'رشاشات خفيفة' }, { key: 'sniper', label: 'قناصات' },
  { key: 'dmr', label: 'بنادق الرماية' }, { key: 'lmg', label: 'رشاشات ثقيلة' }, { key: 'shotgun', label: 'بنادق الخرطوش' },
];

export const variantInfo: Record<MetroVariant, { label: string; color: string }> = {
  iron_front: { label: 'الجبهة الحديدية', color: '#4DA3FF' },
  cobra: { label: 'الكوبرا', color: '#F5B31B' },
  plain: { label: 'مرقّعة', color: '#E8E2D0' },
};
export const variantKeys: MetroVariant[] = ['iron_front', 'cobra', 'plain'];

export const rarityInfo: Record<MetroRarity, { label: string; color: string }> = {
  gold: { label: 'ذهبي', color: '#F5B31B' },
  red: { label: 'أحمر', color: '#FF4D4D' },
  purple: { label: 'بنفسجي', color: '#A66BFF' },
};
export const rarityKeys: MetroRarity[] = ['gold', 'red', 'purple'];

/** Special traits by item kind, as named in the game. Up to four on one item. */
export const MAX_TRAITS = 4;
export const traitsByKind: Partial<Record<MetroKindKey, { key: string; label: string }[]>> = {
  weapon: [
    { key: 'light_mag', label: 'مخزن ذخيرة خفيف' }, { key: 'ext_mag', label: 'مخزن ذخيرة موسّع' },
    { key: 'ap_rounds', label: 'رصاصة خارقة للدروع' }, { key: 'pierce_rounds', label: 'رصاصة ثاقبة للدروع' },
    { key: 'explosive_rounds', label: 'رصاصة متفجرة' }, { key: 'excellent_rounds', label: 'رصاصة رائعة' },
    { key: 'assembly', label: 'مادة التجميع' }, { key: 'modified_rifle', label: 'بندقية معدّلة' },
    { key: 'smart_scope', label: 'المصوّب الذكي' },
  ],
  armor: [
    { key: 'poison_resist', label: 'مادة مقاومة للسموم' }, { key: 'lead_lined', label: 'مادة مبطّنة بالرصاص' },
    { key: 'blast_resist', label: 'مادة مقاومة للانفجار' }, { key: 'fire_resist', label: 'مادة مقاومة للحريق' },
    { key: 'cushioning', label: 'مادة توسيد' }, { key: 'ergonomics', label: 'بيئة العمل' },
    { key: 'limb_armor', label: 'درع الأطراف' }, { key: 'durable', label: 'مادة متينة' },
    { key: 'thick', label: 'مادة سميكة' }, { key: 'protection_set', label: 'طقم الحماية' },
  ],
  helmet: [
    { key: 'protection_set', label: 'طقم الحماية' }, { key: 'tactical_lens', label: 'العدسة التكتيكية' },
    { key: 'durable', label: 'مادة متينة' }, { key: 'tactical_sonar', label: 'سونار تكتيكي' },
    { key: 'thick', label: 'مادة سميكة' },
  ],
  backpack: [
    { key: 'first_aid', label: 'طاقم الإسعافات الأولية' }, { key: 'encrypted', label: 'مقصورة مشفّرة' },
    { key: 'encrypted_adv', label: 'مقصورة مشفّرة متقدمة' }, { key: 'flexible', label: 'مقصورة مرنة' },
    { key: 'flexible_adv', label: 'مقصورة مرنة متقدمة' }, { key: 'loot_detector', label: 'كاشف الغنائم' },
  ],
};
const allTraits = Object.values(traitsByKind).flat();
export const traitLabel = (key: string) => allTraits.find((t) => t?.key === key)?.label ?? key;
export const hasSkins = (kind: string | null | undefined) => kind === 'weapon' || kind === 'armor' || kind === 'helmet';

/** What a «full stash» listing counts. */
export const stashFields: { key: 'weapons' | 'armor' | 'helmets' | 'backpacks' | 'mythic'; label: string; short: string }[] = [
  { key: 'weapons', label: 'أسلحة ذهبية', short: 'سلاح' }, { key: 'armor', label: 'دروع', short: 'درع' },
  { key: 'helmets', label: 'خوذ', short: 'خوذة' }, { key: 'backpacks', label: 'حقائب', short: 'حقيبة' },
  { key: 'mythic', label: 'ميثيك', short: 'ميثيك' },
];
export type MetroStash = Partial<Record<(typeof stashFields)[number]['key'], number>>;
export function stashSummary(s: MetroStash | null | undefined): string {
  if (!s) return '';
  return stashFields.filter((f) => (s[f.key] ?? 0) > 0).map((f) => `${s[f.key]} ${f.label}`).join(' • ');
}

/** Section pictures for the Metro home. */
export const sectionArt = {
  weapons: images.mk14?.cobra ?? null,
  armor: images.armor?.cobra ?? null,
  helmets: images.helmet?.cobra ?? null,
  backpacks: images.backpack?.plain ?? null,
};
