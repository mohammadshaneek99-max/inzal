import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { Label, Num, Screen, ScreenHeader } from '../../src/components/ui';
import {
  fetchBlockState, fetchConversation, fetchMessages, markConversationRead, MESSAGES_PAGE, sendMessage, setBlocked, subscribeMessages,
  type ConversationDetail,
} from '../../src/data/api';
import { ReportButton } from '../../src/components/ReportButton';
import { type ChatMessage } from '../../src/data/mock';
import { useAuth } from '../../src/lib/auth';
import { useNotifications } from '../../src/lib/notifications';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { ar } from '../../src/i18n/ar';
import { colors, fonts, radius, space } from '../../src/theme';
import { textStart } from '../../src/lib/rtl';
import { Chip, ConfirmDialog, requireAuth } from '../../src/components/kit';
import { Image } from 'expo-image';
import { pickMedia, signedUrls, uploadFile } from '../../src/lib/upload';

/** Chat photos live in a private bucket; members get short-lived links. */
function Attachments({ paths }: { paths: string[] }) {
  const { data: urls } = useQuery(() => signedUrls('chat-media', paths), [] as string[], [paths.join('|')]);
  if (!urls.some(Boolean)) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {urls.filter(Boolean).map((u) => <Image key={u} source={{ uri: u }} style={{ width: 160, height: 160, borderRadius: radius.md }} contentFit="cover" />)}
    </View>
  );
}

