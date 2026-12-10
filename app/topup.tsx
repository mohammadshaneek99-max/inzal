import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, GradientButton, Label, Num, Pill, ScreenHeader } from '../src/components/ui';
import { agents, usdtAddress } from '../src/data/mock';
import { ar } from '../src/i18n/ar';
import { colors, radius, space } from '../src/theme';

type Method = 'usdt' | 'agent';

function MethodCard({ selected, onPress, title, subtitle, badge }: {
  selected: boolean; onPress: () => void; title: string; subtitle: string; badge: { text: string; bg: string; fg: string };
}) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={title} onPress={onPress}
      style={[styles.method, selected && styles.methodOn]}>
      <View style={[styles.badge, { backgroundColor: badge.bg }]}><Label size={15} weight="heavy" color={badge.fg}>{badge.text}</Label></View>
      <View style={{ flex: 1 }}>
        <Label size={16} weight="bold">{title}</Label>
        <Label size={12} color={colors.muted}>{subtitle}</Label>
      </View>
      <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={selected ? colors.success : colors.muted} />
    </Pressable>
  );
}

export default function Topup() {
  const [method, setMethod] = useState<Method>('usdt');
  const [copied, setCopied] = useState(false);
  const short = `${usdtAddress.slice(0, 8)}...${usdtAddress.slice(-6)}`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title={ar.topup.title} />
      <ScrollView contentContainerStyle={{ padding: space(4), paddingTop: 0, gap: space(3) }}>
        <Label size={15} weight="bold" color={colors.textSoft}>{ar.topup.choose}</Label>
        <MethodCard selected={method === 'usdt'} onPress={() => setMethod('usdt')} title="USDT (TRC20)"
          subtitle="تلقائي خلال دقائق" badge={{ text: '₮', bg: '#26A17B', fg: '#fff' }} />
        <MethodCard selected={method === 'agent'} onPress={() => setMethod('agent')} title={ar.topup.agentTitle}
          subtitle="كليك • زين كاش • فودافون كاش • STC Pay" badge={{ text: 'P2P', bg: colors.primary, fg: '#fff' }} />

        {method === 'usdt' ? (
          <Card style={{ gap: space(3) }}>
            <Label size={14} weight="bold" color={colors.textSoft}>{ar.topup.usdtAddress}</Label>
            <View style={styles.addressRow}>
              <Num size={15} style={{ flex: 1, textAlign: 'left' }}>{short}</Num>
              <Pressable accessibilityRole="button" accessibilityLabel={ar.topup.copy}
                onPress={async () => { await Clipboard.setStringAsync(usdtAddress); setCopied(true); }}
                style={styles.copyBtn}>
                <Label size={14} weight="bold">{copied ? '✓' : ar.topup.copy}</Label>
              </Pressable>
            </View>
            <View style={styles.qr} accessibilityLabel="رمز QR لعنوان المحفظة">
              <Ionicons name="qr-code" size={150} color="#111" />
            </View>
            <View style={styles.note}>
              <Ionicons name="shield-checkmark" size={20} color={colors.success} />
              <Label size={13} color={colors.textSoft} style={{ flex: 1, lineHeight: 21 }}>{ar.topup.usdtNote}</Label>
            </View>
          </Card>
        ) : (
          <View style={{ gap: space(3) }}>
            <Label size={13} color={colors.muted} style={{ lineHeight: 21 }}>{ar.topup.agentNote}</Label>
            {agents.map((a) => (
              <Card key={a.id} style={styles.agent}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Label size={16} weight="bold">{`${a.name} • ${a.country}`}</Label>
                  <Label size={13} color={colors.muted}>{a.methods.join(' • ')}</Label>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <Pill tone={a.online ? 'success' : 'primary'}>{a.online ? ar.onlineNow : 'غير متصل'}</Pill>
                  <Num size={12} color={colors.muted}>{`fee ${a.fee}%`}</Num>
                </View>
              </Card>
            ))}
          </View>
        )}

        <GradientButton label={method === 'usdt' ? ar.topup.copied : ar.topup.send} icon="paper-plane" style={{ marginTop: space(2) }}
          onPress={async () => { if (method === 'usdt') { await Clipboard.setStringAsync(usdtAddress); setCopied(true); } }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  method: {
    flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(4), borderRadius: radius.lg,
    backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line,
  },
  methodOn: { borderColor: colors.success, backgroundColor: 'rgba(34,197,94,0.06)' },
  badge: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  addressRow: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md, padding: space(2), paddingStart: space(4),
  },
  copyBtn: { backgroundColor: colors.primary, borderRadius: radius.sm, paddingHorizontal: space(4), paddingVertical: space(2) },
  qr: { alignSelf: 'center', backgroundColor: '#fff', borderRadius: radius.md, padding: space(3) },
  note: {
    flexDirection: 'row', gap: space(2), alignItems: 'flex-start', padding: space(3), borderRadius: radius.md,
    backgroundColor: colors.successSoft, borderWidth: 1, borderColor: 'rgba(34,197,94,0.3)',
  },
  agent: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
});
