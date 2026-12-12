import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Picked } from '../lib/upload';
import { colors, radius, space } from '../theme';
import { Button, Label, Num } from './ui';

/**
 * The verification video, recorded inside the app with the front camera: the text to read stays on
 * the screen above the face the whole time, with the seconds left. Returns the clip in the same shape
 * as a picked video. If the camera is not allowed, it explains and offers the phone's settings.
 */
export function PledgeRecorder({ visible, text, maxSeconds, onDone, onClose }: {
  visible: boolean; text: string; maxSeconds: number; onDone: (video: Picked) => void; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const cam = useRef<CameraView>(null);
  const [camPerm, askCam] = useCameraPermissions();
  const [micPerm, askMic] = useMicrophonePermissions();
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    if (!visible) return;
    setReady(false); setRecording(false); setSeconds(0); setError(null); cancelled.current = false;
    (async () => {
      if (!camPerm?.granted) await askCam();
      if (!micPerm?.granted) await askMic();
    })().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);

  const allowed = !!camPerm?.granted && !!micPerm?.granted;
  const blocked = (camPerm && !camPerm.granted && !camPerm.canAskAgain) || (micPerm && !micPerm.granted && !micPerm.canAskAgain);

  const start = async () => {
    if (!cam.current || recording) return;
    setError(null); setSeconds(0); setRecording(true);
    try {
      const clip = await cam.current.recordAsync({ maxDuration: maxSeconds });
      setRecording(false);
      if (cancelled.current || !clip?.uri) return;
      const ext = (clip.uri.split('.').pop() ?? 'mov').toLowerCase() === 'mp4' ? 'mp4' : 'mov';
      onDone({ uri: clip.uri, mime: ext === 'mp4' ? 'video/mp4' : 'video/quicktime', ext, kind: 'video' });
    } catch {
      setRecording(false);
      if (!cancelled.current) setError('تعذّر التسجيل. أعد المحاولة');
    }
  };
  const stop = () => { cam.current?.stopRecording(); };
  const close = () => { cancelled.current = true; if (recording) cam.current?.stopRecording(); onClose(); };
  const left = Math.max(0, maxSeconds - seconds);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close} statusBarTranslucent>
      <View style={styles.root}>
        {allowed && visible && (
          <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="front" mode="video" videoQuality="4:3" mirror
            onCameraReady={() => setReady(true)} />
        )}

        <View style={[styles.top, { paddingTop: insets.top + space(2) }]}>
          <View style={styles.topRow}>
            <Label size={15} weight="heavy" style={{ flex: 1 }}>اقرأ هذا النص بصوت واضح</Label>
            <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" onPress={close} hitSlop={10} style={styles.close}>
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView style={styles.textBox} contentContainerStyle={{ padding: space(3) }}>
            <Label size={18} style={{ lineHeight: 32 }}>{text}</Label>
          </ScrollView>
          <Label size={12} color={colors.textSoft} align="center">أمسك الوثيقة الأصلية بجانب وجهك طوال التسجيل</Label>
        </View>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + space(4) }]}>
          {!allowed ? (
            <View style={styles.permBox}>
              <Label size={15} weight="heavy" align="center">يحتاج التسجيل إلى الكاميرا والميكروفون</Label>
              <Button label={blocked ? 'فتح إعدادات الهاتف' : 'السماح'} onPress={blocked ? () => Linking.openSettings() : async () => { await askCam(); await askMic(); }} />
            </View>
          ) : (
            <>
              {error && <Label size={13} color={colors.danger} align="center">{error}</Label>}
              <View style={styles.timer}>
                {recording && <View style={styles.dot} />}
                <Num size={18}>{`0:${String(recording ? left : maxSeconds).padStart(2, '0')}`}</Num>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={recording ? 'إيقاف التسجيل' : 'بدء التسجيل'}
                onPress={recording ? stop : ready ? start : undefined} style={[styles.shutter, !ready && { opacity: 0.4 }]}>
                <View style={recording ? styles.stopMark : styles.recMark} />
              </Pressable>
              <Label size={13} color={colors.textSoft} align="center">{recording ? 'اضغط للإيقاف عند انتهاء القراءة' : 'اضغط للبدء'}</Label>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: { paddingHorizontal: space(4), gap: space(2), paddingBottom: space(3), backgroundColor: 'rgba(14,15,17,0.72)' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  textBox: { maxHeight: 230, borderRadius: radius.md, backgroundColor: 'rgba(14,15,17,0.55)', borderWidth: 1, borderColor: colors.primary },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: space(2), paddingTop: space(4), backgroundColor: 'rgba(14,15,17,0.72)' },
  permBox: { gap: space(3), paddingHorizontal: space(6), alignSelf: 'stretch' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  recMark: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.danger },
  stopMark: { width: 28, height: 28, borderRadius: 6, backgroundColor: colors.danger },
});
