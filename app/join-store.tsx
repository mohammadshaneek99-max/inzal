import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Field, requireAuth } from '../src/components/kit';
import { Button, Card, Label, Screen, ScreenHeader } from '../src/components/ui';
import { joinStore } from '../src/data/api';
import { useAuth } from '../src/lib/auth';
import { errorText } from '../src/lib/errors';
import { colors, space } from '../src/theme';

/** Joining a store as an assistant with the one-time code its owner created. */
function JoinStoreScreen() {
  const { refreshProfile } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState<string | null>(null);
  const clean = code.replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(0, 8);

  const submit = async () => {
    setBusy(true); setError(null);
    try { const name = await joinStore(clean); await refreshProfile(); setJoined(name); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <ScreenHeader title="انضم كمساعد لمتجر" />
      {joined ? (
        <Card style={{ gap: space(3), alignItems: 'center' }}>
          <Label size={18} weight="heavy" align="center">{`أصبحت مساعداً في «${joined}»`}</Label>
          <Label size={13} color={colors.textSoft} align="center">تجد طلبات المتجر ومحادثاته ومنتجاته في «متجري»</Label>
          <Button label="افتح لوحة المتجر" onPress={() => router.replace('/seller')} style={{ alignSelf: 'stretch' }} />
        </Card>
      ) : (
        <Card style={{ gap: space(3) }}>
          <Label size={13} color={colors.textSoft}>اطلب الرمز من صاحب المتجر: ينشئه من «متجري» ثم «مساعدو المتجر». الرمز صالح 30 دقيقة ولمرة واحدة</Label>
          <Field label="رمز الانضمام" icon="key-outline" value={clean} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="8 أحرف وأرقام" />
          {error && <Label size={13} color={colors.danger}>{error}</Label>}
          <Button label={busy ? '...' : 'انضم'} onPress={busy || clean.length !== 8 ? undefined : submit} />
          <View style={{ gap: space(1) }}>
            <Label size={12} color={colors.muted}>كمساعد: ترد على الزبائن، وتقبل الطلبات وتسلّمها، وتعدّل وصف المنتجات. الأسعار والأرباح لصاحب المتجر</Label>
            <Label size={12} color={colors.muted}>لا يمكن الانضمام إن كان لديك متجر أو كنت مساعداً في متجر آخر</Label>
          </View>
        </Card>
      )}
    </Screen>
  );
}

export default requireAuth(JoinStoreScreen, 'انضم كمساعد لمتجر');
