import { STORE_EDITION } from '../lib/edition';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { fetchMyPlayerIdentity, setPlayerIdentity } from '../data/api';
import { useAuth } from '../lib/auth';
import { errorText } from '../lib/errors';
import { isLive } from '../lib/supabase';
import { pickMedia, type Picked } from '../lib/upload';
import { colors, radius, space } from '../theme';
import { ConfirmDialog, Field } from './kit';
import { Button, Card, Label, Screen, Tap } from './ui';

/**
 * Every signed-in account sets its PUBG identity once before using the app: the Player ID (typed
 * twice, then locked for good), the in-game name, the account level, and a screenshot of the
 * in-game profile that only admins and support can open. Guests browse freely.
 */
export function PlayerGate({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const uid = session?.user.id;
  const [state, setState] = useState<'checking' | 'needed' | 'ok'>('checking');

  useEffect(() => {
    // The App Store edition has no trading, so nobody needs a game identity to use it.
    if (STORE_EDITION || !uid || !isLive) { setState('ok'); return; }
    let alive = true;
    setState('checking');
    fetchMyPlayerIdentity()
      .then((p) => { if (alive) setState(p ? 'ok' : 'needed'); })
      // A network failure never locks anyone out; the server still refuses trading without it.
      .catch(() => { if (alive) setState('ok'); });
    return () => { alive = false; };
  }, [uid]);

  // Drawn over the app (the navigator stays mounted underneath), so nothing behind it can be used.
  return (
    <>
      {children}
      {state === 'needed' && (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, zIndex: 50 }]}>
          <PlayerSetup onDone={() => setState('ok')} />
        </View>
      )}
    </>
  );
}

