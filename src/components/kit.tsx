import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useDeviceTrusted } from '../lib/deviceGate';
import { Modal, Platform, Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { type AccountListing, type OrderRow, type OrderStatus, rankNames } from '../data/mock';
import { ar } from '../i18n/ar';
import { useAuth } from '../lib/auth';
import { useCurrency } from '../lib/currency';
import { isLive } from '../lib/supabase';
import { colors, fonts, radius, space } from '../theme';
import { useState, type ComponentType } from 'react';
import { Button, Card, Label, Num, Screen, ScreenHeader, Tap, VerifiedBadge, money, type IconName } from './ui';
import { textStart } from '../lib/rtl';
import { errorText } from '../lib/errors';
import { t } from '../lib/texts';
import { dirIcon } from '../lib/rtl';

const statusTone: Record<OrderStatus, { fg: string; bg: string; icon: IconName }> = {
  paid: { fg: colors.warn, bg: colors.warnSoft, icon: 'hourglass-outline' },
  accepted: { fg: colors.icon, bg: colors.primarySoft, icon: 'sync-outline' },
  delivered: { fg: colors.success, bg: colors.successSoft, icon: 'checkmark' },
  completed: { fg: colors.success, bg: colors.successSoft, icon: 'checkmark-done' },
  disputed: { fg: colors.danger, bg: colors.dangerSoft, icon: 'alert-circle-outline' },
  refunded: { fg: colors.muted, bg: 'rgba(125,131,139,0.14)', icon: 'return-down-back' },
  cancelled: { fg: colors.muted, bg: 'rgba(125,131,139,0.14)', icon: 'close' },
};

export function StatusPill({ status }: { status: OrderStatus }) {
  const t = statusTone[status];
  return (
    <View style={[styles.pill, { backgroundColor: t.bg, borderColor: t.fg + '66' }]}>
      <Label size={12} weight="bold" color={t.fg}>{ar.status[status]}</Label>
      <Ionicons name={t.icon} size={13} color={t.fg} />
    </View>
  );
}

const NUMERIC_KEYBOARDS = new Set(['number-pad', 'decimal-pad', 'numeric', 'phone-pad']);
/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits to 0-9, and the Arabic decimal comma to a dot. */
export function latinDigits(t: string) {
  return t.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0)).replace(/\u066B/g, '.').replace(/\u066C/g, '');
}

export function Field({ label, icon, ...props }: TextInputProps & { label?: string; icon?: IconName }) {
  // Phones set to Arabic type ١٢٣ on number pads; everything downstream expects 123.
  const numeric = NUMERIC_KEYBOARDS.has(String(props.keyboardType ?? ''));
  const onChangeText = numeric && props.onChangeText ? (t: string) => props.onChangeText!(latinDigits(t)) : props.onChangeText;
  const [shown, setShown] = useState(false);
  const secret = !!props.secureTextEntry;
  return (
    <View style={{ gap: space(2) }}>
      {label && <Label size={14} weight="bold" color={colors.textSoft}>{label}</Label>}
      <View style={styles.field}>
        {icon && <Ionicons name={icon} size={20} color={colors.muted} />}
        <TextInput placeholderTextColor={colors.muted} {...props} placeholder={props.placeholder ? t(props.placeholder) : undefined}
          secureTextEntry={secret && !shown} onChangeText={onChangeText}
          style={[styles.input, props.multiline && { minHeight: 96, textAlignVertical: 'top', paddingTop: space(3) }]} />
        {secret && (
          <Pressable accessibilityRole="button" accessibilityLabel={shown ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
            hitSlop={10} onPress={() => setShown((v) => !v)}>
            <Ionicons name={shown ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.muted} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T; options: { key: T; label: string; badge?: number }[]; onChange: (v: T) => void;
}) {
  return (
    <View style={styles.seg}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.key)}
            style={[styles.segItem, on && styles.segOn]}>
            <Label size={15} weight="bold" color={on ? colors.text : colors.muted} align="center">{o.label}</Label>
            {!!o.badge && <View style={styles.badge}><Num size={11}>{o.badge}</Num></View>}
          </Pressable>
        );
      })}
    </View>
  );
}

