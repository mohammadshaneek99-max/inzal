import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { colors, fonts, radius, space } from '../theme';
import { Num, tick } from './ui';
import { translate } from '../lib/i18n';

/**
 * The bottom bar as a floating rounded pill, in the spirit of current iOS: the selected tab sits
 * on a soft yellow capsule that fades and grows in, its icon lifts slightly, and every tap ticks.
 * Same look on Android. The bar keeps its own space below the screen, so nothing hides under it.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, space(3)) }]}>
      <View style={styles.bar} role="tablist">
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = index === state.index;
          const label = translate(typeof options.title === 'string' ? options.title : route.name);
          const onPress = () => {
            tick();
            const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !e.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <TabItem key={route.key} focused={focused} label={label} onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              badge={typeof options.tabBarBadge === 'number' ? options.tabBarBadge : undefined}
              icon={(color) => options.tabBarIcon?.({ focused, color, size: 23 })} />
          );
        })}
      </View>
    </View>
  );
}

function TabItem({ focused, label, onPress, onLongPress, icon, badge }: {
  focused: boolean; label: string; onPress: () => void; onLongPress: () => void;
  icon: (color: string) => React.ReactNode; badge?: number;
}) {
  const native = Platform.OS !== 'web';
  const on = useRef(new Animated.Value(focused ? 1 : 0)).current;
  const press = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(on, { toValue: focused ? 1 : 0, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [focused, on, native]);
  const spring = (to: number) => Animated.spring(press, { toValue: to, useNativeDriver: native, speed: to ? 40 : 16, bounciness: to ? 0 : 8 }).start();
  const color = focused ? colors.primary : colors.muted;
  return (
    <Pressable style={styles.item} onPress={onPress} onLongPress={onLongPress} role="tab"
      accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={badge ? translate(`${label}، ${badge} جديد`) : label}
      onPressIn={() => spring(1)} onPressOut={() => spring(0)}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.capsule, {
        opacity: on, transform: [{ scaleX: on.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
      }]} />
      <Animated.View style={[styles.inner, {
        transform: [
          { translateY: on.interpolate({ inputRange: [0, 1], outputRange: [0, -1] }) },
          { scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.86] }) },
        ],
      }]}>
        <View>
          {icon(color)}
          {!!badge && (
            <View style={styles.badge}><Num size={10} color={colors.text}>{badge > 9 ? '9+' : String(badge)}</Num></View>
          )}
        </View>
        <Animated.Text numberOfLines={1} style={[styles.label, { color }]}>{label}</Animated.Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.bg, paddingHorizontal: space(3), paddingTop: space(2) },
  bar: {
    flexDirection: 'row', height: 64, padding: 4, borderRadius: radius.pill,
    backgroundColor: colors.tabBar, borderWidth: 1, borderColor: colors.line,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  capsule: { borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  inner: { alignItems: 'center', gap: 2 },
  label: { fontFamily: fonts.bold, fontSize: 11 },
  badge: {
    position: 'absolute', top: -4, end: -10, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.tabBar,
  },
});
