import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Chip, ConfirmDialog, EmptyState, Field, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader, usd } from '../../src/components/ui';
import { fetchDisputeDetail, resolveDispute, type DisputeDetail } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { AdminMfaGate } from '../../src/components/AdminMfaGate';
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
  const { data: d, reload } = useQuery(() => fetchDisputeDetail(number), null as DisputeDetail | null, [number]);
  const proofKey = d ? [...d.proofPaths].join('|') : '';
  const { data: proofs } = useQuery(() => signedUrls('chat-media', d?.proofPaths ?? []), [] as string[], [proofKey]);
  const { data: evidence } = useQuery(() => signedUrls('evidence', d?.evidencePaths ?? []), [] as string[], [d?.evidencePaths.join('|') ?? '']);
  const [decision, setDecision] = useState<Decision>('buyer');
  const [partial, setPartial] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (profile?.role !== 'admin') return <Screen><ScreenHeader title="ملف النزاع" /><EmptyState text="للإدارة بس" icon="lock-closed-outline" /></Screen>;
  if (!d) return <Screen><ScreenHeader title="ملف النزاع" /><Label color={colors.muted} align="center">...</Label></Screen>;

  const refund = decision === 'buyer' ? d.total : decision === 'seller' ? 0 : Math.min(d.total, Math.max(0, Number(partial) || 0));
  const canSubmit = d.status === 'disputed' && note.trim().length >= 5 && (decision !== 'partial' || (refund > 0 && refund < d.total));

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
        {d.status !== 'disputed' && <Label size={13} color={colors.success}>{`انحسم: ${d.resolutionNote ?? ''}${d.refunded ? ` • استرجاع ${usd(d.refunded)}` : ''}`}</Label>}
      </Card>

      <View style={{ gap: space(3), marginTop: space(3) }}>
        <Section title="سبب النزاع (المشتري)"><Label size={14} color={colors.textSoft}>{d.reason ?? '—'}</Label></Section>
        <Section title="رد البائع"><Label size={14} color={colors.textSoft}>{d.sellerResponse ?? 'ما رد لسا'}</Label></Section>
        <Section title="ملاحظة وإثبات التسليم">
          <Label size={14} color={colors.textSoft}>{d.deliveryNote ?? '—'}</Label>
          {proofs.some(Boolean) && <View style={styles.images}>{proofs.filter(Boolean).map((u) => <Image key={u} source={{ uri: u }} style={styles.img} contentFit="cover" />)}</View>}
        </Section>
        {evidence.some(Boolean) && (
          <Section title="أدلة النزاع"><View style={styles.images}>{evidence.filter(Boolean).map((u) => <Image key={u} source={{ uri: u }} style={styles.img} contentFit="cover" />)}</View></Section>
        )}
        {d.conversationId && <Button label="ادخل محادثة الطلب كـ «دعم إنزال»" icon="chatbubbles" variant="outline" onPress={() => router.push(`/chat/${d.conversationId}`)} />}

        {d.status === 'disputed' && (
          <Card style={{ gap: space(3), borderColor: colors.gold + '66' }}>
            <View style={styles.row}><Ionicons name="hammer" size={18} color={colors.gold} /><Label size={15} weight="heavy">الحكم</Label></View>
            <View style={styles.wrap}>
              <Chip label="رجّع كامل المبلغ للمشتري" active={decision === 'buyer'} onPress={() => setDecision('buyer')} />
              <Chip label="الحق مع البائع" active={decision === 'seller'} onPress={() => setDecision('seller')} />
              <Chip label="استرجاع جزئي" active={decision === 'partial'} onPress={() => setDecision('partial')} />
            </View>
            {decision === 'partial' && <Field label={`المبلغ اللي برجع للمشتري (أقل من ${usd(d.total)})`} keyboardType="decimal-pad" value={partial} onChangeText={setPartial} />}
            <Field label="سبب الحكم (بيوصل للطرفين)" multiline value={note} onChangeText={setNote} />
            <Label size={12} color={colors.muted}>{`المشتري بيسترجع ${usd(refund)}، والبائع بياخذ ${usd(d.total - refund)} ناقص العمولة.`}</Label>
            {error && <Label size={13} color={colors.danger}>{error}</Label>}
            <Button label={busy ? '...' : 'نفّذ الحكم'} icon="checkmark-done" variant="gold" onPress={busy || !canSubmit ? undefined : () => setConfirm(true)} />
          </Card>
        )}
      </View>
      <ConfirmDialog visible={confirm} danger title="تنفيذ الحكم نهائي" message={`استرجاع ${usd(refund)} للمشتري من ${usd(d.total)}.`}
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
  if (profile?.role !== 'admin') return <AdminDisputeScreen />;
  return <AdminMfaGate title="ملف النزاع"><AdminDisputeScreen /></AdminMfaGate>;
}

export default requireAuth(GatedAdminDisputeScreen, 'ملف النزاع');
