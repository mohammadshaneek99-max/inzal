import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { CasePanel } from '../../src/components/admin/CasePanel';
import { SkeletonDetail } from '../../src/components/Skeleton';
import { EmptyState, requireAuth } from '../../src/components/kit';
import { Label, Num, Screen, ScreenHeader } from '../../src/components/ui';
import { closeTicket, fetchTicket, sendTicketMessage, subscribeTicket } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { textStart } from '../../src/lib/rtl';
import { useStaff } from '../../src/lib/staff';
import { pickMedia, type Picked } from '../../src/lib/upload';
import { useQuery } from '../../src/lib/useQuery';
import { colors, fonts, radius, space } from '../../src/theme';
import { isRTL } from '../../src/lib/lang';
import { translate } from '../../src/lib/i18n';

/** A support ticket as a live chat: replies from «دعم إنزال» arrive as they're sent. */
function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const { data: t, reload, loading: tLoading, error: tError } = useQuery(() => fetchTicket(id, session?.user.id), null as Awaited<ReturnType<typeof fetchTicket>>, [id, session?.user.id]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);

  useEffect(() => (isLive && id ? subscribeTicket(id, () => { reload(); }) : undefined), [id, reload]);

  const staff = useStaff();
  // Staff opening someone else's ticket get the case beside the chat.
  const asStaff = !!t && (staff.can('support') || staff.can('disputes')) && t.ownerId !== session?.user.id;

  const send = async (photo?: Picked | null) => {
    const body = text.trim();
    if ((!body && !photo) || !t) return;
    setText(''); setSending(photo ? (body || 'صورة...') : body); setError(null);
    try { await sendTicketMessage(t.id, body, photo); await reload(); }
    catch (e) { setError(errorText(e)); setText(body); }
    finally { setSending(null); }
  };
  const attach = async () => {
    const [p] = await pickMedia();
    if (p) await send(p);
  };

  if (!t) {
    return (
      <Screen>
        <ScreenHeader title="الدعم" />
        {tLoading ? <SkeletonDetail />
          : tError ? <EmptyState text={errorText(tError)} icon="cloud-offline-outline" action="أعد المحاولة" onAction={reload} />
          : <EmptyState text="لم نعثر على هذه المحادثة، أو أنها ليست لك." icon="chatbubbles-outline" action="محادثات الدعم" onAction={() => router.replace('/support')} />}
      </Screen>
    );
  }
  const open = t.status !== 'closed';
  return (
    <Screen scroll={false}>
      <View style={{ paddingHorizontal: space(4) }}><ScreenHeader title={t.subject} /></View>
      <View style={styles.head}>
        <View style={styles.badge}><Ionicons name="headset" size={18} color={colors.primary} /></View>
        <View style={{ flex: 1 }}>
          <Label size={14} weight="heavy">{asStaff ? 'حالة دعم' : 'دعم إنزال'}</Label>
          <Label size={11} color={colors.muted}>{asStaff ? (open ? 'ردك يصله فوراً، والأدوات تحت' : 'المحادثة مغلقة') : open ? 'نرد عليك في أسرع وقت، ويصلك الرد هنا مباشرة' : 'المحادثة مغلقة'}</Label>
        </View>
        <Num size={12} color={colors.muted}>{t.number}</Num>
      </View>
      <ScrollView ref={scroller} contentContainerStyle={{ padding: space(4), gap: space(2) }}
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}>
        {asStaff && <CasePanel ticketId={t.id} open={open} onChanged={reload} />}
        {t.orderNumber && !asStaff && <Label size={12} color={colors.muted} align="center">{`عن الطلب ${t.orderNumber}`}</Label>}
        {t.messages.map((m) => (
          <View key={m.id} style={[styles.bubble, asStaff ? (m.fromSupport ? styles.mine : styles.support) : m.fromSupport ? styles.support : styles.mine]}>
            {m.fromSupport && !asStaff && <Label size={12} weight="heavy" color={colors.gold}>دعم إنزال</Label>}
            {m.fromSupport && asStaff && !m.mine && <Label size={12} weight="heavy" color={colors.gold}>موظف دعم</Label>}
            {m.image ? (
              <Pressable accessibilityRole="imagebutton" accessibilityLabel="صورة" onPress={() => Linking.openURL(m.image as string)}>
                <Image source={{ uri: m.image }} style={styles.photo} contentFit="cover" />
              </Pressable>
            ) : null}
            {m.body ? <Label size={15}>{m.body}</Label> : null}
            <Label size={11} color={colors.muted} align="end">{m.when}</Label>
          </View>
        ))}
        {sending && (
          <View style={[styles.bubble, styles.mine, { opacity: 0.6 }]}>
            <Label size={15}>{sending}</Label>
            <Label size={11} color={colors.muted} align="end">جارٍ الإرسال...</Label>
          </View>
        )}
        {error && <Label size={13} color={colors.danger} align="center">{error}</Label>}
        {open && !asStaff && (
          <Pressable accessibilityRole="button" onPress={() => closeTicket(t.id).then(reload).catch((e) => setError(errorText(e)))} style={{ alignSelf: 'center', padding: space(2) }}>
            <Label size={12} color={colors.muted} style={{ textDecorationLine: 'underline' }}>حُلّت مشكلتي، أغلق المحادثة</Label>
          </Pressable>
        )}
      </ScrollView>
      {open ? (
        <View style={styles.composer}>
          <Pressable accessibilityRole="button" accessibilityLabel="أرسل صورة" onPress={attach} style={styles.attach}>
            <Ionicons name="image-outline" size={20} color={colors.text} />
          </Pressable>
          <TextInput value={text} onChangeText={setText} placeholder={translate(asStaff ? 'اكتب ردك' : 'اكتب رسالتك إلى الدعم')} placeholderTextColor={colors.muted}
            style={[styles.input, { maxHeight: 120 }]} multiline accessibilityLabel="رسالة إلى الدعم" />
          <Pressable accessibilityRole="button" accessibilityLabel="أرسل" onPress={() => send()} style={[styles.sendBtn, !text.trim() && { opacity: 0.5 }]}>
            <Ionicons name="send" size={18} color={colors.onPrimary} style={{ transform: [{ scaleX: isRTL ? -1 : 1 }] }} />
          </Pressable>
        </View>
      ) : <Label size={13} color={colors.muted} align="center" style={{ padding: space(4) }}>المحادثة مغلقة. افتح محادثة جديدة عند الحاجة.</Label>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginHorizontal: space(4), padding: space(3), borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  badge: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  bubble: { maxWidth: '85%', paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: radius.lg, gap: 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.surfaceHigh, borderBottomEndRadius: 4 },
  support: { alignSelf: 'flex-start', backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: colors.gold + '55', borderBottomStartRadius: 4 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), paddingVertical: space(2), borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.tabBar },
  input: { flex: 1, minWidth: 0, minHeight: 44, borderRadius: radius.pill, paddingHorizontal: space(4), paddingVertical: space(2), backgroundColor: colors.surface, color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: textStart, outlineStyle: 'none' } as never,
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  attach: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  photo: { width: 220, height: 220, borderRadius: radius.md, backgroundColor: colors.surface },
});

export default requireAuth(TicketScreen, 'الدعم');
