import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { adminEditStoreBanner, adminListBanners, adminReviewBanner, adminStopBanner, setBannerEnglish, type Banner } from '../../data/api';
import { SiteBannersAdmin } from './SiteBannersAdmin';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { Chip, EmptyState, Field } from '../kit';
import { Card, Label } from '../ui';
import { Act, type AdminAct } from './parts';

/** Banner requests from stores: approve (runs from now for the asked days), refuse with a reason, or stop a running one. */
export function BannersAdmin({ act }: { act: AdminAct }) {
  const [view, setView] = useState<'site' | 'pending' | 'approved'>('site');
  const status = view === 'approved' ? 'approved' : 'pending';
  const { data: rows, reload } = useQuery(() => (view === 'site' ? Promise.resolve([]) : adminListBanners(status)), [] as Banner[], [view]);
  return (
    <View style={{ gap: space(3) }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        <Chip label="بنرات المنصة" active={view === 'site'} onPress={() => setView('site')} />
        <Chip label="طلبات المتاجر" active={view === 'pending'} onPress={() => setView('pending')} />
        <Chip label="إعلانات المتاجر المعروضة" active={view === 'approved'} onPress={() => setView('approved')} />
      </View>
      {view === 'site' ? <SiteBannersAdmin act={act} /> : <>
      {rows.length === 0 && <EmptyState text={status === 'pending' ? 'لا توجد طلبات إعلانات' : 'لا توجد إعلانات معروضة'} icon="megaphone-outline" />}
      {rows.map((b) => <BannerRow key={b.id} b={b} act={act} onDone={reload} />)}
      </>}
    </View>
  );
}

function BannerRow({ b, act, onDone }: { b: Banner; act: AdminAct; onDone: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(b.title);
  const [subtitle, setSubtitle] = useState(b.subtitle ?? '');
  const [titleEn, setTitleEn] = useState(b.titleEn ?? '');
  const [subtitleEn, setSubtitleEn] = useState(b.subtitleEn ?? '');
  return (
    <Card style={{ gap: space(2) }}>
      <Image source={b.image} style={styles.img} contentFit="cover" />
      {editing ? (
        <View style={{ gap: space(2) }}>
          <Field label="العنوان" value={title} onChangeText={setTitle} maxLength={60} />
          <Field label="السطر الثاني (اختياري)" value={subtitle} onChangeText={setSubtitle} maxLength={100} />
          <Field label="العنوان بالإنجليزية (اختياري)" value={titleEn} onChangeText={setTitleEn} maxLength={60} />
          <Field label="السطر الثاني بالإنجليزية (اختياري)" value={subtitleEn} onChangeText={setSubtitleEn} maxLength={100} />
          <View style={styles.acts}>
            <Act label="حفظ النص" tone="ok" onPress={title.trim().length >= 3
              ? () => act(async () => { await adminEditStoreBanner(b.id, title.trim(), subtitle.trim() || null); await setBannerEnglish(b.id, titleEn, subtitleEn); setEditing(false); onDone(); }) : undefined} />
            <Act label="تراجع" tone="plain" onPress={() => setEditing(false)} />
          </View>
        </View>
      ) : <>
        <Label size={15} weight="heavy">{b.title}</Label>
        {b.subtitle && <Label size={13} color={colors.textSoft}>{b.subtitle}</Label>}
        {b.titleEn ? <Label raw size={13} color={colors.textSoft}>{`EN: ${b.titleEn}${b.subtitleEn ? ` • ${b.subtitleEn}` : ''}`}</Label>
          : <Label size={12} color={colors.muted}>بدون نص إنجليزي: يظهر صورةً فقط لمن يستخدم الإنجليزية. أضفه من «تعديل النص».</Label>}
      </>}
      <Label size={12} color={colors.muted}>
        {b.status === 'pending' ? `${b.storeName} • ${b.days} يوم • ${b.when}` : `${b.storeName} • حتى ${b.endsAt ? new Date(b.endsAt).toLocaleDateString('en-GB') : ''}`}
      </Label>
      {b.status === 'pending' ? (rejecting ? (
        <View style={{ gap: space(2) }}>
          <Field placeholder="سبب الرفض (يصل إلى المتجر)" value={reason} onChangeText={setReason} />
          <View style={styles.acts}>
            <Act label="تأكيد الرفض" tone="no" onPress={reason.trim().length >= 3 ? () => act(async () => { await adminReviewBanner(b.id, false, reason.trim()); onDone(); }) : undefined} />
            <Act label="تراجع" tone="plain" onPress={() => setRejecting(false)} />
          </View>
        </View>
      ) : (
        <View style={styles.acts}>
          <Act label={`وافق (${b.days} يوم)`} tone="ok" onPress={() => act(async () => { await adminReviewBanner(b.id, true); onDone(); })} />
          <Act label="ارفض" tone="no" onPress={() => setRejecting(true)} />
        </View>
      )) : (
        <Act label="إيقاف الإعلان" tone="no" onPress={() => act(async () => { await adminStopBanner(b.id); onDone(); })} />
      )}
      {!editing && <Act label="تعديل النص" tone="plain" onPress={() => setEditing(true)} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  img: { width: '100%', height: 150, borderRadius: radius.md, backgroundColor: colors.bg },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
});
