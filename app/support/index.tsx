import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Chip, EmptyState, Field, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Num, Pill, Screen, ScreenHeader } from '../../src/components/ui';
import { fetchTickets, openLiveSupport, openTicket, type Ticket } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { useQuery } from '../../src/lib/useQuery';
import { colors, space } from '../../src/theme';

const topics = [
  { key: 'order', label: 'طلب' }, { key: 'payment', label: 'شحن أو سحب' }, { key: 'account', label: 'حسابي' },
  { key: 'seller', label: 'متجري' }, { key: 'other', label: 'غير ذلك' },
];
const statusPill: Record<Ticket['status'], { text: string; tone: 'gold' | 'success' | 'primary' }> = {
  open: { text: 'بانتظار الدعم', tone: 'gold' }, answered: { text: 'وصل رد', tone: 'success' }, closed: { text: 'مغلقة', tone: 'primary' },
};

function SupportScreen() {
  const { session } = useAuth();
  const { data: tickets, reload, loading } = useQuery(() => fetchTickets(session?.user.id), [] as Ticket[], [session?.user.id]);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  const [creating, setCreating] = useState(false);
  const [topic, setTopic] = useState('order');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [order, setOrder] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true); setError(null);
    try { await openTicket(topic, subject.trim(), body.trim(), order.trim() || undefined); setCreating(false); setSubject(''); setBody(''); setOrder(''); await reload(); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <ScreenHeader title="الدعم الفني" />
      {!creating && <LiveSupport />}
      {creating ? (
        <Card style={{ gap: space(4) }}>
          <Label size={15} weight="heavy">تذكرة جديدة</Label>
          <View style={styles.wrap}>{topics.map((t) => <Chip key={t.key} label={t.label} active={topic === t.key} onPress={() => setTopic(t.key)} />)}</View>
          <Field label="العنوان" value={subject} onChangeText={setSubject} maxLength={120} placeholder="ما المشكلة باختصار (4 أحرف على الأقل)" />
          {topic === 'order' && <Field label="رقم الطلب (إن وُجد)" value={order} onChangeText={setOrder} autoCapitalize="characters" placeholder="INZ-123456" />}
          <Field label="التفاصيل" multiline value={body} onChangeText={setBody} placeholder="اشرح بالتفصيل (10 أحرف على الأقل)" maxLength={2000} />
          {error && <Label size={13} color={colors.danger}>{error}</Label>}
          <View style={{ flexDirection: 'row', gap: space(3) }}>
            <Button label={busy ? '...' : 'أرسل'} icon="send" style={{ flex: 2 }} onPress={busy || subject.trim().length < 4 || body.trim().length < 10 ? undefined : submit} />
            <Button label="تراجع" variant="outline" style={{ flex: 1 }} onPress={() => setCreating(false)} />
          </View>
        </Card>
      ) : (
        <Button label="تذكرة مفصّلة (طلب، دفع، حساب...)" icon="document-text-outline" variant="outline" onPress={() => setCreating(true)} />
      )}
      <View style={{ gap: space(2), marginTop: space(4) }}>
        {!loading && tickets.length === 0 && !creating && <EmptyState text="ليست لديك تذاكر" icon="help-buoy-outline" />}
        {tickets.map((t) => (
          <Pressable key={t.id} accessibilityRole="button" onPress={() => router.push(`/support/${t.id}`)}>
            <Card style={{ gap: space(1) }}>
              <View style={styles.row}>
                <Label size={15} weight="bold" style={{ flex: 1 }} numberOfLines={1}>{t.subject}</Label>
                <Pill tone={statusPill[t.status].tone}>{statusPill[t.status].text}</Pill>
              </View>
              <View style={styles.row}>
                <Num size={12} color={colors.muted}>{t.number}</Num>
                <Label size={12} color={colors.muted} style={{ flex: 1 }} align="end">{t.when}</Label>
              </View>
            </Card>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

/** «تكلم مع الدعم الآن»: one message opens a live conversation with support. */
function LiveSupport() {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    setBusy(true); setError(null);
    try { const id = await openLiveSupport(msg.trim()); if (id) router.push(`/support/${id}`); setMsg(''); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Card style={{ gap: space(3), marginBottom: space(3), borderColor: colors.primary }}>
      <View style={styles.row}>
        <View style={styles.live}><Ionicons name="headset" size={20} color={colors.primary} /></View>
        <View style={{ flex: 1 }}>
          <Label size={16} weight="heavy">تحدّث مع الدعم الآن</Label>
          <Label size={12} color={colors.textSoft}>محادثة مباشرة مع فريق الدعم، ويصلك الرد هنا وفي الإشعارات.</Label>
        </View>
      </View>
      <Field multiline value={msg} onChangeText={setMsg} placeholder="ما الذي تحتاج إليه؟ (10 أحرف على الأقل)" />
      {error && <Label size={13} color={colors.danger}>{error}</Label>}
      <Button label={busy ? '...' : 'ابدأ المحادثة'} icon="chatbubbles" onPress={busy || msg.trim().length < 10 ? undefined : start} />
    </Card>
  );
}

const styles = StyleSheet.create({
  live: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
});

export default requireAuth(SupportScreen, 'الدعم الفني');
