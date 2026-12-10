import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, Label, Num, Screen, ScreenHeader } from '../../src/components/ui';
import { conversations } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';

export default function ChatsScreen() {
  return (
    <Screen>
      <ScreenHeader title={ar.chats.title} back={false} />
      <View style={{ gap: space(2) }}>
        {conversations.map((c) => (
          <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`${c.name}: ${c.last}`} onPress={() => router.push(`/chat/${c.id}`)}>
            {({ pressed }) => (
              <Card style={[styles.row, pressed && { opacity: 0.85 }]}>
                <View>
                  <Image source={c.image} style={styles.avatar} contentFit="contain" />
                  {c.online && <View style={styles.dot} />}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.top}>
                    <Label size={16} weight="heavy" style={{ flex: 1 }}>{c.name}</Label>
                    <Label size={12} color={colors.muted}>{c.when}</Label>
                  </View>
                  <View style={styles.top}>
                    <Label size={13} color={c.unread ? colors.textSoft : colors.muted} numberOfLines={1} style={{ flex: 1 }}>{c.last}</Label>
                    {c.unread > 0 && <View style={styles.badge}><Num size={11}>{c.unread}</Num></View>}
                  </View>
                  {c.order && <Num size={11} color="#A78BFA">{c.order}</Num>}
                </View>
              </Card>
            )}
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.surfaceRaised },
  dot: { position: 'absolute', bottom: 2, end: 2, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.success, borderWidth: 2, borderColor: colors.surface },
  top: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  badge: { minWidth: 20, height: 20, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
});
