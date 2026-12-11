import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Field } from './kit';
import { Button, Label } from './ui';
import { errorText } from '../lib/errors';
import { isLeakedPassword, LEAKED_PASSWORD_TEXT, passwordTooWeak, WEAK_PASSWORD_TEXT } from '../lib/passwordCheck';
import { supabase } from '../lib/supabase';
import { colors, space } from '../theme';

/** Sets a new password for the session opened by a recovery code or link, then goes home. */
export function NewPasswordForm() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!supabase) return;
    setError(null);
    if (passwordTooWeak(password)) { setError(WEAK_PASSWORD_TEXT); return; }
    if (password !== confirm) { setError('كلمتا المرور غير متطابقتين.'); return; }
    setBusy(true);
    try {
      if (await isLeakedPassword(password)) { setError(LEAKED_PASSWORD_TEXT); return; }
      const { error: e } = await supabase.auth.updateUser({ password });
      if (e) throw e;
      router.replace('/');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <View style={{ gap: space(4), marginTop: space(8) }}>
      <Field label="كلمة المرور الجديدة" icon="lock-closed-outline" secureTextEntry autoComplete="new-password" value={password} onChangeText={setPassword} />
      <Field label="أعد كتابة كلمة المرور" icon="lock-closed-outline" secureTextEntry autoComplete="new-password" value={confirm} onChangeText={setConfirm} />
      {error && <Label size={14} color={colors.danger} align="center">{error}</Label>}
      <Button label={busy ? '...' : 'حفظ كلمة المرور'} onPress={busy || !password || !confirm ? undefined : save} />
    </View>
  );
}
