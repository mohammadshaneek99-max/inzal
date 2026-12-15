import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { fetchActiveBanners, fetchSiteBanners, siteBannerImage, type Banner, type SiteBanner } from '../data/api';
import { sectionKeyFor } from '../data/sections';

type Slide = { id: string; image: Banner['image']; title: string | null; subtitle: string | null; tag: string | null; open: (() => void) | null };

/** Where a platform banner leads when tapped. */
function openSite(b: SiteBanner): (() => void) | null {
  const v = b.linkValue ?? '';
  switch (b.linkKind) {
    case 'listing': return () => router.push(`/listing/${v}`);
    case 'store': return () => router.push(`/store/${v}`);
    case 'section': return () => router.push(`/category/${sectionKeyFor(v) ?? v}`);
    case 'search': return () => router.push({ pathname: '/search', params: { q: v } });
    case 'url': return () => { Linking.openURL(v).catch(() => undefined); };
    default: return null;
  }
}
import { useQuery } from '../lib/useQuery';
import { colors, radius, space } from '../theme';
import { Label, Tap } from './ui';
import { isEn } from '../lib/lang';
import { hasEnglish } from '../lib/i18n';

/**
 * Store ad banners on the home screen: swipe between them (dots show where you are), and a tap
 * opens the product or the store. Hidden when nothing is running.
 */
/** In English, an ad's Arabic words with no English are left off; the picture still shows. */
const shown = (s: string | null | undefined) => (s && (!isEn || hasEnglish(s)) ? s : null);

export function BannerStrip() {
  const { data: stores } = useQuery(fetchActiveBanners, [] as Banner[], [], { key: 'home:banners', disk: true });
  const { data: site } = useQuery(fetchSiteBanners, [] as SiteBanner[], [], { key: 'home:site-banners', disk: true });
  // The platform's own banners come first, in the admin's order, then running store ads.
  const banners: Slide[] = [
    ...site.map((b) => ({ id: `s-${b.id}`, image: siteBannerImage(b), title: b.showText ? shown(b.title) : null,
      subtitle: b.showText ? shown(b.subtitle) : null, tag: null, open: openSite(b) })),
    ...stores.map((b) => ({ id: b.id, image: b.image,
      title: isEn ? (b.titleEn ?? shown(b.title)) : b.title,
      subtitle: isEn ? (b.titleEn ? b.subtitleEn : shown(b.subtitle)) : b.subtitle, tag: `${b.storeName} • إعلان`,
      open: () => router.push(b.listingId ? `/listing/${b.listingId}` : `/store/${b.storeId}`) })),
  ];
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
          <Tap key={b.id} label={b.title ?? 'إعلان'} scaleTo={0.98} disabled={!b.open} onPress={b.open ?? (() => undefined)}>
            <View style={[styles.card, { width: w }]}>
              <Image source={b.image} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
              {(b.title || b.tag) && <View style={styles.shade} />}
              {(b.title || b.tag) && (
                <View style={styles.text}>
                  {b.title && <Label size={17} weight="heavy" numberOfLines={1}>{b.title}</Label>}
                  {b.subtitle && <Label size={12} color={colors.textSoft} numberOfLines={1}>{b.subtitle}</Label>}
                  {b.tag && <Label size={11} color={colors.gold}>{b.tag}</Label>}
                </View>
              )}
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
