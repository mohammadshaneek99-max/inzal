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
    if (!uid || !isLive) { setState('ok'); return; }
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
    if (!idOk) return setError('الـ ID لازم يكون أرقام بس، من 5 لـ 15 رقم.');
    if (id !== id2) return setError('الرقمين مش متطابقين. اكتب الـ ID نفسه بالخانتين.');
    if (!name.trim()) return setError('اكتب اسمك باللعبة.');
    if (!(lv >= 1 && lv <= 100)) return setError('اكتب ليفل حسابك (من 1 لـ 100).');
    if (!shot) return setError('ارفع سكرين من بروفايلك باللعبة.');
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
        <Label size={22} weight="heavy" align="center">سجّل حسابك بببجي</Label>
        <Label size={14} color={colors.textSoft} align="center">
          مرة وحدة بس. هيك كل اللي بيتعامل معك بيعرف إنك نفس اللاعب اللي باللعبة، وما حدا بيقدر ينتحل شخصيتك.
        </Label>
      </View>

      <Card style={styles.lock}>
        <Ionicons name="lock-closed" size={20} color={colors.gold} />
        <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>
          الـ ID بيتقفل للأبد ولا إنت ولا حدا بيقدر يغيّره. إذا صار غلط، بس الدعم بيقدر يصلحه.
        </Label>
      </Card>

      <View style={{ gap: space(4), marginTop: space(4) }}>
        <Field label="الـ ID تبعك بببجي" icon="finger-print" keyboardType="number-pad" value={id} onChangeText={(t) => setId(clean(t))}
          placeholder="مثلاً 5123456789" maxLength={15} />
        <View style={{ gap: space(1) }}>
          <Field label="اكتبه مرة ثانية للتأكيد" icon="repeat" keyboardType="number-pad" value={id2} onChangeText={(t) => setId2(clean(t))}
            placeholder="نفس الرقم" maxLength={15} />
          {id2.length > 0 && (
            <View style={styles.matchRow}>
              <Ionicons name={match ? 'checkmark-circle' : 'close-circle'} size={16} color={match ? colors.success : colors.danger} />
              <Label size={12} color={match ? colors.success : colors.danger}>{match ? 'الرقمين متطابقين' : 'الرقمين مش متطابقين'}</Label>
            </View>
          )}
        </View>
        <Field label="اسمك باللعبة" icon="person" value={name} onChangeText={(t) => setName(t.slice(0, 32))} placeholder="متل ما هو مكتوب باللعبة" />
        <Label size={12} color={colors.muted} style={{ marginTop: -space(2) }}>بتقدر تغيّره مرة كل 30 يوم، والأسماء القديمة بتضل ظاهرة.</Label>
        <Field label="ليفل الحساب" icon="trending-up" keyboardType="number-pad" value={level} onChangeText={(t) => setLevel(t.replace(/\D/g, '').slice(0, 3))} placeholder="من 1 لـ 100" />

        <View style={{ gap: space(2) }}>
          <Label size={14} weight="bold" color={colors.textSoft}>سكرين من بروفايلك باللعبة</Label>
          <Label size={12} color={colors.muted}>افتح بروفايلك بببجي وصوّر الشاشة، لازم يبين فيها الـ ID والليفل والاسم. بيشوفها الأدمن والدعم بس.</Label>
          <Tap label={shot ? 'غيّر السكرين' : 'اختار السكرين'} onPress={async () => { const [f] = await pickMedia({ max: 1 }); if (f) setShot(f); }}
            style={[styles.shot, shot && { borderStyle: 'solid', borderColor: colors.success }]} scaleTo={0.98}>
            {shot ? (
              <Image source={{ uri: shot.uri }} style={StyleSheet.absoluteFill} contentFit="contain" />
            ) : (
              <View style={{ alignItems: 'center', gap: space(2) }}>
                <Ionicons name="image-outline" size={34} color={colors.icon} />
                <Label size={14} weight="bold">اختار السكرين من الصور</Label>
              </View>
            )}
          </Tap>
        </View>

        {error && <Label size={14} color={colors.danger} align="center">{error}</Label>}
        <Button label={busy ? 'لحظة...' : 'تأكيد وحفظ'} icon="shield-checkmark" onPress={busy || !ready ? undefined : check} />
        <Tap label="تسجيل خروج" onPress={() => signOut()} style={{ alignSelf: 'center', padding: space(2) }}>
          <Label size={13} color={colors.muted}>تسجيل خروج</Label>
        </Tap>
      </View>

      <ConfirmDialog visible={confirm} title="متأكد من الـ ID؟"
        message={`${id}\n\nما بتقدر تغيّره بعد الحفظ. تأكد إنه نفس الرقم اللي ببروفايلك باللعبة.`}
        confirmLabel="متأكد، احفظ" onConfirm={save} onCancel={() => setConfirm(false)} />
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
