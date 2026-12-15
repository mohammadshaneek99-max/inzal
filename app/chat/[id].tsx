import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { IconButton, Label, Num, Screen, tick } from '../../src/components/ui';
import {
  fetchBlockState, fetchConversation, fetchMessages, fetchPeerRead, markConversationRead, MESSAGES_PAGE, sendMessage, setBlocked, subscribeMessages,
  typingChannel, adminLogChatView, fetchChatOrderPanel,
  type ConversationDetail, type ChatOrderPanel,
} from '../../src/data/api';
import { ReportButton } from '../../src/components/ReportButton';
import { OrderPanel } from '../../src/components/chat/OrderPanel';
import { SafeBox } from '../../src/components/SafeBox';
import { type ChatMessage } from '../../src/data/mock';
import { useAuth } from '../../src/lib/auth';
import { useStaff } from '../../src/lib/staff';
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
import { dirIcon } from '../../src/lib/rtl';
import { isRTL } from '../../src/lib/lang';
import { translate } from '../../src/lib/i18n';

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

function Bubble({ m, seen, peer, onReply, onRetry }: { m: ChatMessage; seen: boolean; peer: string; onReply: () => void; onRetry: () => void }) {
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
    <Pressable onLongPress={m.pending || m.failed ? undefined : () => { tick(); onReply(); }} delayLongPress={280}
      onPress={m.failed ? onRetry : undefined} accessibilityHint={m.failed ? 'اضغط لإعادة الإرسال' : 'اضغط مطوّلاً للرد'}
      style={[styles.bubble, m.mine ? styles.mine : styles.theirs, m.pending && { opacity: 0.6 }, m.failed && { borderWidth: 1, borderColor: colors.danger }]}>
      {m.replyTo && (
        <View style={styles.quote}>
          <Label size={11} weight="bold" color={colors.primary}>{m.replyMine ? 'أنت' : peer}</Label>
          <Label size={12} color={colors.textSoft} numberOfLines={2}>{m.replyBody ?? 'رسالة'}</Label>
        </View>
      )}
      {m.attachments && m.attachments.length > 0 && <Attachments paths={m.attachments} />}
      <Label size={15}>{m.body}</Label>
      <View style={[styles.meta, m.mine ? { alignSelf: 'flex-end' } : { alignSelf: 'flex-start' }]}>
        <Label size={11} color={m.failed ? colors.danger : colors.muted}>{m.failed ? 'لم تُرسَل • اضغط لإعادة الإرسال' : m.pending ? 'جارٍ الإرسال...' : m.at}</Label>
        {m.mine && !m.pending && !m.failed && (
          <Ionicons name={seen ? 'checkmark-done' : 'checkmark'} size={15} color={seen ? colors.primary : colors.muted}
            accessibilityLabel={seen ? 'قُرئت' : 'أُرسلت'} />
        )}
      </View>
    </Pressable>
  );
}

// One tap fills the box for the store side; the seller can still edit before sending.
// For the buyer, by where the order stands.
const BUYER_REPLIES: Record<string, string[]> = {
  none: ['هل المنتج متوفر؟', 'هل يمكنك إرسال صور إضافية؟', 'كم مدة التسليم؟'],
  paid: ['طلبت المنتج، متى ستقبله؟', 'أنا متصل الآن وجاهز للاستلام.'],
  accepted: ['متى ستسلّم الطلب؟', 'أنا متصل الآن وجاهز للاستلام.', 'معرّف اللاعب موجود في صفحة الطلب.'],
  delivered: ['استلمت، سأفحص الآن.', 'لم يصلني شيء بعد.', 'شكراً لك، تم كل شيء.'],
  disputed: ['أرسلت التفاصيل للدعم.'],
};
const QUICK_REPLIES = [
  'أهلاً، المنتج متوفر. اطلبه من التطبيق وسأسلّمه لك فوراً.',
  'استلمت طلبك وأعمل عليه الآن.',
  'سلّمت الطلب. افحصه وأكّد الاستلام من صفحة الطلب.',
  'أرسل إليّ معرّف اللاعب (ID) من صفحة الطلب من فضلك.',
  'السعر نهائي، ويبقى المبلغ محجوزاً لدى الوسيط إلى أن تؤكد.',
];

