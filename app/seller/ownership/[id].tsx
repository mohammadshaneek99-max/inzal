import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { requireAuth } from '../../../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader } from '../../../src/components/ui';
import { fetchMyOwnership, submitOwnershipProof, type OwnershipState } from '../../../src/data/api';
import { errorText } from '../../../src/lib/errors';
import { pickMedia, type Picked } from '../../../src/lib/upload';
import { useQuery } from '../../../src/lib/useQuery';
import { colors, radius, space } from '../../../src/theme';

/**
 * Ownership proof for an account listing (optional): the seller puts a short code in the
 * in-game bio or name, uploads a screenshot, and an admin approves. Verified listings get
 * «ملكية موثّقة» and show first in the accounts category.
 */
function Ownership() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: o, error, reload } = useQuery(() => fetchMyOwnership(String(id)), null as OwnershipState | null, [id]);
  const [proof, setProof] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const pick = async () => { const [p] = await pickMedia(); if (p) setProof(p); };
  const send = async () => {
    if (!proof) return;
    setBusy(true); setMsg(null);
    try { await submitOwnershipProof(String(id), proof); setProof(null); await reload(); } catch (e) { setMsg(errorText(e)); } finally { setBusy(false); }
  };
  const copy = async () => {
    if (!o) return;
    await Clipboard.setStringAsync(o.code); setCopied(true); setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Screen>
      <ScreenHeader title="توثيق ملكية الحساب" />
      {error != null && <Label size={14} color={colors.danger} align="center">{errorText(error)}</Label>}
      {o && (
        <View style={{ gap: space(3) }}>
          {o.status === 'verified' && (
            <Card style={[styles.state, { borderColor: colors.success }]}>
              <Ionicons name="shield-checkmark" size={36} color={colors.success} />
              <Label size={16} weight="heavy" align="center">الملكية موثّقة</Label>
              <Label size={13} color={colors.muted} align="center">يظهر إعلانك بشارة «ملكية موثّقة» وفي أول القائمة. يمكنك إزالة الرمز من اللعبة الآن.</Label>
            </Card>
          )}
          {o.status === 'pending' && (
            <Card style={styles.state}>
              <Ionicons name="time-outline" size={36} color={colors.gold} />
              <Label size={16} weight="heavy" align="center">الإثبات لدى الإدارة</Label>
              <Label size={13} color={colors.muted} align="center">أبقِ الرمز في اللعبة إلى أن تنتهي المراجعة. سيصلك إشعار بالنتيجة.</Label>
            </Card>
          )}
          {(o.status === 'code_issued' || o.status === 'rejected') && (
            <>
              {o.status === 'rejected' && (
                <Card style={{ borderColor: colors.danger, gap: space(1) }}>
                  <Label size={14} weight="heavy" color={colors.danger}>رُفض الإثبات السابق</Label>
                  {o.reason && <Label size={13} color={colors.textSoft}>{o.reason}</Label>}
                </Card>
              )}
              <Card style={{ gap: space(3) }}>
                <Label size={15} weight="heavy">1. ضع هذا الرمز في الـ Bio أو في اسم الحساب داخل اللعبة</Label>
                <View style={styles.codeRow}>
                  <Num size={24} color={colors.gold} style={{ flex: 1, textAlign: 'center', letterSpacing: 4 }}>{o.code}</Num>
                  <Pressable accessibilityRole="button" accessibilityLabel="نسخ الرمز" onPress={copy} style={styles.copyBtn}>
                    <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color={colors.text} />
                  </Pressable>
                </View>
                <Label size={12} color={colors.muted}>الرمز خاص بهذا الإعلان. بعد التوثيق يمكنك إعادة الاسم أو الـ Bio كما كان.</Label>
              </Card>
              <Card style={{ gap: space(3) }}>
                <Label size={15} weight="heavy">2. صوّر صفحة الحساب والرمز ظاهر فيها</Label>
                <Label size={12} color={colors.muted}>يجب أن يظهر في الصورة الرمز ومستوى الحساب أو المعرّف (ID).</Label>
                <Pressable accessibilityRole="button" onPress={pick} style={styles.proofBox}>
                  {proof ? <Image source={{ uri: proof.uri }} style={styles.proofImg} contentFit="contain" />
                    : <Ionicons name="image-outline" size={30} color={colors.textSoft} />}
                  <Label size={13} weight="bold" color={colors.textSoft}>{proof ? 'تغيير الصورة' : 'ارفع لقطة الشاشة'}</Label>
                </Pressable>
                {msg && <Label size={13} color={colors.danger}>{msg}</Label>}
                <Button label={busy ? '...' : 'إرسال للمراجعة'} icon="send" onPress={busy || !proof ? undefined : send} />
              </Card>
              <Label size={12} color={colors.muted} align="center">التوثيق اختياري، لكن الإعلانات الموثّقة تظهر أولاً وتُباع أسرع.</Label>
            </>
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  state: { alignItems: 'center', gap: space(2), paddingVertical: space(5) },
  codeRow: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), height: 60, paddingHorizontal: space(2),
    borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.gold + '55',
  },
  copyBtn: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  proofBox: {
    alignItems: 'center', justifyContent: 'center', gap: space(2), minHeight: 110, padding: space(3), borderRadius: radius.md,
    borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, backgroundColor: colors.bg,
  },
  proofImg: { width: '100%', height: 220, borderRadius: radius.sm },
});

export default requireAuth(Ownership, 'توثيق الملكية');
