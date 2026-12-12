import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { fetchSuspiciousOrders, suspiciousReasonNames, type SuspiciousOrder } from '../../data/api';
import { ar } from '../../i18n/ar';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { Chip, EmptyState, ErrorRetry } from '../kit';
import { Label, Pill } from '../ui';
import { Act, Row } from './parts';
import { daysAr } from '../../lib/arabic';

const ranges = [7, 30, 90] as const;

/**
 * Orders worth a second look: high value, a brand-new buyer or store, several orders between the
 * same pair within a week, or buyer and seller on the same device or network. Flags are hints for
 * a human, not proof of fraud.
 */
export function SuspiciousAdmin() {
  const [days, setDays] = useState<(typeof ranges)[number]>(30);
  const { data: rows, error, reload } = useQuery(() => fetchSuspiciousOrders(days), [] as SuspiciousOrder[], [days]);
  return (
    <View style={{ gap: space(3) }}>
      <View style={{ flexDirection: 'row', gap: space(2) }}>
        {ranges.map((r) => <Chip key={r} label={`آخر ${daysAr(r)}`} active={days === r} onPress={() => setDays(r)} />)}
      </View>
      <Label size={12} color={colors.muted}>هذه مؤشرات للمراجعة، لا دليل احتيال.</Label>
      {!!error && <ErrorRetry error={error} onRetry={reload} />}
      {!error && rows.length === 0 && <EmptyState text="لا توجد طلبات مشبوهة في هذه الفترة" icon="shield-checkmark-outline" />}
      {rows.map((o) => (
        <Row key={o.id} title={`${o.number} • ${ar.status[o.status as keyof typeof ar.status] ?? o.status}`} sub={`${o.buyer} ← ${o.store} • ${o.when}`} amount={o.total}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1), width: '100%' }}>
            {o.reasons.map((r) => <Pill key={r} tone="gold" icon="alert-circle">{suspiciousReasonNames[r] ?? r}</Pill>)}
          </View>
          <Act label="فتح الطلب" tone="plain" onPress={() => router.push(`/order/${o.number}`)} />
          <Act label="فتح المتجر" tone="plain" onPress={() => router.push(`/store/${o.storeId}`)} />
        </Row>
      ))}
    </View>
  );
}
