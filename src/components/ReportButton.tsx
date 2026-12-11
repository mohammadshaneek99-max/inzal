import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { createReport, reportReasonNames, type ReportReason } from '../data/api';
import { useAuth } from '../lib/auth';
import { errorText } from '../lib/errors';
import { colors, radius, space } from '../theme';
import { Field } from './kit';
import { Button, Label } from './ui';

const reasons = Object.keys(reportReasonNames) as ReportReason[];

/**
 * «بلّغ» link that opens a short form (reason + details) and sends a report on a store,
 * optionally about one of its listings. Reports land in the admin «البلاغات» tab.
 */
export function ReportButton({ storeId, listingId, label = 'الإبلاغ عن مشكلة' }: { storeId: string; listingId?: string | null; label?: string }) {
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>('fake_listing');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const start = () => {
    if (!session) { router.push('/login'); return; }
    setMsg(null); setOpen(true);
  };
  const send = async () => {
    if (details.trim().length < 10) { setMsg({ ok: false, text: 'اشرح ما حدث في 10 أحرف على الأقل.' }); return; }
    setBusy(true); setMsg(null);
    try {
      await createReport({ storeId, reason, details: details.trim(), listingId });
      setMsg({ ok: true, text: 'وصل بلاغك وستراجعه الإدارة. شكراً لمساهمتك في حماية الآخرين.' });
      setDetails('');
    } catch (e) { setMsg({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };

  return (
    <>
      <Pressable accessibilityRole="button" onPress={start} hitSlop={8} style={styles.link}>
        <Ionicons name="flag-outline" size={15} color={colors.muted} />
        <Label size={13} color={colors.muted}>{label}</Label>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.head}>
              <Label size={17} weight="heavy" style={{ flex: 1 }}>إبلاغ الإدارة</Label>
              <Pressable accessibilityRole="button" accessibilityLabel="سكّر" onPress={() => setOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={colors.textSoft} />
              </Pressable>
            </View>
            {msg?.ok ? (
              <View style={{ gap: space(3), alignItems: 'center', paddingVertical: space(4) }}>
                <Ionicons name="checkmark-circle" size={44} color={colors.success} />
                <Label size={14} align="center">{msg.text}</Label>
                <Button label="تمام" onPress={() => setOpen(false)} style={{ alignSelf: 'stretch' }} />
              </View>
            ) : (
              <>
                <View style={styles.wrap}>
                  {reasons.map((r) => (
                    <Pressable key={r} accessibilityRole="radio" accessibilityState={{ selected: reason === r }} onPress={() => setReason(r)}
                      style={[styles.chip, reason === r && styles.chipOn]}>
                      <Label size={13} weight="bold" color={reason === r ? colors.text : colors.textSoft}>{reportReasonNames[r]}</Label>
                    </Pressable>
                  ))}
                </View>
                <Field multiline placeholder="ماذا حدث تحديداً؟" value={details} onChangeText={setDetails} />
                {msg && <Label size={13} color={colors.danger}>{msg.text}</Label>}
                <Button label={busy ? '...' : 'إرسال البلاغ'} icon="flag" onPress={busy ? undefined : send} />
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: space(2) },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space(5), gap: space(4), paddingBottom: space(8) },
  head: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  chip: { paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
});
