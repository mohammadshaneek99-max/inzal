import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { fetchMetroCounts, fetchMetroItems, searchCatalog, type CatalogItem, type MetroItem } from '../../data/api';
import { emptyFilters, sorts, type CatalogFilters, type Sort } from '../../data/filters';
import {
  hasSkins, metroImage, sectionArt, traitsByKind, variantKeys, variantInfo, weaponClasses,
  type MetroKindKey, type MetroVariant, type WeaponClass,
} from '../../data/metro';
import { useCurrency } from '../../lib/currency';
import { STORE_EDITION } from '../../lib/edition';
import { usePaged } from '../../lib/usePaged';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { Chip, EmptyState, LoadMore } from '../kit';
import { InstantSupportTag, ListingCard } from '../ListingCard';
import { SkeletonGrid } from '../Skeleton';
import { Label, Screen, ScreenHeader, SectionTitle, Tap, money } from '../ui';
import { MetroCard, StashArt } from './MetroBits';
import { dirIcon } from '../../lib/rtl';

type Section = 'weapons' | 'armor' | 'helmet' | 'backpack' | 'stash';
const metroSorts: { key: Sort; label: string }[] = [...sorts.filter((s) => s.key !== 'rating'), { key: 'strong', label: 'الأقوى' }];

/**
 * Metro Royale, browsed the way players think about it: pick a section (weapons by class, armor,
 * helmets, backpacks, whole stashes), then an item, then compare every seller's
 * offer for it by skin, number of traits and price. Each step is a route, so «back» just works.
 */
export function MetroBrowse() {
  const p = useLocalSearchParams<{ section?: Section; cls?: WeaponClass; item?: string }>();
  const { data: items } = useQuery(() => fetchMetroItems(), [] as MetroItem[]);
  const go = (params: Record<string, string>) => router.push({ pathname: '/category/[slug]', params: { slug: 'metro', ...params } });

  if (p.item) return <MetroItemListings item={items.find((i) => i.key === p.item) ?? null} itemKey={p.item} />;
  if (p.section === 'weapons') return <WeaponGrid items={items} cls={p.cls ?? 'ar'} onPick={(k) => go({ section: 'weapons', item: k })} />;
  if (p.section === 'stash') return <SubcategoryListings section="stash" />;
  if (p.section === 'armor' || p.section === 'helmet' || p.section === 'backpack') {
    return <MetroItemListings item={items.find((i) => i.key === p.section) ?? null} itemKey={p.section} />;
  }
  return <MetroHome items={items} onOpen={(s) => go({ section: s })} onItem={(k) => go({ section: 'weapons', item: k })} />;
}

