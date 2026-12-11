import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { adminListBanners, adminReviewBanner, adminStopBanner, type Banner } from '../../data/api';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { Chip, EmptyState, Field } from '../kit';
import { Card, Label } from '../ui';
import { Act, type AdminAct } from './parts';

/** Banner requests from stores: approve (runs from now for the asked days), refuse with a reason, or stop a running one. */
export function BannersAdmin({ act }: { act: AdminAct }) {
  const [status, setStatus] = useState<'pending' | 'approved'>('pending');
  const { data: rows, reload } = useQuery(() => adminListBanners(status), [] as Banner[], [status]);
  return (
    <View style={{ gap: space(3) }}>
      <View style={{ flexDirection: 'row', gap: space(2) }}>
        <Chip label="بانتظار الموافقة" active={status === 'pending'} onPress={() => setStatus('pending')} />
        <Chip label="معروضة الآن" active={status === 'approved'} onPress={() => setStatus('approved')} />
      </View>
      {rows.length === 0 && <EmptyState text={status === 'pending' ? 'لا توجد طلبات إعلانات' : 'لا توجد إعلانات معروضة'} icon="megaphone-outline" />}
      {rows.map((b) => <BannerRow key={b.id} b={b} act={act} onDone={reload} />)}
    </View>
  );
}

function BannerRow({ b, act, onDone }: { b: Banner; act: AdminAct; onDone: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <Card style={{ gap: space(2) }}>
      <Image source={b.image} style={styles.img} contentFit="cover" />
      <Label size={15} weight="heavy">{b.title}</Label>
      {b.subtitle && <Label size={13} color={colors.textSoft}>{b.subtitle}</Label>}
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
    </Card>
  );
}

const styles = StyleSheet.create({
  img: { width: '100%', height: 150, borderRadius: radius.md, backgroundColor: colors.bg },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
});
