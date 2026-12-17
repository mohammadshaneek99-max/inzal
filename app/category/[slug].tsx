import { STORE_EDITION, sectionOnIos } from '../../src/lib/edition';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { FilterSheet } from '../../src/components/FilterSheet';
import { Chip, EmptyState, LoadMore } from '../../src/components/kit';
import { Countdown, InstantSupportTag, ListingCard } from '../../src/components/ListingCard';
import { Card, Label, Num, Screen, ScreenHeader, Tap } from '../../src/components/ui';
import { SearchBox } from '../../src/components/SearchBox';
import { fetchActiveSeason, fetchRareItems, fetchSectionStatus, searchCatalog, type CatalogItem, type RareItem } from '../../src/data/api';
import {
  activeFilterCount, subOptions, emptyFilters, hasAccountFilters, sorts, type CatalogFilters,
} from '../../src/data/filters';
import { sectionFor, sectionKeyFor, slugOf, subImage, type SectionKey } from '../../src/data/sections';
import { useSections } from '../../src/lib/useSections';
import { Image } from 'expo-image';
import { ar } from '../../src/i18n/ar';
import { usePaged } from '../../src/lib/usePaged';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';
import { SkeletonGrid } from '../../src/components/Skeleton';
import { MetroBrowse } from '../../src/components/metro/MetroBrowse';

/** Popularity: the running battle from the seasons table, with its live countdown. */
function PopularityBattle() {
  const { data: season } = useQuery(() => fetchActiveSeason('popularity_battle'), null);
  if (!season) return null;
  return (
    <Card style={styles.banner}>
      <Ionicons name="flame" size={26} color="#FF5A3C" />
      <View style={{ flex: 1, gap: 2 }}>
        <Label size={14} weight="bold">{season.title}</Label>
        <Label size={12} color={colors.textSoft}>{ar.popularity.battleEnds}</Label>
      </View>
      <Countdown endsAt={season.endsAt} />
    </Card>
  );
}

function CategoryBrowse({ k }: { k: SectionKey }) {
  if (k === 'metro') return <MetroBrowse />;
  return <CategoryList k={k} />;
}

