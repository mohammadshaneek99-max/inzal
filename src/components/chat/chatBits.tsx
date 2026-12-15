// Small pieces shared by the chat list, a chat and the chat profile.
import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import type { OrderStatus } from '../../data/mock';
import { colors, radius, space } from '../../theme';
import { Label } from '../ui';
import { dateLocale } from '../../lib/lang';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** «باقي 18 ساعة» / «باقي 25 دقيقة» / «باقي 3 أيام», or «انتهت المهلة». */
export function timeLeft(deadline: string | null | undefined): string | null {
  if (!deadline) return null;
  const mins = Math.round((new Date(deadline).getTime() - Date.now()) / 60000);
  if (mins <= 0) return 'انتهت المهلة';
  const n = (k: number, one: string, two: string, few: string, many: string) =>
    k === 1 ? one : k === 2 ? two : k <= 10 ? `${k} ${few}` : `${k} ${many}`;
  if (mins < 60) return `باقي ${n(mins, 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة')}`;
  const h = Math.floor(mins / 60);
  if (h < 48) return `باقي ${n(h, 'ساعة', 'ساعتان', 'ساعات', 'ساعة')}`;
  return `باقي ${n(Math.floor(h / 24), 'يوم', 'يومان', 'أيام', 'يوماً')}`;
}

/** «الساعة 12:12» for the next allowed reminder. */
export const clockAt = (iso: string) =>
  new Date(iso).toLocaleTimeString(dateLocale, { hour: 'numeric', minute: '2-digit' });

/** What an open order is waiting for, from the viewer's side, and its colour. */
export function orderStage(status: OrderStatus, role: 'buyer' | 'seller'): { text: string; tone: string; soft: string } {
  switch (status) {
    case 'paid': return role === 'buyer'
      ? { text: 'بانتظار قبول البائع', tone: colors.warn, soft: colors.warnSoft }
      : { text: 'بانتظار قبولك', tone: colors.warn, soft: colors.warnSoft };
    case 'accepted': return role === 'buyer'
      ? { text: 'بانتظار التسليم', tone: colors.warn, soft: colors.warnSoft }
      : { text: 'سلّمه الآن', tone: colors.warn, soft: colors.warnSoft };
    case 'delivered': return role === 'buyer'
      ? { text: 'افحص وأكّد الاستلام', tone: colors.primaryBright, soft: colors.primarySoft }
      : { text: 'بانتظار تأكيد المشتري', tone: colors.primaryBright, soft: colors.primarySoft };
    case 'disputed': return { text: 'فيه نزاع', tone: colors.danger, soft: colors.dangerSoft };
    case 'completed': return { text: 'مكتمل', tone: colors.success, soft: colors.successSoft };
    case 'refunded': return { text: 'مُسترد', tone: colors.muted, soft: colors.surfaceRaised };
    default: return { text: 'ملغى', tone: colors.muted, soft: colors.surfaceRaised };
  }
}

/** The four steps shown on an order in a chat. */
export const ORDER_STEPS = ['دُفع', 'قُبل', 'سُلّم', 'اكتمل'];
export function stepIndex(status: OrderStatus): number {
  return status === 'paid' ? 0 : status === 'accepted' ? 1 : status === 'delivered' || status === 'disputed' ? 2 : 3;
}

export type SheetAction = { icon: IconName; label: string; hint?: string; danger?: boolean; onPress: () => void };

/** A bottom sheet of actions (long-press on a chat, or the ⋮ in a chat). */
export function ActionSheet({ visible, title, actions, onClose }: {
  visible: boolean; title: string; actions: SheetAction[]; onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="إغلاق" />
      <View style={styles.sheet}>
        <View style={styles.grip} />
        <Label size={15} weight="heavy" align="center" style={{ marginBottom: space(2) }}>{title}</Label>
        {actions.map((a) => (
          <Pressable key={a.label} accessibilityRole="button" onPress={() => { onClose(); a.onPress(); }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceRaised }]}>
            <View style={[styles.icon, a.danger && { backgroundColor: colors.dangerSoft }]}>
              <Ionicons name={a.icon} size={19} color={a.danger ? colors.danger : colors.icon} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={15} weight="bold" color={a.danger ? colors.danger : colors.text}>{a.label}</Label>
              {a.hint ? <Label size={12} color={colors.muted}>{a.hint}</Label> : null}
            </View>
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(8), gap: space(1),
  },
  grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong, marginBottom: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3), paddingHorizontal: space(2), borderRadius: radius.md },
  icon: { width: 38, height: 38, borderRadius: radius.md, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
});
