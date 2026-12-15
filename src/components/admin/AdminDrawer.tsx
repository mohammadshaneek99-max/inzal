import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { isEn } from '../../lib/lang';
import { I18nManager, Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, space } from '../../theme';
import { Label, Num, type IconName } from '../ui';

export type DrawerItem<K extends string> = { key: K; label: string; icon: IconName; badge?: number };
export type DrawerGroup<K extends string> = { title: string; items: DrawerItem<K>[] };

/**
 * The admin sections as a side menu: a ☰ button and the current section's name in the header,
 * and a panel that slides in from the right with the sections grouped by job. Waiting work shows
 * as a count next to its section and next to the ☰ button.
 */
export function AdminDrawer<K extends string>({ groups, value, onChange }: {
  groups: DrawerGroup<K>[]; value: K; onChange: (k: K) => void;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const x = useRef(new Animated.Value(1)).current;
  const all = groups.flatMap((g) => g.items);
  const current = all.find((i) => i.key === value);
  const waiting = all.reduce((n, i) => n + (i.badge ?? 0), 0);

  useEffect(() => {
    if (open) setMounted(true);
    Animated.timing(x, {
      toValue: open ? 0 : 1, duration: open ? 320 : 240, easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start(({ finished }) => { if (finished && !open) setMounted(false); });
  }, [open, x]);

  const pick = (k: K) => { onChange(k); setOpen(false); };

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`القائمة، القسم الحالي ${current?.label ?? ''}`}
        onPress={() => setOpen(true)} style={styles.bar}>
        <View style={styles.burger}>
          <Ionicons name="menu" size={24} color={colors.text} />
          {waiting > 0 && <View style={styles.dot}><Num size={10} color={colors.onPrimary}>{waiting > 99 ? '99+' : waiting}</Num></View>}
        </View>
        {current && <View style={styles.currentIcon}><Ionicons name={current.icon} size={18} color={colors.primary} /></View>}
        <Label size={16} weight="heavy">{current?.label ?? ''}</Label>
        <View style={{ flex: 1 }} />
        <Label size={12} color={colors.muted}>الأقسام</Label>
        <Ionicons name="chevron-down" size={16} color={colors.muted} />
      </Pressable>

      <Modal visible={mounted} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: x.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
          <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="إغلاق القائمة" onPress={() => setOpen(false)} />
        </Animated.View>
        <Animated.View style={[styles.panel, { transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, 340] }) }] }]}>
          <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
            <View style={styles.panelHead}>
              <Label size={20} weight="heavy">لوحة الإدارة</Label>
              <View style={{ flex: 1 }} />
              <Pressable accessibilityRole="button" accessibilityLabel="سكّر" hitSlop={10} onPress={() => setOpen(false)}>
                <Ionicons name="close" size={26} color={colors.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ paddingBottom: space(8) }} showsVerticalScrollIndicator={false}>
              {groups.map((g) => (
                <View key={g.title} style={{ marginTop: space(4) }}>
                  <View style={styles.groupTitle}><Label size={12} weight="bold" color={colors.muted}>{g.title}</Label></View>
                  {g.items.map((i) => {
                    const on = i.key === value;
                    return (
                      <Pressable key={i.key} accessibilityRole="button" accessibilityState={{ selected: on }}
                        onPress={() => pick(i.key)} style={({ pressed }) => [styles.item, on && styles.itemOn, pressed && { opacity: 0.7 }]}>
                        <View style={[styles.itemIcon, on && { backgroundColor: colors.primarySoft }]}>
                          <Ionicons name={i.icon} size={19} color={on ? colors.primary : colors.icon} />
                        </View>
                        <Label size={15} weight="bold" color={on ? colors.primary : colors.text}>{i.label}</Label>
                        <View style={{ flex: 1 }} />
                        {!!i.badge && <View style={styles.badge}><Num size={11} color={colors.onPrimary}>{i.badge}</Num></View>}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: space(3), height: 56, paddingHorizontal: space(2),
    borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line,
  },
  burger: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  currentIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  itemIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  dot: {
    position: 'absolute', top: -6, end: -8, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
  },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.55)' },
  panel: {
    position: 'absolute', top: 0, bottom: 0, ...(I18nManager.isRTL !== isEn ? { left: 0 } : { right: 0 }), width: 300, maxWidth: '86%',
    backgroundColor: colors.bg, borderLeftWidth: 1, borderColor: colors.line, paddingHorizontal: space(4),
  },
  panelHead: { flexDirection: 'row', alignItems: 'center', paddingTop: space(3), paddingBottom: space(2) },
  groupTitle: { flexDirection: 'row', marginBottom: space(1), paddingHorizontal: space(2) },
  item: { flexDirection: 'row', alignItems: 'center', gap: space(3), height: 52, paddingHorizontal: space(2), borderRadius: radius.pill },
  itemOn: { backgroundColor: colors.primarySoft },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