export function OrderCard({ o }: { o: OrderRow }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${o.title} ${o.number}`} onPress={() => router.push(`/order/${o.number}`)}>
      {({ pressed }) => (
        <Card style={[styles.order, pressed && { transform: [{ scale: 0.98 }] }]}>
          <Image source={o.image} style={styles.orderImage} contentFit="cover" />
          <View style={{ flex: 1, gap: 4 }}>
            <Label size={15} weight="heavy" numberOfLines={1}>{o.title}</Label>
            <View style={styles.row}>
              <Num size={12} color={colors.muted}>{o.number}</Num>
              <Label size={12} color={colors.muted}>{`• ${o.when}`}</Label>
            </View>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <StatusPill status={o.status} />
              <Num size={16} color={colors.gold}>{money(o.total)}</Num>
            </View>
          </View>
        </Card>
      )}
    </Pressable>
  );
}

export function AccountCard({ a }: { a: AccountListing }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${a.title} ${money(a.price)}`} onPress={() => router.push(`/listing/${a.id}`)}
      style={{ width: '48.5%' }}>
      {({ pressed }) => (
        <Card style={[styles.acc, pressed && { transform: [{ scale: 0.97 }] }]}>
          <View style={styles.accImageWrap}>
            <Image source={a.image} style={StyleSheet.absoluteFill} contentFit="cover" />
            <View style={styles.rankTag}><Label size={11} weight="bold" color={colors.gold}>{rankNames[a.rank]}</Label></View>
          </View>
          <View style={{ padding: space(3), gap: 4 }}>
            <Label size={14} weight="heavy" numberOfLines={1}>{a.title}</Label>
            <View style={styles.row}>
              <Label size={12} color={colors.muted}>{`${ar.accounts.level} ${a.level} • ${ar.accounts.collection} ${a.collection}`}</Label>
            </View>
            <View style={styles.row}>
              <Label size={12} color={colors.textSoft} numberOfLines={1} style={{ flexShrink: 1 }}>{a.store}</Label>
              {a.verified && <VerifiedBadge size={13} />}
            </View>
            <Num size={17} color={colors.gold}>{money(a.price)}</Num>
          </View>
        </Card>
      )}
    </Pressable>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: IconName }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!active }} onPress={onPress}
      style={[styles.chip, active && styles.chipOn]}>
      {icon && <Ionicons name={icon} size={15} color={active ? colors.text : colors.textSoft} />}
      <Label size={13} weight="bold" color={active ? colors.text : colors.textSoft}>{label}</Label>
    </Pressable>
  );
}

export function MenuRow({ icon, label, onPress, tone, trailing }: {
  icon: IconName; label: string; onPress?: () => void; tone?: 'danger' | 'gold'; trailing?: string;
}) {
  const c = tone === 'danger' ? colors.danger : tone === 'gold' ? colors.gold : colors.icon;
  return (
    <Tap label={label} onPress={onPress} style={styles.menuRow} scaleTo={0.97}>
      <View style={[styles.menuIcon, { backgroundColor: c + '22' }]}><Ionicons name={icon} size={20} color={c} /></View>
      <Label size={15} weight="bold" color={tone === 'danger' ? colors.danger : colors.text}>{label}</Label>
      <View style={{ flex: 1 }} />
      {trailing && <Label size={13} color={colors.muted}>{trailing}</Label>}
      <Ionicons name={dirIcon('chevron-back')} size={18} color={colors.muted} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  dialogBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: space(6) },
  dialog: {
    width: '100%', maxWidth: 380, gap: space(3), padding: space(5), borderRadius: radius.xl,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.lineStrong,
  },
  dialogBtn: { flex: 1, height: 46, borderRadius: radius.md, justifyContent: 'center' },
  dialogCancel: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.line },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), minHeight: 52, borderRadius: radius.md, paddingHorizontal: space(4),
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line,
  },
  input: { flex: 1, minWidth: 0, color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: textStart, outlineStyle: 'none' } as never,
  seg: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.md, padding: 4, borderWidth: 1, borderColor: colors.line },
  segItem: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, height: 42, borderRadius: radius.sm },
  segOn: { backgroundColor: colors.surfaceHigh },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  order: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3) },
  orderImage: { width: 72, height: 72, borderRadius: radius.md },
  acc: { padding: 0, overflow: 'hidden' },
  accImageWrap: { height: 120, backgroundColor: colors.surfaceRaised },
  rankTag: {
    position: 'absolute', top: space(2), start: space(2), paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill,
    backgroundColor: 'rgba(14,15,17,0.85)', borderWidth: 1, borderColor: 'rgba(247,183,49,0.5)',
  },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: space(3), borderRadius: radius.pill,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  menuIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});

/** Shown instead of a personal screen (wallet, orders, chats) when nobody is signed in. */
export function SignInPrompt({ text }: { text: string }) {
  return (
    <View style={{ alignItems: 'center', gap: space(4), marginTop: space(16), paddingHorizontal: space(6) }}>
      <Ionicons name="lock-closed" size={44} color={colors.icon} />
      <Label size={16} weight="bold" align="center">{text}</Label>
      <Button label={ar.auth.login} onPress={() => router.push('/login')} style={{ alignSelf: 'stretch' }} />
    </View>
  );
}

