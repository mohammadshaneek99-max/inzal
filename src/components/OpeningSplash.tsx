import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';

/**
 * The opening screen, once per launch: on black, the Inzal parachute drops in like an airdrop and
 * settles, the word appears beside it, then the whole thing fades and lifts away to the home
 * screen. About two seconds. The native splash is plain black, so the hand-over is invisible.
 * The parachute and the word are cut from the owner's logo (assets/splash), not redrawn.
 */
export function OpeningSplash({ onDone }: { onDone?: () => void }) {
  const [gone, setGone] = useState(false);
  const drop = useRef(new Animated.Value(0)).current;
  const word = useRef(new Animated.Value(0)).current;
  const out = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const native = Platform.OS !== 'web';
    Animated.sequence([
      Animated.parallel([
        Animated.spring(drop, { toValue: 1, useNativeDriver: native, speed: 7, bounciness: 9 }),
        Animated.sequence([
          Animated.delay(320),
          Animated.timing(word, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
        ]),
      ]),
      Animated.delay(420),
      Animated.timing(out, { toValue: 1, duration: 420, easing: Easing.inOut(Easing.cubic), useNativeDriver: native }),
    ]).start(() => { setGone(true); onDone?.(); });
  }, [drop, word, out, onDone]);

  if (gone) return null;
  return (
    <Animated.View pointerEvents="none" accessibilityLabel="إنزال، وصلك مضمون"
      style={[StyleSheet.absoluteFill, styles.bg, { opacity: out.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
      <Animated.View style={[styles.lockup, {
        transform: [{ scale: out.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }],
      }]}>
        <Animated.View style={{
          opacity: drop.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }),
          transform: [
            { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-140, 0] }) },
            { rotate: drop.interpolate({ inputRange: [0, 0.6, 1], outputRange: ['-8deg', '3deg', '0deg'] }) },
          ],
        }}>
          <Image source={require('../../assets/splash/mark.png')} style={styles.mark} contentFit="contain" />
        </Animated.View>
        <Animated.View style={{
          opacity: word,
          transform: [{ translateX: word.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
        }}>
          <Image source={require('../../assets/splash/word.png')} style={styles.word} contentFit="contain" />
        </Animated.View>
      </Animated.View>
      <View />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  // The logo reads left to right (parachute, then the word), whatever the app's direction.
  lockup: { flexDirection: 'row', direction: 'ltr', alignItems: 'center', gap: 2 },
  mark: { width: 134, height: 90 },
  word: { width: 116, height: 72 },
});
