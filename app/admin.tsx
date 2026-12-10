import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Segmented } from '../src/components/kit';
import { Card, Label, Num, Screen, ScreenHeader, money } from '../src/components/ui';
import { adminQueues } from '../src/data/mock';
import { ar } from '../src/i18n/ar';
import { colors, radius, space } from '../src/theme';

type Tab = 'topups' | 'withdrawals' | 'disputes' | 'large';

function Act({ label, tone }: { label: string; tone: 'ok' | 'no' | 'plain' }) {
  const bg = tone === 'ok' ? colors.success : tone === 'no' ? 'transparent' : colors.primary;
  return (
    <Pressable accessibilityRole="button" style={[styles.act, { backgroundColor: bg }, tone === 'no' && { borderWidth: 1, borderColor: colors.danger }]}>
      <Label size={13} weight="bold" color={tone === 'no' ? colors.danger : colors.text}>{label}</Label>
    </Pressable>
  );
}

function Row({ title, sub, amount, children }: { title: string; sub: string; amount: number; children: React.ReactNode }) {
  return (
    <Card style={{ gap: space(3) }}>
      <View style={styles.top}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={15} weight="heavy">{title}</Label>
          <Label size={12} color={colors.muted}>{sub}</Label>
        </View>
        <Num size={18} color={colors.gold}>{money(amount)}</Num>
      </View>
      <View style={styles.acts}>{children}</View>
    </Card>
  );
}

export default function AdminScreen() {
  const [tab, setTab] = useState<Tab>('topups');
  const q = adminQueues;
  return (
    <Screen>
      <ScreenHeader title={ar.admin.title} />
      {q.largeOrders.length > 0 && (
        <Pressable onPress={() => setTab('large')} style={styles.alert} accessibilityRole="button">
          <Ionicons name="notifications" size={20} color={colors.gold} />
          <Label size={14} weight="bold" style={{ flex: 1 }}>{`${ar.admin.large}: ${q.largeOrders.length}`}</Label>
          <Ionicons name="chevron-back" size={18} color={colors.gold} />
        </Pressable>
      )}
      <Segmented<Tab> value={tab} onChange={setTab} options={[
        { key: 'topups', label: 'شحن', badge: q.topups.length },
        { key: 'withdrawals', label: 'سحب', badge: q.withdrawals.length },
        { key: 'disputes', label: 'نزاعات', badge: q.disputes.length },
      ]} />
      <View style={{ gap: space(3), marginTop: space(4) }}>
        {tab === 'topups' && q.topups.map((t) => (
          <Row key={t.id} title={t.user} sub={`${t.method} • ${ar.admin.ref}: ${t.ref} • ${t.when}`} amount={t.amount}>
            <Act label={ar.admin.approve} tone="ok" /><Act label={ar.admin.reject} tone="no" />
          </Row>
        ))}
        {tab === 'withdrawals' && q.withdrawals.map((w) => (
          <Row key={w.id} title={w.user} sub={`USDT TRC20 • ${w.address} • ${w.when}`} amount={w.amount}>
            <Act label={ar.admin.pay} tone="ok" /><Act label={ar.admin.reject} tone="no" />
          </Row>
        ))}
        {tab === 'disputes' && q.disputes.map((d) => (
          <Row key={d.id} title={d.order} sub={`${d.reason} • ${d.when}`} amount={d.amount}>
            <Act label={ar.admin.review} tone="plain" />
          </Row>
        ))}
        {tab === 'large' && q.largeOrders.map((l) => (
          <Row key={l.id} title={l.order} sub={`${l.title} • ${l.when}`} amount={l.amount}>
            <Act label={ar.admin.review} tone="plain" />
          </Row>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  alert: {
    flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(4), borderRadius: radius.lg, marginBottom: space(4),
    backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: 'rgba(247,183,49,0.45)',
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  acts: { flexDirection: 'row', gap: space(2) },
  act: { flex: 1, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
});
