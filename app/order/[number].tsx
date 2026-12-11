import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ConfirmDialog, EmptyState, Field, requireAuth, StatusPill } from '../../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader, money } from '../../src/components/ui';
import {
  acceptOrder, cancelOrder, confirmOrder, declineOrder, fetchOrder, fetchOrderAccountPlayerId, fetchOrderCounterparty, markDelivered, reportFraud, respondDispute, submitOrderReview, subscribeOrder,
  type Counterparty,
  type OrderDetail,
} from '../../src/data/api';
import { checklistFor, stagesFor, type ChecklistItem, type Stage } from '../../src/data/escrow';
import { ar } from '../../src/i18n/ar';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';
import { formatCountdown, useCountdown } from '../../src/lib/useCountdown';
import { pickMedia, signedUrls, uploadFile, type Picked } from '../../src/lib/upload';
import { useCurrency } from '../../src/lib/currency';
import { SkeletonDetail } from '../../src/components/Skeleton';

function Stepper({ stages }: { stages: Stage[] }) {
  return (
    <View style={styles.timeline} accessibilityRole="list">
      {stages.map((st, i) => {
        const last = i === stages.length - 1;
        const color = st.state === 'done' ? colors.success : st.state === 'current' ? colors.primaryBright
          : st.state === 'problem' ? colors.danger : colors.lineStrong;
        const icon = st.state === 'done' ? 'checkmark' : st.state === 'problem' ? 'alert' : st.state === 'current' ? 'ellipse' : null;
        return (
          <View key={st.key} style={styles.step} accessibilityLabel={`${st.title}${st.sub ? `، ${st.sub}` : ''}`}>
            <View style={styles.rail}>
              <View style={[styles.node, st.state === 'todo' ? styles.nodeTodo : { backgroundColor: color }]}>
                {icon && <Ionicons name={icon} size={st.state === 'current' ? 9 : 15} color={colors.text} />}
              </View>
              {!last && <View style={[styles.line, stages[i + 1].state !== 'todo' && { backgroundColor: color }]} />}
            </View>
            <View style={{ flex: 1, paddingBottom: last ? 0 : space(4), gap: 2 }}>
              <Label size={16} weight="heavy" color={st.state === 'todo' ? colors.muted : st.state === 'problem' ? colors.danger : colors.text}>{st.title}</Label>
              {st.sub && <Label size={12} color={colors.textSoft}>{st.sub}</Label>}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Every box must be ticked before «تأكيد الاستلام» works; the server checks the same keys. */
function Checklist({ items, ticked, onToggle }: { items: ChecklistItem[]; ticked: string[]; onToggle: (k: string) => void }) {
  return (
    <Card style={{ gap: space(3), marginTop: space(4) }}>
      <View style={styles.rowCenter}>
        <Ionicons name="clipboard-outline" size={20} color={colors.gold} />
        <Label size={15} weight="heavy" style={{ flex: 1 }}>قبل ما تأكد الاستلام</Label>
        <Num size={13} color={colors.muted}>{`${ticked.length}/${items.length}`}</Num>
      </View>
      {items.map((it) => {
        const on = ticked.includes(it.key);
        return (
          <Pressable key={it.key} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={it.label}
            onPress={() => onToggle(it.key)} style={styles.checkRow}>
            <View style={[styles.box, on && styles.boxOn]}>{on && <Ionicons name="checkmark" size={16} color={colors.text} />}</View>
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={14} weight="bold">{it.label}</Label>
              <Label size={12} color={colors.muted}>{it.hint}</Label>
            </View>
          </Pressable>
        );
      })}
    </Card>
  );
}

const DELIVERY_LABEL: Record<string, string> = {
  by_player_id: 'شحن على الـ Player ID', gift_friendship: 'هدية بعد صداقة', in_match: 'داخل الماتش', account_handover: 'تسليم حساب',
  redeem_code: 'كود استرداد', clan_transfer: 'نقل كلان', service_session: 'جلسة خدمة', file: 'ملف',
};

/** What to deliver and to whom: the buyer's Player ID and the quantity, with a copy button. */
function DeliveryInfo({ o, accountId }: { o: OrderDetail; accountId: string | null }) {
  const [copied, setCopied] = useState(false);
  if (accountId) {
    return (
      <Card style={[styles.info, { borderColor: colors.gold + '88' }]}>
        <Label size={14} weight="heavy">الـ Player ID تبع الحساب اللي اشتريته</Label>
        <Num size={20} color={colors.gold}>{accountId}</Num>
        <Label size={12} color={colors.textSoft}>افتح الحساب وتأكد إنه نفس الرقم بالضبط. إذا مختلف لا تأكد الاستلام وافتح نزاع.</Label>
      </Card>
    );
  }
  if (!o.playerUid && o.quantity <= 1) {
    return (
      <Card style={styles.info}>
        <Label size={13} color={colors.muted}>{`طريقة التسليم: ${DELIVERY_LABEL[o.deliveryMethod] ?? o.deliveryMethod}`}</Label>
      </Card>
    );
  }
  return (
    <Card style={[styles.info, !o.isBuyer && { borderColor: colors.gold + '88' }]}>
      <Label size={14} weight="heavy">{o.isBuyer ? 'المعلومات اللي بعثتها للبائع' : 'سلّم على هالمعلومات'}</Label>
      <Label size={13} color={colors.muted}>{`طريقة التسليم: ${DELIVERY_LABEL[o.deliveryMethod] ?? o.deliveryMethod}`}</Label>
      {o.quantity > 1 && <Label size={14} weight="bold">{`الكمية: ${o.quantity}`}</Label>}
      {o.playerUid && (
        <View style={styles.rowCenter}>
          <Label size={14} weight="bold">Player ID:</Label>
          <Num size={18} color={colors.gold} style={{ flex: 1 }}>{o.playerUid}</Num>
          <Pressable accessibilityRole="button" accessibilityLabel="انسخ الـ Player ID" style={styles.copyBtn}
            onPress={async () => { await Clipboard.setStringAsync(o.playerUid ?? ''); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color={colors.icon} />
          </Pressable>
        </View>
      )}
    </Card>
  );
}

const REVIEW_TAGS = ['سريع بالتسليم', 'مطابق للوصف', 'تعامل محترم', 'بنصح فيه'];

/** Shown to the buyer once the order is completed: stars, quick tags and an optional comment. */
/** The other side's locked PUBG identity: match it in the game before delivering or confirming. */
function CounterpartyCard({ orderId }: { orderId: string }) {
  const { data: c } = useQuery(() => fetchOrderCounterparty(orderId), null as Counterparty | null, [orderId]);
  const [copied, setCopied] = useState(false);
  if (!c) return null;
  const seller = c.role === 'seller';
  return (
    <Card style={{ gap: space(2), marginTop: space(4), borderColor: c.onHold ? colors.danger : colors.line }}>
      <View style={styles.rowCenter}>
        <Ionicons name="game-controller" size={18} color={colors.primary} />
        <Label size={15} weight="heavy">{seller ? 'هوية البائع باللعبة' : 'هوية المشتري باللعبة'}</Label>
        <View style={{ flex: 1 }} />
        {c.verified && <View style={styles.rowCenter}><Ionicons name="shield-checkmark" size={14} color={colors.success} /><Label size={11} color={colors.success}>موثّق بالهوية</Label></View>}
      </View>
      <View style={styles.rowCenter}>
        <Label size={13} color={colors.muted}>الـ ID</Label>
        <View style={{ flex: 1 }} />
        <Num size={16}>{c.playerId}</Num>
        <Ionicons name="lock-closed" size={13} color={colors.gold} />
        <Pressable accessibilityRole="button" accessibilityLabel="انسخ الـ ID" hitSlop={8}
          onPress={() => { Clipboard.setStringAsync(c.playerId).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={copied ? colors.success : colors.icon} />
        </Pressable>
      </View>
      <View style={styles.rowCenter}>
        <Label size={13} color={colors.muted}>الاسم باللعبة</Label>
        <View style={{ flex: 1 }} />
        <Label size={15} weight="bold">{c.gameName}</Label>
      </View>
      <View style={styles.rowCenter}>
        <Label size={13} color={colors.muted}>الليفل</Label>
        <View style={{ flex: 1 }} />
        <Num size={15} color={colors.gold}>{String(c.level)}</Num>
      </View>
      {c.names.length > 0 && <Label size={12} color={colors.warn}>{`أسماء قديمة: ${c.names.map((n) => n.name).join('، ')}`}</Label>}
      {c.onHold && <Label size={12} weight="bold" color={colors.danger}>عليه بلاغ نصب مفتوح، الدعم بيراجعه.</Label>}
      <Label size={12} color={colors.textSoft}>
        {seller ? 'قبل ما تأكد الاستلام، تأكد باللعبة إنه نفس الـ ID والاسم.' : 'سلّم بس لهاد الـ ID باللعبة، وصوّر شاشة التسليم.'}
      </Label>
    </Card>
  );
}

/** «بلّغ عن نصب» on a disputed order: the other side is held until support decides. */
function FraudReport({ onSend, busy }: { onSend: (details: string) => void; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState('');
  if (!open) return <Button label="بلّغ عن نصب" icon="warning" variant="outline" onPress={() => setOpen(true)} />;
  return (
    <View style={{ gap: space(2) }}>
      <Field label="شو صار؟" multiline value={details} onChangeText={setDetails} placeholder="مثلاً: دفعت وما سلّمني، وصار يحظرني باللعبة" />
      <Label size={12} color={colors.muted}>الطرف الثاني بيتوقف مؤقتاً (ما بيسحب وما بيبيع) لحد قرار الدعم. البلاغ الكاذب بيأثر على حسابك.</Label>
      <View style={{ flexDirection: 'row', gap: space(2) }}>
        <Button label={busy ? '...' : 'أرسل البلاغ'} icon="send" style={{ flex: 2 }} onPress={busy || details.trim().length < 10 ? undefined : () => onSend(details.trim())} />
        <Button label="تراجع" variant="outline" style={{ flex: 1 }} onPress={() => setOpen(false)} />
      </View>
    </View>
  );
}

function ReviewCard({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true); setError(null);
    try { await submitOrderReview(orderId, rating, tags, comment.trim()); onDone(); } catch (e) {
      if ((e as { hint?: string })?.hint === 'already_reviewed') onDone(); else setError(errorText(e));
    } finally { setBusy(false); }
  };
  return (
    <Card style={{ gap: space(3), marginTop: space(4), borderColor: colors.gold + '66' }}>
      <Label size={15} weight="heavy">قيّم البائع</Label>
      <View style={[styles.rowCenter, { justifyContent: 'center', gap: space(2) }]}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} نجوم`} onPress={() => setRating(n)} hitSlop={4}>
            <Ionicons name={n <= rating ? 'star' : 'star-outline'} size={32} color={colors.gold} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {REVIEW_TAGS.map((t) => {
          const on = tags.includes(t);
          return (
            <Pressable key={t} onPress={() => setTags((x) => (on ? x.filter((y) => y !== t) : [...x, t]))} style={[styles.tag, on && styles.tagOn]}>
              <Label size={12} weight="bold" color={on ? colors.text : colors.textSoft}>{t}</Label>
            </Pressable>
          );
        })}
      </View>
      <Field placeholder="كلمتين عن تجربتك (اختياري)" multiline value={comment} onChangeText={setComment} />
      {error && <Label size={13} color={colors.danger}>{error}</Label>}
      <Button label={busy ? '...' : 'أرسل التقييم'} icon="star" variant="gold" onPress={busy || rating === 0 ? undefined : send} />
    </Card>
  );
}

function OrderScreen() {
  useCurrency();
  const { number } = useLocalSearchParams<{ number: string }>();
  const { session } = useAuth();
  const { data: o, reload, loading, error: loadError } = useQuery<OrderDetail | null>(() => fetchOrder(number, session?.user.id), null, [number, session?.user.id]);
  const left = useCountdown(o?.deadline ?? null);
  const deliverLeft = useCountdown(o?.status === 'accepted' ? o?.deliverDeadline ?? null : null);
  const [evidence, setEvidence] = useState<Picked[]>([]);
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [justReviewed, setJustReviewed] = useState(false);
  const wantsAccountId = !!o && o.isBuyer && o.deliveryMethod === 'account_handover' && ['accepted', 'delivered', 'disputed', 'completed'].includes(o.status);
  const { data: accountId } = useQuery(() => (wantsAccountId && o ? fetchOrderAccountPlayerId(o.id) : Promise.resolve(null)), null as string | null, [o?.id, wantsAccountId]);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [response, setResponse] = useState('');
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [proofs, setProofs] = useState<Picked[]>([]);
  const proofKey = o?.proofPaths.join('|') ?? '';
  const { data: proofUrls } = useQuery(() => signedUrls('chat-media', o?.proofPaths ?? []), [] as string[], [proofKey]);

  // Stay current while the other side acts: refresh on focus and on every change to this order.
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  const orderId = o?.id;
  useEffect(() => (orderId && isLive ? subscribeOrder(orderId, () => { reload(); }) : undefined), [orderId, reload]);

  const act = async (fn: () => Promise<void>) => {
    if (!isLive) return;
    setBusy(true); setError(null);
    try { await fn(); await reload(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const copy = async () => {
    await Clipboard.setStringAsync(number);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (!o) {
    return (
      <Screen>
        <ScreenHeader title={ar.order.title} />
        {loading ? <SkeletonDetail />
          : loadError != null ? (
            <View style={{ gap: space(3) }}>
              <EmptyState text={errorText(loadError)} icon="cloud-offline-outline" />
              <Button label="جرّب مرة ثانية" icon="refresh" variant="outline" onPress={() => reload()} />
            </View>
          ) : <EmptyState text="ما لقينا هالطلب، أو مش إلك." icon="receipt-outline" />}
      </Screen>
    );
  }
  const readOnly = !o.isBuyer && !o.isSeller;
  const lateForBuyer = o.isBuyer && o.status === 'accepted' && !!o.deliverDeadline && deliverLeft <= 0;

  const stages = stagesFor({ status: o.status, accepted: o.accepted, inspectionHours: o.inspectionHours, isBuyer: o.isBuyer });
  const items = checklistFor(o.deliveryMethod);
  const allTicked = items.every((it) => ticked.includes(it.key));
  const toggle = (k: string) => setTicked((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]));
  const canDisputeAfter = o.status === 'completed' && !!o.disputeUntil && new Date(o.disputeUntil) > new Date();
  const showTimer = (o.status === 'paid' || o.status === 'delivered') && !!o.deadline && left > 0;

  return (
    <Screen>
      <ScreenHeader title={ar.order.title} />

      <Card style={styles.numberCard}>
        <View style={{ flex: 1 }}>
          <Label size={13} color={colors.muted}>{ar.order.number}</Label>
          <Num size={24}>{o.number}</Num>
        </View>
        <StatusPill status={o.status} />
        <Pressable accessibilityRole="button" accessibilityLabel={ar.order.copy} onPress={copy} style={styles.copyBtn}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color={colors.icon} />
        </Pressable>
      </Card>

      {o.status === 'disputed' && (
        <Card style={styles.dispute}>
          <View style={styles.rowCenter}>
            <Ionicons name="shield-half" size={22} color={colors.danger} />
            <Label size={16} weight="heavy" style={{ flex: 1 }}>{`نزاع مفتوح • ${money(o.total)} مجمّدة`}</Label>
          </View>
          <Label size={13} color={colors.textSoft}>
            {o.isBuyer
              ? 'المبلغ مجمّد عند إنزال وما رح يوصل للبائع لحد ما «دعم إنزال» يراجع ويحكم.'
              : 'المبلغ مجمّد بانتظار مراجعة «دعم إنزال». رد على النزاع ووضّح موقفك بالأدلة.'}
          </Label>
          {o.disputeReason && <Label size={13} color={colors.textSoft}>{`سبب النزاع: ${o.disputeReason}`}</Label>}
          {o.sellerResponse && <Label size={13} color={colors.textSoft}>{`رد البائع: ${o.sellerResponse}`}</Label>}
          <Label size={12} color={colors.muted}>«دعم إنزال» انضم لمحادثة الطلب وبيراجع الأدلة من الطرفين.</Label>
          {readOnly && (
            <Button label="افتح ملف النزاع (إدارة)" icon="shield-checkmark" onPress={() => router.push(`/admin-dispute/${o.number}`)} />
          )}
          {o.isSeller && o.sellerResponse && <Label size={12} color={colors.success}>وصل ردّك. «دعم إنزال» رح يتواصل معك بالمحادثة إذا احتاج إشي.</Label>}
          {o.conversationId && (
            <Button label="افتح محادثة النزاع" icon="chatbubbles" variant="outline" onPress={() => router.push(`/chat/${o.conversationId}`)} />
          )}
          {(o.isBuyer || o.isSeller) && (o.fraudReported
            ? <Label size={12} color={colors.warn}>في بلاغ نصب على هالطلب، والطرف الثاني موقوف مؤقتاً لحد قرار الدعم.</Label>
            : <FraudReport onSend={(d) => act(() => reportFraud(o.id, d))} busy={busy} />)}
          {o.isSeller && !o.sellerResponse && (
            <View style={{ gap: space(2) }}>
              <Field label="ردّك على النزاع" multiline value={response} onChangeText={setResponse} placeholder="اشرح شو صار ومتى سلّمت" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                {evidence.map((p) => <Image key={p.uri} source={{ uri: p.uri }} style={styles.proof} contentFit="cover" />)}
                {evidence.length < 6 && (
                  <Pressable accessibilityRole="button" accessibilityLabel="أرفق صور دليل" style={styles.addProof}
                    onPress={async () => { const picked = await pickMedia({ max: 6 - evidence.length }); setEvidence((p) => [...p, ...picked].slice(0, 6)); }}>
                    <Ionicons name="images-outline" size={22} color={colors.icon} />
                    <Label size={11} color={colors.textSoft} align="center">صور دليل</Label>
                  </Pressable>
                )}
              </View>
              <Button label={busy ? '...' : 'أرسل الرد'} icon="send" variant="outline"
                onPress={busy || response.trim().length < 5 ? undefined : () => act(async () => { await respondDispute(o.id, response.trim(), evidence); setEvidence([]); })} />
            </View>
          )}
        </Card>
      )}

      <Card style={styles.item}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={16} weight="heavy">{o.title}</Label>
          <Label size={13} color={colors.muted}>{o.subtitle}</Label>
          <Num size={20} color={colors.gold} style={{ marginTop: space(2) }}>{money(o.total)}</Num>
        </View>
        <Image source={o.image} style={styles.itemImage} contentFit="cover" />
      </Card>

      <DeliveryInfo o={o} accountId={accountId} />

      {(o.isBuyer || o.isSeller) && ['paid', 'accepted', 'delivered', 'disputed'].includes(o.status) && <CounterpartyCard orderId={o.id} />}

      <View style={{ marginTop: space(5) }}><Stepper stages={stages} /></View>

      {o.status === 'accepted' && o.deliverDeadline && (
        <Card style={[styles.timer, deliverLeft <= 0 && { borderColor: colors.danger + '88' }]}>
          <Label size={13} color={colors.muted}>{deliverLeft > 0 ? (o.isBuyer ? 'لازم البائع يسلّم خلال' : 'لازم تسلّم خلال') : 'خلصت مهلة التسليم'}</Label>
          {deliverLeft > 0 && <Num size={24} style={{ fontVariant: ['tabular-nums'] }}>{formatCountdown(deliverLeft)}</Num>}
          {deliverLeft <= 0 && (
            <Label size={12} color={colors.textSoft} align="center">
              {o.isBuyer ? 'البائع تأخر. بتقدر تلغي الطلب وترجعلك فلوسك كاملة، أو تستنى إذا اتفقتوا بالمحادثة.' : 'المشتري صار بقدر يلغي الطلب. سلّم بأسرع وقت أو احكي معه.'}
            </Label>
          )}
        </Card>
      )}

      {showTimer && (
        <Card style={[styles.timer, o.status === 'delivered' && { borderColor: colors.warn + '66' }]}>
          <View style={styles.rowCenter}>
            <Ionicons name="time-outline" size={15} color={colors.muted} />
            <Label size={13} color={colors.muted}>{o.status === 'paid' ? 'لازم البائع يقبل خلال' : 'باقي من فترة الفحص'}</Label>
          </View>
          <Num size={28} style={{ fontVariant: ['tabular-nums'] }}>{formatCountdown(left)}</Num>
          {o.status === 'delivered' && (
            <Label size={12} color={colors.textSoft} align="center">
              {o.isBuyer ? 'إذا خلص الوقت بدون تأكيد أو نزاع، الطلب بيتأكد تلقائياً والمبلغ بيروح للبائع.' : 'إذا ما فتح المشتري نزاع، المبلغ بيوصلك بعد ما يخلص الوقت.'}
            </Label>
          )}
          {o.status === 'paid' && o.isBuyer && <Label size={12} color={colors.textSoft} align="center">إذا ما قبل البائع بالوقت، الطلب بينلغى وفلوسك بترجع.</Label>}
        </Card>
      )}

      {(o.deliveryNote || o.proofCount > 0) && ['delivered', 'completed', 'disputed', 'refunded'].includes(o.status) && (
        <Card style={styles.delivery}>
          <View style={styles.rowCenter}>
            <Ionicons name="cube-outline" size={18} color={colors.success} />
            <Label size={14} weight="heavy" style={{ flex: 1 }}>{o.isBuyer ? 'ملاحظة التسليم من البائع' : 'ملاحظة التسليم اللي بعثتها'}</Label>
            {o.deliveredAt && <Label size={11} color={colors.muted}>{new Date(o.deliveredAt).toLocaleString('ar-JO', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}</Label>}
          </View>
          {o.deliveryNote && <Label size={14} color={colors.textSoft}>{o.deliveryNote}</Label>}
          {proofUrls.some(Boolean) && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
              {proofUrls.filter(Boolean).map((u) => <Image key={u} source={{ uri: u }} style={styles.proof} contentFit="cover" accessibilityLabel="صورة إثبات التسليم" />)}
            </View>
          )}
        </Card>
      )}

      {o.isBuyer && o.status === 'delivered' && <Checklist items={items} ticked={ticked} onToggle={toggle} />}

      {o.isBuyer && o.status === 'completed' && !o.reviewed && !justReviewed && (
        <ReviewCard orderId={o.id} onDone={() => { setJustReviewed(true); reload(); }} />
      )}
      {o.isBuyer && (o.reviewed || justReviewed) && o.status === 'completed' && (
        <Label size={13} color={colors.success} align="center" style={{ marginTop: space(3) }}>شكراً، وصل تقييمك ✓</Label>
      )}

      {(o.status === 'refunded' || (o.status === 'completed' && o.resolutionNote)) && o.resolutionNote && (
        <Card style={{ gap: space(1), marginTop: space(4) }}>
          <Label size={14} weight="heavy">{`قرار «دعم إنزال»${o.refunded > 0 ? ` • استرجاع ${money(o.refunded)}` : ''}`}</Label>
          <Label size={13} color={colors.textSoft}>{o.resolutionNote}</Label>
        </Card>
      )}

      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}

      <View style={{ gap: space(3), marginTop: space(4) }}>
        {o.isBuyer && o.status === 'delivered' && (
          <View style={{ opacity: allTicked ? 1 : 0.45 }}>
            <Button label={busy ? '...' : ar.order.confirm} icon="checkmark-done"
              onPress={busy || !allTicked ? undefined : () => act(() => confirmOrder(o.id, ticked))} />
          </View>
        )}

        {o.conversationId && (
          <Button label={o.status === 'disputed' ? 'محادثة الطلب مع «دعم إنزال»' : o.isBuyer ? ar.order.contact : 'تواصل مع المشتري'}
            icon="chatbubble-ellipses" variant="outline" onPress={() => router.push(`/chat/${o.conversationId}`)} />
        )}

        {(o.isBuyer && o.status === 'paid') || lateForBuyer ? (
          <Pressable accessibilityRole="button" onPress={() => setConfirmCancel(true)} hitSlop={6} style={{ paddingVertical: space(1) }}>
            <Label size={13} color={lateForBuyer ? colors.danger : colors.muted} align="center" style={{ textDecorationLine: 'underline' }}>ألغِ الطلب واسترجع فلوسك</Label>
          </Pressable>
        ) : null}

        {o.isSeller && o.status === 'paid' && (
          <View style={{ flexDirection: 'row', gap: space(3) }}>
            <Button label={busy ? '...' : ar.seller.accept} icon="checkmark" style={{ flex: 1 }} onPress={busy ? undefined : () => act(() => acceptOrder(o.id))} />
            <Button label={ar.seller.decline} variant="outline" style={{ flex: 1 }} onPress={busy ? undefined : () => setConfirmDecline(true)} />
          </View>
        )}
        {readOnly && <Label size={12} color={colors.muted} align="center">عرض للإدارة: ما في أزرار بيع أو شراء هون.</Label>}
        {o.isSeller && o.status === 'accepted' && !deliverOpen && (
          <Button label="سلّمت الطلب" icon="send" variant="gold" onPress={() => setDeliverOpen(true)} />
        )}
        {o.isSeller && o.status === 'accepted' && deliverOpen && (
          <Card style={{ gap: space(3) }}>
            <Field label="ملاحظة التسليم للمشتري" multiline value={deliveryNote} onChangeText={setDeliveryNote}
              placeholder="شو سلّمت وكيف؟ مثال: بعتلك بيانات الحساب بالمحادثة، الإيميل الأساسي انفك." />
            <Label size={12} color={colors.muted}>صوّر شاشة التسليم من الكاميرا (مثلاً شاشة الإرسال باللعبة). الصورة إلزامية وبتنحسب إثبات إذا صار نزاع.</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
              {proofs.map((p) => <Image key={p.uri} source={{ uri: p.uri }} style={styles.proof} contentFit="cover" />)}
              {proofs.length < 4 && (
                <Pressable accessibilityRole="button" accessibilityLabel="صوّر التسليم" style={[styles.addProof, proofs.length === 0 && { borderColor: colors.primary }]}
                  onPress={async () => { const picked = await pickMedia({ camera: true }); setProofs((p) => [...p, ...picked].slice(0, 4)); }}>
                  <Ionicons name="camera" size={22} color={proofs.length === 0 ? colors.primary : colors.icon} />
                  <Label size={11} color={colors.textSoft} align="center">صوّر التسليم</Label>
                </Pressable>
              )}
            </View>
            <View style={{ flexDirection: 'row', gap: space(3) }}>
              <Button label={busy ? '...' : 'أكّد التسليم'} icon="checkmark" variant="gold" style={{ flex: 2 }}
                onPress={busy || proofs.length === 0 ? undefined : () => act(async () => {
                  const paths: string[] = [];
                  for (const p of proofs) paths.push(await uploadFile('chat-media', o.conversationId ?? o.id, p));
                  await markDelivered(o.id, deliveryNote.trim(), paths);
                  setDeliverOpen(false); setProofs([]);
                })} />
              <Button label="تراجع" variant="outline" style={{ flex: 1 }} onPress={() => setDeliverOpen(false)} />
            </View>
          </Card>
        )}

        {o.isBuyer && (o.status === 'accepted' || o.status === 'delivered' || canDisputeAfter) && (
          <Button label="فتح نزاع (Dispute)" icon="flag" variant="outline" onPress={() => router.push(`/dispute/${o.number}`)} />
        )}
        {canDisputeAfter && (
          <Label size={12} color={colors.muted} align="center">{`بتقدر تفتح نزاع لحد ${new Date(o.disputeUntil!).toLocaleDateString('ar-JO')}`}</Label>
        )}
      </View>

      <ConfirmDialog visible={confirmCancel} danger title="متأكد بدك تلغي الطلب؟"
        message={`رح يرجع ${money(o.total)} لمحفظتك فوراً، والطلب ما بيرجع.`} confirmLabel="ألغِ الطلب"
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => { setConfirmCancel(false); act(() => cancelOrder(o.id)); }} />
      <ConfirmDialog visible={confirmDecline} danger title="ترفض الطلب؟"
        message="المبلغ بيرجع للمشتري، وكثرة الرفض بتأثر على تقييم متجرك." confirmLabel="ارفض"
        onCancel={() => setConfirmDecline(false)}
        onConfirm={() => { setConfirmDecline(false); act(() => declineOrder(o.id)); }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  numberCard: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  copyBtn: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  timeline: { paddingHorizontal: space(2) },
  step: { flexDirection: 'row', gap: space(3) },
  rail: { alignItems: 'center', width: 26 },
  node: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  nodeTodo: { borderWidth: 2, borderColor: colors.lineStrong, backgroundColor: colors.bg },
  line: { width: 2, flex: 1, backgroundColor: colors.lineStrong, marginVertical: 2 },
  timer: { alignItems: 'center', gap: space(1), marginTop: space(4) },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(1) },
  box: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.success, borderColor: colors.success },
  dispute: { gap: space(2), marginTop: space(3), borderColor: colors.danger + '88', backgroundColor: colors.dangerSoft },
  proof: { width: 72, height: 72, borderRadius: radius.md },
  addProof: { width: 72, height: 72, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center', gap: 2 },
  delivery: { gap: space(2), marginTop: space(4), borderColor: colors.success + '55' },
  info: { gap: space(2), marginTop: space(3) },
  tag: { paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line },
  tagOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  item: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(3) },
  itemImage: { width: 84, height: 84, borderRadius: radius.md },
});

export default requireAuth(OrderScreen, 'تفاصيل الطلب');
