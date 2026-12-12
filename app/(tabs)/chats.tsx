import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, Label, Num, Screen, ScreenHeader, Tap } from '../../src/components/ui';
import { Avatar } from '../../src/components/Avatar';
import { EmptyState, ErrorRetry, SignInPrompt, useNeedsSignIn } from '../../src/components/kit';
import { fetchConversations } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { useQuery } from '../../src/lib/useQuery';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';
import { SkeletonRows } from '../../src/components/Skeleton';

export default function ChatsScreen() {
  const { session } = useAuth();
  const needsSignIn = useNeedsSignIn();
  const { data: conversations, reload, error, loading } = useQuery(() => fetchConversations(session?.user.id), [], [session?.user.id],
    { key: session ? `chats:${session.user.id}` : null });
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  return (
    <Screen onRefresh={needsSignIn ? undefined : reload}>
      <ScreenHeader title={ar.chats.title} back={false} />
      {needsSignIn ? <SignInPrompt text="سجّل الدخول لعرض محادثاتك" /> : <>
      <ErrorRetry error={error} onRetry={reload} />
      {!error && loading && conversations.length === 0 && <SkeletonRows />}
      {!error && !loading && conversations.length === 0 && <EmptyState text="لا توجد محادثات بعد. يمكنك مراسلة أي بائع من صفحة المنتج" icon="chatbubbles-outline" action="تصفّح الأقسام" onAction={() => router.push('/')} />}
      <View style={{ gap: space(2) }}>
        {conversations.map((c) => (
          <Tap key={c.id} label={`${c.name}: ${c.last}`} onPress={() => router.push(`/chat/${c.id}`)} scaleTo={0.98}>
              <Card style={styles.row}>
                <Avatar source={c.image} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.top}>
                    <Label size={16} weight="heavy" style={{ flex: 1 }}>{c.name}</Label>
                    <Label size={12} color={colors.muted}>{c.when}</Label>
                  </View>
                  <View style={styles.top}>
                    <Label size={13} color={c.unread ? colors.textSoft : colors.muted} numberOfLines={1} style={{ flex: 1 }}>{c.last || (c.order ? 'طلب جديد: ابدأ المحادثة لإتمام التسليم' : 'لا توجد رسائل بعد')}</Label>
                    {c.unread > 0 && <View style={styles.badge}><Num size={11} color={colors.onPrimary}>{c.unread}</Num></View>}
                  </View>
                  <View style={[styles.kind, c.order ? styles.kindOrder : null]}>
                    <Ionicons name={c.order ? 'bag-handle' : 'chatbubble-ellipses-outline'} size={12} color={c.order ? colors.gold : colors.muted} />
                    <Label size={12} color={c.order ? colors.gold : colors.muted}>{c.order ? `محادثة طلب شراء ${c.order}` : 'محادثة عامة'}</Label>
                  </View>
                </View>
              </Card>
          </Tap>
        ))}
      </View>
      </>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  kind: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 2 },
  kindOrder: { paddingHorizontal: space(2), paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.goldSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3), borderRadius: radius.xl },
  dot: { position: 'absolute', bottom: 2, end: 2, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.success, borderWidth: 2, borderColor: colors.surface },
  top: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  badge: { minWidth: 20, height: 20, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});