function ChatScreen() {
  const { id, admin } = useLocalSearchParams<{ id: string; admin?: string }>();
  const { session, profile } = useAuth();
  const uid = session?.user.id;
  // An admin reading someone else's conversation: logged once per open, and read-only.
  const staff = useStaff();
  const adminView = admin === '1' && (profile?.role === 'admin' || staff.can('support') || staff.can('disputes'));
  useEffect(() => { if (adminView && isLive) adminLogChatView(id).catch(() => {}); }, [adminView, id]);
  const { data: convo } = useQuery<ConversationDetail | null>(() => fetchConversation(id, uid), null, [id, uid]);
  const { data: latest, reload } = useQuery(() => fetchMessages(id, uid), [] as ChatMessage[], [id, uid]);
  const { data: panel, reload: reloadPanel } = useQuery<ChatOrderPanel | null>(() => (uid || !isLive ? fetchChatOrderPanel(id) : Promise.resolve(null)), null, [id, uid]);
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
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [peerRead, setPeerRead] = useState<string | null>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  const typing = useRef<{ ping: () => void; close: () => void } | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // «يكتب الآن»: shown for 4 seconds after the other side's last keystroke.
  useEffect(() => {
    if (!isLive || !uid) return;
    typing.current = typingChannel(id, uid, () => {
      setPeerTyping(true);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setPeerTyping(false), 4000);
    });
    return () => { typing.current?.close(); typing.current = null; };
  }, [id, uid]);
  // ✓✓ once the other side has opened the chat after a message: checked now, on news, and every 8 s.
  useEffect(() => {
    let alive = true;
    const check = () => fetchPeerRead(id).then((t) => { if (alive) setPeerRead(t); }).catch(() => {});
    check();
    const t = setInterval(check, 8000);
    return () => { alive = false; clearInterval(t); };
  }, [id, latest.length]);

  useEffect(() => { setOlder([]); setHasOlder(true); }, [id]);
  useEffect(() => { if (latest.length < MESSAGES_PAGE) setHasOlder(false); }, [latest.length]);
  useEffect(() => subscribeMessages(id, () => { setLocal((l) => l.filter((m) => m.failed)); setPeerTyping(false); stick.current = true; reload(); reloadPanel(); }), [id, reload, reloadPanel]);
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

  // Shows the message straight away (faded while sending); a failed one stays, marked, and resends on tap.
  const deliver = async (local: ChatMessage, body: string, replyId: string | null) => {
    try {
      setError(null);
      await sendMessage(id, body, [], replyId);
      setLocal((l) => l.filter((m) => m.id !== local.id));
      reload();
    } catch (e) {
      setLocal((l) => l.map((m) => (m.id === local.id ? { ...m, pending: false, failed: true } : m)));
      setError(errorText(e));
    }
  };
  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    stick.current = true;
    const rep = replyTo;
    setReplyTo(null);
    const local: ChatMessage = {
      id: `local-${Date.now()}`, mine: true, body, at: 'الآن', pending: isLive,
      replyTo: rep?.id ?? null, replyBody: rep?.body ?? null, replyMine: rep?.mine ?? false,
    };
    setLocal((m) => [...m, local]);
    if (!isLive) return;
    await deliver(local, body, rep?.id ?? null);
  };
  const retry = (m: ChatMessage) => {
    setLocal((l) => l.map((x) => (x.id === m.id ? { ...x, failed: false, pending: true } : x)));
    deliver(m, m.body, m.replyTo ?? null);
  };
  const [sendingPhoto, setSendingPhoto] = useState(false);
  const sendPhoto = async (camera = false) => {
    if (!isLive || sendingPhoto) return;
    const picked = await pickMedia(camera ? { camera: true } : { max: 3 });
    if (!picked.length) return;
    try {
      setError(null); stick.current = true; setSendingPhoto(true);
      const paths: string[] = [];
      for (const p of picked) paths.push(await uploadFile('chat-media', id, p));
      await sendMessage(id, 'صورة', paths);
      reload();
    } catch (e) { setError(errorText(e)); } finally { setSendingPhoto(false); }
  };
  const toggleBlock = async () => {
    setConfirmBlock(false); setMenu(false);
    try { await setBlocked(id, !block.iBlocked); await reloadBlock(); } catch (e) { setError(errorText(e)); }
  };
  const shown = [...older, ...latest, ...local];
  const blocked = block.iBlocked || block.blockedMe;

  return (
    <Screen scroll={false}>
      <View style={styles.header}>
        <IconButton icon={dirIcon('arrow-forward')} label="رجوع" onPress={() => (router.canGoBack() ? router.back() : router.replace('/chats'))} />
        <Pressable accessibilityRole="button" accessibilityLabel={`عرض ملف ${convo?.name ?? ''}`} disabled={adminView || !convo}
          onPress={() => router.push(`/chat/info/${id}`)} style={{ flex: 1, gap: 1 }}>
          <Label size={18} weight="heavy" numberOfLines={1}>{convo?.name ?? ''}</Label>
          {!adminView && convo && (
            <Label size={11} color={peerTyping ? colors.primary : colors.muted}>
              {peerTyping ? 'يكتب الآن...' : convo.iAmBuyer ? 'اضغط لعرض المتجر' : 'اضغط لعرض ملف المشتري'}
            </Label>
          )}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="خيارات المحادثة" onPress={() => setMenu((m) => !m)} hitSlop={8} style={{ padding: space(2) }}>
          <Ionicons name="ellipsis-vertical" size={22} color={colors.textSoft} />
        </Pressable>
      </View>
      {menu && convo && (
        <View style={styles.menu}>
          {!adminView && (
            <Pressable accessibilityRole="button" onPress={() => { setMenu(false); router.push(`/chat/info/${id}`); }} style={styles.menuRow}>
              <Ionicons name="person-circle-outline" size={16} color={colors.text} />
              <Label size={13}>عرض الملف والإعدادات</Label>
            </Pressable>
          )}
          {convo.iAmBuyer && <ReportButton storeId={convo.storeId} listingId={convo.listingId} label="الإبلاغ عن هذا المتجر" />}
          <Pressable accessibilityRole="button" onPress={() => (block.iBlocked ? toggleBlock() : setConfirmBlock(true))} style={styles.menuRow}>
            <Ionicons name={block.iBlocked ? 'lock-open-outline' : 'ban-outline'} size={16} color={colors.danger} />
            <Label size={13} color={colors.danger}>{block.iBlocked ? 'فك الحظر' : 'حظر هذا الشخص'}</Label>
          </Pressable>
        </View>
      )}
      {panel ? (
        <SafeBox name="chat.orderPanel"><OrderPanel o={panel} onChanged={() => { reloadPanel(); reload(); }} /></SafeBox>
      ) : convo?.order ? (
        <Pressable accessibilityRole="button" accessibilityLabel={ar.chats.open} onPress={() => router.push(`/order/${convo.order}`)} style={styles.orderBar}>
          <Ionicons name="receipt-outline" size={18} color={colors.icon} />
          <Label size={13} color={colors.textSoft}>{ar.chats.order}</Label>
          <Num size={13}>{convo.order}</Num>
          <View style={{ flex: 1 }} />
          <Label size={13} weight="bold" color={colors.primaryBright}>{ar.chats.open}</Label>
        </Pressable>
      ) : convo?.listingId ? (
        <Pressable accessibilityRole="button" onPress={() => router.push(`/listing/${convo.listingId}`)} style={styles.orderBar}>
          <Ionicons name="pricetag-outline" size={18} color={colors.icon} />
          <Label size={13} color={colors.textSoft} numberOfLines={1} style={{ flex: 1 }}>{convo.listingTitle ?? 'المنتج'}</Label>
          <Label size={13} weight="bold" color={colors.primaryBright}>عرض المنتج</Label>
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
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
          {shown.map((m) => (
            <Bubble key={m.id} m={m} peer={convo?.name ?? 'الطرف الآخر'} seen={!!peerRead && !!m.createdAt && m.createdAt <= peerRead}
              onReply={() => setReplyTo(m)} onRetry={() => retry(m)} />
          ))}
          {peerTyping && (
            <View style={[styles.bubble, styles.theirs, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
              <Ionicons name="ellipsis-horizontal" size={18} color={colors.primary} />
              <Label size={12} color={colors.textSoft}>يكتب الآن</Label>
            </View>
          )}
          {sendingPhoto && <Label size={12} color={colors.muted} align="center">جارٍ رفع الصورة...</Label>}
          {error && <Label size={13} color={colors.danger} align="center">{error}</Label>}
        </ScrollView>
        {adminView ? (
          <View style={[styles.composer, { justifyContent: 'center' }]}>
            <Ionicons name="eye-outline" size={16} color={colors.warn} />
            <Label size={12} color={colors.warn}>عرض إداري • سُجّل هذا الفتح في سجل الإدارة</Label>
          </View>
        ) : blocked ? (
          <View style={[styles.composer, { justifyContent: 'center' }]}>
            <Label size={13} color={colors.muted} align="center">
              {block.iBlocked ? 'حظرت هذا الشخص، فلا يمكنكما التراسل. يمكنك رفع الحظر من ⋮ في الأعلى.' : 'لا يمكنك مراسلة هذا الشخص حالياً.'}
            </Label>
          </View>
        ) : (
          <View>
          {convo && !text && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: space(2), paddingHorizontal: space(3), paddingVertical: space(2) }}>
              {(convo.iAmBuyer ? BUYER_REPLIES[panel?.status ?? 'none'] ?? BUYER_REPLIES.none : QUICK_REPLIES)
                .map((q) => <Chip key={q} label={q.length > 28 ? `${q.slice(0, 28)}…` : q} onPress={() => setText(q)} />)}
            </ScrollView>
          )}
          {replyTo && (
            <View style={styles.replyBar}>
              <View style={styles.replyLine} />
              <View style={{ flex: 1, gap: 2 }}>
                <Label size={12} weight="bold" color={colors.primary}>{replyTo.mine ? 'ردّ على رسالتك' : `ردّ على ${convo?.name ?? 'الرسالة'}`}</Label>
                <Label size={12} color={colors.textSoft} numberOfLines={1}>{replyTo.body}</Label>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="إلغاء الرد" hitSlop={10} onPress={() => setReplyTo(null)}>
                <Ionicons name="close" size={18} color={colors.muted} />
              </Pressable>
            </View>
          )}
          <View style={styles.composer}>
            <Pressable accessibilityRole="button" accessibilityLabel="صوّر" style={styles.iconBtn} onPress={() => sendPhoto(true)}>
              <Ionicons name="camera-outline" size={22} color={colors.textSoft} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="أرفق صورة" style={styles.iconBtn} onPress={() => sendPhoto(false)}>
              <Ionicons name="image-outline" size={22} color={colors.textSoft} />
            </Pressable>
            <TextInput value={text} onChangeText={(t) => { setText(t); if (t) typing.current?.ping(); }} placeholder={translate(ar.chats.placeholder)} placeholderTextColor={colors.muted}
              style={[styles.input, { maxHeight: 120 }]} multiline maxLength={2000} accessibilityLabel={ar.chats.placeholder} />
            <Pressable accessibilityRole="button" accessibilityLabel={ar.chats.send} onPress={send} style={styles.sendBtn}>
              <Ionicons name="send" size={18} color={colors.onPrimary} style={{ transform: [{ scaleX: isRTL ? -1 : 1 }] }} />
            </Pressable>
          </View>
          </View>
        )}
      </View>
      <ConfirmDialog visible={confirmBlock} danger title="حظر هذا الشخص؟" message="لن يتمكن من مراسلتك ولن تتمكن من مراسلته إلى أن ترفع الحظر."
        confirmLabel="احظر" onCancel={() => setConfirmBlock(false)} onConfirm={toggleBlock} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space(4), paddingVertical: space(2), flexDirection: 'row', alignItems: 'center', gap: space(2) },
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
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  quote: { borderStartWidth: 3, borderStartColor: colors.primary, paddingStart: space(2), paddingVertical: 2, marginBottom: 4, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.18)' },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), paddingVertical: space(2), backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.line },
  replyLine: { width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: colors.primary },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.surfaceHigh, borderBottomEndRadius: 4 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surfaceRaised, borderBottomStartRadius: 4, borderWidth: 1, borderColor: colors.line },
  support: { borderColor: colors.gold + '88', backgroundColor: colors.goldSoft },
  composer: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), paddingVertical: space(2),
    borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.tabBar,
  },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1, height: 44, borderRadius: radius.pill, paddingHorizontal: space(4), backgroundColor: colors.surface,
    color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: textStart, outlineStyle: 'none',
  } as never,
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});

export default requireAuth(ChatScreen, 'المحادثة');
