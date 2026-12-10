import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, Label, Num, Screen, ScreenHeader } from '../src/components/ui';
import { agents, usdtAddress } from '../src/data/mock';
import { ar } from '../src/i18n/ar';
import { colors, radius, space } from '../src/theme';

type Method = 'usdt' | 'agents';

function MethodCard({ active, onPress, title, sub, icon }: {
  active: boolean; onPress: () => void; title: string; sub: string; icon: React.ReactNode;
}) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: active }} accessibilityLabel={title}
      onPress={onPress} style={{ flex: 1 }}>
      <Card active={active} glow={active} style={styles.method}>
        {active && (
          <View style={styles.check}><Ionicons name="checkmark" size={14} color={colors.text} /></View>
        )}
        {icon}
        <Label size={15} weight="heavy" align="center">{title}</Label>
        <Label size={13} color={colors.textSoft} align="center">{sub}</Label>
      </Card>
    </Pressable>
  );
}

const short = (a: string) => `${a.slice(0, 12)}...`;

export default function Topup() {
  const [method, setMethod] = useState<Method>('usdt');
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await Clipboard.setStringAsync(usdtAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Screen>
      <ScreenHeader title={ar.topup.title} />
      <View style={styles.methods}>
        <MethodCard active={method === 'usdt'} onPress={() => setMethod('usdt')} title={ar.topup.usdt} sub={ar.topup.usdtSub}
          icon={<View style={styles.tether}><Label size={22} weight="heavy" color={colors.text} align="center">₮</Label></View>} />
        <MethodCard active={method === 'agents'} onPress={() => setMethod('agents')} title={ar.topup.agents} sub={ar.topup.agentsSub}
          icon={<Ionicons name="people" size={38} color="#A78BFA" />} />
      </View>

      {method === 'usdt' ? (
        <>
          <Card style={styles.addressCard}>
            <Label size={15} weight="heavy">{ar.topup.address}</Label>
            <View style={styles.addressRow}>
              <Num size={15} color={colors.textSoft} style={{ flex: 1, textAlign: 'left' }}>{short(usdtAddress)}</Num>
              <Pressable accessibilityRole="button" accessibilityLabel={ar.topup.copy} onPress={copy} style={styles.copyBtn}>
                <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color={colors.text} />
              </Pressable>
            </View>
            <View style={styles.qr}>
              <Image source={require('../assets/x/qr-demo.png')} style={{ width: 150, height: 150 }} contentFit="contain"
                accessibilityLabel="رمز QR لعنوان المحفظة" />
            </View>
          </Card>
          <View style={styles.warning}>
            <Ionicons name="alert-circle-outline" size={24} color={colors.warn} />
            <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{ar.topup.warning}</Label>
          </View>
        </>
      ) : (
        <View style={{ gap: space(2), marginTop: space(4) }}>
          <Label size={13} color={colors.muted}>{ar.topup.agentNote}</Label>
          {agents.map((a) => (
            <Card key={a.id} style={styles.agent}>
              <View style={[styles.dot, { backgroundColor: a.online ? colors.success : colors.muted }]} />
              <View style={{ flex: 1 }}>
                <Label size={15} weight="bold">{a.name}</Label>
                <Label size={12} color={colors.muted}>{`${a.country} • ${a.methods.join('، ')}`}</Label>
              </View>
              <Label size={12} weight="bold" color={a.online ? colors.success : colors.muted}>
                {a.online ? ar.topup.agentOnline : ar.topup.agentOffline}
              </Label>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  methods: { flexDirection: 'row', gap: space(3) },
  method: { alignItems: 'center', gap: space(1), paddingVertical: space(5), minHeight: 140, justifyContent: 'center' },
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
  copyBtn: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  qr: { alignSelf: 'center', padding: space(2), backgroundColor: '#fff', borderRadius: radius.md },
  warning: {
    flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(4), padding: space(4), borderRadius: radius.lg,
    backgroundColor: colors.warnSoft, borderWidth: 1, borderColor: 'rgba(245,165,36,0.35)',
  },
  agent: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
