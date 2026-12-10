import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Field, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader } from '../../src/components/ui';
import { openDispute, orderIdByNumber } from '../../src/data/api';
import { ar } from '../../src/i18n/ar';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { router } from 'expo-router';
import { colors, radius, space } from '../../src/theme';

function DisputeScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const [reason, setReason] = useState(0);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!isLive) return;
    if (details.trim().length < 10) { setError('اشرح المشكلة بـ 10 أحرف على الأقل عشان «دعم إنزال» يقدر يساعدك.'); return; }
    setBusy(true); setError(null);
    try {
      const id = await orderIdByNumber(number);
      if (!id) throw new Error('order');
      await openDispute(id, `${ar.dispute.reasons[reason]}: ${details.trim()}`);
      router.replace(`/order/${number}`);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <ScreenHeader title={ar.dispute.title} />
      <Card style={styles.order}>
        <Label size={13} color={colors.muted}>{ar.order.number}</Label>
        <Num size={18}>{number}</Num>
      </Card>

      <Label size={16} weight="heavy" style={{ marginTop: space(5), marginBottom: space(3) }}>{ar.dispute.reason}</Label>
      <View style={{ gap: space(2) }}>
        {ar.dispute.reasons.map((r, i) => (
          <Pressable key={r} accessibilityRole="radio" accessibilityState={{ selected: reason === i }} onPress={() => setReason(i)}>
            <Card active={reason === i} style={styles.reason}>
              <Ionicons name={reason === i ? 'radio-button-on' : 'radio-button-off'} size={20} color={reason === i ? colors.primaryBright : colors.muted} />
              <Label size={15} weight="bold">{r}</Label>
            </Card>
          </Pressable>
        ))}
      </View>

      <View style={{ marginTop: space(5), gap: space(4) }}>
        <Field label={ar.dispute.details} multiline value={details} onChangeText={setDetails} />
        <Pressable accessibilityRole="button" accessibilityLabel={ar.dispute.proof} style={styles.upload}>
          <Ionicons name="cloud-upload-outline" size={28} color="#A78BFA" />
          <Label size={14} weight="bold" color={colors.textSoft}>{ar.dispute.proof}</Label>
        </Pressable>
      </View>

      <View style={styles.note}>
        <Ionicons name="lock-closed" size={16} color={colors.gold} />
        <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>{ar.dispute.note}</Label>
      </View>
      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      <Button label={busy ? '...' : ar.dispute.submit} icon="flag" style={{ marginTop: space(4) }} onPress={busy ? undefined : submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  order: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reason: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  upload: {
    height: 110, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong,
    alignItems: 'center', justifyContent: 'center', gap: space(2), backgroundColor: colors.surface,
  },
  note: { flexDirection: 'row', alignItems: 'center', gap: space(2), marginTop: space(5), padding: space(3), borderRadius: radius.md, backgroundColor: colors.goldSoft },
});

export default requireAuth(DisputeScreen, 'فتح نزاع');
