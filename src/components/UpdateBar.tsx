import * as Updates from 'expo-updates';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space } from '../theme';
import { Button, Label } from './ui';

const CHECK_EVERY_MS = 5 * 60_000;

/**
 * Over-the-air updates. The app looks for a new update when it opens and whenever it comes back to
 * the front (at most every five minutes), downloads it in the background, then offers to restart.
 * An update is only accepted when it is signed with the certificate built into the app.
 */
export function UpdateBar() {
  const insets = useSafeAreaInsets();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const lastCheck = useRef(0);

  useEffect(() => {
    if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
    const look = async () => {
      if (Date.now() - lastCheck.current < CHECK_EVERY_MS) return;
      lastCheck.current = Date.now();
      try {
        const found = await Updates.checkForUpdateAsync();
        if (!found.isAvailable) return;
        const got = await Updates.fetchUpdateAsync();
        if (got.isNew) setReady(true);
      } catch {
        // No network or no update server answer: try again next time.
      }
    };
    look();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') look(); });
    return () => sub.remove();
  }, []);

  if (!ready) return null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-start', paddingTop: insets.top + space(2) }]}>
      <View style={styles.bar}>
        <Label size={14} weight="bold" style={{ flex: 1 }}>يتوفر تحديث جديد للتطبيق</Label>
        <Button size="sm" label={busy ? '...' : 'تحديث الآن'} onPress={busy ? undefined : () => { setBusy(true); Updates.reloadAsync().catch(() => setBusy(false)); }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    marginHorizontal: space(4), paddingVertical: space(3), paddingHorizontal: space(4), borderRadius: radius.md,
    backgroundColor: colors.surfaceHigh, borderWidth: 1, borderColor: colors.lineStrong,
    flexDirection: 'row', alignItems: 'center', gap: space(3),
  },
});
