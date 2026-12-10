import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Chip, Field, requireAuth } from '../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader } from '../src/components/ui';
import { fetchAgents, fetchDepositAddress, fetchPaymentMethods, requestAgentTopup, type Agent, type PaymentMethod } from '../src/data/api';
import { ar } from '../src/i18n/ar';
import { useAuth } from '../src/lib/auth';
import { errorText } from '../src/lib/errors';
import { isLive } from '../src/lib/supabase';
import { useQuery } from '../src/lib/useQuery';
import { useIdempotencyKey } from '../src/lib/useIdempotencyKey';
import { colors, radius, space } from '../src/theme';
import { textEnd } from '../src/lib/rtl';

type Method = 'usdt' | 'agents';

function MethodCard({ active, onPress, title, sub, icon }: {
  active: boolean; onPress: () => void; title: string; sub: string; icon: React.ReactNode;
}) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: active }} accessibilityLabel={title}
      onPress={onPress} style={{ flex: 1 }}>
      <Card active={active} glow={active} style={styles.method}>
        {active && <View style={styles.check}><Ionicons name="checkmark" size={14} color={colors.text} /></View>}
        {icon}
        <Label size={15} weight="heavy" align="center">{title}</Label>
        <Label size={13} color={colors.textSoft} align="center">{sub}</Label>
      </Card>
    </Pressable>
  );
}

function AgentForm({ agent, onDone, methodName }: { agent: Agent; onDone: (ref: string) => void; methodName: (k: string) => string }) {
  const [method, setMethod] = useState(agent.methods[0]);
  const [amount, setAmount] = useState('');
  const [ref, setRef] = useState('');
  const [sender, setSender] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, renewKey] = useIdempotencyKey();

  const submit = async () => {
    if (!isLive) { onDone('TOP-DEMO'); return; }
    setBusy(true); setError(null);
    try {
      const reference = await requestAgentTopup({ agentId: agent.id, amount: Number(amount), method, ref: ref.trim(), sender: sender.trim(), key });
      renewKey();
      onDone(reference);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <Card style={{ gap: space(4), marginTop: space(3) }}>
      {agent.instructions && (
        <View style={styles.instructions}>
          <Ionicons name="information-circle" size={20} color="#A78BFA" />
          <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{agent.instructions}</Label>
        </View>
      )}
      <View style={styles.wrap}>{agent.methods.map((m) => <Chip key={m} label={methodName(m)} active={method === m} onPress={() => setMethod(m)} />)}</View>
      <Field label="المبلغ بالدولار" icon="logo-usd" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
      <Field label="رقم التحويل" icon="receipt-outline" value={ref} onChangeText={setRef} />
      <Field label="اسم المحوّل" icon="person-outline" value={sender} onChangeText={setSender} />
      {error && <Label size={13} color={colors.danger}>{error}</Label>}
      <Button label={busy ? '...' : 'أرسلت المبلغ'} icon="send" onPress={busy ? undefined : submit} />
    </Card>
  );
}

