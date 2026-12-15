import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Field, requireAuth } from '../src/components/kit';
import { Button, Card, Label, Screen, ScreenHeader } from '../src/components/ui';
import { MyPlayerCard } from '../src/components/PlayerCard';
import { AccountCard } from '../src/components/AccountCard';
import { updateProfile } from '../src/data/api';
import { useAuth } from '../src/lib/auth';
import { errorText } from '../src/lib/errors';
import { pickMedia, type Picked } from '../src/lib/upload';
import { colors, space } from '../src/theme';
import { dirIcon } from '../src/lib/rtl';

const providerLabel: Record<string, string> = { email: 'البريد وكلمة المرور', apple: 'Apple', google: 'Google' };

function ProfileScreen() {
  const { session, profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [avatar, setAvatar] = useState<Picked | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // The profile can arrive after the screen opens; fill the name once it does (unless edited).
  const savedName = profile?.display_name ?? '';
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (!touched) setName(savedName); }, [savedName, touched]);

  const current = avatar?.uri ?? (removeAvatar ? null : profile?.avatar_url ?? null);
  const dirty = name.trim() !== savedName.trim() || !!avatar || removeAvatar;
  const providers: string[] = (session?.user.app_metadata?.providers as string[] | undefined) ?? [];

  const pickAvatar = async () => {
    const [p] = await pickMedia();
    if (p) { setAvatar(p); setRemoveAvatar(false); setMsg(null); }
  };

  const save = async () => {
    if (!session || !dirty) return;
    if (name.trim().length < 2) { setMsg({ ok: false, text: 'الاسم يجب ألا يقل عن حرفين.' }); return; }
    setBusy(true); setMsg(null);
    try {
      await updateProfile(session.user.id, {
        displayName: name.trim() !== savedName.trim() ? name : undefined, avatar, removeAvatar: removeAvatar && !avatar,
      });
      await refreshProfile();
      setAvatar(null); setRemoveAvatar(false); setTouched(false);
      setMsg({ ok: true, text: 'حُفظت التعديلات.' });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <ScreenHeader title="الملف الشخصي" />
      <Pressable accessibilityRole="button" accessibilityLabel="تغيير الصورة" onPress={pickAvatar} style={styles.avatarWrap}>
        {current
          ? <Image source={{ uri: current }} style={styles.avatar} contentFit="cover" />
          : <View style={[styles.avatar, styles.placeholder]}><Ionicons name="person" size={44} color={colors.muted} /></View>}
        <View style={styles.edit}><Ionicons name="camera" size={16} color={colors.onPrimary} /></View>
      </Pressable>
      {current && (
        <Pressable accessibilityRole="button" onPress={() => { setAvatar(null); setRemoveAvatar(true); setMsg(null); }} hitSlop={8} style={{ alignSelf: 'center', marginTop: space(2) }}>
          <Label size={13} color={colors.danger}>إزالة الصورة</Label>
        </Pressable>
      )}

      <View style={{ gap: space(4), marginTop: space(5) }}>
        <Field label="الاسم الظاهر" icon="person-outline" value={name} maxLength={40}
          onChangeText={(v) => { setName(v); setTouched(true); setMsg(null); }} />
        <Field label="البريد" icon="mail-outline" value={session?.user.email ?? ''} editable={false} />
        {providers.length > 0 && (
          <Label size={12} color={colors.muted}>{`طريقة الدخول: ${providers.map((p) => providerLabel[p] ?? p).join('، ')}`}</Label>
        )}
        {msg && <Label size={14} color={msg.ok ? colors.success : colors.danger} align="center">{msg.text}</Label>}
        <Button label={busy ? '...' : dirty ? 'حفظ التعديلات' : 'لا توجد تعديلات'} icon="save" variant={dirty ? 'primary' : 'outline'} onPress={busy || !dirty ? undefined : save} />

        <AccountCard />
        <MyPlayerCard />

        <Pressable accessibilityRole="button" onPress={() => router.push('/security')}>
          <Card style={styles.link}>
            <Ionicons name="key-outline" size={20} color={colors.icon} />
            <Label size={14} weight="bold" style={{ flex: 1 }}>كلمة المرور والأمان وحذف الحساب</Label>
            <Ionicons name={dirIcon('chevron-back')} size={18} color={colors.muted} />
          </Card>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  avatarWrap: { alignSelf: 'center' },
  avatar: { width: 110, height: 110, borderRadius: 55 },
  placeholder: { backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  edit: { position: 'absolute', bottom: 4, end: 4, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  link: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3) },
});

export default requireAuth(ProfileScreen, 'الملف الشخصي');