/** On the website only: selling and Metro Royale trades need the phone app (the server enforces it). */
export function AppOnlyNotice({ text }: { text: string }) {
  // Hidden once the server accepts this browser (the owner's temporary web selling, or a later trusted device).
  const trusted = useDeviceTrusted();
  if (Platform.OS !== 'web' || trusted) return null;
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), borderColor: colors.gold, marginBottom: space(3) }}>
      <Ionicons name="phone-portrait-outline" size={22} color={colors.gold} />
      <Label size={13} style={{ flex: 1 }}>{text}</Label>
    </Card>
  );
}

export function EmptyState({ text, icon = 'file-tray-outline', action, onAction }: {
  text: string; icon?: IconName;
  /** The one useful next step from an empty screen, e.g. «تصفّح الأقسام». */
  action?: string; onAction?: () => void;
}) {
  return (
    <View style={{ alignItems: 'center', gap: space(3), marginTop: space(10), paddingHorizontal: space(4) }}>
      <Ionicons name={icon} size={40} color={colors.muted} />
      <Label size={15} color={colors.textSoft} align="center">{text}</Label>
      {action && onAction && <Button label={action} variant="outline" size="md" onPress={onAction} style={{ marginTop: space(1), alignSelf: 'center', paddingHorizontal: space(6) }} />}
    </View>
  );
}

export function useNeedsSignIn() {
  const { session } = useAuth();
  return isLive && !session;
}

/**
 * Wraps a screen that only makes sense for a signed-in user. A guest who reaches it (from a
 * link or the back stack) sees the sign-in gate instead, and the screen itself never mounts,
 * so nothing it would load or show leaks out.
 */
export function requireAuth<P extends object>(Inner: ComponentType<P>, title: string, prompt = 'سجّل الدخول للمتابعة') {
  function Gated(props: P) {
    const needsSignIn = useNeedsSignIn();
    useCurrency(); // re-render the screen when the display currency changes
    if (needsSignIn) {
      return <Screen><ScreenHeader title={title} /><SignInPrompt text={prompt} /></Screen>;
    }
    return <Inner {...props} />;
  }
  Gated.displayName = `requireAuth(${Inner.displayName ?? Inner.name ?? 'Screen'})`;
  return Gated;
}

/** In-app confirmation (same look on iOS, Android and web) for actions that cannot be undone. */
export function ConfirmDialog({ visible, title, message, confirmLabel, cancelLabel = 'تراجع', danger, onConfirm, onCancel, children }: {
  visible: boolean; title: string; message?: string; confirmLabel: string; cancelLabel?: string; danger?: boolean;
  onConfirm: () => void; onCancel: () => void; children?: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.dialogBackdrop}>
        <View style={styles.dialog} accessibilityRole="alert">
          <Label size={17} weight="heavy" align="center">{title}</Label>
          {message && <Label size={14} color={colors.textSoft} align="center">{message}</Label>}
          {children}
          <View style={{ flexDirection: 'row', gap: space(3), marginTop: space(2) }}>
            <Button label={confirmLabel} size="md" variant={danger ? 'danger' : 'primary'} onPress={onConfirm} style={{ flex: 1 }} />
            <Button label={cancelLabel} size="md" variant="secondary" onPress={onCancel} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** A failed load: what went wrong and a way to try again (instead of a silent empty list). */
export function ErrorRetry({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (error == null) return null;
  return (
    <View style={{ alignItems: 'center', gap: space(3), paddingVertical: space(6) }}>
      <Ionicons name="cloud-offline-outline" size={36} color={colors.muted} />
      <Label size={14} color={colors.textSoft} align="center">{errorText(error)}</Label>
      <Pressable accessibilityRole="button" onPress={onRetry} style={{ paddingHorizontal: space(6), height: 42, borderRadius: radius.pill,
        borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
        <Label size={14} weight="bold">أعد المحاولة</Label>
      </Pressable>
    </View>
  );
}

/** «عرض المزيد» under a paged list; a quiet spinner while a page loads. */
export function LoadMore({ hasMore, loading, onPress }: { hasMore: boolean; loading: boolean; onPress: () => void }) {
  if (!hasMore && !loading) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="عرض المزيد" disabled={loading} onPress={onPress}
      style={{ alignSelf: 'center', marginTop: space(4), paddingHorizontal: space(6), height: 44, borderRadius: radius.pill,
        borderWidth: 1, borderColor: colors.lineStrong, justifyContent: 'center' }}>
      <Label size={14} weight="bold" color={colors.textSoft}>{loading ? '...' : 'عرض المزيد'}</Label>
    </Pressable>
  );
}
