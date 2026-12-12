import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { EmptyState, LoadMore } from '../src/components/kit';
import { ListingCard } from '../src/components/ListingCard';
import { Label, Screen, ScreenHeader } from '../src/components/ui';
import { SearchBox } from '../src/components/SearchBox';
import { searchAll, type ListingCardData } from '../src/data/api';
import { useCurrency } from '../src/lib/currency';
import { usePaged } from '../src/lib/usePaged';
import { colors, space } from '../src/theme';
import { SkeletonGrid } from '../src/components/Skeleton';

/** Search every category at once (title and description). Filters live inside each category. */
export default function Search() {
  useCurrency();
  const params = useLocalSearchParams<{ q?: string }>();
  const [text, setText] = useState(params.q ?? '');
  const [q, setQ] = useState(params.q ?? '');
  const { items, loading, hasMore, loadMore } = usePaged<ListingCardData>((offset, limit) => searchAll(q, offset, limit), [q], (l) => l.id, 20);
  return (
    <Screen>
      <ScreenHeader title="البحث" />
      <View style={{ marginBottom: space(4) }}>
        <SearchBox value={text} onChangeText={setText} autoFocus={!params.q}
          onSubmit={(t) => setQ(t)} onPick={(sg) => setQ(sg.label)} />
      </View>
      {q.length > 0 && !loading && items.length === 0 && <EmptyState text={`لم نعثر على نتائج لـ «${q}». جرّب كلمة أخرى أو تصفّح الأقسام.`} icon="search-outline"
        action="تصفّح الأقسام" onAction={() => router.replace('/')} />}
      {q.length === 0 && text.trim().length === 0 && <Label size={13} color={colors.muted} align="center" style={{ marginTop: space(6) }}>اكتب اسم سلاح أو بدلة أو رتبة أو أي شيء تبحث عنه.</Label>}
      <View style={styles.grid}>
        {items.map((item) => <View key={item.id} style={styles.cell}><ListingCard item={item} width="100%" /></View>)}
      </View>
      {q.length > 0 && loading && items.length === 0 && <SkeletonGrid />}
      <LoadMore hasMore={hasMore} loading={loading && items.length > 0} onPress={loadMore} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5) },
  cell: { width: '50%', padding: space(1.5) },
});