function CategoryList({ k }: { k: SectionKey }) {
  useCurrency();
  const { data: list } = useSections();
  const section = list.find((s) => s.key === k) ?? sectionFor(k);
  const subs = section?.subs.length ? section.subs : undefined;
  const accounts = hasAccountFilters(k);
  // `?sub=` opens straight on a sub-type (the Metro page links to «كونكر مترو» this way).
  const { sub } = useLocalSearchParams<{ sub?: string }>();
  const [filters, setFilters] = useState<CatalogFilters>(() =>
    sub && sectionFor(k)?.subs.some((t) => t.key === sub) ? { ...emptyFilters, subcategory: sub } : emptyFilters);
  const options = filters.subcategory ? subOptions[filters.subcategory] : undefined;
  const [sheet, setSheet] = useState(false);
  // Search waits for a short pause in typing instead of querying on every key.
  const [qInput, setQInput] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === qInput ? f : { ...f, q: qInput })), 350);
    return () => clearTimeout(t);
  }, [qInput]);
  // 20 results at a time; «عرض المزيد» asks the server for the next page with the same filters.
  const { items: rows, loading, hasMore, loadMore } = usePaged<CatalogItem>((offset, limit) => searchCatalog(k, filters, offset, limit), [k, filters], (r) => r.id, 20, false, `cat:${k}:${JSON.stringify(filters)}`);
  const active = activeFilterCount(filters);
  const { data: rares } = useQuery(fetchRareItems, [] as RareItem[], [], { key: 'rares' });
  const { data: sections } = useQuery(fetchSectionStatus, {}, [], { key: 'home:sections', disk: true });
  const closed = sections[k]?.open === false;

  return (
    <Screen>
      <ScreenHeader title={k === 'popularity' ? ar.popularity.title : section?.name ?? ''} />

      {closed && (
        <Card style={styles.banner}>
          <Ionicons name="pause-circle" size={26} color={colors.warn} />
          <View style={{ flex: 1, gap: 2 }}>
            <Label size={14} weight="bold">هذا القسم متوقف حالياً</Label>
            <Label size={12} color={colors.textSoft}>لا تُعرض منتجاته ولا يمكن الشراء منه إلى أن يُعاد فتحه. رصيدك وطلباتك السابقة لا تتأثر.</Label>
          </View>
        </Card>
      )}
      {k === 'popularity' && <PopularityBattle />}
      {section?.hint && <Label size={13} color={colors.textSoft} style={{ marginBottom: space(2) }}>{section.hint}</Label>}
      {subs && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4) }}
          contentContainerStyle={[styles.types, { paddingHorizontal: space(4) }]} accessibilityRole="tablist">
          {[{ key: undefined, label: 'الكل', icon: 'apps', imagePath: null }, ...subs].map((t) => {
            const on = filters.subcategory === t.key;
            const pic = t.key ? subImage(t) : null;
            return (
              <Pressable key={t.label} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}
                onPress={() => setFilters((f) => ({ ...f, subcategory: t.key, subOption: undefined }))}
                style={[styles.type, on && styles.typeOn]}>
                {pic ? <Image source={pic} style={{ width: 26, height: 26 }} contentFit="contain" />
                  : <Ionicons name={t.icon as never} size={20} color={on ? colors.gold : colors.textSoft} />}
                <Label size={12} weight="bold" color={on ? colors.text : colors.textSoft} align="center" numberOfLines={2}>{t.label}</Label>
                {t.key === 'planes' && <Label size={10} weight="bold" color={colors.gold}>دعم فوري</Label>}
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {options && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4), marginBottom: space(3) }}
          contentContainerStyle={{ paddingHorizontal: space(4), gap: space(2) }}>
          <Chip label="الكل" active={!filters.subOption} onPress={() => setFilters((f) => ({ ...f, subOption: undefined }))} />
          {options.map((o) => (
            <Chip key={o.key} label={o.label} active={filters.subOption === o.key}
              onPress={() => setFilters((f) => ({ ...f, subOption: f.subOption === o.key ? undefined : o.key }))} />
          ))}
        </ScrollView>
      )}
      {k === 'conqueror' && (
        <Card style={styles.banner}>
          <Ionicons name="shield-checkmark" size={24} color={colors.success} />
          <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{ar.conqueror.note}</Label>
        </Card>
      )}

      <SearchBox value={qInput} onChangeText={setQInput} category={slugOf(k)}
        onSubmit={(t) => setFilters((f) => ({ ...f, q: t }))} onPick={(sg) => setFilters((f) => ({ ...f, q: sg.label }))}
        trailing={
          <Tap label={`الفلاتر${active ? `، ${active} مفعّلة` : ''}`} onPress={() => setSheet(true)} hitSlop={8} style={styles.filterBtn} scaleTo={0.85}>
            <Ionicons name="options-outline" size={22} color={active ? colors.primary : colors.icon} />
            {active > 0 && <View style={styles.badge}><Num size={10} color={colors.onPrimary}>{active}</Num></View>}
          </Tap>
        } />

      {/* Quick toggles; everything else is in the sheet. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}
        contentContainerStyle={{ gap: space(2), paddingHorizontal: space(4) }}>
        {!STORE_EDITION && <>
          <Chip label="فوري" icon="flash" active={filters.instant} onPress={() => setFilters((f) => ({ ...f, instant: !f.instant }))} />
          <Chip label="ضمان 7+ أيام" icon="shield-checkmark-outline" active={filters.warrantyMin === 7}
            onPress={() => setFilters((f) => ({ ...f, warrantyMin: f.warrantyMin === 7 ? undefined : 7 }))} />
        </>}
        {accounts && <Chip label="مجموعات 87+" icon="albums" active={filters.collectionMin === 87}
          onPress={() => setFilters((f) => ({ ...f, collectionMin: f.collectionMin === 87 ? undefined : 87 }))} />}
        {accounts && <Chip label="ميثيك 300+" icon="diamond" active={filters.mythicMin === 300}
          onPress={() => setFilters((f) => ({ ...f, mythicMin: f.mythicMin === 300 ? undefined : 300 }))} />}
        {accounts && rares.slice(0, 3).map((r) => (
          <Chip key={r.key} label={r.name} icon="star" active={filters.rares.includes(r.key)}
            onPress={() => setFilters((f) => ({ ...f, rares: f.rares.includes(r.key) ? f.rares.filter((x) => x !== r.key) : [...f.rares, r.key] }))} />
        ))}
        {active > 0 && <Chip label="مسح الفلاتر" icon="close" onPress={() => setFilters((f) => ({ ...emptyFilters, q: f.q, sort: f.sort }))} />}
      </ScrollView>

      <View style={styles.bar}>
        {rows.length > 0 && <View style={styles.count}>
          <Label size={14} color={colors.muted}>عدد النتائج:</Label>
          <Num size={15}>{hasMore ? `\u2066${rows.length}+\u2069` : rows.length}</Num>
        </View>}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4), marginBottom: space(3) }}
        contentContainerStyle={{ gap: space(2), paddingHorizontal: space(4) }}>
        {sorts.map((s) => <Chip key={s.key} label={s.label} active={filters.sort === s.key} onPress={() => setFilters((f) => ({ ...f, sort: s.key }))} />)}
      </ScrollView>

      <View style={styles.grid}>
        {rows.map((item) => (
          <View key={item.id} style={styles.cell}>
            <ListingCard item={item} width="100%"
              extra={item.subcategory === 'planes' ? <InstantSupportTag /> : undefined} />
          </View>
        ))}
      </View>
      {loading && rows.length === 0 && <SkeletonGrid />}
      <LoadMore hasMore={hasMore} loading={loading && rows.length > 0} onPress={loadMore} />
      {!loading && rows.length === 0 && (
        active || filters.q
          ? <EmptyState text="لا توجد نتائج بهذه المرشّحات. وسّع البحث." icon="search-outline"
              action="مسح الفلاتر والبحث" onAction={() => { setQInput(''); setFilters((f) => ({ ...emptyFilters, sort: f.sort })); }} />
          : <EmptyState text="لا توجد منتجات معروضة في هذا القسم بعد." icon="cube-outline"
              action="تصفّح الأقسام الأخرى" onAction={() => router.replace('/')} />
      )}

      <FilterSheet visible={sheet} value={filters} accounts={accounts} onClose={() => setSheet(false)}
        onApply={(f) => { setFilters(f); setSheet(false); }} />
    </Screen>
  );
}

export default function CategoryScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { data: list, loading } = useSections();
  const k = sectionKeyFor(slug) ?? (list.some((x) => x.slug === slug) ? slug : null);
  if (!k && loading) return <Screen><ScreenHeader title="" /></Screen>;
  if (!k || !sectionOnIos(k)) {
    return <Screen><ScreenHeader title="" /><EmptyState text="القسم غير موجود" icon="help-circle-outline" /></Screen>;
  }
  // Keyed so switching category resets the filters.
  return <CategoryBrowse key={k} k={k} />;
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginBottom: space(3) },
  filterBtn: { padding: 2 },
  badge: {
    position: 'absolute', top: -6, end: -8, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
  },
  chipsRow: { marginTop: space(3), marginHorizontal: -space(4) },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space(4), marginBottom: space(2) },
  count: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5) },
  cell: { width: '50%', padding: space(1.5) },
  types: { flexDirection: 'row', gap: space(2), marginTop: space(3), marginBottom: space(3) },
  type: {
    width: 96, minHeight: 76, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface,
    alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4, paddingVertical: space(2),
  },
  typeOn: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' },
});
