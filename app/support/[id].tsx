import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Field, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader } from '../../src/components/ui';
import { closeTicket, fetchTicket, replyTicket } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';

function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const { data: t, reload } = useQuery(() => fetchTicket(id, session?.user.id), null as Awaited<ReturnType<typeof fetchTicket>>, [id, session?.user.id]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); await reload(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  if (!t) return <Screen><ScreenHeader title="تذكرة" /><Label color={colors.muted} align="center">...</Label></Screen>;
  return (
    <Screen>
      <ScreenHeader title={t.subject} />
      <View style={styles.meta}>
        <Num size={13} color={colors.muted}>{t.number}</Num>
        {t.orderNumber && <Num size={13} color={colors.muted}>{t.orderNumber}</Num>}
      </View>
      <View style={{ gap: space(2) }}>
        {t.messages.map((m) => (
          <View key={m.id} style={[styles.bubble, m.fromSupport ? styles.support : m.mine ? styles.mine : styles.support]}>
            {m.fromSupport && <Label size={12} weight="heavy" color={colors.gold}>دعم إنزال</Label>}
            <Label size={14}>{m.body}</Label>
            <Label size={11} color={colors.muted} align="end">{m.when}</Label>
          </View>
        ))}
      </View>
      {error && <Label size={13} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      {t.status !== 'closed' ? (
        <Card style={{ gap: space(3), marginTop: space(4) }}>
          <Field multiline placeholder="اكتب ردّك" value={text} onChangeText={setText} />
          <Button label={busy ? '...' : 'أرسل'} icon="send" onPress={busy || !text.trim() ? undefined : () => act(async () => { await replyTicket(t.id, text.trim()); setText(''); })} />
          <Pressable accessibilityRole="button" onPress={() => act(() => closeTicket(t.id))}>
            <Label size={13} color={colors.muted} align="center" style={{ textDecorationLine: 'underline' }}>انحلّت مشكلتي، سكّر التذكرة</Label>
          </Pressable>
        </Card>
      ) : <Label size={13} color={colors.muted} align="center" style={{ marginTop: space(4) }}>التذكرة مسكّرة.</Label>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  meta: { flexDirection: 'row', gap: space(3), marginBottom: space(3) },
  bubble: { maxWidth: '88%', padding: space(3), borderRadius: radius.lg, gap: 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.lineStrong },
  support: { alignSelf: 'flex-start', backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: colors.gold + '55' },
});

export default requireAuth(TicketScreen, 'تذكرة');
