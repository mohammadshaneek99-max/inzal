import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { cryptoAllowed } from '../src/lib/rtl';
import { Chip, Field, requireAuth } from '../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader } from '../src/components/ui';
import {
  fetchAgents, fetchCliqDeposit, fetchPaymentMethods, fetchUsdtDeposit, requestAgentTopup, requestCliqTopup, createUsdtIntent, fetchMyUsdtIntents, startCardTopup, type UsdtIntent,
  type Agent, type CliqDeposit, type PaymentMethod,
  cancelUsdtIntent, fetchTopupStatus, submitUsdtProof, type TopupState,
} from '../src/data/api';
import { pickMedia, type Picked } from '../src/lib/upload';
import { ar } from '../src/i18n/ar';
import { errorText } from '../src/lib/errors';
import { isLive } from '../src/lib/supabase';
import { useQuery } from '../src/lib/useQuery';
import { useIdempotencyKey } from '../src/lib/useIdempotencyKey';
import { colors, radius, space } from '../src/theme';
import { textEnd } from '../src/lib/rtl';
import { amount2, currencies, useCurrency } from '../src/lib/currency';
import { creditForGross, feeForGross, feeForNet, grossForNet } from '../src/lib/fees';
import { dirIcon } from '../src/lib/rtl';
import { isEn } from '../src/lib/lang';

type Method = 'cliq' | 'usdt' | 'agents' | 'card';
const AGENTS_ENABLED = false;

/** 51 stays «51»; only an amount that really has cents shows them. */
const plain = (v: number) => (Math.abs(v - Math.round(v)) < 0.005 ? String(Math.round(v)) : v.toFixed(2));
/** Keeps «$50» in one piece inside an Arabic sentence (otherwise the sign jumps to the other side). */
const ltr = (t: string) => `\u2066${t}\u2069`;
const dollars = (v: number) => ltr(`$${plain(v)}`);
/** Whole dollars only: the amount people type is the amount that lands in the wallet. */
const wholeOnly = (t: string) => t.replace(/[^0-9]/g, '').slice(0, 6);

/** One line of the top-up summary: the amount in the customer's currency, the other currency under it. */
function SumRow({ label, main, sub, muted, total }: { label: string; main: string; sub?: string; muted?: boolean; total?: boolean }) {
  return (
    <View style={[styles.sumRow, total && styles.sumTotal]}>
      <Label size={total ? 14 : 13} weight={total ? 'heavy' : undefined} color={total ? colors.text : colors.textSoft} style={{ flex: 1 }}>{label}</Label>
      <View style={{ alignItems: 'flex-end' }}>
        <Num size={total ? 17 : 15} color={total ? colors.gold : muted ? colors.textSoft : colors.text}>{main}</Num>
        {sub ? <Num size={12} color={colors.muted}>{sub}</Num> : null}
      </View>
    </View>
  );
}

/** What lands in the wallet for the amount actually sent, and the top-up fee inside it. */
function CreditLine({ gross }: { gross: number }) {
  if (!(gross > 0)) return null;
  return (
    <Label size={13} color={colors.gold}>
      {`سيصل إلى محفظتك \u2066$${creditForGross(gross).toFixed(2)}\u2069 • عمولة الشحن \u2066$${feeForGross(gross).toFixed(2)}\u2069`}
    </Label>
  );
}

/** «بدك كم بمحفظتك؟» → how much to send. The fee is the only commission: product prices stay exact. */
function FeeCalculator() {
  const [want, setWant] = useState('');
  const n = Number(want.replace(',', '.'));
  return (
    <Card style={{ gap: space(2), borderColor: colors.gold, marginBottom: space(3) }}>
      <Label size={15} weight="heavy">كم تريد أن يصل إلى محفظتك؟</Label>
      <Field icon="wallet-outline" keyboardType="decimal-pad" placeholder="مثلاً 50" value={want} onChangeText={setWant} />
      {n > 0 && <Label size={14} weight="bold">{`حوّل \u2066$${grossForNet(n).toFixed(2)}\u2069 (منها \u2066$${(grossForNet(n) - n).toFixed(2)}\u2069 عمولة شحن)`}</Label>}
      <Label size={12} color={colors.muted}>عمولة الشحن: نصف دولار لما دون ⁦$10⁩، ودولار عن كل ⁦$100⁩. تبقى أسعار المنتجات كما هي تماماً.</Label>
    </Card>
  );
}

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
          <Ionicons name="information-circle" size={20} color={colors.icon} />
          <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{agent.instructions}</Label>
        </View>
      )}
      <View style={styles.wrap}>{agent.methods.map((m) => <Chip key={m} label={methodName(m)} active={method === m} onPress={() => setMethod(m)} />)}</View>
      <Field label="المبلغ بالدولار" icon="logo-usd" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
      <CreditLine gross={Number(amount)} />
      <Field label="رقم التحويل" icon="receipt-outline" value={ref} onChangeText={setRef} />
      <Field label="اسم المحوّل" icon="person-outline" value={sender} onChangeText={setSender} />
      {error && <Label size={13} color={colors.danger}>{error}</Label>}
      <Button label={busy ? '...' : 'أرسلت المبلغ'} icon="send" onPress={busy ? undefined : submit} />
    </Card>
  );
}

