import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '../../src/components/Avatar';
import { ConfirmDialog, EmptyState, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader } from '../../src/components/ui';
import { createStoreInvite, fetchStoreMembers, removeStoreMember, type StoreMember } from '../../src/data/api';
import { errorText } from '../../src/lib/errors';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';

const MAX_MEMBERS = 3;

/** The owner's page for store assistants: who works on the store, a one-time code to add one, and removal. */
function TeamScreen() {
  const { data: members, reload } = useQuery(fetchStoreMembers, [] as StoreMember[]);
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<StoreMember | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const copy = async () => {
    if (!invite) return;
    await Clipboard.setStringAsync(invite.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Screen onRefresh={reload}>
      <ScreenHeader title="مساعدو المتجر" />
      <Card style={{ gap: space(2) }}>
        <Label size={15} weight="heavy">ما الذي يستطيعه المساعد؟</Label>
        {[
          ['checkmark-circle', colors.success, 'الرد على الزبائن في محادثات المتجر'],
          ['checkmark-circle', colors.success, 'قبول الطلبات ورفضها وتسليمها والرد على النزاعات'],
          ['checkmark-circle', colors.success, 'تعديل وصف المنتجات وصورها وتوفّرها'],
          ['close-circle', colors.danger, 'لا يضيف منتجات ولا يغيّر الأسعار'],
          ['close-circle', colors.danger, 'لا يسحب أرباحك ولا يرى محفظتك: الأرباح تصلك أنت دائماً'],
          ['close-circle', colors.danger, 'لا يعدّل بيانات المتجر ولا يغلقه ولا يضيف مساعدين'],
        ].map(([icon, tone, text]) => (
          <View key={text} style={styles.line}>
            <Ionicons name={icon as 'checkmark-circle'} size={18} color={tone} />
            <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{text}</Label>
          </View>
        ))}
        <Label size={13} color={colors.warn}>أضف من تثق به فقط: المساعد يتصرف باسم متجرك أمام الزبائن</Label>
      </Card>

      <Label size={13} color={colors.muted} style={styles.title}>{`المساعدون (${members.length} من ${MAX_MEMBERS})`}</Label>
      <View style={{ gap: space(2) }}>
        {members.length === 0 && <EmptyState text="لا يوجد مساعدون بعد" icon="people-outline" />}
        {members.map((m) => (
          <Card key={m.userId} style={styles.member}>
            <Avatar source={m.avatar ? { uri: m.avatar } : null} size={44} />
            <Label size={15} weight="bold" style={{ flex: 1 }}>{m.name || 'مستخدم'}</Label>
            <Pressable accessibilityRole="button" onPress={() => setRemoving(m)} hitSlop={8}>
              <Label size={13} weight="bold" color={colors.danger}>إزالة</Label>
            </Pressable>
          </Card>
        ))}
      </View>

      {members.length < MAX_MEMBERS && (
        <Card style={{ gap: space(3), marginTop: space(5) }}>
          <Label size={15} weight="heavy">إضافة مساعد</Label>
          {invite ? (
            <>
              <Label size={13} color={colors.textSoft}>أعطِ هذا الرمز للمساعد. يدخله من «المزيد» ثم «انضم كمساعد لمتجر»</Label>
              <View style={styles.codeRow}>
                <Num size={28} color={colors.gold} style={{ flex: 1, letterSpacing: 3 }}>{invite.code}</Num>
                <Pressable accessibilityRole="button" accessibilityLabel="نسخ الرمز" onPress={copy} style={styles.copyBtn}>
                  <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color={colors.text} />
                </Pressable>
              </View>
              <Label size={12} color={colors.muted}>صالح 30 دقيقة ولمرة واحدة. بعد انضمامه اسحب الصفحة للأسفل لتحديثها</Label>
            </>
          ) : (
            <Label size={13} color={colors.textSoft}>ننشئ رمزاً لمرة واحدة تعطيه للشخص، فينضم به من حسابه في إنزال</Label>
          )}
          <Button label={busy ? '...' : invite ? 'رمز جديد' : 'إنشاء رمز الانضمام'} icon="key-outline" variant={invite ? 'outline' : 'primary'}
            onPress={busy ? undefined : () => run(async () => { setInvite(await createStoreInvite()); })} />
        </Card>
      )}
      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}

      <ConfirmDialog visible={!!removing} danger title={`إزالة ${removing?.name ?? ''}؟`}
        message="يفقد فوراً الوصول إلى طلبات المتجر ومحادثاته ومنتجاته" confirmLabel="أزل"
        onCancel={() => setRemoving(null)}
        onConfirm={() => { const m = removing!; setRemoving(null); run(async () => { await removeStoreMember(m.userId); await reload(); }); }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  title: { marginTop: space(5), marginBottom: space(2), paddingHorizontal: space(2) },
  member: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  copyBtn: { width: 44, height: 44, borderRadius: radius.sm, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
});

export default requireAuth(TeamScreen, 'مساعدو المتجر');
