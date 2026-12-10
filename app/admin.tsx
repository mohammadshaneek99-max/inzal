import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Field, requireAuth, Segmented } from '../src/components/kit';
import { Card, Label, Num, Screen, ScreenHeader, money } from '../src/components/ui';
import { router } from 'expo-router';
import { decideWithdrawal, fetchAdminQueues, fetchApplications, fetchFxRates, resolveDispute, reviewApplication, reviewTopup, setFxRate, type Application } from '../src/data/api';
import { adminQueues as demoQueues } from '../src/data/mock';

const emptyQueues: typeof demoQueues = { topups: [], withdrawals: [], disputes: [], largeOrders: [] };
import { errorText } from '../src/lib/errors';
import { isLive } from '../src/lib/supabase';
import { useQuery } from '../src/lib/useQuery';
import { ar } from '../src/i18n/ar';
import { colors, radius, space } from '../src/theme';

type Tab = 'topups' | 'withdrawals' | 'disputes' | 'stores' | 'fx' | 'large';

function Act({ label, tone, onPress }: { label: string; tone: 'ok' | 'no' | 'plain'; onPress?: () => void }) {
  const bg = tone === 'ok' ? colors.success : tone === 'no' ? 'transparent' : colors.primary;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.act, { backgroundColor: bg }, tone === 'no' && { borderWidth: 1, borderColor: colors.danger }]}>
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

function WithdrawalRow({ w, onPay, onReject }: {
  w: { id: string; user: string; address: string; when: string; amount: number }; onPay: (ref: string) => void; onReject: () => void;
}) {
  const [ref, setRef] = useState('');
  return (
    <Row title={w.user} sub={`USDT TRC20 • ${w.address} • ${w.when}`} amount={w.amount}>
      <View style={{ flex: 1, gap: space(2) }}>
        <Field placeholder="رقم عملية التحويل (TX)" value={ref} onChangeText={setRef} autoCapitalize="none" />
        <View style={styles.acts}>
          <Act label={ar.admin.pay} tone="ok" onPress={() => onPay(ref.trim())} />
          <Act label={ar.admin.reject} tone="no" onPress={onReject} />
        </View>
      </View>
    </Row>
  );
}

/** Display-only exchange rates (balances stay in USD). */
function FxRates({ onSave }: { onSave: (code: 'JOD' | 'SAR', perUsd: number) => void }) {
  const { data: rates, reload } = useQuery(fetchFxRates, {} as Record<string, number>);
  const [draft, setDraft] = useState<Record<string, string>>({});
  return (
    <Card style={{ gap: space(4) }}>
      <Label size={13} color={colors.muted}>كم يساوي الدولار الواحد. بيأثر على العرض بس، الرصيد والدفع بالدولار.</Label>
      {(['JOD', 'SAR'] as const).map((c) => (
        <View key={c} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space(3) }}>
          <View style={{ flex: 1 }}>
            <Field label={c === 'JOD' ? 'دينار أردني (د.أ)' : 'ريال سعودي (ر.س)'} keyboardType="decimal-pad"
              placeholder={rates[c]?.toString() ?? ''} value={draft[c] ?? ''} onChangeText={(v) => setDraft((d) => ({ ...d, [c]: v }))} />
          </View>
          <Act label="احفظ" tone="ok" onPress={() => {
            const n = Number(draft[c]);
            if (n > 0) { onSave(c, n); setTimeout(reload, 600); setDraft((d) => ({ ...d, [c]: '' })); }
          }} />
        </View>
      ))}
    </Card>
  );
}

function AdminScreen() {
  const [tab, setTab] = useState<Tab>('topups');
  const { data: q, reload: reloadQueues } = useQuery(fetchAdminQueues, isLive ? emptyQueues : demoQueues);
  const { data: apps, reload: reloadApps } = useQuery(fetchApplications, [] as Application[]);
  const reload = async () => { await Promise.all([reloadQueues(), reloadApps()]); };
  const [error, setError] = useState<string | null>(null);
  const act = async (fn: () => Promise<void>) => {
    if (!isLive) return;
    setError(null);
    try { await fn(); await reload(); } catch (e) { setError(errorText(e)); }
  };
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
        { key: 'stores', label: 'متاجر', badge: apps.length },
        { key: 'fx', label: 'الصرف' },
      ]} />
      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      <View style={{ gap: space(3), marginTop: space(4) }}>
        {tab === 'topups' && q.topups.map((t) => (
          <Row key={t.id} title={t.user} sub={`${t.method} • ${ar.admin.ref}: ${t.ref} • ${t.when}`} amount={t.amount}>
            <Act label={ar.admin.approve} tone="ok" onPress={() => act(() => reviewTopup(t.id, true))} />
            <Act label={ar.admin.reject} tone="no" onPress={() => act(() => reviewTopup(t.id, false))} />
          </Row>
        ))}
        {tab === 'withdrawals' && q.withdrawals.map((w) => (
          <WithdrawalRow key={w.id} w={w} onPay={(ref) => act(() => decideWithdrawal(w.id, true, ref))}
            onReject={() => act(() => decideWithdrawal(w.id, false))} />
        ))}
        {tab === 'disputes' && q.disputes.map((d) => (
          <Row key={d.id} title={d.order} sub={`${d.reason} • ${d.when}`} amount={d.amount}>
            {d.conversationId && <Act label="ادخل المحادثة كدعم" tone="plain" onPress={() => router.push(`/chat/${d.conversationId}`)} />}
            <Act label="رجّع المبلغ للمشتري" tone="ok" onPress={() => act(() => resolveDispute(d.id, d.amount, 'قرار الإدارة: استرجاع كامل'))} />
            <Act label="الحق مع البائع" tone="no" onPress={() => act(() => resolveDispute(d.id, 0, 'قرار الإدارة: الحق مع البائع'))} />
          </Row>
        ))}
        {tab === 'stores' && apps.map((a) => (
          <Card key={a.id} style={{ gap: space(3) }}>
            <Label size={15} weight="heavy">{a.name}</Label>
            <Label size={12} color={colors.muted}>{`inzal/${a.slug} • ${a.when}`}</Label>
            <View style={styles.acts}>
              <Act label={ar.admin.approve} tone="ok" onPress={() => act(() => reviewApplication(a.id, true))} />
              <Act label={ar.admin.reject} tone="no" onPress={() => act(() => reviewApplication(a.id, false))} />
            </View>
          </Card>
        ))}
        {tab === 'fx' && <FxRates onSave={(c, r) => act(() => setFxRate(c, r))} />}
        {tab === 'large' && q.largeOrders.map((l) => (
          <Row key={l.id} title={l.order} sub={`${l.title} • ${l.when}`} amount={l.amount}>
            <Act label={ar.admin.review} tone="plain" onPress={() => router.push(`/order/${l.order}`)} />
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

export default requireAuth(AdminScreen, 'لوحة الإدارة');
