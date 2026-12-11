import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { EmptyState, LoadMore } from '../src/components/kit';
import { ListingCard } from '../src/components/ListingCard';
import { Label, Screen, ScreenHeader } from '../src/components/ui';
import { searchAll, type ListingCardData } from '../src/data/api';
import { ar } from '../src/i18n/ar';
import { useCurrency } from '../src/lib/currency';
import { usePaged } from '../src/lib/usePaged';
import { colors, fonts, radius, space } from '../src/theme';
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
      <View style={styles.search}>
        <Ionicons name="search" size={20} color={colors.muted} />
        <TextInput value={text} onChangeText={setText} placeholder={ar.searchPlaceholder} placeholderTextColor={colors.muted}
          style={styles.input} returnKeyType="search" autoFocus={!params.q} onSubmitEditing={() => setQ(text.trim())}
          accessibilityLabel={ar.searchPlaceholder} />
      </View>
      {q.length > 0 && !loading && items.length === 0 && <EmptyState text={`ما لقينا إشي عن «${q}». جرّب كلمة ثانية أو ادخل على القسم.`} icon="search-outline" />}
      {q.length === 0 && <Label size={13} color={colors.muted} align="center" style={{ marginTop: space(6) }}>اكتب اسم سلاح، بدلة، رتبة، أو أي إشي بدك إياه.</Label>}
      <View style={styles.grid}>
        {items.map((item) => <View key={item.id} style={styles.cell}><ListingCard item={item} width="100%" /></View>)}
      </View>
      {q.length > 0 && loading && items.length === 0 && <SkeletonGrid />}
      <LoadMore hasMore={hasMore} loading={loading && items.length > 0} onPress={loadMore} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), height: 52, paddingHorizontal: space(4), borderRadius: radius.lg,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, marginBottom: space(4),
  },
  input: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: 'right' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5) },
  cell: { width: '50%', padding: space(1.5) },
});
