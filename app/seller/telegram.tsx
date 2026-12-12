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
      <TelegramGuide linked={link.linked} onOpenBot={link.botUsername ? () => { Linking.openURL(`https://t.me/${link.botUsername}`).catch(() => undefined); } : undefined} />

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

/** Before linking: what the bot is for and how to link. After linking: exactly what to do next. */
function TelegramGuide({ linked, onOpenBot }: { linked: boolean; onOpenBot?: () => void }) {
  const steps = linked ? [
    ['paper-plane', 'افتح قناتك في تيليجرام.'],
    ['share-social', 'اضغط مطوّلاً على أي إعلان، واختر «إعادة توجيه» (Forward)، ثم اختر بوت إنزال.'],
    ['chatbubble-ellipses', 'يرد عليك البوت بعبارة «وصلت المسودة».'],
    ['create', 'عُد إلى هذه الشاشة، فتجد المسودة في الأسفل. افتحها وحدّد السعر ثم اضغط «نشر».'],
  ] as const : [
    ['link', 'اضغط «ربط متجري بالبوت» في الأسفل، فيُفتح البوت في تيليجرام.'],
    ['play', 'اضغط «Start» في البوت. بذلك يُربط متجرك (مرة واحدة فقط).'],
    ['arrow-undo', 'عُد إلى هنا، وستظهر لك الخطوات التالية.'],
  ] as const;
  const features = [
    'ينقل نص الإعلان وصوره (حتى 15 صورة) وفيديو واحد.',
    'يجمع ما ترسله تباعاً خلال دقيقتين في مسودة واحدة.',
    'يُعرض الفيديو داخل التطبيق دون رفعه مرة أخرى.',
    'لا يُنشر أي شيء في متجرك قبل أن تراجعه وتضغط «نشر».',
  ];
  return (
    <Card style={{ gap: space(3), marginBottom: space(4), borderColor: linked ? colors.success : colors.line }}>
      <Label size={16} weight="heavy">{linked ? 'متجرك مربوط. ما الخطوة التالية؟' : 'انقل إعلاناتك من تيليجرام إلى متجرك'}</Label>
      {!linked && <Label size={13} color={colors.textSoft}>إن كانت لديك قناة تنشر فيها إعلاناتك، فلا حاجة إلى إعادة كتابتها هنا: حوّلها إلى بوت إنزال فتصلك مسودات جاهزة.</Label>}
      {steps.map(([icon, text], i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space(3) }}>
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={icon} size={16} color={colors.primary} />
          </View>
          <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{`${i + 1}. ${text}`}</Label>
        </View>
      ))}
      {linked && onOpenBot && <Button label="فتح البوت وتحويل إعلان" icon="paper-plane-outline" onPress={onOpenBot} />}
      <Label size={14} weight="bold" style={{ marginTop: space(1) }}>ما الذي يفعله البوت؟</Label>
      {features.map((f) => (
        <View key={f} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space(2) }}>
          <Ionicons name="checkmark-circle" size={16} color={colors.success} style={{ marginTop: 2 }} />
          <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{f}</Label>
        </View>
      ))}
      <Label size={12} color={colors.muted}>إن لم يُفتح البوت، فتأكد من أن تيليجرام يعمل على جهازك.</Label>
    </Card>
  );
}

export default requireAuth(TelegramScreen, 'تيليجرام والمسودات');
