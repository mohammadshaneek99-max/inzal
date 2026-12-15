// The store's private team room: the owner and the assistants only. Buyers never see it.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { EmptyState, requireAuth } from '../src/components/kit';
import { Label, Screen, ScreenHeader } from '../src/components/ui';
import { fetchTeamInfo, fetchTeamMessages, markTeamRead, sendTeamMessage, subscribeTeam, type TeamInfo, type TeamMessage } from '../src/data/api';
import { useAuth } from '../src/lib/auth';
import { errorText } from '../src/lib/errors';
import { textStart } from '../src/lib/rtl';
import { useQuery } from '../src/lib/useQuery';
import { colors, fonts, radius, space } from '../src/theme';
import { isRTL } from '../src/lib/lang';
import { translate } from '../src/lib/i18n';

function TeamScreen() {
  const { session } = useAuth();
  const uid = session?.user.id;
  const { data: team, loading } = useQuery(() => fetchTeamInfo(), null as TeamInfo | null, [uid]);
  const names = useMemo(() => Object.fromEntries((team?.members ?? []).map((m) => [m.id, m.owner ? `${m.name} (المالك)` : m.name])), [team]);
  const { data: msgs, reload } = useQuery(
    () => (team ? fetchTeamMessages(team.storeId, uid, names) : Promise.resolve([])), [] as TeamMessage[], [team?.storeId, uid, names]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);

  useEffect(() => (team ? subscribeTeam(team.storeId, reload) : undefined), [team, reload]);
  useEffect(() => { if (team) markTeamRead().catch(() => {}); }, [team, msgs.length]);

  const send = async () => {
    const body = text.trim();
    if (!body || !team || sending) return;
    setSending(true); setError(null);
    try { await sendTeamMessage(team.storeId, body); setText(''); reload(); } catch (e) { setError(errorText(e)); } finally { setSending(false); }
  };

  if (!team) {
    return (
      <Screen><ScreenHeader title="الفريق" />
        {!loading && <EmptyState text="محادثة الفريق متاحة لأصحاب المتاجر ومساعديهم." icon="people-outline" />}
      </Screen>
    );
  }
  return (
    <Screen scroll={false}>
      <View style={{ paddingHorizontal: space(4) }}><ScreenHeader title={`فريق ${team.storeName}`} /></View>
      <View style={styles.members}>
        <Ionicons name="lock-closed" size={13} color={colors.muted} />
        <Label size={12} color={colors.muted} style={{ flex: 1 }} numberOfLines={2}>
          {`خاصة بالفريق: ${team.members.map((m) => m.name).join('، ')}. لا يراها المشترون.`}
        </Label>
      </View>
      <View style={{ flex: 1 }}>
        <ScrollView ref={scroller} contentContainerStyle={{ padding: space(4), gap: space(2) }}
          onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}>
          {msgs.length === 0 && (
            <Label size={13} color={colors.muted} align="center" style={{ marginTop: space(8) }}>
              {team.members.length > 1 ? 'ابدأ الحديث مع فريقك: تنسيق الطلبات والتسليم والأسعار.' : 'أضف مساعداً من لوحة المتجر ليظهر هنا.'}
            </Label>
          )}
          {msgs.map((m) => (
            <View key={m.id} style={[styles.bubble, m.mine ? styles.mine : styles.theirs]}>
              {!m.mine && <Label size={11} weight="bold" color={colors.primary}>{m.sender}</Label>}
              <Label size={15}>{m.body}</Label>
              <Label size={11} color={colors.muted} align={m.mine ? 'end' : 'start'}>{m.at}</Label>
            </View>
          ))}
          {error && <Label size={13} color={colors.danger} align="center">{error}</Label>}
        </ScrollView>
        <View style={styles.composer}>
          <TextInput value={text} onChangeText={setText} placeholder={translate('اكتب لفريقك...')} placeholderTextColor={colors.muted}
            style={styles.input} multiline maxLength={2000} accessibilityLabel="اكتب لفريقك" />
          <Pressable accessibilityRole="button" accessibilityLabel="إرسال" onPress={send} style={[styles.sendBtn, (!text.trim() || sending) && { opacity: 0.5 }]}>
            <Ionicons name="send" size={18} color={colors.onPrimary} style={{ transform: [{ scaleX: isRTL ? -1 : 1 }] }} />
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

export default requireAuth(TeamScreen, 'الفريق');

const styles = StyleSheet.create({
  members: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: space(4), padding: space(2), borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
  bubble: { maxWidth: '80%', padding: space(3), borderRadius: radius.lg, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.surfaceHigh, borderBottomEndRadius: 4 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surfaceRaised, borderBottomStartRadius: 4, borderWidth: 1, borderColor: colors.line },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space(2), padding: space(3), borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg },
  input: {
    flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: space(4), paddingVertical: space(2), borderRadius: radius.xl,
    backgroundColor: colors.surface, color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: textStart,
  },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
