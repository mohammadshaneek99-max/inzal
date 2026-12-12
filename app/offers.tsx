import { View } from 'react-native';
import { EmptyState } from '../src/components/kit';
import { Countdown, ListingCard } from '../src/components/ListingCard';
import { Screen, ScreenHeader } from '../src/components/ui';
import { fetchOffers, type ListingCardData } from '../src/data/api';
import { ar } from '../src/i18n/ar';
import { useQuery } from '../src/lib/useQuery';
import { space } from '../src/theme';
import { useCurrency } from '../src/lib/currency';
import { SkeletonGrid } from '../src/components/Skeleton';

export default function OffersScreen() {
  useCurrency();
  const { data: offers, loading } = useQuery(fetchOffers, [] as ListingCardData[], [], { key: 'home:offers', disk: true });
  return (
    <Screen>
      <ScreenHeader title={ar.home.offers} />
      {offers.length > 0 && <View style={{ alignItems: 'flex-start', marginBottom: space(3) }}><Countdown endsAt={offers[0].endsAt} /></View>}
      {loading && offers.length === 0 && <SkeletonGrid />}
      {!loading && offers.length === 0 && <EmptyState text="لا توجد عروض جارية الآن" icon="time-outline" />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5) }}>
        {offers.map((o) => (
          <View key={o.id} style={{ width: '50%', padding: space(1.5) }}>
            <ListingCard item={o} width="100%" />
          </View>
        ))}
      </View>
    </Screen>
  );
}
