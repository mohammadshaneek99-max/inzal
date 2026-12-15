import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Avatar, LevelChip, storeLevel } from '../src/components/Avatar';
import { EmptyState, LoadMore } from '../src/components/kit';
import { SkeletonRows } from '../src/components/Skeleton';
import { Card, Label, Num, Pill, Screen, ScreenHeader, Tap, VerifiedBadge } from '../src/components/ui';
import { fetchStores, lastSeenText, type StoreCard, type StoreSort } from '../src/data/api';
import { StoreBadgeTag } from '../src/components/ListingCard';
import { usePaged } from '../src/lib/usePaged';
import { colors, fonts, radius, space } from '../src/theme';
import { textStart } from '../src/lib/rtl';
import { dirIcon } from '../src/lib/rtl';
import { translate } from '../src/lib/i18n';

const tabs: { key: StoreSort; label: string; icon: 'grid-outline' | 'star-outline' | 'trending-up-outline' }[] = [
  { key: 'all', label: 'كل المتاجر', icon: 'grid-outline' },
  { key: 'rated', label: 'الأعلى تقييماً', icon: 'star-outline' },
  { key: 'sales', label: 'الأكثر مبيعاً', icon: 'trending-up-outline' },
];

/** Every active store: search by name, browse all, the best rated, or the biggest sellers. */
export default function Stores() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<StoreSort>('all');
  useEffect(() => { const t = setTimeout(() => setQ(text), 300); return () => clearTimeout(t); }, [text]);
  const { items, loading, hasMore, loadMore } = usePaged<StoreCard>((o, l) => fetchStores(q, sort, o, l), [q, sort], (s) => s.id, 20, false, `stores:${sort}:${q}`);

  return (
    <Screen>
      <ScreenHeader title="المتاجر" />
      <View style={styles.search}>
        <Ionicons name="search" size={20} color={colors.muted} />
        <TextInput value={text} onChangeText={setText} placeholder={translate('ابحث عن متجر بالاسم')} placeholderTextColor={colors.muted}
          style={styles.input} returnKeyType="search" accessibilityLabel="ابحث عن متجر" autoCorrect={false} />
        {text.length > 0 && (
          <Tap label="امسح" onPress={() => setText('')} scaleTo={0.8} hitSlop={10} style={styles.clear}>
            <Ionicons name="close" size={14} color={colors.text} />
          </Tap>
        )}
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map((t) => {
          const on = t.key === sort;
          return (
            <Tap key={t.key} role="tab" selected={on} label={t.label} onPress={() => setSort(t.key)} scaleTo={0.94}
              style={[styles.tab, on && styles.tabOn]}>
              <Ionicons name={t.icon} size={16} color={on ? colors.onPrimary : colors.textSoft} />
              <Label size={13} weight="bold" color={on ? colors.onPrimary : colors.textSoft} numberOfLines={1}>{t.label}</Label>
            </Tap>
          );
        })}
      </View>

      <View style={{ gap: space(2) }}>
        {items.map((s, i) => <StoreRow key={s.id} store={s} rank={sort === 'all' ? undefined : i + 1} />)}
      </View>
      {loading && items.length === 0 && <SkeletonRows />}
      {!loading && items.length === 0 && (
        <EmptyState icon="storefront-outline" text={q ? `لا يوجد متجر باسم «${q}».` : sort === 'rated' ? 'لا توجد بعد متاجر لديها 3 تقييمات أو أكثر.' : 'لا توجد متاجر بعد.'}
          action={q ? 'مسح البحث' : undefined} onAction={q ? () => { setText(''); setQ(''); } : undefined} />
      )}
      <LoadMore hasMore={hasMore} loading={loading && items.length > 0} onPress={loadMore} />
    </Screen>
  );
}

function StoreRow({ store, rank }: { store: StoreCard; rank?: number }) {
  const level = storeLevel(store.deals, store.rating);
  const seen = lastSeenText(store.lastActive);
  return (
    <Tap label={store.name} onPress={() => router.push(`/store/${store.id}`)} scaleTo={0.98}>
      <Card style={styles.row}>
        {rank != null && rank <= 3 && <View style={styles.rank}><Num size={12} color={colors.onPrimary}>{rank}</Num></View>}
        <Avatar source={store.image} size={56} level={level} />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.line}>
            <Label size={16} weight="heavy" numberOfLines={1} style={{ flexShrink: 1 }}>{store.name}</Label>
            {store.verified && <VerifiedBadge />}
            <StoreBadgeTag badge={store.badge} />
          </View>
          <View style={styles.line}>
            {store.rating > 0 ? (
              <View style={styles.line}>
                <Ionicons name="star" size={13} color={colors.gold} />
                <Num size={13} color={colors.textSoft}>{store.rating.toFixed(1)}</Num>
                <Num size={12} color={colors.muted}>{`(${store.reviews})`}</Num>
              </View>
            ) : <Label size={12} color={colors.muted}>لا تقييمات بعد</Label>}
            <Label size={12} color={colors.muted}>•</Label>
            <Num size={12} color={colors.textSoft}>{store.deals.toLocaleString('en-US')}</Num>
            <Label size={12} color={colors.muted}>صفقة</Label>
          </View>
          <View style={[styles.line, { flexWrap: 'wrap' }]}>
            <LevelChip level={level} />
            {seen && <Pill tone={seen === 'نشط الآن' ? 'success' : undefined}>{seen}</Pill>}
          </View>
        </View>
        <Ionicons name={dirIcon('chevron-back')} size={20} color={colors.muted} />
      </Card>
    </Tap>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), height: 52, borderRadius: radius.pill,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, paddingHorizontal: space(4),
  },
  input: { flex: 1, minWidth: 0, color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: textStart, outlineStyle: 'none' } as never,
  clear: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', gap: space(2), marginTop: space(3), marginBottom: space(4) },
  tab: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 40, paddingHorizontal: space(3),
    borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line,
  },
  tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3), borderRadius: radius.xl },
  line: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rank: {
    position: 'absolute', top: 8, start: 8, zIndex: 2, width: 22, height: 22, borderRadius: 11,
    backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
  },
});