function Done({ reference, text }: { reference: string; text: string }) {
  return (
    <Card style={{ alignItems: 'center', gap: space(2), marginTop: space(4) }}>
      <Ionicons name="checkmark-circle" size={44} color={colors.success} />
      <Label size={16} weight="heavy" align="center">وصل طلب الشحن</Label>
      <Num size={15} color={colors.gold}>{reference}</Num>
      <Label size={13} color={colors.muted} align="center">{text}</Label>
    </Card>
  );
}

/**
 * CliQ to the platform alias (any Jordanian bank app, Zain Cash or Orange Money can send CliQ).
 * The buyer types the JOD amount, the transfer reference and attaches a screenshot; the
 * top-up waits as «قيد المراجعة» until an admin confirms the money arrived.
 */
function CliqForm({ deposit }: { deposit: CliqDeposit }) {
  const { code, rates } = useCurrency();
  // The customer types what they want in the wallet in their own currency (CliQ itself is always dinars).
  const cur = currencies.find((c) => c.code === code) ?? currencies[0];
  const perUsd = code === 'USD' ? 1 : code === 'JOD' ? deposit.jodPerUsd : (rates[code] ?? 1);
  const inCur = (usd: number) => (code === 'USD' ? dollars(usd) : `\u2067${amount2(usd * perUsd)} ${cur.symbol}\u2069`);
  const jodText = (jod: number) => (isEn ? `${amount2(jod)} JOD` : `\u2067${amount2(jod)} د.أ\u2069`);
  const [copied, setCopied] = useState<'alias' | 'amount' | null>(null);
  const [want, setWant] = useState('');
  const [jod, setJod] = useState('');
  const [ref, setRef] = useState('');
  const [sender, setSender] = useState('');
  const [proof, setProof] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [key, renewKey] = useIdempotencyKey();
  const typed = Number(want.replace(/[٫,]/g, '.')) || 0;
  // Dollars that land in the wallet: exactly what was typed (converted to the cent).
  // Rounded up to the cent so at least the typed amount lands (a riyal or dinar doesn't always split into whole cents).
  const net = code === 'USD' ? Math.round(typed * 100) / 100 : Math.ceil((typed / perUsd) * 100 - 1e-6) / 100;
  const fee = feeForNet(net);
  const gross = grossForNet(net);
  // Dinars to send, rounded up to the fils; the server credits exactly `net` for this transfer.
  const sendJod = net < deposit.min ? 0 : Math.ceil(gross * deposit.jodPerUsd * 100 - 1e-6) / 100;
  const amount = Number(jod.replace(/[٫,]/g, '.')) || sendJod;
  const usd = amount > 0 ? Math.round((amount / deposit.jodPerUsd) * 100) / 100 : 0;
  const changedAmount = Math.abs(amount - sendJod) > 0.005;
  const cleanRef = ref.trim();
  const ready = usd >= deposit.min && /^[A-Za-z0-9/_ -]{4,40}$/.test(cleanRef) && !!proof;

  if (!deposit.alias) {
    return (
      <Card style={[styles.addressCard, { alignItems: 'center' }]}>
        <Ionicons name="time-outline" size={36} color={colors.gold} />
        <Label size={15} weight="heavy" align="center">الشحن عبر كليك غير متاح حالياً</Label>
        <Label size={13} color={colors.muted} align="center">{cryptoAllowed ? 'إلى ذلك الحين يمكنك الشحن بـ USDT' : 'جرّب طريقة شحن أخرى أو عُد لاحقاً.'}</Label>
      </Card>
    );
  }
  if (done) return <Done reference={done} text="سنراجع التحويل ويُضاف الرصيد بعد التأكيد. تابع حالته في سجل المعاملات" />;

  const copy = async (what: 'alias' | 'amount') => {
    await Clipboard.setStringAsync(what === 'alias' ? deposit.alias ?? '' : sendJod.toFixed(2));
    setCopied(what);
    setTimeout(() => setCopied(null), 1800);
  };
  const pick = async () => {
    const [p] = await pickMedia();
    if (p) setProof(p);
  };
  const submit = async () => {
    if (!isLive || !proof) return;
    setBusy(true); setError(null);
    try {
      const r = await requestCliqTopup({ jod: amount, ref: cleanRef, proof, sender: sender.trim(), key, wantUsd: changedAmount ? null : net });
      renewKey(); setDone(r);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <Card style={[styles.addressCard, { gap: space(3), borderColor: colors.gold }]}>
        <Label size={15} weight="heavy">1. كم تريد أن يصل إلى محفظتك؟</Label>
        <Field label={`المبلغ (${cur.label})`} icon="wallet-outline" keyboardType="decimal-pad" value={want}
          onChangeText={(t) => { setWant(t.replace(/[^0-9.,٫]/g, '').slice(0, 9)); setJod(''); }}
          placeholder={`الحد الأدنى ${code === 'USD' ? deposit.min : amount2(deposit.min * perUsd)}`} />
        {net > 0 && net < deposit.min && <Label size={13} color={colors.danger}>{`أقل شحن ${inCur(deposit.min)}`}</Label>}
        {sendJod > 0 && (
          <View style={styles.summary}>
            <SumRow label="يصل إلى محفظتك" main={code === 'USD' ? dollars(net) : inCur(net)} sub={code === 'USD' ? undefined : dollars(net)} />
            <SumRow label="عمولة الشحن (تُضاف فوق المبلغ)" main={dollars(fee)} sub={jodText(fee * deposit.jodPerUsd)} muted />
            <SumRow label="المطلوب تحويله عبر كليك" main={jodText(sendJod)} sub={dollars(gross)} total />
          </View>
        )}
      </Card>

      {sendJod > 0 && <>
        <Card style={[styles.addressCard, { gap: space(3) }]}>
          <Label size={15} weight="heavy">2. حوّل هذا المبلغ عبر كليك</Label>
          <View style={styles.addressRow}>
            <Num size={28} color={colors.gold} style={{ flex: 1, textAlign: textEnd }}>{`${sendJod.toFixed(2)} JOD`}</Num>
            <Pressable accessibilityRole="button" accessibilityLabel="نسخ المبلغ" onPress={() => copy('amount')} style={styles.copyBtn}>
              <Ionicons name={copied === 'amount' ? 'checkmark' : 'copy-outline'} size={20} color={colors.text} />
            </Pressable>
          </View>
          <Label size={13} color={colors.textSoft}>إلى هذا الاسم المستعار</Label>
          <View style={styles.addressRow}>
            <Num size={16} color={colors.text} style={{ flex: 1, textAlign: textEnd }}>{deposit.alias}</Num>
            <Pressable accessibilityRole="button" accessibilityLabel="نسخ الاسم المستعار" onPress={() => copy('alias')} style={styles.copyBtn}>
              <Ionicons name={copied === 'alias' ? 'checkmark' : 'copy-outline'} size={20} color={colors.text} />
            </Pressable>
          </View>
          {deposit.note && <Label size={13} color={colors.muted}>{deposit.note}</Label>}
          <Label size={12} color={colors.muted}>{`سعر الدولار = ${deposit.jodPerUsd} دينار`}</Label>
        </Card>

        <Card style={[styles.addressCard, { gap: space(4) }]}>
          <Label size={15} weight="heavy">3. بعد التحويل، أرسل لنا الإثبات</Label>
          <Field label="المبلغ الذي حوّلته (دينار)" icon="cash-outline" keyboardType="decimal-pad" value={jod} onChangeText={setJod}
            placeholder={sendJod.toFixed(2)} />
          {changedAmount && <CreditLine gross={usd} />}
          <Field label="رقم مرجع التحويل (من إشعار البنك)" icon="receipt-outline" autoCapitalize="characters" autoCorrect={false}
            value={ref} onChangeText={setRef} />
          <Field label="اسم المحوّل (اختياري)" icon="person-outline" value={sender} onChangeText={setSender} />
          <Pressable accessibilityRole="button" onPress={pick} style={styles.proofBox}>
            {proof ? <Image source={{ uri: proof.uri }} style={styles.proofImg} contentFit="contain" />
              : <Ionicons name="image-outline" size={30} color={colors.textSoft} />}
            <Label size={13} weight="bold" color={colors.textSoft}>{proof ? 'تغيير صورة الإثبات' : 'ارفع صورة إشعار التحويل (إلزامي)'}</Label>
          </Pressable>
          {error && <Label size={13} color={colors.danger}>{error}</Label>}
          <Button label={busy ? '...' : 'تم التحويل'} icon="checkmark-circle" onPress={busy || !ready ? undefined : submit} />
          <Label size={13} color={colors.textSoft}>يُضاف الرصيد بعد أن تتأكد الإدارة من وصول التحويل. أي إثبات مزوّر يوقف الحساب</Label>
        </Card>
      </>}
    </>
  );
}

/**
 * USDT (TRC20) to the platform address: the buyer sends, then pastes the transaction ID.
 * The TXID is mandatory and can only be used once (unique in the database); an admin checks
 * it on-chain before the balance is added.
 */
function UsdtForm({ address, min }: { address: string; min: number }) {
  const [want, setWant] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<UsdtIntent | null>(null);
  const [key, renewKey] = useIdempotencyKey();
  const { data: open } = useQuery(fetchMyUsdtIntents, [] as UsdtIntent[]);
  // After «طلب شحن آخر» the earlier request stays in the history and this form starts clean.
  const [fresh, setFresh] = useState(false);
  const intent = made ?? (fresh ? null : open[0] ?? null);
  const net = Number(want) || 0;

  const reserve = async () => {
    setBusy(true); setError(null);
    try { setMade(await createUsdtIntent(net, key)); renewKey(); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  if (intent) return <UsdtSend intent={intent} onNew={() => { setMade(null); setWant(''); setFresh(true); }} />;
  return (
    <>
      <Card style={[styles.addressCard, { gap: space(3), borderColor: colors.gold }]}>
        <Label size={15} weight="heavy">كم تريد أن يصل إلى محفظتك؟</Label>
        <Field label="المبلغ بالدولار (أرقام صحيحة)" icon="logo-usd" keyboardType="number-pad" value={want}
          onChangeText={(t) => setWant(wholeOnly(t))} placeholder={`الحد الأدنى ${min}`} />
        {net > 0 && net < min && <Label size={13} color={colors.danger}>{`أقل شحن ${dollars(min)}`}</Label>}
        {net >= min && (
          <View style={styles.sumBox}>
            <View style={styles.sumLine}><Label size={14} color={colors.textSoft}>يصل إلى محفظتك</Label><Num size={16}>{`$${plain(net)}`}</Num></View>
            <View style={styles.sumLine}><Label size={14} color={colors.textSoft}>عمولة الشحن</Label><Num size={16}>{`$${plain(feeForNet(net))}`}</Num></View>
            <View style={styles.sumRule} />
            <View style={styles.sumLine}><Label size={15} weight="heavy">المبلغ الذي تحوّله</Label><Num size={20} color={colors.gold}>{`${plain(grossForNet(net))} USDT`}</Num></View>
          </View>
        )}
        {error && <Label size={13} color={colors.danger}>{error}</Label>}
        <Button label={busy ? '...' : 'متابعة'} icon={dirIcon('arrow-back')} onPress={busy || !(net >= min) ? undefined : reserve} />
        <Label size={12} color={colors.muted}>العمولة تُضاف فوق المبلغ ولا تُخصم منه: ما تكتبه هنا هو ما يصلك</Label>
      </Card>
      <Label size={12} color={colors.muted} align="center">{`عنوان المنصة: ${address.slice(0, 6)}…${address.slice(-4)} • شبكة TRC20`}</Label>
    </>
  );
}

const POLL_MS = 15000;

/** The amount to send and the address, then the receipt and «إرسال الطلب». The admin approves it. */
function UsdtSend({ intent, onNew }: { intent: UsdtIntent; onNew: () => void }) {
  const [copied, setCopied] = useState<'amount' | 'address' | null>(null);
  const [now, setNow] = useState(Date.now());
  const [proof, setProof] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<TopupState | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  // Where the request stands: also tells a request whose receipt was already sent from a new one.
  useEffect(() => {
    const look = () => { fetchTopupStatus(intent.reference).then(setState).catch(() => {}); };
    look();
    const t = setInterval(look, POLL_MS);
    return () => clearInterval(t);
  }, [intent.reference]);

  const sent = !!state?.hasProof;
  const left = Math.max(0, Date.parse(intent.expiresAt) - now);
  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
  const fee = intent.amount - intent.credit;
  const hasCents = Math.abs(intent.amount - Math.round(intent.amount)) >= 0.005;
  const copy = async (what: 'amount' | 'address') => {
    await Clipboard.setStringAsync(what === 'amount' ? plain(intent.amount) : intent.address);
    setCopied(what);
    setTimeout(() => setCopied(null), 1800);
  };
  const pick = async () => {
    const [p] = await pickMedia();
    if (p) setProof(p);
  };
  const submit = async () => {
    if (!proof) return;
    setBusy(true); setError(null);
    try {
      await submitUsdtProof(intent.reference, proof);
      setState({ status: 'pending', hasProof: true, reason: null });
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const summary = (
    <View style={styles.sumBox}>
      <View style={styles.sumLine}><Label size={14} color={colors.textSoft}>حوّلتَ</Label><Num size={16}>{`${plain(intent.amount)} USDT`}</Num></View>
      <View style={styles.sumLine}><Label size={14} color={colors.textSoft}>إلى العنوان</Label><Num size={13} color={colors.textSoft}>{`${intent.address.slice(0, 8)}…${intent.address.slice(-6)}`}</Num></View>
      <View style={styles.sumLine}><Label size={14} color={colors.textSoft}>يصل إلى محفظتك</Label><Num size={16} color={colors.gold}>{`$${plain(intent.credit)}`}</Num></View>
      <View style={styles.sumLine}><Label size={14} color={colors.textSoft}>رقم الطلب</Label><Num size={13} color={colors.textSoft}>{intent.reference}</Num></View>
    </View>
  );

  if (!state) return <Card style={[styles.addressCard, { alignItems: 'center' }]}><Label size={13} color={colors.muted}>...</Label></Card>;
  if (state?.status === 'confirmed') {
    return (
      <Card style={[styles.addressCard, { alignItems: 'center', gap: space(2) }]}>
        <Ionicons name="checkmark-circle" size={48} color={colors.success} />
        <Label size={18} weight="heavy" align="center">{`أُضيف ${dollars(intent.credit)} إلى محفظتك`}</Label>
        <Label size={13} color={colors.muted} align="center">{`رقم الطلب: ${intent.reference}`}</Label>
        <Button label="العودة إلى المحفظة" onPress={() => router.replace('/wallet')} style={{ alignSelf: 'stretch', marginTop: space(2) }} />
      </Card>
    );
  }
  if (state?.status === 'rejected') {
    return (
      <Card style={[styles.addressCard, { alignItems: 'center', gap: space(2) }]}>
        <Ionicons name="close-circle" size={48} color={colors.danger} />
        <Label size={18} weight="heavy" align="center">رُفض طلب الشحن</Label>
        {!!state.reason && <Label size={13} color={colors.textSoft} align="center">{state.reason}</Label>}
        <Button label="طلب شحن جديد" icon="refresh" onPress={onNew} style={{ alignSelf: 'stretch', marginTop: space(2) }} />
      </Card>
    );
  }
  if (sent) {
    return (
      <Card style={[styles.addressCard, { gap: space(3) }]}>
        <View style={{ alignItems: 'center', gap: space(2) }}>
          <Ionicons name="checkmark-circle" size={44} color={colors.success} />
          <Label size={18} weight="heavy" align="center">أُرسل طلب الشحن</Label>
          <Label size={13} color={colors.textSoft} align="center">تراجعه الإدارة ويُضاف الرصيد بعد الموافقة، وسيصلك إشعار. تجد حالته في سجل المعاملات</Label>
        </View>
        {summary}
        <Button label="سجل المعاملات" variant="outline" onPress={() => router.push('/transactions')} />
        <Pressable accessibilityRole="button" onPress={onNew} hitSlop={8}>
          <Label size={13} weight="bold" color={colors.primaryBright} align="center">طلب شحن آخر</Label>
        </Pressable>
      </Card>
    );
  }

  return (
    <>
      <Card style={[styles.addressCard, { gap: space(3), borderColor: colors.gold }]}>
        <Label size={15} weight="heavy">1. حوّل هذا المبلغ</Label>
        <View style={styles.addressRow}>
          <Num size={28} color={colors.gold} style={{ flex: 1, textAlign: textEnd }}>{`${plain(intent.amount)} USDT`}</Num>
          <Pressable accessibilityRole="button" accessibilityLabel="نسخ المبلغ" onPress={() => copy('amount')} style={styles.copyBtn}>
            <Ionicons name={copied === 'amount' ? 'checkmark' : 'copy-outline'} size={20} color={colors.text} />
          </Pressable>
        </View>
        <Label size={13} color={colors.textSoft}>{`يصل إلى محفظتك ${dollars(intent.credit)} • عمولة الشحن ${dollars(fee)}`}</Label>
        <Label size={13} color={colors.textSoft}>
          {hasCents
            ? 'المبلغ نفسه محجوز الآن لشخص آخر، فأضفنا سنتات تميّز تحويلك، وهي تُضاف إلى رصيدك. حوّل الرقم كما هو'
            : 'يجب أن يصلنا هذا الرقم كما هو. إن كان تطبيقك يخصم رسوم السحب من المبلغ، فزِدها فوقه'}
        </Label>
      </Card>

      <Card style={[styles.addressCard, { gap: space(3) }]}>
        <Label size={15} weight="heavy">2. إلى هذا العنوان، على شبكة TRC20</Label>
        <View style={styles.addressRow}>
          <Num size={13} color={colors.textSoft} style={{ flex: 1, textAlign: textEnd }}>{intent.address}</Num>
          <Pressable accessibilityRole="button" accessibilityLabel={ar.topup.copy} onPress={() => copy('address')} style={styles.copyBtn}>
            <Ionicons name={copied === 'address' ? 'checkmark' : 'copy-outline'} size={20} color={colors.text} />
          </Pressable>
        </View>
        <Label size={13} color={colors.danger}>الشبكة TRC20 (Tron) فقط. التحويل على شبكة أخرى يضيع ولا يُسترد</Label>
      </Card>

      <Card style={[styles.addressCard, { gap: space(3) }]}>
        <Label size={15} weight="heavy">3. ارفع صورة التحويل وأرسل الطلب</Label>
        {left > 0 ? (
          <>
            <Pressable accessibilityRole="button" onPress={pick} style={styles.proofBox}>
              {proof ? <Image source={{ uri: proof.uri }} style={styles.proofImg} contentFit="contain" />
                : <Ionicons name="image-outline" size={30} color={colors.textSoft} />}
              <Label size={13} weight="bold" color={colors.textSoft}>{proof ? 'تغيير الصورة' : 'صورة شاشة التحويل من تطبيقك (إلزامية)'}</Label>
            </Pressable>
            {error && <Label size={13} color={colors.danger}>{error}</Label>}
            <Button label={busy ? '...' : 'إرسال الطلب'} icon="send" onPress={busy || !proof ? undefined : submit} />
            <View style={styles.sumLine}>
              <Label size={13} color={colors.muted}>الوقت المتبقي لإرسال الطلب</Label>
              <Num size={15}>{`${mm}:${String(ss).padStart(2, '0')}`}</Num>
            </View>
            <Label size={13} color={colors.textSoft}>يُضاف الرصيد بعد موافقة الإدارة. أي صورة مزوّرة توقف الحساب</Label>
          </>
        ) : (
          <>
            <Label size={13} color={colors.danger}>انتهى وقت هذا الطلب. لا تحوّل المبلغ الآن</Label>
            <Button label="ابدأ من جديد" icon="refresh" onPress={onNew} />
          </>
        )}
        <Label size={12} color={colors.muted}>{`رقم الطلب: ${intent.reference}`}</Label>
        {left > 0 && (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={busy ? undefined : async () => {
            setBusy(true); setError(null);
            try { await cancelUsdtIntent(intent.reference); onNew(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
          }}>
            <Label size={13} weight="bold" color={colors.primaryBright} align="center">تغيير المبلغ (إن لم تحوّل بعد)</Label>
          </Pressable>
        )}
      </Card>
    </>
  );
}

/** Card top-up: the amount, what the card will be charged, then the gateway's own payment page. */
function CardForm({ feePercent, min, result }: { feePercent: number; min: number; result?: string }) {
  const [want, setWant] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const n = Number(want.replace(',', '.'));
  const valid = Number.isFinite(n) && n >= min && n <= 300;
  const charge = valid ? Math.round(grossForNet(n) * (1 + feePercent / 100) * 100) / 100 : 0;
  const pay = async () => {
    setBusy(true); setError(null);
    try {
      const c = await startCardTopup(n);
      setOpened(c.reference);
      await Linking.openURL(c.url);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Card style={[styles.addressCard, { gap: space(3) }]}>
      {result === 'ok' && <Label size={14} weight="heavy" color={colors.success}>تم الدفع وأُضيف الرصيد إلى محفظتك.</Label>}
      {result === 'cancel' && <Label size={13} color={colors.warn}>أُلغي الدفع ولم يُخصم شيء.</Label>}
      {result === 'fail' && <Label size={13} color={colors.danger}>لم يكتمل الدفع. إن خُصم المبلغ من بطاقتك فراسل الدعم برقم الطلب.</Label>}
      <Label size={15} weight="heavy">الدفع بالبطاقة البنكية</Label>
      <Field label="كم تريد أن يصل إلى محفظتك؟ (بالدولار)" icon="wallet-outline" keyboardType="decimal-pad" placeholder="مثلاً 20" value={want} onChangeText={setWant} />
      {valid && (
        <View style={{ gap: 4 }}>
          <View style={styles.feeRow}><Label size={13} color={colors.textSoft} style={{ flex: 1 }}>يصل إلى محفظتك</Label><Num size={15}>{`$${n.toFixed(2)}`}</Num></View>
          <View style={styles.feeRow}><Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{`عمولة الشحن ورسوم البطاقة (${feePercent}%)`}</Label><Num size={15}>{`$${(charge - n).toFixed(2)}`}</Num></View>
          <View style={styles.feeRow}><Label size={14} weight="heavy" style={{ flex: 1 }}>يُخصم من بطاقتك</Label><Num size={18} color={colors.gold}>{`$${charge.toFixed(2)}`}</Num></View>
        </View>
      )}
      {!!want && !valid && <Label size={12} color={colors.danger}>{`المبلغ بين \u2066$${min}\u2069 و$300 في اليوم.`}</Label>}
      {error && <Label size={13} color={colors.danger}>{error}</Label>}
      <Button label={busy ? '...' : valid ? `ادفع \u2066$${charge.toFixed(2)}\u2069 بالبطاقة` : 'ادفع بالبطاقة'} icon="card" onPress={busy || !valid ? undefined : pay} />
      {opened && <Label size={12} color={colors.textSoft}>{`فُتحت صفحة الدفع. رقم طلبك ${opened}. يُضاف الرصيد تلقائياً فور نجاح الدفع.`}</Label>}
      <Label size={11} color={colors.muted}>تُدخل بيانات بطاقتك في صفحة بوابة الدفع نفسها، ولا تمر عبر إنزال ولا تُحفظ لدينا. رصيد البطاقة يُستخدم للشراء داخل التطبيق.</Label>
    </Card>
  );
}

function Topup() {
  // Top-up agents are hidden until the first agents are added; flip this to bring the option back.
  const agentsEnabled = AGENTS_ENABLED;
  const [method, setMethod] = useState<Method>('cliq');
  const [picked, setPicked] = useState<Agent | null>(null);
  const [sentRef, setSentRef] = useState<string | null>(null);
  const { data: agents } = useQuery(fetchAgents, [] as Agent[]);
  const { data: methods } = useQuery(fetchPaymentMethods, [] as PaymentMethod[]);
  const methodName = (k: string) => methods.find((m) => m.key === k)?.name ?? k;
  const { data: deposit } = useQuery(fetchUsdtDeposit, null as Awaited<ReturnType<typeof fetchUsdtDeposit>>);
  const { data: cliq, loading: cliqLoading } = useQuery(fetchCliqDeposit, null as CliqDeposit | null);
  // Sent here from a product the buyer could not afford yet: offer the way back to it.
  const { returnTo, need, card: cardResult } = useLocalSearchParams<{ returnTo?: string; need?: string; card?: string }>();
  const cardMethod = methods.find((m) => m.key === 'card' && m.active && m.topup);
  useEffect(() => { if (cardResult && cardMethod) setMethod('card'); }, [cardResult, !!cardMethod]);
  const backTo = typeof returnTo === 'string' && (/^\/listing\/[\w-]+$/.test(returnTo) || returnTo === '/cart') ? returnTo : null;
  const goBack = () => (router.canGoBack() ? router.back() : backTo && router.replace(backTo as never));

  return (
    <Screen>
      <ScreenHeader title={ar.topup.title} />
      {method === 'agents' && <FeeCalculator />}
      {backTo && (
        <Card style={styles.returnCard}>
          <Ionicons name="cart-outline" size={22} color={colors.gold} />
          <View style={{ flex: 1, gap: 2 }}>
            <Label size={14} weight="bold">{Number(need) > 0 ? `ينقصك \u2066$${Number(need).toFixed(2)}\u2069 لإكمال طلبك` : 'اشحن وأكمل طلبك'}</Label>
            <Label size={12} color={colors.textSoft}>المنتج غير محجوز. عند وصول الرصيد عُد واضغط «شراء».</Label>
          </View>
          <Button size="sm" label="العودة إلى المنتج" onPress={goBack} />
        </Card>
      )}
      <View style={styles.methods}>
        <MethodCard active={method === 'cliq'} onPress={() => setMethod('cliq')} title="كليك" sub="بنوك ومحافظ أردنية"
          icon={<Ionicons name="phone-portrait-outline" size={38} color={colors.icon} />} />
        {cryptoAllowed && <MethodCard active={method === 'usdt'} onPress={() => setMethod('usdt')} title={ar.topup.usdt} sub={ar.topup.usdtSub}
          icon={<View style={styles.tether}><Label size={22} weight="heavy" align="center">₮</Label></View>} />}
        {cardMethod && <MethodCard active={method === 'card'} onPress={() => setMethod('card')} title="بطاقة بنكية" sub="فيزا وماستركارد"
          icon={<Ionicons name="card-outline" size={38} color={colors.icon} />} />}
        {agentsEnabled && <MethodCard active={method === 'agents'} onPress={() => setMethod('agents')} title={ar.topup.agents} sub={ar.topup.agentsSub}
          icon={<Ionicons name="people" size={38} color={colors.icon} />} />}
      </View>

      {method === 'cliq' && (cliq ? <CliqForm deposit={cliq} /> : !cliqLoading && (
        <Card style={[styles.addressCard, { alignItems: 'center' }]}>
          <Ionicons name="time-outline" size={36} color={colors.gold} />
          <Label size={15} weight="heavy" align="center">الشحن عبر كليك غير متاح حالياً</Label>
          <Label size={13} color={colors.muted} align="center">{cryptoAllowed ? 'اشحن بـ USDT إلى أن يعود.' : 'جرّب طريقة شحن أخرى أو عُد لاحقاً.'}</Label>
        </Card>
      ))}

      {method === 'card' && cardMethod && <CardForm feePercent={cardMethod.topupFeePercent} min={cardMethod.topupMin} result={cardResult} />}

      {cryptoAllowed && method === 'usdt' && (deposit ? <UsdtForm address={deposit.address} min={deposit.min} /> : (
        <Card style={[styles.addressCard, { alignItems: 'center' }]}>
          <Ionicons name="time-outline" size={36} color={colors.gold} />
          <Label size={15} weight="heavy" align="center">الشحن المباشر بـ USDT غير متاح حالياً</Label>
          <Label size={13} color={colors.muted} align="center">اشحن عبر كليك إلى أن يعود.</Label>
        </Card>
      ))}

      {agentsEnabled && method === 'agents' && (
        <View style={{ gap: space(2), marginTop: space(4) }}>
          {sentRef ? (
            <Card style={{ alignItems: 'center', gap: space(2) }}>
              <Ionicons name="checkmark-circle" size={44} color={colors.success} />
              <Label size={16} weight="heavy" align="center">وصل طلب الشحن</Label>
              <Num size={15} color={colors.gold}>{sentRef}</Num>
              <Label size={13} color={colors.muted} align="center">يُضاف الرصيد فور تأكيد التحويل. احتفظ بالرقم.</Label>
            </Card>
          ) : (
            <>
              <Label size={13} color={colors.muted}>{ar.topup.agentNote}</Label>
              {agents.length === 0 && <Label size={14} color={colors.textSoft} align="center">لا يوجد وكلاء متاحون حالياً.</Label>}
              {agents.map((a) => (
                <Pressable key={a.id} accessibilityRole="button" onPress={() => setPicked(picked?.id === a.id ? null : a)}>
                  <Card active={picked?.id === a.id} style={styles.agent}>
                    <View style={[styles.dot, { backgroundColor: a.online ? colors.success : colors.muted }]} />
                    <View style={{ flex: 1 }}>
                      <Label size={15} weight="bold">{a.name}</Label>
                      <Label size={12} color={colors.muted}>{`${a.country} • ${a.methods.map(methodName).join('، ')}`}</Label>
                    </View>
                    <Ionicons name={picked?.id === a.id ? 'chevron-down' : dirIcon('chevron-back')} size={18} color={colors.muted} />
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
        {methods.filter((m) => m.active && m.topup).map((m) => (
          <View key={m.key} style={[styles.feeRow, !m.active && { opacity: 0.5 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={14} weight="bold">{m.name}</Label>
              <Label size={12} color={colors.muted}>
                {m.active && m.topup
                  ? `${m.topupFeePercent > 0 ? `عمولة ${m.topupFeePercent}%` : 'عمولة نصف دولار لما دون \u2066$10\u2069، ودولار عن كل \u2066$100\u2069'} • الحد الأدنى للشحن \u2066$${m.topupMin}\u2069${m.eta ? ` • ${m.eta}` : ''}`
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
  summary: { gap: space(2), padding: space(3), borderRadius: radius.md, backgroundColor: colors.bg },
  sumRow: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  sumTotal: { paddingTop: space(2), borderTopWidth: 1, borderTopColor: colors.line },
  sumBox: { gap: space(2), padding: space(3), borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  sumLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(3) },
  sumRule: { height: 1, backgroundColor: colors.line },
  feeRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingTop: space(2), borderTopWidth: 1, borderColor: colors.line },
  returnCard: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginBottom: space(3), borderColor: colors.gold + '55' },
  returnBtn: { backgroundColor: colors.primary, paddingHorizontal: space(3), height: 36, borderRadius: radius.md, justifyContent: 'center' },
  methods: { flexDirection: 'row', alignItems: 'stretch', gap: space(3) },
  method: { flex: 1, alignItems: 'center', gap: space(1), paddingVertical: space(5), minHeight: 140, justifyContent: 'flex-start' },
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
  copyBtn: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  proofBox: {
    alignItems: 'center', justifyContent: 'center', gap: space(2), minHeight: 110, padding: space(3), borderRadius: radius.md,
    borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, backgroundColor: colors.bg,
  },
  proofImg: { width: '100%', height: 180, borderRadius: radius.sm },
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
