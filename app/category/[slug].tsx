import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { FilterSheet } from '../../src/components/FilterSheet';
import { Chip, EmptyState } from '../../src/components/kit';
import { Countdown, ListingCard } from '../../src/components/ListingCard';
import { Card, Label, Num, Screen, ScreenHeader } from '../../src/components/ui';
import { fetchActiveSeason, searchCatalog, type CatalogItem } from '../../src/data/api';
import {
  activeFilterCount, categoryKeyFor, emptyFilters, gunLabel, hasAccountFilters, sorts, type CatalogFilters,
} from '../../src/data/filters';
import { rankNames, type CategoryKey } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { textStart } from '../../src/lib/rtl';
import { useQuery } from '../../src/lib/useQuery';
import { colors, fonts, radius, space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';

function accountLine(a: NonNullable<CatalogItem['account']>) {
  const parts = [a.rank ? rankNames[a.rank] : null, `مستوى ${a.level}`];
  if (a.mythic > 0) parts.push(`${a.mythic} ميثيك`);
  if (a.xSuits > 0) parts.push(`${a.xSuits} X`);
  if (a.guns[0]) parts.push(gunLabel(a.guns[0]));
  return parts.filter(Boolean).join(' • ');
}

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

function CategoryBrowse({ k }: { k: CategoryKey }) {
  useCurrency();
  const accounts = hasAccountFilters(k);
  const [filters, setFilters] = useState<CatalogFilters>(emptyFilters);
  const [sheet, setSheet] = useState(false);
  // Search waits for a short pause in typing instead of querying on every key.
  const [qInput, setQInput] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === qInput ? f : { ...f, q: qInput })), 350);
    return () => clearTimeout(t);
  }, [qInput]);
  const { data: rows, loading } = useQuery<CatalogItem[]>(() => searchCatalog(k, filters), [], [k, filters]);
  const active = activeFilterCount(filters);

  return (
    <Screen>
      <ScreenHeader title={k === 'popularity' ? ar.popularity.title : ar.categories[k]} />

      {k === 'popularity' && <PopularityBattle />}
      {k === 'conqueror' && (
        <Card style={styles.banner}>
          <Ionicons name="shield-checkmark" size={24} color={colors.success} />
          <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{ar.conqueror.note}</Label>
        </Card>
      )}

      <View style={styles.search}>
        <Ionicons name="search" size={20} color={colors.muted} />
        <TextInput value={qInput} onChangeText={setQInput} placeholder={ar.searchPlaceholder}
          placeholderTextColor={colors.muted} style={styles.input} accessibilityLabel={ar.searchPlaceholder} returnKeyType="search" />
        <Pressable accessibilityRole="button" accessibilityLabel={`الفلاتر${active ? `، ${active} مفعّلة` : ''}`}
          onPress={() => setSheet(true)} hitSlop={8} style={styles.filterBtn}>
          <Ionicons name="options-outline" size={22} color="#A78BFA" />
          {active > 0 && <View style={styles.badge}><Num size={10}>{active}</Num></View>}
        </Pressable>
      </View>

      {/* Quick toggles; everything else is in the sheet. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}
        contentContainerStyle={{ gap: space(2), paddingHorizontal: space(4) }}>
        <Chip label="فوري" icon="flash" active={filters.instant} onPress={() => setFilters((f) => ({ ...f, instant: !f.instant }))} />
        <Chip label="ضمان 7+ أيام" icon="shield-checkmark-outline" active={filters.warrantyMin === 7}
          onPress={() => setFilters((f) => ({ ...f, warrantyMin: f.warrantyMin === 7 ? undefined : 7 }))} />
        {accounts && (['conqueror', 'ace_dominator', 'ace_master'] as const).map((r) => (
          <Chip key={r} label={rankNames[r]} active={filters.ranks.includes(r)}
            onPress={() => setFilters((f) => ({ ...f, ranks: f.ranks.includes(r) ? f.ranks.filter((x) => x !== r) : [...f.ranks, r] }))} />
        ))}
        {accounts && <Chip label="M416 الثلجي" active={filters.guns.includes('m416_glacier')}
          onPress={() => setFilters((f) => ({ ...f, guns: f.guns.includes('m416_glacier') ? f.guns.filter((g) => g !== 'm416_glacier') : [...f.guns, 'm416_glacier'] }))} />}
        {active > 0 && <Chip label="مسح الفلاتر" icon="close" onPress={() => setFilters((f) => ({ ...emptyFilters, q: f.q, sort: f.sort }))} />}
      </ScrollView>

      <View style={styles.bar}>
        <View style={styles.count}>
          <Num size={15}>{rows.length}</Num>
          <Label size={14} color={colors.muted}>نتيجة</Label>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4), marginBottom: space(3) }}
        contentContainerStyle={{ gap: space(2), paddingHorizontal: space(4) }}>
        {sorts.map((s) => <Chip key={s.key} label={s.label} active={filters.sort === s.key} onPress={() => setFilters((f) => ({ ...f, sort: s.key }))} />)}
      </ScrollView>

      <View style={styles.grid}>
        {rows.map((item) => (
          <View key={item.id} style={styles.cell}>
            <ListingCard item={item} width="100%" subtitle={item.account ? accountLine(item.account) : undefined} />
          </View>
        ))}
      </View>
      {!loading && rows.length === 0 && (
        <EmptyState text={active || filters.q ? 'ما في نتائج بهالفلاتر. جرّب توسّع البحث.' : 'ما في منتجات معروضة بهالقسم لسا'} icon="search-outline" />
      )}

      <FilterSheet visible={sheet} value={filters} accounts={accounts} onClose={() => setSheet(false)}
        onApply={(f) => { setFilters(f); setSheet(false); }} />
    </Screen>
  );
}

export default function CategoryScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const k = categoryKeyFor(slug);
  if (!k) {
    return <Screen><ScreenHeader title="" /><EmptyState text="القسم مش موجود" icon="help-circle-outline" /></Screen>;
  }
  // Keyed so switching category resets the filters.
  return <CategoryBrowse key={k} k={k} />;
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginBottom: space(3) },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), height: 50, borderRadius: radius.pill,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, paddingHorizontal: space(4),
  },
  input: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: textStart, outlineStyle: 'none' } as never,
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
});
