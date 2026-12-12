import { router } from 'expo-router';
import { EmptyState, LoadMore, requireAuth } from '../src/components/kit';
import { ListingCard } from '../src/components/ListingCard';
import { Screen, ScreenHeader } from '../src/components/ui';
import { fetchFavorites, type ListingCardData } from '../src/data/api';
import { useAuth } from '../src/lib/auth';
import { usePaged } from '../src/lib/usePaged';
import { StyleSheet, View } from 'react-native';
import { space } from '../src/theme';
import { SkeletonGrid } from '../src/components/Skeleton';

/** Listings the person saved with the heart on the product page. */
function Favorites() {
  const { session } = useAuth();
  const uid = session?.user.id;
  const { items, loading, hasMore, loadMore } = usePaged<ListingCardData>((offset, limit) => fetchFavorites(uid, offset, limit), [uid], (l) => l.id, 20);
  return (
    <Screen>
      <ScreenHeader title="المفضلة" />
      {!loading && items.length === 0 && <EmptyState text="لم تحفظ شيئاً بعد. اضغط رمز القلب في صفحة أي منتج لتعود إليه لاحقاً." icon="heart-outline" action="تصفّح الأقسام" onAction={() => router.replace('/')} />}
      <View style={styles.grid}>
        {items.map((item) => <View key={item.id} style={styles.cell}><ListingCard item={item} width="100%" /></View>)}
      </View>
      {loading && items.length === 0 && <SkeletonGrid />}
      <LoadMore hasMore={hasMore} loading={loading && items.length > 0} onPress={loadMore} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5) },
  cell: { width: '50%', padding: space(1.5) },
});

export default requireAuth(Favorites, 'المفضلة');
