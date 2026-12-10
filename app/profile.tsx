import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Field, requireAuth } from '../src/components/kit';
import { Button, Label, Screen, ScreenHeader } from '../src/components/ui';
import { updateProfile } from '../src/data/api';
import { useAuth } from '../src/lib/auth';
import { errorText } from '../src/lib/errors';
import { pickMedia, type Picked } from '../src/lib/upload';
import { colors, space } from '../src/theme';

function ProfileScreen() {
  const { session, profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [avatar, setAvatar] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const current = avatar?.uri ?? profile?.avatar_url ?? null;

  const save = async () => {
    if (!session) return;
    if (name.trim().length < 2) { setMsg({ ok: false, text: 'الاسم لازم يكون حرفين على الأقل.' }); return; }
    setBusy(true); setMsg(null);
    try { await updateProfile(session.user.id, { displayName: name, avatar }); await refreshProfile(); setAvatar(null); setMsg({ ok: true, text: 'انحفظ ملفك.' }); }
    catch (e) { setMsg({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <ScreenHeader title="الملف الشخصي" />
      <Pressable accessibilityRole="button" accessibilityLabel="غيّر الصورة" onPress={async () => { const [p] = await pickMedia(); if (p) setAvatar(p); }} style={styles.avatarWrap}>
        {current
          ? <Image source={{ uri: current }} style={styles.avatar} contentFit="cover" />
          : <View style={[styles.avatar, styles.placeholder]}><Ionicons name="person" size={44} color={colors.muted} /></View>}
        <View style={styles.edit}><Ionicons name="camera" size={16} color={colors.text} /></View>
      </Pressable>
      <View style={{ gap: space(4), marginTop: space(5) }}>
        <Field label="الاسم الظاهر" icon="person-outline" value={name} onChangeText={setName} maxLength={40} />
        <Field label="البريد" icon="mail-outline" value={session?.user.email ?? ''} editable={false} />
        {msg && <Label size={14} color={msg.ok ? colors.success : colors.danger} align="center">{msg.text}</Label>}
        <Button label={busy ? '...' : 'احفظ'} icon="save" onPress={busy ? undefined : save} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  avatarWrap: { alignSelf: 'center' },
  avatar: { width: 110, height: 110, borderRadius: 55 },
  placeholder: { backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  edit: { position: 'absolute', bottom: 4, end: 4, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});

export default requireAuth(ProfileScreen, 'الملف الشخصي');
