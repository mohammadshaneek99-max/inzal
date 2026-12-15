import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  adminDeleteSiteBanner, adminReorderSiteBanners, adminSaveSiteBanner, fetchSiteBanners, siteBannerImage,
  type SiteBanner, type SiteBannerLink,
} from '../../data/api';
import { pickMedia, uploadFile } from '../../lib/upload';
import { useQuery } from '../../lib/useQuery';
import { useSections } from '../../lib/useSections';
import { colors, radius, space } from '../../theme';
import { Chip, ConfirmDialog, EmptyState, Field } from '../kit';
import { Card, Label, Toggle } from '../ui';
import { Act, type AdminAct } from './parts';
import { dateLocale } from '../../lib/lang';

const LINKS: { key: SiteBannerLink; label: string }[] = [
  { key: 'none', label: 'لا شيء' }, { key: 'section', label: 'قسم' }, { key: 'listing', label: 'منتج' },
  { key: 'store', label: 'متجر' }, { key: 'search', label: 'بحث' }, { key: 'url', label: 'موقع خارجي' },
];
const DURATIONS: { days: number | null; label: string }[] = [
  { days: null, label: 'دائم' }, { days: 1, label: 'يوم' }, { days: 3, label: '3 أيام' }, { days: 7, label: 'أسبوع' },
  { days: 14, label: 'أسبوعان' }, { days: 30, label: 'شهر' },
];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const until = (iso: string | null) => (iso ? new Date(iso).toLocaleString(dateLocale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : null);

/** The platform's own home banners: picture, optional words, what a tap opens, order and duration. */
export function SiteBannersAdmin({ act }: { act: AdminAct }) {
  const { data: rows, reload, loading } = useQuery(fetchSiteBanners, [] as SiteBanner[]);
  const [editing, setEditing] = useState<SiteBanner | 'new' | null>(null);
  const [removing, setRemoving] = useState<SiteBanner | null>(null);
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const ids = rows.map((r) => r.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    act(async () => { await adminReorderSiteBanners(ids); await reload(); });
  };
  return (
    <View style={{ gap: space(3) }}>
      <Label size={13} color={colors.textSoft}>بنراتك تظهر أولاً في الرئيسية بالترتيب الذي تختاره، وبعدها إعلانات المتاجر.</Label>
      {editing ? <Editor b={editing === 'new' ? null : editing} act={act} onDone={async () => { setEditing(null); await reload(); }} onCancel={() => setEditing(null)} />
        : <Act label="بنر جديد" tone="ok" onPress={() => setEditing('new')} />}
      {!loading && rows.length === 0 && !editing && <EmptyState text="لا توجد بنرات للمنصة بعد" icon="images-outline" />}
      {rows.map((b, i) => {
        const expired = !!b.endsAt && new Date(b.endsAt) <= new Date();
        return (
          <Card key={b.id} style={{ gap: space(2), opacity: b.active && !expired ? 1 : 0.6 }}>
            <Image source={siteBannerImage(b)} style={styles.img} contentFit="cover" />
            <View style={styles.row}>
              <View style={{ gap: 2 }}>
                <Pressable accessibilityRole="button" accessibilityLabel="للأعلى" hitSlop={6} onPress={() => move(i, -1)} disabled={i === 0}>
                  <Ionicons name="chevron-up" size={20} color={i === 0 ? colors.line : colors.textSoft} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="للأسفل" hitSlop={6} onPress={() => move(i, 1)} disabled={i === rows.length - 1}>
                  <Ionicons name="chevron-down" size={20} color={i === rows.length - 1 ? colors.line : colors.textSoft} />
                </Pressable>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Label size={14} weight="heavy">{b.title ?? 'بنر بدون نص'}</Label>
                <Label size={12} color={b.active && !expired ? colors.success : colors.warn}>
                  {`${!b.active ? 'متوقف' : expired ? 'انتهت مدته' : 'معروض'}${b.endsAt && !expired ? ` • حتى ${until(b.endsAt)}` : ''} • يفتح: ${LINKS.find((l) => l.key === b.linkKind)?.label}`}
                </Label>
              </View>
            </View>
            <View style={styles.wrap}>
              <Act label="تعديل" tone="plain" onPress={() => setEditing(b)} />
              <Act label="حذف" tone="no" onPress={() => setRemoving(b)} />
            </View>
          </Card>
        );
      })}
      <ConfirmDialog visible={!!removing} danger title="حذف البنر؟" message="يختفي من الرئيسية فوراً." confirmLabel="احذف"
        onCancel={() => setRemoving(null)}
        onConfirm={() => { const b = removing!; setRemoving(null); act(async () => { await adminDeleteSiteBanner(b.id); await reload(); }); }} />
    </View>
  );
}

function Editor({ b, act, onDone, onCancel }: { b: SiteBanner | null; act: AdminAct; onDone: () => void; onCancel: () => void }) {
  const { data: sections } = useSections();
  const [imagePath, setImagePath] = useState(b?.imagePath ?? null);
  const [title, setTitle] = useState(b?.title ?? '');
  const [subtitle, setSubtitle] = useState(b?.subtitle ?? '');
  const [showText, setShowText] = useState(b?.showText ?? true);
  const [link, setLink] = useState<SiteBannerLink>(b?.linkKind ?? 'none');
  const [value, setValue] = useState(b?.linkValue ?? '');
  const [active, setActive] = useState(b?.active ?? true);
  const [days, setDays] = useState<number | null | undefined>(b ? undefined : null);
  const [busy, setBusy] = useState(false);

  const pick = () => act(async () => {
    const [p] = await pickMedia();
    if (!p) return;
    setBusy(true);
    try { setImagePath(await uploadFile('listing-media', 'site', p)); } finally { setBusy(false); }
  });
  const cleanValue = link === 'listing' || link === 'store' ? (value.match(UUID)?.[0]?.toLowerCase() ?? '') : value.trim();
  const save = () => act(async () => {
    const ends = days === undefined ? b?.endsAt ?? null : days === null ? null : new Date(Date.now() + days * 864e5).toISOString();
    await adminSaveSiteBanner({
      id: b?.id ?? null, title: title.trim() || null, subtitle: subtitle.trim() || null, imagePath: imagePath!, showText,
      linkKind: link, linkValue: link === 'none' ? null : cleanValue, active, startsAt: b?.startsAt ?? null, endsAt: ends,
    });
    onDone();
  });

  return (
    <Card style={{ gap: space(3), borderColor: colors.gold }}>
      <Label size={15} weight="heavy">{b ? 'تعديل البنر' : 'بنر جديد'}</Label>
      <Pressable accessibilityRole="button" onPress={busy ? undefined : pick} style={styles.pick}>
        {imagePath ? <Image source={siteBannerImage({ imagePath })} style={StyleSheet.absoluteFill} contentFit="cover" />
          : <Ionicons name="image-outline" size={32} color={colors.textSoft} />}
        <View style={styles.pickTag}><Label size={12} weight="bold">{busy ? 'جارٍ الرفع...' : imagePath ? 'تغيير الصورة' : 'اختر صورة'}</Label></View>
      </Pressable>
      <Label size={12} color={colors.muted}>صورة عرضية (مثلاً 1200×500). تُقص من الأطراف على الشاشات الضيقة.</Label>
      <Toggle label="إظهار نص فوق الصورة" value={showText} onValueChange={setShowText} />
      {showText && <>
        <Field label="العنوان" value={title} onChangeText={setTitle} maxLength={60} />
        <Field label="سطر ثانٍ (اختياري)" value={subtitle} onChangeText={setSubtitle} maxLength={100} />
      </>}
      <Label size={14} weight="bold">عند الضغط عليه يفتح</Label>
      <View style={styles.wrap}>{LINKS.map((l) => <Chip key={l.key} label={l.label} active={link === l.key} onPress={() => { setLink(l.key); setValue(''); }} />)}</View>
      {link === 'section' && (
        <View style={styles.wrap}>{sections.map((s) => <Chip key={s.slug} label={s.name} active={value === s.slug} onPress={() => setValue(s.slug)} />)}</View>
      )}
      {(link === 'listing' || link === 'store') && (
        <Field label={link === 'listing' ? 'رابط المنتج' : 'رابط المتجر'} value={value} onChangeText={setValue} autoCapitalize="none"
          placeholder="الصق الرابط من زر المشاركة في التطبيق" />
      )}
      {link === 'search' && <Field label="كلمات البحث" value={value} onChangeText={setValue} maxLength={60} placeholder="مثلاً: كونكر" />}
      {link === 'url' && <Field label="رابط الموقع" value={value} onChangeText={setValue} autoCapitalize="none" placeholder="https://..." />}
      {(link === 'listing' || link === 'store') && value.length > 0 && !cleanValue && (
        <Label size={12} color={colors.danger}>لم أجد رقم المنتج أو المتجر في هذا الرابط.</Label>
      )}
      <Label size={14} weight="bold">المدة</Label>
      <View style={styles.wrap}>
        {b && <Chip label={b.endsAt ? `كما هي (حتى ${until(b.endsAt)})` : 'كما هي (دائم)'} active={days === undefined} onPress={() => setDays(undefined)} />}
        {DURATIONS.map((d) => <Chip key={d.label} label={d.label} active={days === d.days} onPress={() => setDays(d.days)} />)}
      </View>
      <Toggle label="معروض الآن" value={active} onValueChange={setActive} />
      <View style={styles.wrap}>
        <Act label="حفظ" tone="ok" onPress={imagePath && !busy && (link === 'none' || cleanValue) ? save : undefined} />
        <Act label="تراجع" tone="plain" onPress={onCancel} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  img: { width: '100%', height: 140, borderRadius: radius.md, backgroundColor: colors.bg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  pick: {
    height: 150, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong,
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  pickTag: { position: 'absolute', bottom: 8, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: 'rgba(10,11,13,0.7)' },
});