function Topup() {
  const { session } = useAuth();
  const [method, setMethod] = useState<Method>('agents');
  const [copied, setCopied] = useState(false);
  const [picked, setPicked] = useState<Agent | null>(null);
  const [sentRef, setSentRef] = useState<string | null>(null);
  const { data: agents } = useQuery(fetchAgents, [] as Agent[]);
  const { data: methods } = useQuery(fetchPaymentMethods, [] as PaymentMethod[]);
  const methodName = (k: string) => methods.find((m) => m.key === k)?.name ?? k;
  const { data: address } = useQuery(() => fetchDepositAddress(session?.user.id), null as string | null, [session?.user.id]);
  // Sent here from a product the buyer could not afford yet: offer the way back to it.
  const { returnTo, need } = useLocalSearchParams<{ returnTo?: string; need?: string }>();
  const backTo = typeof returnTo === 'string' && /^\/listing\/[\w-]+$/.test(returnTo) ? returnTo : null;
  const goBack = () => (router.canGoBack() ? router.back() : backTo && router.replace(backTo as never));

  const copy = async () => {
    if (!address) return;
    await Clipboard.setStringAsync(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Screen>
      <ScreenHeader title={ar.topup.title} />
      {backTo && (
        <Card style={styles.returnCard}>
          <Ionicons name="cart-outline" size={22} color={colors.gold} />
          <View style={{ flex: 1, gap: 2 }}>
            <Label size={14} weight="bold">{need ? `ناقصك $${need} لإكمال طلبك` : 'اشحن وكمّل طلبك'}</Label>
            <Label size={12} color={colors.textSoft}>المنتج مش محجوز. لما يوصل الرصيد ارجع واضغط شراء.</Label>
          </View>
          <Pressable accessibilityRole="button" onPress={goBack} style={styles.returnBtn}>
            <Label size={13} weight="heavy" color={colors.text}>رجوع للمنتج</Label>
          </Pressable>
        </Card>
      )}
      <View style={styles.methods}>
        <MethodCard active={method === 'usdt'} onPress={() => setMethod('usdt')} title={ar.topup.usdt} sub={ar.topup.usdtSub}
          icon={<View style={styles.tether}><Label size={22} weight="heavy" align="center">₮</Label></View>} />
        <MethodCard active={method === 'agents'} onPress={() => setMethod('agents')} title={ar.topup.agents} sub={ar.topup.agentsSub}
          icon={<Ionicons name="people" size={38} color="#A78BFA" />} />
      </View>

      {method === 'usdt' && (address ? (
        <>
          <Card style={styles.addressCard}>
            <Label size={15} weight="heavy">{ar.topup.address}</Label>
            <View style={styles.addressRow}>
              <Num size={15} color={colors.textSoft} style={{ flex: 1, textAlign: textEnd }}>{`${address.slice(0, 12)}...`}</Num>
              <Pressable accessibilityRole="button" accessibilityLabel={ar.topup.copy} onPress={copy} style={styles.copyBtn}>
                <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color={colors.text} />
              </Pressable>
            </View>
            {!isLive && (
              <View style={styles.qr}>
                <Image source={require('../assets/x/qr-demo.png')} style={{ width: 150, height: 150 }} contentFit="contain" accessibilityLabel="رمز QR لعنوان المحفظة" />
              </View>
            )}
          </Card>
          <View style={styles.warning}>
            <Ionicons name="alert-circle-outline" size={24} color={colors.warn} />
            <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{ar.topup.warning}</Label>
          </View>
        </>
      ) : (
        <Card style={[styles.addressCard, { alignItems: 'center' }]}>
          <Ionicons name="time-outline" size={36} color={colors.gold} />
          <Label size={15} weight="heavy" align="center">الشحن المباشر بـ USDT قريبًا</Label>
          <Label size={13} color={colors.muted} align="center">هسه اشحن عن طريق وكلاء الشحن، والرصيد بينضاف بعد ما يتأكد التحويل.</Label>
        </Card>
      ))}

      {method === 'agents' && (
        <View style={{ gap: space(2), marginTop: space(4) }}>
          {sentRef ? (
            <Card style={{ alignItems: 'center', gap: space(2) }}>
              <Ionicons name="checkmark-circle" size={44} color={colors.success} />
              <Label size={16} weight="heavy" align="center">وصل طلب الشحن</Label>
              <Num size={15} color={colors.gold}>{sentRef}</Num>
              <Label size={13} color={colors.muted} align="center">رح ينضاف الرصيد أول ما يتأكد التحويل. احتفظ بالرقم.</Label>
            </Card>
          ) : (
            <>
              <Label size={13} color={colors.muted}>{ar.topup.agentNote}</Label>
              {agents.length === 0 && <Label size={14} color={colors.textSoft} align="center">ما في وكلاء متاحين هسه.</Label>}
              {agents.map((a) => (
                <Pressable key={a.id} accessibilityRole="button" onPress={() => setPicked(picked?.id === a.id ? null : a)}>
                  <Card active={picked?.id === a.id} style={styles.agent}>
                    <View style={[styles.dot, { backgroundColor: a.online ? colors.success : colors.muted }]} />
                    <View style={{ flex: 1 }}>
                      <Label size={15} weight="bold">{a.name}</Label>
                      <Label size={12} color={colors.muted}>{`${a.country} • ${a.methods.map(methodName).join('، ')}`}</Label>
                    </View>
                    <Ionicons name={picked?.id === a.id ? 'chevron-down' : 'chevron-back'} size={18} color={colors.muted} />
                  </Card>
                </Pressable>
              ))}
              {picked && <AgentForm agent={picked} onDone={setSentRef} methodName={methodName} />}
            </>
          )}
        </View>
      )}

      <Card style={{ gap: space(3), marginTop: space(5) }}>
        <Label size={15} weight="heavy">طرق الشحن والعمولات</Label>
        {methods.map((m) => (
          <View key={m.key} style={[styles.feeRow, !m.active && { opacity: 0.5 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={14} weight="bold">{m.name}</Label>
              <Label size={12} color={colors.muted}>
                {m.active && m.topup
                  ? `${m.topupFeePercent > 0 ? `عمولة ${m.topupFeePercent}%` : 'بدون عمولة'} • أقل شحن $${m.topupMin}${m.eta ? ` • ${m.eta}` : ''}`
                  : m.note ?? 'قريباً'}
              </Label>
            </View>
            {m.active && m.topup && <Ionicons name="checkmark-circle" size={18} color={colors.success} />}
          </View>
        ))}
      </Card>
      <Pressable accessibilityRole="link" onPress={() => router.push('/transactions')} style={{ marginTop: space(4) }}>
        <Label size={14} weight="bold" color={colors.primaryBright} align="center">سجل المعاملات وحالة كل طلب شحن</Label>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  feeRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingTop: space(2), borderTopWidth: 1, borderColor: colors.line },
  returnCard: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginBottom: space(3), borderColor: colors.gold + '55' },
  returnBtn: { backgroundColor: colors.primary, paddingHorizontal: space(3), height: 36, borderRadius: radius.md, justifyContent: 'center' },
  methods: { flexDirection: 'row', gap: space(3) },
  method: { alignItems: 'center', gap: space(1), paddingVertical: space(5), minHeight: 140, justifyContent: 'center' },
  check: {
    position: 'absolute', top: -1, start: -1, width: 26, height: 26, borderTopStartRadius: radius.lg, borderBottomEndRadius: radius.sm,
    backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center',
  },
  tether: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#26A17B', alignItems: 'center', justifyContent: 'center' },
  addressCard: { marginTop: space(4), gap: space(3) },
  addressRow: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), paddingStart: space(3), paddingEnd: space(1), height: 50,
    borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line,
  },
  copyBtn: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  qr: { alignSelf: 'center', padding: space(2), backgroundColor: '#fff', borderRadius: radius.md },
  warning: {
    flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(4), padding: space(4), borderRadius: radius.lg,
    backgroundColor: colors.warnSoft, borderWidth: 1, borderColor: 'rgba(245,165,36,0.35)',
  },
  agent: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  dot: { width: 10, height: 10, borderRadius: 5 },
  instructions: { flexDirection: 'row', gap: space(2), alignItems: 'flex-start' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
});

export default requireAuth(Topup, 'شحن الرصيد');
