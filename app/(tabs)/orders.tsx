import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, router } from 'expo-router';
import { EmptyState, ErrorRetry, LoadMore, OrderCard, Segmented, SignInPrompt, useNeedsSignIn } from '../../src/components/kit';
import { fetchMyOrders } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { usePaged } from '../../src/lib/usePaged';
import { Screen, ScreenHeader } from '../../src/components/ui';
import { ar } from '../../src/i18n/ar';
import { space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';
import { SkeletonRows } from '../../src/components/Skeleton';
import { STORE_EDITION } from '../../src/lib/edition';

type Side = 'buy' | 'sell';

export default function OrdersScreen() {
  useCurrency();
  const [side, setSide] = useState<Side>('buy');
  const { session, profile } = useAuth();
  const needsSignIn = useNeedsSignIn();
  // 20 per side per page; «عرض المزيد» loads the next 20 of each.
  const { items: myOrders, loading, hasMore, loadMore, reload, error } = usePaged((offset, limit) => fetchMyOrders(session?.user.id, profile?.store_id, offset, limit),
    [session?.user.id, profile?.store_id], (o) => o.number, 20, true, session ? `orders:${session.user.id}:${profile?.store_id ?? ''}` : null);
  const rows = myOrders.filter((o) => o.side === (profile?.store_id ? side : 'buy'));
  const waiting = myOrders.filter((o) => o.side === 'sell' && o.status === 'paid').length;

  useFocusEffect(useCallback(() => { if (!needsSignIn) reload(); }, [reload, needsSignIn]));
  return (
    <Screen onRefresh={needsSignIn ? undefined : reload}>
      <ScreenHeader title={ar.orders.title} back={false} />
      {!needsSignIn && <ErrorRetry error={error} onRetry={reload} />}
      {needsSignIn ? <SignInPrompt text="سجّل الدخول لعرض طلباتك" /> : <>
      {/* «مبيعاتي» only for store owners and assistants. */}
      {profile?.store_id && <Segmented<Side> value={side} onChange={setSide}
        options={[{ key: 'buy', label: ar.orders.buying }, { key: 'sell', label: ar.orders.selling, badge: waiting }]} />}
      <View style={{ gap: space(3), marginTop: space(4) }}>
        {rows.length === 0
          ? (loading ? <SkeletonRows /> : side === 'sell'
            ? (STORE_EDITION ? <EmptyState text="لا توجد مبيعات بعد." icon="storefront-outline" />
              : <EmptyState text="لا توجد مبيعات بعد. تصلك هنا طلبات متجرك فور الدفع." icon="storefront-outline" action="لوحة المتجر" onAction={() => router.push('/seller')} />)
            : <EmptyState text={STORE_EDITION ? 'لا توجد طلبات بعد. طلباتك تظهر هنا مع حالتها.' : 'لا توجد مشتريات بعد. كل ما تشتريه يظهر هنا مع حالته.'} icon="bag-handle-outline" action="تصفّح الأقسام" onAction={() => router.push('/')} />)
          : rows.map((o) => <OrderCard key={o.number} o={o} />)}
      </View>
      <LoadMore hasMore={hasMore} loading={loading && myOrders.length > 0} onPress={loadMore} />
      </>}
    </Screen>
  );
}
