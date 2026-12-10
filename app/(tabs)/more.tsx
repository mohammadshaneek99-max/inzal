import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { MenuRow } from '../../src/components/kit';
import { Card, Label, Num, Pill, Screen, ScreenHeader, money } from '../../src/components/ui';
import { wallet } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, space } from '../../src/theme';

export default function MoreScreen() {
  return (
    <Screen>
      <ScreenHeader title={ar.more.title} back={false} />
      <Card glow style={styles.profile}>
        <Image source={require('../../assets/x/n_accounts.png')} style={styles.avatar} contentFit="contain" />
        <View style={{ flex: 1, gap: 4 }}>
          <Label size={18} weight="heavy">محمد</Label>
          <Label size={12} color={colors.muted}>{ar.more.member}</Label>
          <Pill tone="gold" icon="shield-checkmark">{ar.verified}</Pill>
        </View>
        <View style={{ alignItems: 'center' }}>
          <Num size={18} color={colors.gold}>{money(wallet.available)}</Num>
          <Label size={11} color={colors.muted}>{ar.home.myBalance}</Label>
        </View>
      </Card>

      <Card style={styles.group}>
        <MenuRow icon="storefront" label={ar.more.myStore} tone="gold" onPress={() => router.push('/seller')} />
        <MenuRow icon="id-card" label={ar.more.verify} />
        <MenuRow icon="heart" label={ar.more.favorites} />
      </Card>
      <Card style={styles.group}>
        <MenuRow icon="speedometer" label={ar.more.admin} onPress={() => router.push('/admin')} />
      </Card>
      <Card style={styles.group}>
        <MenuRow icon="chatbubbles" label={ar.more.support} onPress={() => router.push('/chat/c3')} />
        <MenuRow icon="document-text" label={ar.more.terms} />
        <MenuRow icon="log-out" label={ar.more.logout} tone="danger" onPress={() => router.replace('/login')} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderColor: colors.lineStrong },
  avatar: { width: 64, height: 64 },
  group: { marginTop: space(3), paddingVertical: space(1) },
});
