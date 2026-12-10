import { useState } from 'react';
import { View } from 'react-native';
import { OrderCard, Segmented } from '../../src/components/kit';
import { Label, Screen, ScreenHeader } from '../../src/components/ui';
import { myOrders } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, space } from '../../src/theme';

type Side = 'buy' | 'sell';

export default function OrdersScreen() {
  const [side, setSide] = useState<Side>('buy');
  const rows = myOrders.filter((o) => o.side === side);
  const waiting = myOrders.filter((o) => o.side === 'sell' && o.status === 'paid').length;

  return (
    <Screen>
      <ScreenHeader title={ar.orders.title} back={false} />
      <Segmented<Side> value={side} onChange={setSide}
        options={[{ key: 'buy', label: ar.orders.buying }, { key: 'sell', label: ar.orders.selling, badge: waiting }]} />
      <View style={{ gap: space(3), marginTop: space(4) }}>
        {rows.length === 0
          ? <Label color={colors.muted} align="center" style={{ marginTop: space(10) }}>{ar.orders.empty}</Label>
          : rows.map((o) => <OrderCard key={o.number} o={o} />)}
      </View>
    </Screen>
  );
}
