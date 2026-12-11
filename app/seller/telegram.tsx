import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { ConfirmDialog, EmptyState, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Pill, Screen, ScreenHeader } from '../../src/components/ui';
import {
  discardListingDraft, fetchListingDrafts, fetchTelegramLink, startTelegramLink, unlinkTelegram, type ListingDraft, type TelegramLink,
} from '../../src/data/api';
import { errorText } from '../../src/lib/errors';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';

const emptyLink: TelegramLink = { botUsername: null, linked: false, tgUsername: null, linkedAt: null };
const minutes = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');

function TelegramScreen() {
  const { data: link, reload: reloadLink } = useQuery(fetchTelegramLink, emptyLink);
  const { data: drafts, reload: reloadDrafts, loading } = useQuery(fetchListingDrafts, [] as ListingDraft[]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [askUnlink, setAskUnlink] = useState(false);
  const [discarding, setDiscarding] = useState<ListingDraft | null>(null);
  const reload = useCallback(async () => { await Promise.all([reloadLink(), reloadDrafts()]); }, [reloadLink, reloadDrafts]);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); await reload(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const openBot = () => act(async () => {
    const url = await startTelegramLink();
    setNote('هل فُتح تيليجرام؟ اضغط «Start» في البوت ثم عُد إلى هنا. الرابط صالح 15 دقيقة ولمرة واحدة.');
    await Linking.openURL(url);
  });

  return (
    <Screen onRefresh={reload}>
      <ScreenHeader title="تيليجرام والمسودات" />
      <TelegramGuide />

      <Card style={{ gap: space(3) }}>
        <View style={styles.row}>
          <Ionicons name="paper-plane" size={26} color="#38BDF8" />
          <View style={{ flex: 1, gap: 2 }}>
            <Label size={16} weight="heavy">بوت إنزال على تيليجرام</Label>
            <Label size={12} color={colors.textSoft}>
              {link.linked ? `مربوط${link.tgUsername ? ` مع @${link.tgUsername}` : ''}${link.linkedAt ? ` • ${link.linkedAt}` : ''}` : 'غير مربوط بعد'}
            </Label>
          </View>
          {link.linked && <Pill tone="success" icon="checkmark-circle">مربوط</Pill>}
        </View>
        <Label size={13} color={colors.textSoft}>
          حوّل إعلاناتك من قناتك أو أرسلها إلى البوت (نصاً وصوراً وفيديو)، فتصلك هنا مسودات. راجعها، وحدّد السعر، ثم انشر. يبقى الفيديو على تيليجرام ويُعرض داخل التطبيق.
        </Label>
        {!link.botUsername ? (
          <Label size={12} color={colors.gold}>لم تفعّل الإدارة البوت بعد. حاول لاحقاً.</Label>
        ) : link.linked ? (
          <View style={styles.row}>
            <Button label="فتح البوت" icon="paper-plane-outline" variant="outline" style={{ flex: 1 }}
              onPress={() => Linking.openURL(`https://t.me/${link.botUsername}`).catch(() => undefined)} />
            <Button label="فك الربط" icon="unlink-outline" variant="outline" style={{ flex: 1 }} onPress={busy ? undefined : () => setAskUnlink(true)} />
          </View>
        ) : (
          <Button label={busy ? '...' : 'ربط متجري بالبوت'} icon="link" onPress={busy ? undefined : openBot} />
        )}
        <Label size={11} color={colors.muted}>تيليجرام محجوب في بعض الدول. التطبيق لا يتصل بتيليجرام إطلاقاً، لكن فتح البوت قد يتطلب VPN على هاتفك.</Label>
        {note && !link.linked && <Label size={12} color={colors.success}>{note}</Label>}
        {error && <Label size={13} color={colors.danger}>{error}</Label>}
      </Card>

      <Label size={16} weight="heavy" style={{ marginTop: space(5), marginBottom: space(2) }}>{`المسودات${drafts.length ? ` (${drafts.length})` : ''}`}</Label>
      {!loading && drafts.length === 0 && (
        <EmptyState text={link.linked ? 'لا توجد مسودات. حوّل إعلاناً إلى البوت فيظهر هنا.' : 'اربط البوت ثم حوّل إليه إعلاناتك.'} icon="document-text-outline" />
      )}
      <View style={{ gap: space(3) }}>
        {drafts.map((d) => (
          <Card key={d.id} style={{ gap: space(2) }}>
            {d.photoUrls.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
                {d.photoUrls.slice(0, 8).map((u, i) => <Image key={i} source={u} style={styles.thumb} contentFit="cover" />)}
              </ScrollView>
            )}
            <Label size={13} color={d.body ? colors.text : colors.muted} numberOfLines={4}>{d.body || 'بدون نص'}</Label>
            <View style={styles.row}>
              {d.photos.length > 0 && <Pill icon="images-outline">{`${d.photos.length} صورة`}</Pill>}
              {d.videoSeconds != null && <Pill icon="videocam-outline">{`فيديو ${minutes(d.videoSeconds)}`.trim()}</Pill>}
              <Label size={11} color={colors.muted} style={{ flex: 1, textAlign: 'left' }}>{d.when}</Label>
            </View>
            <View style={styles.row}>
              <Button size="sm" variant="primary" icon="create-outline" label="إكمال ونشر" style={{ flex: 1 }}
                onPress={() => router.push({ pathname: '/seller/new', params: { draft: d.id } })} />
              <Button size="sm" variant="danger" icon="trash-outline" label="احذف" onPress={() => setDiscarding(d)} />
            </View>
          </Card>
        ))}
      </View>

      <ConfirmDialog visible={askUnlink} title="فك ربط تيليجرام؟" message="لن يستقبل البوت إعلاناتك إلى أن تعيد الربط. تبقى المسودات الموجودة." confirmLabel="فك الربط"
        onCancel={() => setAskUnlink(false)} onConfirm={() => { setAskUnlink(false); act(unlinkTelegram); }} />
      <ConfirmDialog visible={!!discarding} danger title="حذف المسودة؟" message="تُحذف الصور التي فيها أيضاً." confirmLabel="احذف"
        onCancel={() => setDiscarding(null)} onConfirm={() => { const d = discarding!; setDiscarding(null); act(() => discardListingDraft(d.id)); }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  thumb: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.surface },
  action: { flex: 1, minHeight: 40, flexDirection: 'row', gap: 6, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
});

/** Step by step: link the account once, then forward channel posts to the bot to make drafts. */
function TelegramGuide() {
  const steps = [
    ['link', 'اضغط «ربط تيليجرام» في الأسفل، فيُفتح البوت @InzalStoreBot، ثم اضغط «Start». بذلك يُربط حسابك (مرة واحدة فقط).'],
    ['share-social', 'من قناتك على تيليجرام، اضغط مطوّلاً على الإعلان واختر «إعادة توجيه» (Forward) وأرسله إلى البوت.'],
    ['document-text', 'يحوّله البوت إلى مسودة فيها النص والصور والفيديو (حتى الحجم المسموح).'],
    ['create', 'عُد إلى هنا، وافتح المسودة، وحدّد السعر وراجع التفاصيل، ثم انشر.'],
  ] as const;
  return (
    <Card style={{ gap: space(3), marginBottom: space(4) }}>
      <Label size={15} weight="heavy">كيف تستخدمه؟</Label>
      {steps.map(([icon, text], i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space(3) }}>
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={icon} size={16} color={colors.primary} />
          </View>
          <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{`${i + 1}. ${text}`}</Label>
        </View>
      ))}
      <Label size={12} color={colors.muted}>تيليجرام محجوب في الأردن. إن لم يُفتح البوت فشغّل VPN.</Label>
    </Card>
  );
}

export default requireAuth(TelegramScreen, 'تيليجرام والمسودات');