function Bubble({ m }: { m: ChatMessage }) {
  if (m.system) {
    return (
      <View style={styles.system}>
        <Ionicons name="shield-checkmark" size={14} color={colors.gold} />
        <Label size={12} color={colors.textSoft} align="center">{m.body}</Label>
      </View>
    );
  }
  if (m.support && !m.mine) {
    return (
      <View style={[styles.bubble, styles.theirs, styles.support]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="shield-checkmark" size={13} color={colors.gold} />
          <Label size={12} weight="heavy" color={colors.gold}>دعم إنزال</Label>
        </View>
        <Label size={15}>{m.body}</Label>
        <Label size={11} color={colors.muted} align="start">{m.at}</Label>
      </View>
    );
  }
  return (
    <View style={[styles.bubble, m.mine ? styles.mine : styles.theirs]}>
      {m.attachments && m.attachments.length > 0 && <Attachments paths={m.attachments} />}
      <Label size={15}>{m.body}</Label>
      <Label size={11} color={m.mine ? '#DDD3FF' : colors.muted} align={m.mine ? 'end' : 'start'}>{m.at}</Label>
    </View>
  );
}

// One tap fills the box for the store side; the seller can still edit before sending.
const QUICK_REPLIES = [
  'أهلاً، المنتج متوفر. اطلبه من التطبيق وبسلّمك فوراً.',
  'استلمت طلبك، شغّال عليه هسه.',
  'سلّمت الطلب، افحصه وأكّد الاستلام من صفحة الطلب.',
  'ابعتلي الـ Player ID من صفحة الطلب لو سمحت.',
  'السعر نهائي، والدفع بيضل محجوز عند الوسيط لحد ما تأكد.',
];

function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const uid = session?.user.id;
  const { data: convo } = useQuery<ConversationDetail | null>(() => fetchConversation(id, uid), null, [id, uid]);
  const { data: latest, reload } = useQuery(() => fetchMessages(id, uid), [] as ChatMessage[], [id, uid]);
  const { data: block, reload: reloadBlock } = useQuery(() => fetchBlockState(id), { iBlocked: false, blockedMe: false }, [id]);
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [hasOlder, setHasOlder] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [local, setLocal] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const scroller = useRef<ScrollViewInstance>(null);
  const stick = useRef(true);

  useEffect(() => { setOlder([]); setHasOlder(true); }, [id]);
  useEffect(() => { if (latest.length < MESSAGES_PAGE) setHasOlder(false); }, [latest.length]);
  useEffect(() => subscribeMessages(id, () => { setLocal([]); stick.current = true; reload(); }), [id, reload]);
  // Opening the chat (and every new message while it is open) counts as read.
  const { reload: reloadBell } = useNotifications();
  useEffect(() => { if (uid) markConversationRead(id).then(reloadBell).catch(() => undefined); }, [id, uid, latest.length, reloadBell]);

  const loadOlder = async () => {
    const first = older[0] ?? latest[0];
    if (!first || loadingOlder) return;
    setLoadingOlder(true); stick.current = false;
    try {
      const page = await fetchMessages(id, uid, Number(first.id));
      setOlder((o) => [...page, ...o]);
      if (page.length < MESSAGES_PAGE) setHasOlder(false);
    } catch (e) { setError(errorText(e)); } finally { setLoadingOlder(false); }
  };

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    stick.current = true;
    if (!isLive) { setLocal((m) => [...m, { id: String(Date.now()), mine: true, body, at: 'الآن' }]); return; }
    try {
      setError(null);
      await sendMessage(id, body);
      reload();
    } catch (e) {
      setError(errorText(e));
      setText(body);
    }
  };
  const sendPhoto = async () => {
    if (!isLive) return;
    const picked = await pickMedia({ max: 3 });
    if (!picked.length) return;
    try {
      setError(null); stick.current = true;
      const paths: string[] = [];
      for (const p of picked) paths.push(await uploadFile('chat-media', id, p));
      await sendMessage(id, '📷 صورة', paths);
      reload();
    } catch (e) { setError(errorText(e)); }
  };
  const toggleBlock = async () => {
    setConfirmBlock(false); setMenu(false);
    try { await setBlocked(id, !block.iBlocked); await reloadBlock(); } catch (e) { setError(errorText(e)); }
  };
  const shown = [...older, ...latest, ...local];
  const blocked = block.iBlocked || block.blockedMe;

  return (
    <Screen scroll={false}>
      <View style={{ paddingHorizontal: space(4), flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}><ScreenHeader title={convo?.name ?? ''} /></View>
        <Pressable accessibilityRole="button" accessibilityLabel="خيارات المحادثة" onPress={() => setMenu((m) => !m)} hitSlop={8} style={{ padding: space(2) }}>
          <Ionicons name="ellipsis-vertical" size={22} color={colors.textSoft} />
        </Pressable>
      </View>
      {menu && convo && (
        <View style={styles.menu}>
          {convo.iAmBuyer && <ReportButton storeId={convo.storeId} listingId={convo.listingId} label="بلّغ عن هالمتجر" />}
          <Pressable accessibilityRole="button" onPress={() => (block.iBlocked ? toggleBlock() : setConfirmBlock(true))} style={styles.menuRow}>
            <Ionicons name={block.iBlocked ? 'lock-open-outline' : 'ban-outline'} size={16} color={colors.danger} />
            <Label size={13} color={colors.danger}>{block.iBlocked ? 'فك الحظر' : 'احظر هالشخص'}</Label>
          </Pressable>
        </View>
      )}
      {convo?.order ? (
        <Pressable accessibilityRole="button" accessibilityLabel={ar.chats.open} onPress={() => router.push(`/order/${convo.order}`)} style={styles.orderBar}>
          <Ionicons name="receipt-outline" size={18} color="#C4B5FD" />
          <Label size={13} color={colors.textSoft}>{ar.chats.order}</Label>
          <Num size={13}>{convo.order}</Num>
          <View style={{ flex: 1 }} />
          <Label size={13} weight="bold" color={colors.primaryBright}>{ar.chats.open}</Label>
        </Pressable>
      ) : convo?.listingId ? (
        <Pressable accessibilityRole="button" onPress={() => router.push(`/listing/${convo.listingId}`)} style={styles.orderBar}>
          <Ionicons name="pricetag-outline" size={18} color="#C4B5FD" />
          <Label size={13} color={colors.textSoft} numberOfLines={1} style={{ flex: 1 }}>{convo.listingTitle ?? 'المنتج'}</Label>
          <Label size={13} weight="bold" color={colors.primaryBright}>اعرض المنتج</Label>
        </Pressable>
      ) : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroller} contentContainerStyle={{ padding: space(4), gap: space(2) }}
          onContentSizeChange={() => { if (stick.current) scroller.current?.scrollToEnd({ animated: false }); }}>
          {hasOlder && shown.length > 0 && (
            <Pressable accessibilityRole="button" onPress={loadOlder} style={styles.older}>
              <Label size={12} weight="bold" color={colors.primaryBright}>{loadingOlder ? '...' : 'رسائل أقدم'}</Label>
            </Pressable>
          )}
          <View style={styles.safety}>
            <Ionicons name="lock-closed" size={16} color={colors.warn} />
            <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>{ar.chats.safety}</Label>
          </View>
          {shown.map((m) => <Bubble key={m.id} m={m} />)}
          {error && <Label size={13} color={colors.danger} align="center">{error}</Label>}
        </ScrollView>
        {blocked ? (
          <View style={[styles.composer, { justifyContent: 'center' }]}>
            <Label size={13} color={colors.muted} align="center">
              {block.iBlocked ? 'حظرت هالشخص، فما بتقدروا تتراسلوا. بتقدر تفك الحظر من ⋮ فوق.' : 'ما بتقدر تراسل هالشخص هسه.'}
            </Label>
          </View>
        ) : (
          <View>
          {convo && !convo.iAmBuyer && !text && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: space(2), paddingHorizontal: space(3), paddingVertical: space(2) }}>
              {QUICK_REPLIES.map((q) => <Chip key={q} label={q.length > 28 ? `${q.slice(0, 28)}…` : q} onPress={() => setText(q)} />)}
            </ScrollView>
          )}
          <View style={styles.composer}>
            <Pressable accessibilityRole="button" accessibilityLabel="أرفق صورة" style={styles.iconBtn} onPress={sendPhoto}>
              <Ionicons name="image-outline" size={22} color={colors.textSoft} />
            </Pressable>
            <TextInput value={text} onChangeText={setText} placeholder={ar.chats.placeholder} placeholderTextColor={colors.muted}
              style={[styles.input, { maxHeight: 120 }]} multiline accessibilityLabel={ar.chats.placeholder} />
            <Pressable accessibilityRole="button" accessibilityLabel={ar.chats.send} onPress={send} style={styles.sendBtn}>
              <Ionicons name="send" size={18} color={colors.text} style={{ transform: [{ scaleX: -1 }] }} />
            </Pressable>
          </View>
          </View>
        )}
      </KeyboardAvoidingView>
      <ConfirmDialog visible={confirmBlock} danger title="تحظر هالشخص؟" message="ما رح يقدر يبعتلك رسائل، ولا إنت إله، لحد ما تفك الحظر."
        confirmLabel="احظر" onCancel={() => setConfirmBlock(false)} onConfirm={toggleBlock} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  menu: { marginHorizontal: space(4), padding: space(3), borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, gap: space(1) },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: space(2) },
  older: { alignSelf: 'center', paddingHorizontal: space(4), paddingVertical: space(2), borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  orderBar: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), marginHorizontal: space(4), padding: space(3),
    borderRadius: radius.md, backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.lineStrong,
  },
  safety: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), padding: space(3), borderRadius: radius.md,
    backgroundColor: colors.warnSoft, borderWidth: 1, borderColor: 'rgba(245,165,36,0.3)', marginBottom: space(2),
  },
  system: {
    alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space(3), paddingVertical: space(2),
    borderRadius: radius.pill, backgroundColor: colors.surfaceRaised, marginVertical: space(1), maxWidth: '90%',
  },
  bubble: { maxWidth: '80%', paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: radius.lg, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomEndRadius: 4 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surfaceRaised, borderBottomStartRadius: 4, borderWidth: 1, borderColor: colors.line },
  support: { borderColor: colors.gold + '88', backgroundColor: colors.goldSoft },
  composer: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), paddingVertical: space(2),
    borderTopWidth: 1, borderColor: colors.line, backgroundColor: '#100B24',
  },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1, height: 44, borderRadius: radius.pill, paddingHorizontal: space(4), backgroundColor: colors.surface,
    color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: textStart, outlineStyle: 'none',
  } as never,
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});

export default requireAuth(ChatScreen, 'المحادثة');