function MetroHome({ items, onOpen, onItem }: { items: MetroItem[]; onOpen: (s: Section) => void; onItem: (key: string) => void }) {
  useCurrency();
  // Every item that has offers right now, by name, most offered first: it fills itself from the listings.
  const { data: counts } = useQuery(fetchMetroCounts, {} as Record<string, { n: number; min: number }>);
  const onOffer = items.filter((i) => counts[i.key]?.n).sort((a, b) => counts[b.key].n - counts[a.key].n);
  const tiles: { key: Section; label: string; art: number | null; hint: string }[] = [
    { key: 'weapons', label: 'الأسلحة', art: sectionArt.weapons, hint: 'كل الأسلحة الذهبية' },
    { key: 'armor', label: 'الدروع', art: sectionArt.armor, hint: 'جبهة حديدية، كوبرا، مرقّعة' },
    { key: 'helmet', label: 'الخوذ', art: sectionArt.helmets, hint: 'جبهة حديدية، كوبرا، مرقّعة' },
    { key: 'backpack', label: 'الحقائب', art: sectionArt.backpacks, hint: 'بحسب الميزات' },
  ];
  return (
    <Screen>
      <ScreenHeader title="مترو رويال" />
      <View style={styles.tiles}>
        {tiles.map((t) => (
          <Pressable key={t.key} accessibilityRole="button" accessibilityLabel={t.label} onPress={() => onOpen(t.key)}
            style={({ pressed }) => [styles.tileWrap, pressed && { opacity: 0.85 }]}>
            <View style={styles.tile}>
              <View style={styles.tileArt}>{t.art != null && <Image source={t.art} style={{ width: '86%', height: '86%' }} contentFit="contain" />}</View>
              <Label size={16} weight="heavy">{t.label}</Label>
              <Label size={11} color={colors.muted}>{t.hint}</Label>
            </View>
          </Pressable>
        ))}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="مخزون كامل" onPress={() => onOpen('stash')}
        style={({ pressed }) => [styles.wide, pressed && { opacity: 0.85 }]}>
        <StashArt size={84} />
        <View style={{ flex: 1, gap: 4 }}>
          <Label size={17} weight="heavy">مخزون كامل</Label>
          <Label size={12} color={colors.textSoft}>{STORE_EDITION ? 'مخزون لاعب كامل في إعلان واحد: أسلحة ودروع وخوذ وحقائب.' : 'اشترِ مخزون لاعب كاملاً في صفقة واحدة: أسلحة ودروع وخوذ وحقائب.'}</Label>
        </View>
        <Ionicons name={dirIcon('chevron-back')} size={20} color={colors.muted} />
      </Pressable>
      {!STORE_EDITION && <Tap label="كونكر مترو" onPress={() => router.push({ pathname: '/category/[slug]', params: { slug: 'conqueror', sub: 'conq_metro' } })}
        style={styles.wide} scaleTo={0.98}>
        <View style={styles.carryIcon}><Image source={require('../../../assets/x/n_conqueror.png')} style={{ width: 62, height: 62 }} contentFit="contain" /></View>
        <View style={{ flex: 1, gap: 4 }}>
          <Label size={17} weight="heavy">كونكر مترو</Label>
          <Label size={12} color={colors.textSoft}>رفع تصنيف مترو رويال وتوب مترو، عن طريق بائعين موثّقين.</Label>
        </View>
        <Ionicons name={dirIcon('chevron-back')} size={20} color={colors.muted} />
      </Tap>}

      <SectionTitle title="المتوفر الآن" />
      {onOffer.length === 0 ? <Label size={13} color={colors.muted}>عند عرض أي غرض يظهر هنا باسمه.</Label> : (
        <View style={styles.named}>
          {onOffer.map((i, idx) => {
            const pic = metroImage(i.key, 'cobra');
            return (
              <Tap key={i.key} label={`${i.name}، ${counts[i.key].n} عرض`} onPress={() => onItem(i.key)} scaleTo={0.98}
                style={[styles.namedRow, idx > 0 && styles.namedLine]}>
                <View style={styles.namedArt}>
                  {pic != null ? <Image source={pic} style={{ width: '88%', height: '88%' }} contentFit="contain" />
                    : <Ionicons name="cube-outline" size={20} color={colors.icon} />}
                </View>
                <Label size={15} weight="bold" numberOfLines={1} style={{ flexShrink: 1 }}>{i.name}</Label>
                <View style={{ flex: 1 }} />
                <Label size={12} color={colors.textSoft}>{STORE_EDITION ? `${counts[i.key].n} عرض` : `${counts[i.key].n} عرض • من ${money(counts[i.key].min)}`}</Label>
                <Ionicons name={dirIcon('chevron-back')} size={18} color={colors.muted} />
              </Tap>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

function WeaponGrid({ items, cls, onPick }: { items: MetroItem[]; cls: WeaponClass; onPick: (key: string) => void }) {
  useCurrency();
  const { data: counts } = useQuery(fetchMetroCounts, {} as Record<string, { n: number; min: number }>);
  const [current, setCurrent] = useState<WeaponClass>(cls);
  const list = items.filter((i) => i.kind === 'weapon' && i.weaponClass === current);
  return (
    <Screen>
      <ScreenHeader title="الأسلحة" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rowScroll} contentContainerStyle={styles.rowContent}>
        {weaponClasses.map((c) => <Chip key={c.key} label={c.label} active={current === c.key} onPress={() => setCurrent(c.key)} />)}
      </ScrollView>
      <View style={styles.weaponGrid}>
        {list.map((w) => {
          const c = counts[w.key];
          const pic = metroImage(w.key, 'cobra');
          return (
            <Pressable key={w.key} accessibilityRole="button" accessibilityLabel={`${w.name}${c ? `، ${c.n} عرض` : ''}`}
              onPress={() => onPick(w.key)} style={({ pressed }) => [styles.weaponCell, pressed && { opacity: 0.85 }]}>
              <View style={styles.weapon}>
                <View style={styles.weaponArt}>
                  {pic != null ? <Image source={pic} style={{ width: '90%', height: '90%' }} contentFit="contain" />
                    : <Ionicons name="image-outline" size={28} color={colors.lineStrong} />}
                </View>
                <Label size={14} weight="heavy" align="center" numberOfLines={1}>{w.name}</Label>
                <Label size={11} color={c ? colors.textSoft : colors.muted} align="center">
                  {c ? (STORE_EDITION ? `${c.n} عرض` : `${c.n} عرض • من ${money(c.min)}`) : 'لا توجد عروض'}
                </Label>
              </View>
            </Pressable>
          );
        })}
      </View>
      {list.length === 0 && <EmptyState text="لا توجد أسلحة من هذا النوع بعد" icon="cube-outline" />}
    </Screen>
  );
}

/** Every seller's offer for one item, with skin, trait and sort filters. */
function MetroItemListings({ item, itemKey }: { item: MetroItem | null; itemKey: string }) {
  const kind = (item?.kind ?? (itemKey === 'armor' || itemKey === 'helmet' || itemKey === 'backpack' ? itemKey : 'weapon')) as MetroKindKey;
  const [f, setF] = useState<CatalogFilters>({ ...emptyFilters, subcategory: 'gear', metroItem: itemKey });
  const { items: rows, loading, hasMore, loadMore } = usePaged<CatalogItem>((o, l) => searchCatalog('metro', f, o, l), [f], (r) => r.id, 20);
  const traits = traitsByKind[kind] ?? [];
  const title = item?.name ?? '';
  const header = useMemo(() => metroImage(itemKey, f.metroVariant ?? 'cobra'), [itemKey, f.metroVariant]);
  const toggleTrait = (t: string) => setF((x) => {
    const cur = x.metroTraits ?? [];
    return { ...x, metroTraits: cur.includes(t) ? cur.filter((y) => y !== t) : [...cur, t] };
  });
  return (
    <Screen>
      <ScreenHeader title={title} />
      {header != null && (
        <View style={styles.hero}>
          <Image source={header} style={{ width: '70%', height: '90%' }} contentFit="contain" transition={200} />
        </View>
      )}
      {hasSkins(kind) && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rowScroll} contentContainerStyle={styles.rowContent}>
          <Chip label="كل النسخ" active={!f.metroVariant} onPress={() => setF((x) => ({ ...x, metroVariant: undefined }))} />
          {variantKeys.map((v: MetroVariant) => (
            <Chip key={v} label={variantInfo[v].label} active={f.metroVariant === v}
              onPress={() => setF((x) => ({ ...x, metroVariant: x.metroVariant === v ? undefined : v }))} />
          ))}
        </ScrollView>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rowScroll} contentContainerStyle={styles.rowContent}>
        {[1, 2, 3, 4].map((n) => (
          <Chip key={n} label={n === 4 ? '★★★★ كاملة' : `${'★'.repeat(n)} وأكثر`} active={f.metroTraitsMin === n}
            onPress={() => setF((x) => ({ ...x, metroTraitsMin: x.metroTraitsMin === n ? undefined : n }))} />
        ))}
      </ScrollView>
      {traits.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rowScroll} contentContainerStyle={styles.rowContent}>
          {traits.map((t) => <Chip key={t.key} label={t.label} icon="star" active={!!f.metroTraits?.includes(t.key)} onPress={() => toggleTrait(t.key)} />)}
        </ScrollView>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.rowScroll, { marginBottom: space(3) }]} contentContainerStyle={styles.rowContent}>
        {metroSorts.map((s) => <Chip key={s.key} label={s.label} active={f.sort === s.key} onPress={() => setF((x) => ({ ...x, sort: s.key }))} />)}
      </ScrollView>
      <View style={styles.grid}>
        {rows.map((r) => <View key={r.id} style={styles.cell}><MetroCard item={r} /></View>)}
      </View>
      {loading && rows.length === 0 && <SkeletonGrid />}
      <LoadMore hasMore={hasMore} loading={loading && rows.length > 0} onPress={loadMore} />
      {!loading && rows.length === 0 && <EmptyState text="لا توجد عروض بهذه المواصفات. أزل أحد المرشّحات." icon="search-outline" />}
    </Screen>
  );
}

function SubcategoryListings({ section }: { section: 'stash' }) {
  const [sort, setSort] = useState<Sort>('new');
  const f = useMemo<CatalogFilters>(() => ({ ...emptyFilters, subcategory: section, sort }), [section, sort]);
  const { items: rows, loading, hasMore, loadMore } = usePaged<CatalogItem>((o, l) => searchCatalog('metro', f, o, l), [f], (r) => r.id, 20);
  return (
    <Screen>
      <ScreenHeader title={section === 'stash' ? 'مخزون كامل' : 'تجميع ومرافقة'} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.rowScroll, { marginBottom: space(3) }]} contentContainerStyle={styles.rowContent}>
        {sorts.filter((s) => s.key !== 'rating').map((s) => <Chip key={s.key} label={s.label} active={sort === s.key} onPress={() => setSort(s.key)} />)}
      </ScrollView>
      <View style={styles.grid}>
        {rows.map((r) => (
          <View key={r.id} style={styles.cell}>
            {section === 'stash' ? <MetroCard item={r} /> : <ListingCard item={r} width="100%" extra={r.instant ? <InstantSupportTag /> : undefined} />}
          </View>
        ))}
      </View>
      {loading && rows.length === 0 && <SkeletonGrid />}
      <LoadMore hasMore={hasMore} loading={loading && rows.length > 0} onPress={loadMore} />
      {!loading && rows.length === 0 && <EmptyState text="لا توجد عروض حالياً" icon="cube-outline" />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5) },
  tileWrap: { width: '50%', padding: space(1.5) },
  tile: {
    backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line,
    borderBottomWidth: 3, borderBottomColor: colors.primary, padding: space(3), gap: 2, alignItems: 'center',
  },
  tileArt: { width: '100%', height: 110, alignItems: 'center', justifyContent: 'center' },
  wide: {
    flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(3), padding: space(3),
    backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line,
    borderBottomWidth: 3, borderBottomColor: colors.primary,
  },
  named: { borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  namedRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 60, paddingHorizontal: space(3) },
  namedLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  namedArt: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  carryIcon: { width: 84, height: 84, borderRadius: radius.lg, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  rowScroll: { marginHorizontal: -space(4), marginTop: space(3) },
  rowContent: { gap: space(2), paddingHorizontal: space(4) },
  weaponGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5), marginTop: space(3) },
  weaponCell: { width: '33.333%', padding: space(1.5) },
  weapon: {
    backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line,
    borderBottomWidth: 3, borderBottomColor: colors.primary, padding: space(2), gap: 2,
  },
  weaponArt: { height: 84, alignItems: 'center', justifyContent: 'center' },
  hero: {
    height: 170, marginTop: space(1), borderRadius: radius.lg, backgroundColor: colors.surfaceRaised,
    alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: colors.primary,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5) },
  cell: { width: '50%', padding: space(1.5) },
});
