import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { EmptyState, LoadMore, requireAuth, Segmented } from '../src/components/kit';
import { Card, Label, Num, Screen, ScreenHeader, money } from '../src/components/ui';
import { fetchLedger, fetchPaymentMethods, fetchTransactions, type PaymentMethod, type Transaction, type TxStatus } from '../src/data/api';
import { useAuth } from '../src/lib/auth';
import { usePaged } from '../src/lib/usePaged';
import { useQuery } from '../src/lib/useQuery';
import { colors, radius, space } from '../src/theme';
import { useCurrency } from '../src/lib/currency';

type Tab = 'requests' | 'ledger';
const statusStyle: Record<TxStatus, { label: string; fg: string; bg: string; icon: 'hourglass-outline' | 'checkmark-circle' | 'close-circle' }> = {
  pending: { label: 'قيد المراجعة', fg: colors.warn, bg: colors.warnSoft, icon: 'hourglass-outline' },
  done: { label: 'تمّت', fg: colors.success, bg: colors.successSoft, icon: 'checkmark-circle' },
  rejected: { label: 'مرفوضة', fg: colors.danger, bg: colors.dangerSoft, icon: 'close-circle' },
};

function TxRow({ t, methods }: { t: Transaction; methods: PaymentMethod[] }) {
  useCurrency();
  const s = statusStyle[t.status];
  const method = methods.find((m) => m.key === t.method)?.name ?? (t.method === 'agent' ? 'وكيل شحن' : t.method);
  const topup = t.kind === 'topup';
  return (
    <Card style={{ gap: space(2) }}>
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: topup ? colors.successSoft : colors.primarySoft }]}>
          <Ionicons name={topup ? 'arrow-down' : 'arrow-up'} size={18} color={topup ? colors.success : colors.icon} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={15} weight="bold">{`${topup ? 'شحن' : 'سحب'} • ${method}`}</Label>
          <Num size={12} color={colors.muted}>{t.reference}</Num>
        </View>
        <Num size={16} color={topup ? colors.success : colors.text}>{money(t.amount)}</Num>
      </View>
      <View style={styles.row}>
        <View style={[styles.pill, { backgroundColor: s.bg }]}>
          <Ionicons name={s.icon} size={13} color={s.fg} />
          <Label size={12} weight="bold" color={s.fg}>{s.label}</Label>
        </View>
        {t.fee > 0 && <Label size={12} color={colors.muted}>{`رسوم ${money(t.fee)}`}</Label>}
        <Label size={12} color={colors.muted} style={{ flex: 1 }} align="end">{t.when}</Label>
      </View>
      {t.reason && <Label size={12} color={colors.danger}>{`السبب: ${t.reason}`}</Label>}
    </Card>
  );
}

function TransactionsScreen() {
  useCurrency();
  const { session } = useAuth();
  const uid = session?.user.id;
  const [tab, setTab] = useState<Tab>('requests');
  const { items: txs, loading, hasMore, loadMore } = usePaged((offset, limit) => fetchTransactions(uid, offset, limit), [uid], (t) => `${t.kind}:${t.id}`, 20, true);
  const { data: methods } = useQuery(fetchPaymentMethods, [] as PaymentMethod[]);
  const ledger = usePaged((offset, limit) => fetchLedger(uid, offset, limit), [uid], (l) => l.id, 20);
  const pending = txs.filter((t) => t.status === 'pending').length;

  return (
    <Screen>
      <ScreenHeader title="سجل المعاملات" />
      <Segmented<Tab> value={tab} onChange={setTab}
        options={[{ key: 'requests', label: 'الشحن والسحب', badge: pending }, { key: 'ledger', label: 'حركات المحفظة' }]} />
      <View style={{ gap: space(2), marginTop: space(4) }}>
        {tab === 'requests' && (txs.length === 0 && !loading
          ? <EmptyState text="لا توجد طلبات شحن أو سحب بعد" icon="swap-vertical-outline" />
          : txs.map((t) => <TxRow key={t.id} t={t} methods={methods} />))}
        {tab === 'requests' && <LoadMore hasMore={hasMore} loading={loading && txs.length > 0} onPress={loadMore} />}
        {tab === 'ledger' && (ledger.items.length === 0 && !ledger.loading
          ? <EmptyState text="لا توجد حركات بعد" icon="wallet-outline" />
          : ledger.items.map((l) => (
            <Card key={l.id} style={styles.row}>
              <Label size={14} weight="bold" style={{ flex: 1 }}>{l.title}</Label>
              <Label size={12} color={colors.muted}>{l.when}</Label>
              <Num size={15} color={l.amount > 0 ? colors.success : colors.danger}>{money(l.amount, true)}</Num>
            </Card>
          )))}
        {tab === 'ledger' && <LoadMore hasMore={ledger.hasMore} loading={ledger.loading && ledger.items.length > 0} onPress={ledger.loadMore} />}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  icon: { width: 38, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
});

export default requireAuth(TransactionsScreen, 'سجل المعاملات');