export function PlayerSetup({ onDone }: { onDone: () => void }) {
  const { signOut } = useAuth();
  const [id, setId] = useState('');
  const [id2, setId2] = useState('');
  const [name, setName] = useState('');
  const [level, setLevel] = useState('');
  const [shot, setShot] = useState<Picked | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clean = (t: string) => t.replace(/\D/g, '').slice(0, 15);
  const idOk = /^\d{5,15}$/.test(id);
  const match = idOk && id === id2;
  const lv = Number(level);
  const ready = match && name.trim().length > 0 && lv >= 1 && lv <= 100 && !!shot;

  const check = () => {
    if (!idOk) return setError('المعرّف (ID) يجب أن يكون أرقاماً فقط، من 5 إلى 15 رقماً.');
    if (id !== id2) return setError('الرقمان غير متطابقين. أدخل المعرّف نفسه في الخانتين.');
    if (!name.trim()) return setError('أدخل اسمك في اللعبة.');
    if (!(lv >= 1 && lv <= 100)) return setError('أدخل مستوى حسابك (من 1 إلى 100).');
    if (!shot) return setError('ارفع لقطة شاشة من ملفك في اللعبة.');
    setError(null);
    setConfirm(true);
  };

  const save = async () => {
    setConfirm(false);
    if (!shot) return;
    setBusy(true);
    try {
      await setPlayerIdentity({ playerId: id, confirm: id2, gameName: name.trim(), level: lv, screenshot: shot });
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={styles.head}>
        <View style={styles.badge}><Ionicons name="game-controller" size={30} color={colors.primary} /></View>
        <Label size={22} weight="heavy" align="center">سجّل حسابك في ببجي</Label>
        <Label size={14} color={colors.textSoft} align="center">
          مرة واحدة فقط. بذلك يعرف كل من يتعامل معك أنك اللاعب نفسه في اللعبة، ولا يستطيع أحد انتحال شخصيتك.
        </Label>
      </View>

      <Card style={styles.lock}>
        <Ionicons name="lock-closed" size={20} color={colors.gold} />
        <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>
          يُقفل المعرّف (ID) نهائياً ولا يستطيع أحد تغييره، ولا أنت. إن حدث خطأ فالدعم وحده يستطيع تصحيحه.
        </Label>
      </Card>

      <View style={{ gap: space(4), marginTop: space(4) }}>
        <Field label="معرّفك (ID) في ببجي" icon="finger-print" keyboardType="number-pad" value={id} onChangeText={(t) => setId(clean(t))}
          placeholder="مثلاً 5123456789" maxLength={15} />
        <View style={{ gap: space(1) }}>
          <Field label="أعد إدخاله للتأكيد" icon="repeat" keyboardType="number-pad" value={id2} onChangeText={(t) => setId2(clean(t))}
            placeholder="الرقم نفسه" maxLength={15} />
          {id2.length > 0 && (
            <View style={styles.matchRow}>
              <Ionicons name={match ? 'checkmark-circle' : 'close-circle'} size={16} color={match ? colors.success : colors.danger} />
              <Label size={12} color={match ? colors.success : colors.danger}>{match ? 'الرقمان متطابقان' : 'الرقمان غير متطابقين'}</Label>
            </View>
          )}
        </View>
        <Field label="اسمك في اللعبة" icon="person" value={name} onChangeText={(t) => setName(t.slice(0, 32))} placeholder="كما هو مكتوب في اللعبة" />
        <Label size={12} color={colors.muted} style={{ marginTop: -space(2) }}>يمكنك تغييره مرة كل 30 يوماً، وتبقى الأسماء القديمة ظاهرة.</Label>
        <Field label="مستوى الحساب" icon="trending-up" keyboardType="number-pad" value={level} onChangeText={(t) => setLevel(t.replace(/\D/g, '').slice(0, 3))} placeholder="من 1 إلى 100" />

        <View style={{ gap: space(2) }}>
          <Label size={14} weight="bold" color={colors.textSoft}>لقطة شاشة من ملفك في اللعبة</Label>
          <Label size={12} color={colors.muted}>افتح ملفك في ببجي وصوّر الشاشة، على أن يظهر فيها المعرّف (ID) والمستوى والاسم. لا يراها إلا الإدارة والدعم.</Label>
          <Tap label={shot ? 'تغيير لقطة الشاشة' : 'اختر لقطة الشاشة'} onPress={async () => { const [f] = await pickMedia({ max: 1 }); if (f) setShot(f); }}
            style={[styles.shot, shot && { borderStyle: 'solid', borderColor: colors.success }]} scaleTo={0.98}>
            {shot ? (
              <Image source={{ uri: shot.uri }} style={StyleSheet.absoluteFill} contentFit="contain" />
            ) : (
              <View style={{ alignItems: 'center', gap: space(2) }}>
                <Ionicons name="image-outline" size={34} color={colors.icon} />
                <Label size={14} weight="bold">اختر لقطة الشاشة من الصور</Label>
              </View>
            )}
          </Tap>
        </View>

        {error && <Label size={14} color={colors.danger} align="center">{error}</Label>}
        <Button label={busy ? 'لحظة...' : 'تأكيد وحفظ'} icon="shield-checkmark" onPress={busy || !ready ? undefined : check} />
        <Tap label="تسجيل الخروج" onPress={() => signOut()} style={{ alignSelf: 'center', padding: space(2) }}>
          <Label size={13} color={colors.muted}>تسجيل الخروج</Label>
        </Tap>
      </View>

      <ConfirmDialog visible={confirm} title="هل المعرّف (ID) صحيح؟"
        message={`${id}\n\nلا يمكنك تغييره بعد الحفظ. تأكد أنه الرقم نفسه الظاهر في ملفك داخل اللعبة.`}
        confirmLabel="نعم، احفظ" onConfirm={save} onCancel={() => setConfirm(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: space(2), marginTop: space(6), marginBottom: space(4) },
  badge: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  lock: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderColor: colors.goldSoft, backgroundColor: colors.goldSoft },
  matchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space(1) },
  shot: {
    height: 180, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong,
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
});
