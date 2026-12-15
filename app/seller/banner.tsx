import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Chip, Field, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Pill, Screen, ScreenHeader, Tap } from '../../src/components/ui';
import { fetchMyBanners, fetchStoreListings, requestBanner, type Banner, type ListingCardData } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { pickMedia, type Picked } from '../../src/lib/upload';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';
import { daysAr } from '../../src/lib/arabic';

const dayOptions = [3, 7, 14, 30];

/** A store asks for a home-screen banner: picture, title, optional product, and how many days. */
function BannerScreen() {
  const { profile } = useAuth();
  const sid = profile?.store_id;
  const { data: mine, reload } = useQuery(() => fetchMyBanners(sid), [] as Banner[], [sid]);
  const { data: listings } = useQuery(() => (sid ? fetchStoreListings(sid, 0, 30) : Promise.resolve([])), [] as ListingCardData[], [sid]);
  const [image, setImage] = useState<Picked | null>(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [subtitleEn, setSubtitleEn] = useState('');
  const [listing, setListing] = useState<string | null>(null);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const busyNow = mine.some((b) => b.status === 'pending' || (b.status === 'approved' && b.endsAt && new Date(b.endsAt) > new Date()));

  const submit = async () => {
    if (!image) return setMsg({ ok: false, text: 'اختر صورة للإعلان.' });
    if (title.trim().length < 3) return setMsg({ ok: false, text: 'أدخل عنواناً للإعلان.' });
    if (titleEn.trim() && titleEn.trim().length < 3) return setMsg({ ok: false, text: 'العنوان بالإنجليزية 3 أحرف على الأقل.' });
    if (!isLive) return setMsg({ ok: true, text: 'وصل طلب الإعلان.' });
    setBusy(true); setMsg(null);
    try {
      await requestBanner({ title: title.trim(), subtitle: subtitle.trim(), titleEn: titleEn.trim(), subtitleEn: subtitleEn.trim(), image, listingId: listing, days });
      setMsg({ ok: true, text: 'وصل طلب الإعلان. تراجعه الإدارة، ويظهر في الصفحة الرئيسية فور الموافقة عليه.' });
      setImage(null); setTitle(''); setSubtitle(''); setTitleEn(''); setSubtitleEn(''); setListing(null);
      reload();
    } catch (e) { setMsg({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <ScreenHeader title="إعلان في الرئيسية" />
      <Label size={13} color={colors.textSoft}>
        يظهر إعلانك في أعلى الصفحة الرئيسية لجميع المستخدمين. مثلاً: موسم جديد، أو منتج متوفر، أو عرض خاص.
      </Label>

      {mine.length > 0 && (
        <View style={{ gap: space(2), marginTop: space(4) }}>
          {mine.map((b) => (
            <Card key={b.id} style={styles.mine}>
              <Image source={b.image} style={styles.thumb} contentFit="cover" />
              <View style={{ flex: 1, gap: 2 }}>
                <Label size={14} weight="bold" numberOfLines={1}>{b.title}</Label>
                {b.rejectReason && <Label size={12} color={colors.danger}>{`السبب: ${b.rejectReason}`}</Label>}
              </View>
              <Pill tone={b.status === 'approved' ? 'success' : b.status === 'pending' ? 'gold' : 'primary'}>
                {b.status === 'approved' ? (b.endsAt && new Date(b.endsAt) > new Date() ? 'يعمل' : 'انتهى') : b.status === 'pending' ? 'قيد المراجعة' : 'مرفوض'}
              </Pill>
            </Card>
          ))}
        </View>
      )}

      {busyNow ? (
        <Label size={13} color={colors.muted} align="center" style={{ marginTop: space(5) }}>لديك إعلان قيد المراجعة أو معروض حالياً. يمكنك طلب إعلان جديد بعد انتهائه.</Label>
      ) : (
        <View style={{ gap: space(4), marginTop: space(5) }}>
          <Tap label="اختر صورة الإعلان" onPress={async () => { const [p] = await pickMedia({ max: 1 }); if (p) setImage(p); }}
            style={styles.pick} scaleTo={0.98}>
            {image ? <Image source={{ uri: image.uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : (
              <View style={{ alignItems: 'center', gap: space(2) }}>
                <Ionicons name="image-outline" size={32} color={colors.icon} />
                <Label size={14} weight="bold">صورة الإعلان (عرضية)</Label>
              </View>
            )}
          </Tap>
          <Field label="العنوان" value={title} onChangeText={(t) => setTitle(t.slice(0, 60))} placeholder="مثلاً: بدلات الموسم الجديد متوفرة" />
          <Field label="سطر أسفل العنوان (اختياري)" value={subtitle} onChangeText={(t) => setSubtitle(t.slice(0, 100))} placeholder="تسليم فوري وضمان 7 أيام" />
          <Field label="العنوان بالإنجليزية (اختياري)" value={titleEn} onChangeText={(t) => setTitleEn(t.slice(0, 60))} placeholder="New season suits available" />
          {!!titleEn.trim() && <Field label="السطر الثاني بالإنجليزية (اختياري)" value={subtitleEn} onChangeText={(t) => setSubtitleEn(t.slice(0, 100))} placeholder="Instant delivery, 7-day warranty" />}
          <Label size={12} color={colors.muted}>يظهر لمن يستخدم التطبيق بالإنجليزية. بدونه يظهر لهم إعلانك صورةً فقط.</Label>
          {listings.length > 0 && (
            <View style={{ gap: space(2) }}>
              <Label size={14} weight="bold" color={colors.textSoft}>ما يُفتح عند الضغط عليه (اختياري)</Label>
              <View style={styles.wrap}>
                <Chip label="متجري" active={!listing} onPress={() => setListing(null)} />
                {listings.slice(0, 12).map((l) => <Chip key={l.id} label={l.title.length > 22 ? `${l.title.slice(0, 22)}…` : l.title} active={listing === l.id} onPress={() => setListing(l.id)} />)}
              </View>
            </View>
          )}
          <View style={{ gap: space(2) }}>
            <Label size={14} weight="bold" color={colors.textSoft}>المدة</Label>
            <View style={styles.wrap}>{dayOptions.map((d) => <Chip key={d} label={daysAr(d)} active={days === d} onPress={() => setDays(d)} />)}</View>
          </View>
          {msg && <Label size={14} color={msg.ok ? colors.success : colors.danger} align="center">{msg.text}</Label>}
          <Button label={busy ? 'جارٍ الرفع...' : 'إرسال طلب الإعلان'} icon="megaphone" onPress={busy ? undefined : submit} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  mine: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  thumb: { width: 64, height: 40, borderRadius: radius.sm, backgroundColor: colors.bg },
  pick: { height: 160, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
});

export default requireAuth(BannerScreen, 'إعلان في الرئيسية');
