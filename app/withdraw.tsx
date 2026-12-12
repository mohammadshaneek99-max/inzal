import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ConfirmDialog, Field, requireAuth } from '../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader, usd } from '../src/components/ui';
import {
  fetchMyVerification, type MyVerification,
  emptyWallet, fetchPaymentMethods, fetchPayoutDestination, fetchWallet, quoteWithdrawal, requestWithdrawal,
  setPayoutDestination, type PaymentMethod, type WithdrawalQuote,
} from '../src/data/api';
import { ar } from '../src/i18n/ar';
import { useAuth } from '../src/lib/auth';
import { useCurrency } from '../src/lib/currency';
import { errorText } from '../src/lib/errors';
import { isLive } from '../src/lib/supabase';
import { useIdempotencyKey } from '../src/lib/useIdempotencyKey';
import { useQuery } from '../src/lib/useQuery';
import { colors, radius, space } from '../src/theme';

const destLabel = (m: PaymentMethod | undefined) =>
  !m ? 'وجهة السحب' : m.channel === 'usdt' ? 'عنوان USDT (TRC20)' : `الاسم المستعار أو رقم المحفظة على ${m.name}`;

function feeText(m: PaymentMethod) {
  const parts = [];
  if (m.withdrawFeePercent > 0) parts.push(`${m.withdrawFeePercent}%`);
  if (m.withdrawFeeFixed > 0) parts.push(`$${m.withdrawFeeFixed}`);
  return parts.length ? `رسوم ${parts.join(' + ')}` : 'بدون رسوم إضافية';
}

