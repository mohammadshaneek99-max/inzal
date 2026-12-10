import { useState } from 'react';
import { View } from 'react-native';
import { EmptyState, OrderCard, Segmented, SignInPrompt, useNeedsSignIn } from '../../src/components/kit';
import { fetchMyOrders } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { useQuery } from '../../src/lib/useQuery';
import { Screen, ScreenHeader } from '../../src/components/ui';
import { ar } from '../../src/i18n/ar';
import { space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';

type Side = 'buy' | 'sell';

export default function OrdersScreen() {
  useCurrency();
  const [side, setSide] = useState<Side>('buy');
  const { session, profile } = useAuth();
  const needsSignIn = useNeedsSignIn();
  const { data: myOrders } = useQuery(() => fetchMyOrders(session?.user.id, profile?.store_id), [], [session?.user.id, profile?.store_id]);
  const rows = myOrders.filter((o) => o.side === side);
  const waiting = myOrders.filter((o) => o.side === 'sell' && o.status === 'paid').length;

  return (
    <Screen>
      <ScreenHeader title={ar.orders.title} back={false} />
      {needsSignIn ? <SignInPrompt text="سجّل دخولك عشان تشوف طلباتك" /> : <>
      <Segmented<Side> value={side} onChange={setSide}
        options={[{ key: 'buy', label: ar.orders.buying }, { key: 'sell', label: ar.orders.selling, badge: waiting }]} />
      <View style={{ gap: space(3), marginTop: space(4) }}>
        {rows.length === 0
          ? <EmptyState text={ar.orders.empty} icon="bag-handle-outline" />
          : rows.map((o) => <OrderCard key={o.number} o={o} />)}
      </View>
      </>}
    </Screen>
  );
}
