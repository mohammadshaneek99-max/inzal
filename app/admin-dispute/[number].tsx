import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Chip, ConfirmDialog, EmptyState, Field, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader, usd } from '../../src/components/ui';
import { adminDisputeMessage, adminSetFraudFreeze, fetchAdminListingHistory, fetchDisputeDetail, fetchFraudFreezeState, fetchOrderTickets, resolveDispute, type AdminListingHistory, type DisputeDetail, type OrderTicket } from '../../src/data/api';
import { checklistFor } from '../../src/data/escrow';
import { useAuth } from '../../src/lib/auth';
import { ar } from '../../src/i18n/ar';
import { useStaff } from '../../src/lib/staff';
import { errorText } from '../../src/lib/errors';
import { AdminMfaGate } from '../../src/components/AdminMfaGate';
import { SkeletonDetail } from '../../src/components/Skeleton';
import { signedUrls } from '../../src/lib/upload';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';

type Decision = 'buyer' | 'seller' | 'partial';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <Card style={{ gap: space(2) }}><Label size={14} weight="heavy">{title}</Label>{children}</Card>;
}

/** Everything support needs to judge a dispute, and the decision (full, none or partial refund). */
function AdminDisputeScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const { profile } = useAuth();
  const staffAccess = useStaff();
  const mayDecide = profile?.role === 'admin' || staffAccess.can('disputes');
  const { data: d, reload, loading: dLoading, error: dError } = useQuery(() => fetchDisputeDetail(number), null as DisputeDetail | null, [number]);
  const proofKey = d ? [...d.proofPaths].join('|') : '';
  const { data: proofs } = useQuery(() => signedUrls('chat-media', d?.proofPaths ?? []), [] as string[], [proofKey]);
  const { data: evidence } = useQuery(() => signedUrls('evidence', d?.evidencePaths ?? []), [] as string[], [d?.evidencePaths.join('|') ?? '']);
  const [decision, setDecision] = useState<Decision>('buyer');
  const [partial, setPartial] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<AdminListingHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: frozen, reload: reloadFrozen } = useQuery(() => (d?.id ? fetchFraudFreezeState(d.id) : Promise.resolve(false)), false, [d?.id ?? '']);
  const [askFreeze, setAskFreeze] = useState(false);
  const { data: tickets } = useQuery(() => (d ? fetchOrderTickets(d.number, d.buyerId) : Promise.resolve([] as OrderTicket[])), [] as OrderTicket[], [d?.number ?? '']);
  const [party, setParty] = useState<'buyer' | 'seller'>('buyer');
  const [msg, setMsg] = useState('');
  const [msgError, setMsgError] = useState<string | null>(null);

  if (!mayDecide) return <Screen><ScreenHeader title="ملف النزاع" /><EmptyState text="للإدارة فقط" icon="lock-closed-outline" /></Screen>;
  if (!d) {
    return (
      <Screen>
        <ScreenHeader title="ملف النزاع" />
        {dLoading ? <SkeletonDetail />
          : dError ? <EmptyState text={errorText(dError)} icon="cloud-offline-outline" action="أعد المحاولة" onAction={reload} />
          : <EmptyState text="لم نعثر على هذا الطلب." icon="receipt-outline" />}
      </Screen>
    );
  }

  const refund = decision === 'buyer' ? d.total : decision === 'seller' ? 0 : Math.min(d.total, Math.max(0, Number(partial) || 0));
  const canSubmit = d.status === 'disputed' && note.trim().length >= 5 && (decision !== 'partial' || (refund > 0 && refund < d.total));

  const toggleFreeze = async () => {
    setBusy(true); setError(null);
    try { await adminSetFraudFreeze(d.id, !frozen); await reloadFrozen(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const sendToParty = async () => {
    if (!d || msg.trim().length < 2) return;
    setBusy(true); setMsgError(null);
    try {
      const id = await adminDisputeMessage(d.id, party, msg.trim());
      setMsg('');
      router.push(`/support/${id}`);
    } catch (e) { setMsgError(errorText(e)); } finally { setBusy(false); }
  };

  const submit = async () => {
    setBusy(true); setError(null);
    try { await resolveDispute(d.id, refund, note.trim()); await reload(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <ScreenHeader title={`نزاع ${d.number}`} />
      <Card style={{ gap: space(2) }}>
        <Label size={16} weight="heavy">{d.title}</Label>
        <View style={styles.row}><Label size={13} color={colors.muted} style={{ flex: 1 }}>{`المشتري: ${d.buyer}`}</Label><Num size={18} color={colors.gold}>{usd(d.total)}</Num></View>
        <Label size={13} color={colors.muted}>{`المتجر: ${d.store}`}</Label>
        {d.status !== 'disputed' && <Label size={13} color={colors.success}>{`صدر القرار: ${d.resolutionNote ?? ''}${d.refunded ? ` • استرجاع ${usd(d.refunded)}` : ''}`}</Label>}
      </Card>

      <View style={{ gap: space(3), marginTop: space(3) }}>
        <Section title="سبب النزاع (المشتري)"><Label size={14} color={colors.textSoft}>{d.reason ?? '—'}</Label></Section>
        <Section title="رد البائع"><Label size={14} color={colors.textSoft}>{d.sellerResponse ?? 'لم يرد بعد'}</Label></Section>
        <Section title="ملاحظة وإثبات التسليم">
          <Label size={14} color={colors.textSoft}>{d.deliveryNote ?? '—'}</Label>
          {proofs.some(Boolean) && <View style={styles.images}>{proofs.filter(Boolean).map((u) => <Image key={u} source={{ uri: u }} style={styles.img} contentFit="cover" />)}</View>}
        </Section>
        <Section title="قائمة الفحص (ما أشّر عليه المشتري)">
          {checklistFor(d.deliveryMethod).map((it) => {
            const on = d.checklist.includes(it.key);
            return (
              <View key={it.key} style={styles.row}>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={on ? colors.success : colors.muted} />
                <Label size={13} color={on ? colors.text : colors.muted}>{it.label}</Label>
              </View>
            );
          })}
          {d.checklist.length === 0 && <Label size={12} color={colors.muted}>لم يؤكد الاستلام (فُتح النزاع قبل ذلك).</Label>}
        </Section>
        {d.snapshotSpecs && (
          <Section title="المواصفات وقت الشراء">
            <Label size={13} color={colors.textSoft}>
              {[`مستوى ${d.snapshotSpecs.account_level ?? '-'}`, `مجموعات ${d.snapshotSpecs.collection_level ?? '-'}`, `ميثك ${d.snapshotSpecs.mythic_items ?? 0}`,
                `بدلات X ${d.snapshotSpecs.x_suits ?? 0}`, `أسلحة مطورة ${d.snapshotSpecs.upgradable_guns ?? 0}`, `رتبة ${d.snapshotSpecs.highest_rank ?? '-'}`,
                d.snapshotSpecs.first_link ? `التأسيس: ${d.snapshotSpecs.first_link}` : null].filter(Boolean).join(' • ')}
            </Label>
            {d.snapshotDescription && <Label size={12} color={colors.muted}>{d.snapshotDescription}</Label>}
          </Section>
        )}
        {d.listingId && (
          <Section title="الحساب">
            <Button label="فتح الإعلان" icon="pricetag-outline" variant="outline" onPress={() => router.push(`/listing/${d.listingId}`)} />
            {!history ? (
              <Button label="عرض سجل الحساب (المعرّف والمبيعات السابقة)" icon="time-outline" variant="outline"
                onPress={() => fetchAdminListingHistory(d.listingId!).then(setHistory).catch((e) => setError(errorText(e)))} />
            ) : (
              <View style={{ gap: 4 }}>
                <Label size={13} color={colors.textSoft}>{`معرّف اللاعب: ${history.playerId ?? 'غير مسجّل'}`}</Label>
                {history.orders.map((o) => (
                  <Label key={o.number} size={12} color={o.disputed ? colors.danger : colors.muted}>
                    {`${o.number} • ${o.store} • ${((ar.status as Record<string, string>)[o.status] ?? o.status)} • ${o.when}${o.disputed ? ` • نزاع: ${o.disputeReason ?? ''}` : ''}`}
                  </Label>
                ))}
              </View>
            )}
          </Section>
        )}
        {evidence.some(Boolean) && (
          <Section title="أدلة النزاع"><View style={styles.images}>{evidence.filter(Boolean).map((u) => <Image key={u} source={{ uri: u }} style={styles.img} contentFit="cover" />)}</View></Section>
        )}
        {d.conversationId && <Button label="الدخول إلى محادثة الطلب بصفة «دعم إنزال»" icon="chatbubbles" variant="outline" onPress={() => router.push(`/chat/${d.conversationId}`)} />}

        <Section title="راسل أحد الطرفين">
          <Label size={12} color={colors.muted}>الرسالة تصله كمحادثة دعم خاصة به عن هذا الطلب، ويقدر يرد ويرسل صور. عند تنفيذ الحكم تصله النتيجة فيها تلقائياً.</Label>
          <View style={styles.wrap}>
            <Chip label={`المشتري (${d.buyer})`} active={party === 'buyer'} onPress={() => setParty('buyer')} />
            <Chip label={`البائع (${d.store})`} active={party === 'seller'} onPress={() => setParty('seller')} />
          </View>
          <Field label="الرسالة" multiline value={msg} onChangeText={setMsg} placeholder={party === 'buyer' ? 'مثال: أرسل لنا صورة توضح المشكلة في الحساب' : 'مثال: ما ردك على النزاع؟ أرسل إثبات التسليم'} />
          {msgError && <Label size={13} color={colors.danger}>{msgError}</Label>}
          <Button label={busy ? '...' : 'أرسل وافتح المحادثة'} icon="send" variant="outline" onPress={busy || msg.trim().length < 2 ? undefined : sendToParty} />
          {tickets.length > 0 && (
            <View style={{ gap: 4 }}>
              <Label size={12} weight="heavy" color={colors.muted}>محادثات الدعم عن هذا الطلب</Label>
              {tickets.map((t) => (
                <Button key={t.id} size="md" variant="secondary" icon="chatbox-ellipses-outline"
                  label={`${t.buyer ? 'المشتري' : 'البائع'} • ${t.status === 'open' ? 'بانتظار ردك' : t.status === 'answered' ? 'تم الرد' : 'مغلقة'} • ${t.when}`}
                  onPress={() => router.push(`/support/${t.id}`)} />
              ))}
            </View>
          )}
        </Section>

        {d.status === 'disputed' && d.fraudReported && (
          <Card style={{ gap: space(2), borderColor: colors.warn + '66' }}>
            <View style={styles.row}><Ionicons name="warning" size={18} color={colors.warn} /><Label size={15} weight="heavy">بلاغ احتيال</Label></View>
            <Label size={12} color={colors.textSoft}>
              {frozen
                ? 'الحساب المبلَّغ عنه مجمّد: لا سحب ولا شراء ولا بيع جديد، إلى أن تنفّذ القرار.'
                : 'البلاغ لا يجمّد الحساب تلقائياً. جمّده إن رأيت الأدلة كافية، ويُرفع التجميد عند تنفيذ القرار.'}
            </Label>
            <Button size="md" variant={frozen ? 'secondary' : 'danger'} icon={frozen ? 'lock-open-outline' : 'lock-closed-outline'}
              label={busy ? '...' : frozen ? 'رفع التجميد' : 'تجميد الحساب المبلَّغ عنه'} onPress={busy ? undefined : () => setAskFreeze(true)} />
          </Card>
        )}

        {d.status === 'disputed' && (
          <Card style={{ gap: space(3), borderColor: colors.gold + '66' }}>
            <View style={styles.row}><Ionicons name="hammer" size={18} color={colors.gold} /><Label size={15} weight="heavy">الحكم</Label></View>
            <View style={styles.wrap}>
              <Chip label="إعادة المبلغ كاملاً إلى المشتري" active={decision === 'buyer'} onPress={() => setDecision('buyer')} />
              <Chip label="الحق للبائع" active={decision === 'seller'} onPress={() => setDecision('seller')} />
              <Chip label="استرجاع جزئي" active={decision === 'partial'} onPress={() => setDecision('partial')} />
            </View>
            {decision === 'partial' && <Field label={`المبلغ المُعاد إلى المشتري (أقل من ${usd(d.total)})`} keyboardType="decimal-pad" value={partial} onChangeText={setPartial} />}
            <Field label="سبب القرار (يصل إلى الطرفين)" multiline value={note} onChangeText={setNote} />
            <Label size={12} color={colors.muted}>{`يسترد المشتري ${usd(refund)}، ويحصل البائع على ${usd(d.total - refund)} مخصوماً منه العمولة.`}</Label>
            {error && <Label size={13} color={colors.danger}>{error}</Label>}
            <Button label={busy ? '...' : 'تنفيذ القرار'} icon="checkmark-done" variant="gold" onPress={busy || !canSubmit ? undefined : () => setConfirm(true)} />
          </Card>
        )}
      </View>
      <ConfirmDialog visible={askFreeze} danger={!frozen} title={frozen ? 'رفع التجميد عن الحساب؟' : 'تجميد الحساب المبلَّغ عنه؟'}
        message={frozen ? 'يعود الحساب إلى العمل كالمعتاد.' : 'يتوقف السحب والشراء والبيع الجديد في هذا الحساب إلى أن تنفّذ القرار.'}
        confirmLabel={frozen ? 'ارفع التجميد' : 'جمّد'} onCancel={() => setAskFreeze(false)} onConfirm={() => { setAskFreeze(false); toggleFreeze(); }} />
      <ConfirmDialog visible={confirm} danger title="تنفيذ القرار نهائي" message={`استرجاع ${usd(refund)} للمشتري من ${usd(d.total)}.`}
        confirmLabel="نفّذ" onCancel={() => setConfirm(false)} onConfirm={() => { setConfirm(false); submit(); }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  images: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  img: { width: 96, height: 96, borderRadius: radius.md },
});

// Admin actions need a session confirmed with two-step verification (the server enforces it too).
function GatedAdminDisputeScreen() {
  const { profile } = useAuth();
  const staff = useStaff();
  if (profile?.role !== 'admin' && !staff.can('disputes')) return <AdminDisputeScreen />;
  return <AdminMfaGate title="ملف النزاع"><AdminDisputeScreen /></AdminMfaGate>;
}

export default requireAuth(GatedAdminDisputeScreen, 'ملف النزاع');
