import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Card, Label, Num, Screen, ScreenHeader, Tap } from '../../src/components/ui';
import { Avatar } from '../../src/components/Avatar';
import { Chip, EmptyState, ErrorRetry, SignInPrompt, useNeedsSignIn } from '../../src/components/kit';
import {
  fetchActiveOrders, fetchConversations, fetchTeamInfo, markConversationRead, setConversationPref,
  type ActiveOrder, type ChatRow, type TeamInfo,
} from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';
import { SkeletonRows } from '../../src/components/Skeleton';
import { SafeBox } from '../../src/components/SafeBox';
import { ActionSheet, orderStage, timeLeft } from '../../src/components/chat/chatBits';
import { ago } from '../../src/data/api';

type Tab = 'all' | 'orders' | 'private' | 'team';

/** One open order in the strip above the chats: it stays there until the order is finished. */
function ActiveOrderCard({ o }: { o: ActiveOrder }) {
  const stage = orderStage(o.status, o.role);
  const left = o.status === 'disputed' ? null : timeLeft(o.deadline);
  return (
    <Tap label={`${o.title}، ${stage.text}`} scaleTo={0.97}
      onPress={() => router.push(o.conversationId ? `/chat/${o.conversationId}` : `/order/${o.number}`)}>
      <View style={[styles.activeCard, { borderColor: stage.tone }]}>
        <Image source={o.image} style={styles.activeImg} contentFit="cover" />
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={13} weight="heavy" numberOfLines={1}>{o.title}</Label>
          <Label size={11} color={colors.muted} numberOfLines={1}>{o.role === 'buyer' ? `من ${o.peer}` : `للمشتري ${o.peer}`}</Label>
          <View style={[styles.stage, { backgroundColor: stage.soft }]}>
            <Label size={11} weight="bold" color={stage.tone} numberOfLines={1}>{left ? `${stage.text} • ${left}` : stage.text}</Label>
          </View>
        </View>
      </View>
    </Tap>
  );
}

