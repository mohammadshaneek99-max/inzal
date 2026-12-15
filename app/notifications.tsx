import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { EmptyState, LoadMore, requireAuth } from '../src/components/kit';
import { Card, Label, Screen, ScreenHeader } from '../src/components/ui';
import { useNotifications } from '../src/lib/notifications';
import { colors, radius, space } from '../src/theme';
import { dirIcon } from '../src/lib/rtl';

const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
  order_new: 'bag-add', order_update: 'cube', dispute_update: 'shield-half', new_message: 'chatbubble-ellipses',
  topup_update: 'arrow-down-circle', withdrawal_update: 'arrow-up-circle', ticket_reply: 'help-buoy', ticket_new: 'help-buoy',
  topup_review: 'logo-usd', large_order: 'alert-circle', listing_moderated: 'create', ownership_review: 'shield-outline',
  ownership_update: 'shield-checkmark', player_id_conflict: 'warning', application_update: 'storefront', store_status: 'storefront',
  new_review: 'star', report_update: 'flag', verification_update: 'id-card', withdrawal_review: 'arrow-up-circle',
  application_review: 'storefront', verification_review: 'id-card', report_review: 'flag', saved_search_match: 'bookmark',
  request_offer: 'pricetag', deal_proposed: 'pricetag', deal_completed: 'checkmark-done-circle',
};

function NotificationsScreen() {
  const { items, markRead, reload, hasMore, loadMore } = useNotifications();
  // Opening the list counts as reading it.
  useFocusEffect(useCallback(() => { reload().then(markRead); }, [reload, markRead]));
  return (
    <Screen>
      <ScreenHeader title="الإشعارات" />
      <View style={{ gap: space(2) }}>
        {items.length === 0 && <EmptyState text="لا توجد إشعارات بعد" icon="notifications-off-outline" />}
        {items.map((n) => (
          <Pressable key={n.id} accessibilityRole="button" disabled={!n.href} onPress={() => n.href && router.push(n.href as never)}>
            <Card style={[styles.row, !n.read && styles.unread]}>
              <View style={styles.icon}><Ionicons name={icons[n.kind] ?? 'notifications'} size={18} color={colors.icon} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Label size={14} weight="bold">{n.title}</Label>
                {n.body ? <Label size={12} color={colors.textSoft}>{n.body}</Label> : null}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Label size={11} color={colors.muted}>{n.when}</Label>
                {n.href ? <Ionicons name={dirIcon('chevron-back')} size={14} color={colors.muted} /> : null}
              </View>
            </Card>
          </Pressable>
        ))}
      </View>
      <LoadMore hasMore={hasMore} loading={false} onPress={loadMore} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  unread: { borderColor: colors.primaryBright },
  icon: { width: 36, height: 36, borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
});

export default requireAuth(NotificationsScreen, 'الإشعارات');