function WithdrawScreen() {
  const { session } = useAuth();
  const { rates } = useCurrency();
  const jodRate = rates.JOD ?? null;
  const uid = session?.user.id;
  const { data: wallet, reload: reloadWallet } = useQuery(() => fetchWallet(uid), emptyWallet, [uid]);
  const { data: dest, reload: reloadDest } = useQuery(() => fetchPayoutDestination(uid), null as Awaited<ReturnType<typeof fetchPayoutDestination>>, [uid]);
  const { data: methods } = useQuery(fetchPaymentMethods, [] as PaymentMethod[]);
  const { data: verif } = useQuery(() => (uid ? fetchMyVerification() : Promise.resolve(null)), null as MyVerification, [uid]);
  const withdrawMethods = methods.filter((m) => m.withdraw && m.active);

  const [editing, setEditing] = useState(false);
  const [provider, setProvider] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [quote, setQuote] = useState<WithdrawalQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [key, renewKey] = useIdempotencyKey();
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<{ amount: number; net: number; reference: string } | null>(null);

  const value = Number(amount) || 0;
  const current = withdrawMethods.find((m) => m.key === (editing || !dest ? provider : dest.provider));

  // Ask the server for the exact fees whenever the amount settles.
  useEffect(() => {
    if (!dest || editing) return;
    const t = setTimeout(() => { quoteWithdrawal(value).then(setQuote).catch(() => setQuote(null)); }, 300);
    return () => clearTimeout(t);
  }, [value, dest, editing]);

  const run = async (fn: () => Promise<string | void>, okText: (r: string | void) => string) => {
    if (!isLive) return;
    setBusy(true); setMessage(null);
    try { const r = await fn(); setMessage({ ok: true, text: okText(r) }); } catch (e) { setMessage({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };

  const showForm = !dest || editing;
  const min = quote?.min ?? 20;
  const tooLow = value > 0 && value < min;
  const tooHigh = value > wallet.available;
  const blocked = value <= 0 || tooLow || tooHigh;
  const fees = (quote?.platformFee ?? 0) + (quote?.providerFee ?? 0);
  const net = quote?.net ?? Math.max(0, value);

  return (
    <Screen>
      <ScreenHeader title={ar.withdraw.title} />
      <Card glow style={styles.balance}>
        <Label size={13} color={colors.muted}>{ar.withdraw.available}</Label>
        <Num size={34} color={colors.gold}>{usd(wallet.available)}</Num>
      </Card>
      {showForm ? (
        <View style={{ gap: space(4), marginTop: space(5) }}>
          <Label size={15} weight="heavy">أين تريد أن تستلم؟</Label>
          <View style={{ gap: space(2) }}>
            {withdrawMethods.map((m) => (
              <Pressable key={m.key} accessibilityRole="radio" accessibilityState={{ selected: provider === m.key }} onPress={() => setProvider(m.key)}>
                <Card active={provider === m.key} style={styles.method}>
                  <Ionicons name={m.channel === 'usdt' ? 'logo-usd' : 'phone-portrait-outline'} size={22} color={colors.icon} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Label size={15} weight="bold">{m.name}</Label>
                    <Label size={12} color={colors.muted}>{`${feeText(m)} • الحد الأدنى للسحب $${m.withdrawMin}${m.eta ? ` • ${m.eta}` : ''}`}</Label>
                  </View>
                  <Ionicons name={provider === m.key ? 'radio-button-on' : 'radio-button-off'} size={20} color={provider === m.key ? colors.primaryBright : colors.muted} />
                </Card>
              </Pressable>
            ))}
            {methods.filter((m) => !m.active && m.channel === 'card').map((m) => (
              <Card key={m.key} style={[styles.method, { opacity: 0.5 }]}>
                <Ionicons name="card-outline" size={22} color={colors.muted} />
                <Label size={15} weight="bold" style={{ flex: 1 }}>{m.name}</Label>
                <Label size={12} color={colors.muted}>{m.note ?? 'قريباً'}</Label>
              </Card>
            ))}
          </View>
          {provider && <>
            {current?.channel !== 'usdt' && (
              <View style={styles.hint}>
                <Ionicons name="lock-closed" size={16} color={colors.gold} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Label size={12} color={colors.muted}>اسم صاحب الحساب (من هويتك الموثّقة)</Label>
                  <Label size={15} weight="bold">{verif?.status === 'approved' && verif.legalName ? verif.legalName : 'وثّق هويتك أولاً'}</Label>
                </View>
              </View>
            )}
            <Field label={destLabel(current)} icon="wallet-outline" value={address} onChangeText={setAddress} autoCapitalize="none"
              placeholder={current?.channel === 'usdt' ? 'T...' : 'مثال: AHMAD.JO أو 0791234567'} />
            <View style={styles.hint}>
              <Ionicons name="time-outline" size={16} color={colors.warn} />
              <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>{ar.withdraw.addressHint}</Label>
            </View>
            <Button label={busy ? '...' : 'حفظ وجهة السحب'} icon="save" onPress={busy ? undefined : () =>
              run(async () => { await setPayoutDestination(provider, address.trim()); await reloadDest(); setEditing(false); },
                () => 'حُفظت الوجهة. يمكنك السحب إليها بعد 48 ساعة حمايةً لك.')} />
          </>}
          {dest && <Button label="تراجع" variant="outline" onPress={() => setEditing(false)} />}
        </View>
      ) : (
        <>
          <Card style={[styles.method, { marginTop: space(5) }]}>
            <Ionicons name={current?.channel === 'usdt' ? 'logo-usd' : 'phone-portrait-outline'} size={22} color={colors.icon} />
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={14} weight="bold">{current?.name ?? 'وجهة السحب'}</Label>
              <Num size={13} color={colors.textSoft}>{dest!.destination}</Num>
            </View>
            <Pressable accessibilityRole="button" onPress={() => { setEditing(true); setProvider(dest!.provider); setAddress(''); }} hitSlop={8}>
              <Label size={13} weight="bold" color={colors.primaryBright}>تغيير</Label>
            </Pressable>
          </Card>
          {!dest!.ready && (
            <View style={[styles.hint, { marginTop: space(3) }]}>
              <Ionicons name="time-outline" size={16} color={colors.warn} />
              <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>{`تُفعَّل الوجهة ${new Date(dest!.readyAt).toLocaleString('ar-JO')} لحمايتك من سرقة الحساب.`}</Label>
            </View>
          )}

          {done ? (
            <Card style={{ alignItems: 'center', gap: space(2), marginTop: space(4) }}>
              <Ionicons name="checkmark-circle" size={48} color={colors.success} />
              <Label size={18} weight="heavy" align="center">أُرسل طلب السحب</Label>
              <View style={[styles.sumBox, { alignSelf: 'stretch' }]}>
                <View style={styles.line}><Label size={14} color={colors.textSoft}>سحبتَ من رصيدك</Label><Num size={16}>{usd(done.amount)}</Num></View>
                <View style={styles.line}><Label size={14} color={colors.textSoft}>يصلك</Label><Num size={18} color={colors.gold}>{usd(done.net)}</Num></View>
                <View style={styles.line}><Label size={14} color={colors.textSoft}>إلى</Label><Num size={13} color={colors.textSoft}>{dest!.destination}</Num></View>
                {!!done.reference && <View style={styles.line}><Label size={14} color={colors.textSoft}>رقم الطلب</Label><Num size={13} color={colors.textSoft}>{done.reference}</Num></View>}
              </View>
              <Label size={13} color={colors.muted} align="center">{ar.withdraw.note}</Label>
            </Card>
          ) : (
          <>
          <View style={{ gap: space(2), marginTop: space(4) }}>
            <Field label="كم تريد أن تسحب؟ (دولار)" icon="cash-outline" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={`الحد الأدنى ${min}`} />
            <View style={styles.line}>
              <Label size={13} color={tooLow || tooHigh ? colors.danger : colors.muted}>{tooHigh ? 'المبلغ أكبر من رصيدك المتاح' : `الحد الأدنى للسحب $${min}`}</Label>
              {wallet.available >= min && (
                <Pressable accessibilityRole="button" onPress={() => setAmount(String(Math.floor(wallet.available * 100) / 100))} hitSlop={6}>
                  <Label size={13} weight="bold" color={colors.primaryBright}>سحب الكل</Label>
                </Pressable>
              )}
            </View>
          </View>

          {value > 0 && (
            <Card style={styles.summary}>
              <View style={styles.line}><Label color={colors.textSoft}>تسحب من رصيدك</Label><Num>{usd(value)}</Num></View>
              {fees > 0
                ? <View style={styles.line}><Label color={colors.textSoft}>الرسوم</Label><Num>{`- ${usd(fees)}`}</Num></View>
                : <View style={styles.line}><Label color={colors.textSoft}>الرسوم</Label><Label color={colors.success}>بدون رسوم</Label></View>}
              <View style={styles.divider} />
              <View style={styles.line}>
                <Label size={16} weight="heavy">يصلك</Label>
                <Num size={24} color={colors.gold}>{usd(net)}</Num>
              </View>
              {dest?.provider === 'cliq' && jodRate && (
                <Label size={13} color={colors.textSoft}>{`تقريباً ${(net * jodRate).toFixed(2)} دينار عبر كليك`}</Label>
              )}
              <Label size={13} color={colors.textSoft}>{`يبقى في رصيدك ${usd(Math.max(0, wallet.available - value))}`}</Label>
            </Card>
          )}

          <Button label={busy ? '...' : value > 0 && !blocked ? `اسحب ${usd(value)}` : ar.withdraw.submit} icon="arrow-up-circle" style={{ marginTop: space(5) }}
            onPress={busy || blocked || !dest!.ready ? undefined : () => setAsking(true)} />
          <ConfirmDialog visible={asking} title="تأكيد السحب" confirmLabel="تأكيد السحب"
            message={`تسحب ${usd(value)} ويصلك ${usd(net)} على ${current?.name ?? 'وجهتك'}: ${dest!.destination}`}
            onCancel={() => setAsking(false)}
            onConfirm={() => {
              setAsking(false);
              run(async () => {
                const r = await requestWithdrawal(value, key);
                renewKey(); await reloadWallet();
                setDone({ amount: value, net, reference: typeof r === 'string' ? r : '' });
                return r;
              }, () => '');
            }} />
          </>
          )}
        </>
      )}
      {message && !!message.text && <Label size={14} color={message.ok ? colors.success : colors.danger} align="center" style={{ marginTop: space(3) }}>{message.text}</Label>}
      <Pressable accessibilityRole="link" onPress={() => router.push('/transactions')} style={{ marginTop: space(4) }}>
        <Label size={14} weight="bold" color={colors.primaryBright} align="center">سجل المعاملات وحالة كل طلب</Label>
      </Pressable>
      <Label size={12} color={colors.muted} align="center" style={{ marginTop: space(3) }}>{ar.withdraw.note}</Label>
      <Card style={{ gap: space(2), marginTop: space(6) }}>
        <Label size={14} weight="heavy">شروط السحب</Label>
        {[
          `الحد الأدنى $${min}، وطلب سحب واحد مفتوح في الوقت نفسه`,
          'السحب يتطلب توثيق الهوية',
          'من ليس لديه متجر: يلزمه طلب شراء مكتمل، ويسحب بالطريقة التي شحن بها',
          'لا سحب مع نزاع مفتوح على متجرك',
          'للسحب حد يومي. والتاجر الذي يسحب بطريقة غير التي دفع بها أغلب زبائنه تُضاف عليه رسوم تظهر قبل التأكيد',
          'أي وجهة سحب جديدة أو معدّلة تُفعَّل بعد 48 ساعة، حمايةً من سرقة الحساب',
          'الرصيد المحجوز والأرباح المعلّقة لا تُسحب إلى أن تُحرَّر (3 أيام على الأقل بعد اكتمال الطلب)',
        ].map((t) => (
          <View key={t} style={{ flexDirection: 'row', gap: space(2) }}>
            <Label size={12} color={colors.gold}>•</Label>
            <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>{t}</Label>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  balance: { alignItems: 'center', gap: space(1), paddingVertical: space(5) },
  method: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  hint: { flexDirection: 'row', alignItems: 'center', gap: space(2), padding: space(3), borderRadius: radius.md, backgroundColor: colors.warnSoft },
  summary: { marginTop: space(4), gap: space(3) },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  divider: { height: 1, backgroundColor: colors.line },
  sumBox: { gap: space(2), padding: space(3), borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
});

export default requireAuth(WithdrawScreen, 'سحب الرصيد');