function ChatsScreen() {
  const { session } = useAuth();
  const uid = session?.user.id;
  const needsSignIn = useNeedsSignIn();
  const { data: conversations, reload, error, loading } = useQuery(() => fetchConversations(uid), [] as ChatRow[], [uid],
    { key: session ? `chats:v2:${uid}` : null });
  const { data: active, reload: reloadActive } = useQuery(() => (uid || !isLive ? fetchActiveOrders() : Promise.resolve([])), [] as ActiveOrder[], [uid]);
  const { data: team, reload: reloadTeam } = useQuery(() => (uid || !isLive ? fetchTeamInfo() : Promise.resolve(null)), null as TeamInfo | null, [uid]);
  const refresh = useCallback(() => { reload(); reloadActive(); reloadTeam(); }, [reload, reloadActive, reloadTeam]);
  useFocusEffect(refresh);
  const [tab, setTab] = useState<Tab>('all');
  const [sheet, setSheet] = useState<ChatRow | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const shown = useMemo(() => conversations.filter((c) =>
    tab === 'all' || (tab === 'orders' && c.kind === 'order') || (tab === 'private' && c.kind === 'private')), [conversations, tab]);
  const counts = useMemo(() => ({
    orders: conversations.filter((c) => c.kind === 'order' && c.unread > 0).length,
    private: conversations.filter((c) => c.kind === 'private' && c.unread > 0).length,
  }), [conversations]);

  const act = async (fn: () => Promise<unknown>) => {
    try { setActionError(null); await fn(); reload(); } catch (e) { setActionError(errorText(e)); }
  };
  const teamRow = team && (tab === 'all' || tab === 'team') ? (
    <Tap label={`فريق ${team.storeName}`} onPress={() => router.push('/team')} scaleTo={0.98}>
      <Card style={styles.row}>
        <View style={styles.teamIcon}><Ionicons name="people" size={24} color={colors.primary} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.top}>
            <Label size={16} weight="heavy" style={{ flex: 1 }}>فريق {team.storeName}</Label>
            {team.lastAt && <Label size={12} color={colors.muted}>{ago(team.lastAt)}</Label>}
          </View>
          <View style={styles.top}>
            <Label size={13} color={team.unread ? colors.textSoft : colors.muted} numberOfLines={1} style={{ flex: 1 }}>
              {team.last ?? (team.members.length > 1 ? 'محادثة خاصة بك وبمساعديك. لا يراها المشترون.' : 'أضف مساعداً لمتجرك لتتحدثا هنا.')}
            </Label>
            {team.unread > 0 && <View style={styles.badge}><Num size={11} color={colors.onPrimary}>{team.unread}</Num></View>}
          </View>
          <View style={styles.kind}>
            <Ionicons name="lock-closed" size={12} color={colors.muted} />
            <Label size={12} color={colors.muted}>{`الفريق • ${team.members.length} ${team.members.length === 1 ? 'عضو' : team.members.length === 2 ? 'عضوان' : 'أعضاء'}`}</Label>
          </View>
        </View>
      </Card>
    </Tap>
  ) : null;

  return (
    <Screen onRefresh={needsSignIn ? undefined : refresh}>
      <ScreenHeader title={ar.chats.title} back={false} />
      {needsSignIn ? <SignInPrompt text="سجّل الدخول لعرض محادثاتك" /> : <>
      {active.length > 0 && (
        <View style={{ gap: space(2), marginBottom: space(3) }}>
          <View style={styles.top}>
            <Ionicons name="flash" size={16} color={colors.gold} />
            <Label size={14} weight="heavy" style={{ flex: 1 }}>طلبات شغالة الآن</Label>
            <Num size={13} color={colors.muted}>{active.length}</Num>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
            {active.map((o) => <SafeBox key={o.id} name="chats.activeOrder"><ActiveOrderCard o={o} /></SafeBox>)}
          </ScrollView>
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2), marginBottom: space(3) }}>
        <Chip label="الكل" active={tab === 'all'} onPress={() => setTab('all')} />
        <Chip label={counts.orders ? `الطلبات (${counts.orders})` : 'الطلبات'} icon="bag-handle-outline" active={tab === 'orders'} onPress={() => setTab('orders')} />
        <Chip label={counts.private ? `خاص (${counts.private})` : 'خاص'} icon="chatbubble-ellipses-outline" active={tab === 'private'} onPress={() => setTab('private')} />
        {team && <Chip label={team.unread ? `الفريق (${team.unread})` : 'الفريق'} icon="people-outline" active={tab === 'team'} onPress={() => setTab('team')} />}
      </ScrollView>
      <ErrorRetry error={error} onRetry={reload} />
      {actionError && <Label size={13} color={colors.danger} align="center">{actionError}</Label>}
      {!error && loading && conversations.length === 0 && <SkeletonRows />}
      <View style={{ gap: space(2) }}>
        {teamRow}
        {tab !== 'team' && !error && !loading && shown.length === 0 && (
          tab === 'all'
            ? <EmptyState text="لا توجد محادثات بعد. يمكنك مراسلة أي بائع من صفحة المنتج" icon="chatbubbles-outline" action="تصفّح الأقسام" onAction={() => router.push('/')} />
            : <EmptyState text={tab === 'orders' ? 'لا توجد محادثات طلبات.' : 'لا توجد محادثات خاصة.'} icon="chatbubbles-outline" />
        )}
        {tab !== 'team' && shown.map((c) => (
          <Tap key={c.id} label={`${c.name}: ${c.last}`} onPress={() => router.push(`/chat/${c.id}`)} scaleTo={0.98}
            onLongPress={() => setSheet(c)}>
            <Card style={[styles.row, c.pinned && styles.pinnedRow]}>
              <Avatar source={c.image} size={52} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.top}>
                  <Label size={16} weight="heavy" style={{ flex: 1 }} numberOfLines={1}>{c.name}</Label>
                  {c.muted && <Ionicons name="notifications-off" size={14} color={colors.muted} accessibilityLabel="مكتومة" />}
                  {c.pinned && <Ionicons name="pin" size={14} color={colors.gold} accessibilityLabel="مثبّتة" />}
                  <Label size={12} color={colors.muted}>{c.when}</Label>
                </View>
                <View style={styles.top}>
                  <Label size={13} color={c.unread ? colors.textSoft : colors.muted} weight={c.unread ? 'bold' : 'regular'} numberOfLines={1} style={{ flex: 1 }}>
                    {c.last || (c.order ? 'طلب جديد: ابدأ المحادثة لإتمام التسليم' : 'لا توجد رسائل بعد')}
                  </Label>
                  {c.unread > 0 && <View style={[styles.badge, c.muted && { backgroundColor: colors.muted }]}><Num size={11} color={colors.onPrimary}>{c.unread}</Num></View>}
                </View>
                <View style={[styles.kind, c.order ? styles.kindOrder : null]}>
                  <Ionicons name={c.order ? 'bag-handle' : 'chatbubble-ellipses-outline'} size={12} color={c.order ? colors.gold : colors.muted} />
                  <Label size={12} color={c.order ? colors.gold : colors.muted}>{c.order ? `طلب ${c.order}` : 'خاص'}</Label>
                </View>
              </View>
            </Card>
          </Tap>
        ))}
        {tab !== 'team' && shown.length > 0 && (
          <Label size={12} color={colors.muted} align="center" style={{ marginTop: space(2) }}>اضغط مطوّلاً على أي محادثة لتثبيتها أو كتمها أو إخفائها.</Label>
        )}
      </View>
      </>}
      <ActionSheet visible={!!sheet} title={sheet?.name ?? ''} onClose={() => setSheet(null)} actions={sheet ? [
        { icon: sheet.pinned ? 'pin-outline' : 'pin', label: sheet.pinned ? 'إلغاء التثبيت' : 'تثبيت في الأعلى',
          onPress: () => act(() => setConversationPref(sheet.id, sheet.pinned ? 'unpin' : 'pin')) },
        { icon: sheet.muted ? 'notifications-outline' : 'notifications-off-outline', label: sheet.muted ? 'إلغاء الكتم' : 'كتم الإشعارات',
          hint: sheet.muted ? undefined : 'تبقى الرسائل تصلك، لكن بدون إشعار.',
          onPress: () => act(() => setConversationPref(sheet.id, sheet.muted ? 'unmute' : 'mute')) },
        ...(sheet.unread > 0 ? [{ icon: 'checkmark-done' as const, label: 'تعليم كمقروءة', onPress: () => act(() => markConversationRead(sheet.id)) }] : []),
        { icon: 'person-circle-outline', label: 'عرض الملف', onPress: () => router.push(`/chat/info/${sheet.id}`) },
        { icon: 'eye-off-outline', label: 'إخفاء من قائمتي', danger: true,
          hint: 'تختفي من قائمتك فقط، وتبقى الرسائل محفوظة. تعود المحادثة تلقائياً عند وصول رسالة جديدة.',
          onPress: () => act(() => setConversationPref(sheet.id, 'hide')) },
      ] : []} />
    </Screen>
  );
}

export default ChatsScreen;

const styles = StyleSheet.create({
  kind: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 2 },
  kindOrder: { paddingHorizontal: space(2), paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.goldSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3), borderRadius: radius.xl },
  pinnedRow: { borderColor: colors.goldSoft },
  top: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  badge: { minWidth: 20, height: 20, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  teamIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  activeCard: {
    width: 230, flexDirection: 'row', gap: space(2), padding: space(2), borderRadius: radius.lg, borderWidth: 1.5,
    backgroundColor: colors.surface, alignItems: 'center',
  },
  activeImg: { width: 54, height: 54, borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
  stage: { alignSelf: 'flex-start', paddingHorizontal: space(2), paddingVertical: 2, borderRadius: radius.pill, marginTop: 2 },
});
