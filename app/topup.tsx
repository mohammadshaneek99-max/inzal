import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Chip, Field, requireAuth } from '../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader } from '../src/components/ui';
import {
  fetchAgents, fetchCliqDeposit, fetchPaymentMethods, fetchUsdtDeposit, requestAgentTopup, requestCliqTopup, createUsdtIntent, fetchMyUsdtIntents, startCardTopup, type UsdtIntent,
  type Agent, type CliqDeposit, type PaymentMethod,
} from '../src/data/api';
import { pickMedia, type Picked } from '../src/lib/upload';
import { ar } from '../src/i18n/ar';
import { errorText } from '../src/lib/errors';
import { isLive } from '../src/lib/supabase';
import { useQuery } from '../src/lib/useQuery';
import { useIdempotencyKey } from '../src/lib/useIdempotencyKey';
import { colors, radius, space } from '../src/theme';
import { textEnd } from '../src/lib/rtl';
import { creditForGross, feeForGross, grossForNet } from '../src/lib/fees';

type Method = 'cliq' | 'usdt' | 'agents' | 'card';
const AGENTS_ENABLED = false;

/** What lands in the wallet for the amount actually sent, and the top-up fee inside it. */
function CreditLine({ gross }: { gross: number }) {
  if (!(gross > 0)) return null;
  return (
    <Label size={13} color={colors.gold}>
      {`سيصل إلى محفظتك $${creditForGross(gross).toFixed(2)} • عمولة الشحن $${feeForGross(gross).toFixed(2)}`}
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
      {n > 0 && <Label size={14} weight="bold">{`حوّل $${grossForNet(n).toFixed(2)} (منها $${(grossForNet(n) - n).toFixed(2)} عمولة شحن)`}</Label>}
      <Label size={12} color={colors.muted}>عمولة الشحن: نصف دولار لما دون 10$، ودولار عن كل 100$. تبقى أسعار المنتجات كما هي تماماً.</Label>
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
  const [copied, setCopied] = useState(false);
  const [jod, setJod] = useState('');
  const [ref, setRef] = useState('');
  const [sender, setSender] = useState('');
  const [proof, setProof] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [key, renewKey] = useIdempotencyKey();
  const amount = Number(jod.replace(',', '.'));
  const usd = amount > 0 ? Math.round((amount / deposit.jodPerUsd) * 100) / 100 : 0;
  const minJod = Math.ceil(deposit.min * deposit.jodPerUsd * 100) / 100;
  const cleanRef = ref.trim();
  const ready = usd >= deposit.min && /^[A-Za-z0-9/_ -]{4,40}$/.test(cleanRef) && !!proof;

  if (!deposit.alias) {
    return (
      <Card style={[styles.addressCard, { alignItems: 'center' }]}>
        <Ionicons name="time-outline" size={36} color={colors.gold} />
        <Label size={15} weight="heavy" align="center">الشحن عبر كليك يُفعَّل قريباً</Label>
        <Label size={13} color={colors.muted} align="center">إلى ذلك الحين يمكنك الشحن بـ USDT.</Label>
      </Card>
    );
  }
  if (done) return <Done reference={done} text="سنراجع التحويل ويُضاف الرصيد بعد التأكيد. تابع حالته في سجل المعاملات." />;

  const copy = async () => {
    await Clipboard.setStringAsync(deposit.alias ?? '');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const pick = async () => {
    const [p] = await pickMedia();
    if (p) setProof(p);
  };
  const submit = async () => {
    if (!isLive || !proof) return;
    setBusy(true); setError(null);
    try {
      const r = await requestCliqTopup({ jod: amount, ref: cleanRef, proof, sender: sender.trim(), key });
      renewKey(); setDone(r);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <Card style={styles.addressCard}>
        <Label size={15} weight="heavy">1. حوّل بالدينار عبر كليك إلى هذا الاسم المستعار</Label>
        <View style={styles.addressRow}>
          <Num size={16} color={colors.text} style={{ flex: 1, textAlign: textEnd }}>{deposit.alias}</Num>
          <Pressable accessibilityRole="button" accessibilityLabel="نسخ الاسم المستعار" onPress={copy} style={styles.copyBtn}>
            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color={colors.text} />
          </Pressable>
        </View>
        {deposit.note && <Label size={12} color={colors.muted}>{deposit.note}</Label>}
        <Label size={12} color={colors.muted}>{`أقل شحن ${minJod} دينار ($${deposit.min}). الدولار = ${deposit.jodPerUsd} دينار.`}</Label>
      </Card>
      <Card style={[styles.addressCard, { gap: space(4) }]}>
        <Label size={15} weight="heavy">2. أدخل معلومات التحويل</Label>
        <Field label="المبلغ الذي حوّلته (دينار)" icon="cash-outline" keyboardType="decimal-pad" value={jod} onChangeText={setJod} />
        <CreditLine gross={usd} />
        <Field label="رقم مرجع التحويل (من إشعار البنك)" icon="receipt-outline" autoCapitalize="characters" autoCorrect={false}
          value={ref} onChangeText={setRef} />
        <Field label="اسم المحوّل (اختياري)" icon="person-outline" value={sender} onChangeText={setSender} />
        <Pressable accessibilityRole="button" onPress={pick} style={styles.proofBox}>
          {proof ? <Image source={{ uri: proof.uri }} style={styles.proofImg} contentFit="contain" />
            : <Ionicons name="image-outline" size={30} color={colors.textSoft} />}
          <Label size={13} weight="bold" color={colors.textSoft}>{proof ? 'تغيير صورة الإثبات' : 'ارفع صورة إثبات التحويل (إلزامي)'}</Label>
        </Pressable>
        {error && <Label size={13} color={colors.danger}>{error}</Label>}
        <Button label={busy ? '...' : 'أرسلت المبلغ'} icon="send" onPress={busy || !ready ? undefined : submit} />
      </Card>
      <View style={styles.warning}>
        <Ionicons name="alert-circle-outline" size={24} color={colors.warn} />
        <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>يُضاف الرصيد بعد أن تتأكد الإدارة من وصول التحويل. أي إثبات مزوّر يوقف الحساب.</Label>
      </View>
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
  const intent = made ?? open[0] ?? null;
  const net = Number(want.replace(',', '.'));

  const reserve = async () => {
    setBusy(true); setError(null);
    try { setMade(await createUsdtIntent(net, key)); renewKey(); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  if (intent) return <UsdtSend intent={intent} onNew={() => { setMade(null); setWant(''); }} />;
  return (
    <>
      <Card style={[styles.addressCard, { gap: space(4) }]}>
        <Label size={15} weight="heavy">1. كم تريد أن يصل إلى محفظتك؟</Label>
        <Field label="المبلغ بالدولار" icon="logo-usd" keyboardType="decimal-pad" value={want} onChangeText={setWant}
          placeholder={`الحد الأدنى ${min}`} />
        {net > 0 && net < min && <Label size={12} color={colors.danger}>{`أقل شحن $${min}.`}</Label>}
        {error && <Label size={13} color={colors.danger}>{error}</Label>}
        <Button label={busy ? '...' : 'حجز مبلغ التحويل'} icon="lock-closed" onPress={busy || !(net >= min) ? undefined : reserve} />
        <Label size={12} color={colors.muted}>
          بعد الحجز نعرض لك العنوان ومبلغاً خاصاً بك (مثلاً 51.37) تحوّله كما هو خلال ساعة، فيُضاف رصيدك تلقائياً
        </Label>
      </Card>
      <View style={styles.warning}>
        <Ionicons name="alert-circle-outline" size={24} color={colors.warn} />
        <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{ar.topup.warning}</Label>
      </View>
      <Label size={11} color={colors.muted} style={{ textAlign: 'center' }}>{`عنوان المنصة: ${address.slice(0, 6)}…${address.slice(-4)}`}</Label>
    </>
  );
}

/** The reserved amount to send, the address, and the time left. */
function UsdtSend({ intent, onNew }: { intent: UsdtIntent; onNew: () => void }) {
  const [copied, setCopied] = useState<'amount' | 'address' | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Date.parse(intent.expiresAt) - now);
  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
  const copy = async (what: 'amount' | 'address') => {
    await Clipboard.setStringAsync(what === 'amount' ? intent.amount.toFixed(2) : intent.address);
    setCopied(what);
    setTimeout(() => setCopied(null), 1800);
  };
  const fee = intent.amount - intent.credit;
  // Keeps «$40.67» in one piece inside an Arabic sentence (otherwise the sign jumps to the other side).
  const ltr = (t: string) => `\u2066${t}\u2069`;
  return (
    <>
      <Card style={[styles.addressCard, { gap: space(2), borderColor: colors.gold }]}>
        <Label size={15} weight="heavy">{`شحن ${ltr(`$${intent.credit.toFixed(2)}`)} إلى محفظتك`}</Label>
        <Label size={13} color={colors.textSoft}>
          افتح التطبيق الذي لديك فيه USDT، واختر «سحب» أو «إرسال»، ثم اتبع الخطوات الثلاث
        </Label>
      </Card>

      <Card style={[styles.addressCard, { gap: space(3) }]}>
        <Label size={15} weight="heavy">1. الصق هذا العنوان واختر شبكة TRC20</Label>
        <View style={styles.addressRow}>
          <Num size={13} color={colors.textSoft} style={{ flex: 1, textAlign: textEnd }}>{intent.address}</Num>
          <Pressable accessibilityRole="button" accessibilityLabel={ar.topup.copy} onPress={() => copy('address')} style={styles.copyBtn}>
            <Ionicons name={copied === 'address' ? 'checkmark' : 'copy-outline'} size={20} color={colors.text} />
          </Pressable>
        </View>
        <Label size={13} color={colors.danger}>الشبكة TRC20 (Tron) فقط. التحويل على شبكة أخرى يضيع ولا يُسترد</Label>
      </Card>

      <Card style={[styles.addressCard, { gap: space(3) }]}>
        <Label size={15} weight="heavy">2. أرسل هذا المبلغ كما هو</Label>
        <View style={styles.addressRow}>
          <Num size={28} color={colors.gold} style={{ flex: 1, textAlign: textEnd }}>{`${intent.amount.toFixed(2)} USDT`}</Num>
          <Pressable accessibilityRole="button" accessibilityLabel="نسخ المبلغ" onPress={() => copy('amount')} style={styles.copyBtn}>
            <Ionicons name={copied === 'amount' ? 'checkmark' : 'copy-outline'} size={20} color={colors.text} />
          </Pressable>
        </View>
        <Label size={13} color={colors.textSoft}>{`${ltr(`$${intent.credit.toFixed(2)}`)} لمحفظتك + ${ltr(`$${fee.toFixed(2)}`)} عمولة الشحن`}</Label>
        <Label size={13} color={colors.textSoft}>
          هذا الرقم خاص بك، وبه نعرف أن التحويل منك. إن وصل أكثر أو أقل ولو بسنت فلن يُضاف الرصيد تلقائياً
        </Label>
        <Label size={13} color={colors.textSoft}>
          إن كان تطبيقك يخصم رسوم السحب من المبلغ نفسه، فزِد الرسوم حتى يصل إلينا الرقم أعلاه تماماً
        </Label>
      </Card>

      <Card style={[styles.addressCard, { alignItems: 'center', gap: space(2) }]}>
        <Label size={15} weight="heavy" style={{ alignSelf: 'stretch' }}>3. انتظر، ويُضاف رصيدك تلقائياً</Label>
        <Label size={13} color={colors.muted}>{left > 0 ? 'أرسل التحويل خلال' : 'انتهى وقت هذا المبلغ'}</Label>
        {left > 0 && <Num size={24}>{`${mm}:${String(ss).padStart(2, '0')}`}</Num>}
        <Label size={13} color={colors.textSoft} align="center">
          {left > 0
            ? 'يصل الرصيد خلال دقيقة أو دقيقتين من التحويل ويصلك إشعار. لا حاجة إلى إرسال إثبات أو رقم عملية'
            : 'لا تحوّل هذا المبلغ الآن. احجز مبلغاً جديداً'}
        </Label>
        <Label size={12} color={colors.muted} align="center">{`رقم الطلب: ${intent.reference}`}</Label>
        {left <= 0 && <Button label="حجز مبلغ جديد" icon="refresh" onPress={onNew} />}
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
      {!!want && !valid && <Label size={12} color={colors.danger}>{`المبلغ بين $${min} و$300 في اليوم.`}</Label>}
      {error && <Label size={13} color={colors.danger}>{error}</Label>}
      <Button label={busy ? '...' : valid ? `ادفع $${charge.toFixed(2)} بالبطاقة` : 'ادفع بالبطاقة'} icon="card" onPress={busy || !valid ? undefined : pay} />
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
      {method !== 'usdt' && method !== 'card' && <FeeCalculator />}
      {backTo && (
        <Card style={styles.returnCard}>
          <Ionicons name="cart-outline" size={22} color={colors.gold} />
          <View style={{ flex: 1, gap: 2 }}>
            <Label size={14} weight="bold">{need ? `ناقصك $${need} لإكمال طلبك` : 'اشحن وأكمل طلبك'}</Label>
            <Label size={12} color={colors.textSoft}>المنتج غير محجوز. عند وصول الرصيد عُد واضغط «شراء».</Label>
          </View>
          <Button size="sm" label="العودة إلى المنتج" onPress={goBack} />
        </Card>
      )}
      <View style={styles.methods}>
        <MethodCard active={method === 'cliq'} onPress={() => setMethod('cliq')} title="كليك" sub="بنوك ومحافظ أردنية"
          icon={<Ionicons name="phone-portrait-outline" size={38} color={colors.icon} />} />
        <MethodCard active={method === 'usdt'} onPress={() => setMethod('usdt')} title={ar.topup.usdt} sub={ar.topup.usdtSub}
          icon={<View style={styles.tether}><Label size={22} weight="heavy" align="center">₮</Label></View>} />
        {cardMethod && <MethodCard active={method === 'card'} onPress={() => setMethod('card')} title="بطاقة بنكية" sub="فيزا وماستركارد"
          icon={<Ionicons name="card-outline" size={38} color={colors.icon} />} />}
        {agentsEnabled && <MethodCard active={method === 'agents'} onPress={() => setMethod('agents')} title={ar.topup.agents} sub={ar.topup.agentsSub}
          icon={<Ionicons name="people" size={38} color={colors.icon} />} />}
      </View>

      {method === 'cliq' && (cliq ? <CliqForm deposit={cliq} /> : !cliqLoading && (
        <Card style={[styles.addressCard, { alignItems: 'center' }]}>
          <Ionicons name="time-outline" size={36} color={colors.gold} />
          <Label size={15} weight="heavy" align="center">الشحن عبر كليك غير متاح حالياً</Label>
          <Label size={13} color={colors.muted} align="center">اشحن بـ USDT إلى أن يعود.</Label>
        </Card>
      ))}

      {method === 'card' && cardMethod && <CardForm feePercent={cardMethod.topupFeePercent} min={cardMethod.topupMin} result={cardResult} />}

      {method === 'usdt' && (deposit ? <UsdtForm address={deposit.address} min={deposit.min} /> : (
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
        {methods.filter((m) => m.active || m.channel === 'card').map((m) => (
          <View key={m.key} style={[styles.feeRow, !m.active && { opacity: 0.5 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={14} weight="bold">{m.name}</Label>
              <Label size={12} color={colors.muted}>
                {m.active && m.topup
                  ? `${m.topupFeePercent > 0 ? `عمولة ${m.topupFeePercent}%` : 'عمولة نصف دولار لما دون $10، ودولار عن كل $100'} • الحد الأدنى للشحن $${m.topupMin}${m.eta ? ` • ${m.eta}` : ''}`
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
