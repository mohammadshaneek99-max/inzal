import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { colors } from '../theme';

/**
 * The opening screen, once per launch (about 2.9 s). The owner's logo is cut into its own parts
 * (assets/splash2, never redrawn) and each part moves on its own: the app's background fades in,
 * the parachute drops, opens and swings like a pendulum until it settles, the two gold rings sweep
 * round the crate, the shield pops in with a burst of sparks, a gold glow passes over the mark,
 * a band of light runs over the gold, "وصلك مضمون" rises, then everything fades up into the home screen.
 * The native splash is plain black, so the hand-over is invisible.
 */

// Every layer is the same square, cut from one 1024px logo, so they stack exactly.
const CRATE = '54% 59%'; // the crate's centre inside that square: rings and shield turn round it
const SPARKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2 + (i % 2 ? 0.2 : 0);
  return { dx: Math.cos(a), dy: Math.sin(a) * 0.8, far: i % 3 === 0 ? 1 : 0.7, size: i % 3 === 0 ? 6 : 4 };
});

export function OpeningSplash({ onDone }: { onDone?: () => void }) {
  const { width } = useWindowDimensions();
  const S = Math.min(width * 0.62, 280);
  const [gone, setGone] = useState(false);
  const v = useRef({
    sky: new Animated.Value(0), drop: new Animated.Value(0), swing: new Animated.Value(0),
    rings: new Animated.Value(0), shield: new Animated.Value(0), sparks: new Animated.Value(0),
    glow: new Animated.Value(0), shine: new Animated.Value(0), tag: new Animated.Value(0), out: new Animated.Value(0),
  }).current;

  useEffect(() => {
    const nd = Platform.OS !== 'web';
    const at = (ms: number, a: Animated.CompositeAnimation) => Animated.sequence([Animated.delay(ms), a]);
    const t = (val: Animated.Value, toValue: number, duration: number, easing = Easing.out(Easing.cubic)) =>
      Animated.timing(val, { toValue, duration, easing, useNativeDriver: nd });
    Animated.parallel([
      t(v.sky, 1, 300, Easing.out(Easing.quad)),
      at(100, t(v.drop, 1, 1000, Easing.out(Easing.cubic))),
      at(100, t(v.swing, 1, 1500, Easing.linear)),
      at(820, t(v.rings, 1, 680, Easing.out(Easing.back(1.3)))),
      at(1020, Animated.spring(v.shield, { toValue: 1, speed: 14, bounciness: 14, useNativeDriver: nd })),
      at(1040, t(v.sparks, 1, 700, Easing.out(Easing.quad))),
      at(1200, Animated.sequence([t(v.glow, 1, 300, Easing.out(Easing.quad)), t(v.glow, 0, 500, Easing.in(Easing.quad))])),
      at(1400, t(v.tag, 1, 480)),
      at(1650, t(v.shine, 1, 620, Easing.inOut(Easing.quad))),
      at(2450, t(v.out, 1, 420, Easing.inOut(Easing.cubic))),
    ]).start(() => { setGone(true); onDone?.(); });
  }, [v, onDone]);

  if (gone) return null;
  const layer = { position: 'absolute' as const, left: 0, top: 0, width: S, height: S };
  const fade = (a: Animated.Value) => a.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' });

  return (
    <Animated.View pointerEvents="none" accessibilityLabel="إنزال، وصلك مضمون"
      style={[StyleSheet.absoluteFill, styles.black, { opacity: v.out.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
      {/* the app's own background with a soft glow in the app's accent behind the mark */}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, opacity: fade(v.sky) }]}>
        <Image source={require('../../assets/splash2/halo.png')} tintColor={colors.primary} style={StyleSheet.absoluteFill} contentFit="cover" />
      </Animated.View>

      <Animated.View style={{
        width: S, height: S,
        transform: [
          { translateY: v.out.interpolate({ inputRange: [0, 1], outputRange: [0, -24] }) },
          { scale: v.out.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) },
        ],
      }}>
        {/* gold glow that passes over the whole mark once it lands */}
        <Animated.View style={[layer, { opacity: v.glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.95] }),
          transform: [{ scale: v.glow.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.05] }) }] }]}>
          <Image source={require('../../assets/splash2/glow.png')} style={StyleSheet.absoluteFill} contentFit="contain" />
        </Animated.View>

        {/* rings sweep round the crate from opposite sides */}
        <Animated.View style={[layer, { opacity: fade(v.rings), transformOrigin: CRATE, transform: [
          { rotate: v.rings.interpolate({ inputRange: [0, 1], outputRange: ['-130deg', '0deg'] }) },
          { scale: v.rings.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) },
        ] }]}>
          <Image source={require('../../assets/splash2/ringL.png')} style={StyleSheet.absoluteFill} contentFit="contain" />
        </Animated.View>
        <Animated.View style={[layer, { opacity: fade(v.rings), transformOrigin: CRATE, transform: [
          { rotate: v.rings.interpolate({ inputRange: [0, 1], outputRange: ['130deg', '0deg'] }) },
          { scale: v.rings.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) },
        ] }]}>
          <Image source={require('../../assets/splash2/ringR.png')} style={StyleSheet.absoluteFill} contentFit="contain" />
        </Animated.View>

        {/* the parachute: drops, opens, swings from the top of the canopy and settles */}
        <Animated.View style={[layer, {
          opacity: v.drop.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
          transformOrigin: '50% 4%',
          transform: [
            { translateY: v.drop.interpolate({ inputRange: [0, 1], outputRange: [-S * 0.95, 0] }) },
            { rotate: v.swing.interpolate({ inputRange: [0, 0.22, 0.45, 0.68, 0.86, 1], outputRange: ['-14deg', '10deg', '-6deg', '3deg', '-1deg', '0deg'] }) },
            { scaleX: v.drop.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0.6, 1.04, 1] }) },
          ],
        }]}>
          <Image source={require('../../assets/splash2/chute.png')} style={StyleSheet.absoluteFill} contentFit="contain" />
          {/* the shield rides with the crate and pops in when it lands */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade(v.shield), transformOrigin: CRATE,
            transform: [{ scale: v.shield.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }] }]}>
            <Image source={require('../../assets/splash2/shield.png')} style={StyleSheet.absoluteFill} contentFit="contain" />
          </Animated.View>
        </Animated.View>

        {/* a band of light passes over the gold once it has settled: a moving window shows a
            white copy of the mark that stays put, so only the mark itself lights up */}
        {[{ w: 0.16, o: 0.55 }, { w: 0.06, o: 1 }].map((b, i) => {
          const x = v.shine.interpolate({ inputRange: [0, 1], outputRange: [-S * 0.25, S * 1.1] });
          return (
            <Animated.View key={`shine${i}`} style={{ position: 'absolute', top: 0, left: 0, width: S * b.w, height: S,
              overflow: 'hidden', opacity: v.shine.interpolate({ inputRange: [0, 0.1, 0.9, 1], outputRange: [0, b.o, b.o, 0] }),
              transform: [{ translateX: x }] }}>
              <Animated.View style={{ position: 'absolute', top: 0, left: 0, width: S, height: S,
                transform: [{ translateX: Animated.multiply(x, -1) }] }}>
                <Image source={require('../../assets/splash2/shine.png')} style={StyleSheet.absoluteFill} contentFit="contain" />
              </Animated.View>
            </Animated.View>
          );
        })}

        {/* a burst of gold sparks from the crate */}
        {SPARKS.map((p, i) => (
          <Animated.View key={i} style={{
            position: 'absolute', left: S * 0.54 - p.size / 2, top: S * 0.59 - p.size / 2,
            width: p.size, height: p.size, borderRadius: p.size, backgroundColor: i % 2 ? colors.gold : colors.primary,
            opacity: v.sparks.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
            transform: [
              { translateX: v.sparks.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx * S * 0.42 * p.far] }) },
              { translateY: v.sparks.interpolate({ inputRange: [0, 1], outputRange: [0, p.dy * S * 0.42 * p.far] }) },
              { scale: v.sparks.interpolate({ inputRange: [0, 1], outputRange: [1.4, 0.4] }) },
            ],
          }} />
        ))}

        {/* "وصلك مضمون" rises into place */}
        <Animated.View style={[layer, { opacity: fade(v.tag),
          transform: [{ translateY: v.tag.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>
          <Image source={require('../../assets/splash2/tag.png')} style={StyleSheet.absoluteFill} contentFit="contain" />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  black: { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
});
