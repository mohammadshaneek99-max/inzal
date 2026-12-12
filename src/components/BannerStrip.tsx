import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { fetchActiveBanners, type Banner } from '../data/api';
import { useQuery } from '../lib/useQuery';
import { colors, radius, space } from '../theme';
import { Label, Tap } from './ui';

/**
 * Store ad banners on the home screen: swipe between them (dots show where you are), and a tap
 * opens the product or the store. Hidden when nothing is running.
 */
export function BannerStrip() {
  const { data: banners } = useQuery(fetchActiveBanners, [] as Banner[], [], { key: 'home:banners', disk: true });
  const { width } = useWindowDimensions();
  const w = Math.min(width, 520) - space(8);
  const scroller = useRef<ScrollViewInstance>(null);
  const [index, setIndex] = useState(0);
  // Moves to the next banner every 5 seconds; a touch pauses it until the finger lifts.
  const touching = useRef(false);
  const step = w + space(3);
  useEffect(() => {
    if (banners.length < 2) return;
    const timer = setInterval(() => {
      if (touching.current) return;
      setIndex((i) => {
        const next = (i + 1) % banners.length;
        scroller.current?.scrollTo({ x: next * step, animated: true });
        return next;
      });
    }, 5000);
    return () => clearInterval(timer);
  }, [banners.length, step]);

  if (banners.length === 0) return null;
  return (
    <View style={{ marginTop: space(4) }}>
      <ScrollView ref={scroller} horizontal pagingEnabled={false} snapToInterval={w + space(3)} decelerationRate="fast"
        showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4) }}
        contentContainerStyle={{ paddingHorizontal: space(4), gap: space(3) }}
        onScrollBeginDrag={() => { touching.current = true; }}
        onMomentumScrollEnd={(e) => { touching.current = false; setIndex(Math.round(Math.abs(e.nativeEvent.contentOffset.x) / step)); }}>
        {banners.map((b) => (
          <Tap key={b.id} label={b.title} scaleTo={0.98}
            onPress={() => router.push(b.listingId ? `/listing/${b.listingId}` : `/store/${b.storeId}`)}>
            <View style={[styles.card, { width: w }]}>
              <Image source={b.image} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
              <View style={styles.shade} />
              <View style={styles.text}>
                <Label size={17} weight="heavy" numberOfLines={1}>{b.title}</Label>
                {b.subtitle && <Label size={12} color={colors.textSoft} numberOfLines={1}>{b.subtitle}</Label>}
                <Label size={11} color={colors.gold}>{`${b.storeName} • إعلان`}</Label>
              </View>
            </View>
          </Tap>
        ))}
      </ScrollView>
      {banners.length > 1 && (
        <View style={styles.dots}>
          {banners.map((b, i) => <View key={b.id} style={[styles.dot, i === index && styles.dotOn]} />)}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { height: 150, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.surface, justifyContent: 'flex-end' },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,11,13,0.45)' },
  text: { padding: space(4), gap: 2 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space(2) },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.lineStrong },
  dotOn: { width: 18, backgroundColor: colors.primary },
});
