import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { FilterSheet } from '../../src/components/FilterSheet';
import { Chip, EmptyState } from '../../src/components/kit';
import { Countdown, InstantSupportTag, ListingCard } from '../../src/components/ListingCard';
import { Card, Label, Num, Screen, ScreenHeader } from '../../src/components/ui';
import { fetchActiveSeason, fetchRareItems, searchCatalog, type CatalogItem, type RareItem } from '../../src/data/api';
import { CollectionBadge, GunsBadge, MythicBadge, RareTag, StatChip } from '../../src/components/Badges';
import {
  activeFilterCount, categoryKeyFor, emptyFilters, hasAccountFilters, popularityTypes, sorts, type CatalogFilters, type PopularityType,
} from '../../src/data/filters';
import { type CategoryKey } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { textStart } from '../../src/lib/rtl';
import { useQuery } from '../../src/lib/useQuery';
import { colors, fonts, radius, space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';

/** The account facts buyers compare first, as badges: collection, mythic, guns, X-suits, rares. */
function AccountBadges({ a, rares }: { a: NonNullable<CatalogItem['account']>; rares: RareItem[] }) {
  const named = a.rares.map((k) => rares.find((r) => r.key === k)).filter(Boolean) as RareItem[];
  return (
    <View style={{ gap: 4 }}>
      <View style={styles.badges}>
        {a.collection > 0 && <CollectionBadge level={a.collection} compact />}
        {a.mythic > 0 && <MythicBadge count={a.mythic} compact />}
        {(a.upgraded > 0 || a.maxed > 0) && <GunsBadge upgraded={a.upgraded} maxed={a.maxed} compact />}
        {a.xSuits > 0 && <StatChip icon="sparkles" value={a.xSuits} label="X" />}
      </View>
      {named.length > 0 && (
        <View style={styles.badges}>
          <RareTag item={named[0]} small />
          {named.length > 1 && <Label size={11} color={colors.gold}>{`+${named.length - 1} نوادر`}</Label>}
        </View>
      )}
    </View>
  );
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
  const { data: rares } = useQuery(fetchRareItems, [] as RareItem[]);

  return (
    <Screen>
      <ScreenHeader title={k === 'popularity' ? ar.popularity.title : ar.categories[k]} />

      {k === 'popularity' && <PopularityBattle />}
      {k === 'popularity' && (
        <View style={styles.types} accessibilityRole="tablist">
          {[{ key: undefined, label: 'الكل', icon: 'apps' }, ...popularityTypes].map((t) => {
            const on = filters.subcategory === t.key;
            return (
              <Pressable key={t.label} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}
                onPress={() => setFilters((f) => ({ ...f, subcategory: t.key as PopularityType | undefined }))}
                style={[styles.type, on && styles.typeOn]}>
                <Ionicons name={t.icon as never} size={20} color={on ? colors.gold : colors.textSoft} />
                <Label size={12} weight="bold" color={on ? colors.text : colors.textSoft} align="center" numberOfLines={2}>{t.label}</Label>
                {t.key === 'planes' && <Label size={10} weight="bold" color={colors.gold}>دعم فوري</Label>}
              </Pressable>
            );
          })}
        </View>
      )}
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
            <ListingCard item={item} width="100%"
              extra={item.account ? <AccountBadges a={item.account} rares={rares} /> : item.subcategory === 'planes' ? <InstantSupportTag /> : undefined} />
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
  types: { flexDirection: 'row', gap: space(2), marginTop: space(3), marginBottom: space(3) },
  type: {
    flex: 1, minHeight: 76, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface,
    alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4, paddingVertical: space(2),
  },
  typeOn: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' },
});
