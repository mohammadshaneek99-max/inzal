import * as Updates from 'expo-updates';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

const CHECK_EVERY_MS = 5 * 60_000;
/** An update that finishes downloading this soon after launch is applied at once: nobody is mid-task yet. */
const LAUNCH_WINDOW_MS = 12_000;

/**
 * Silent over-the-air updates: nothing is shown to the user. The app looks for an update when it opens
 * and whenever it returns to the front (at most every five minutes) and downloads it in the background.
 * It is applied right away when the app has just opened; later on it is applied the moment the app
 * leaves the screen, so a person is never interrupted in the middle of a purchase or a form.
 * If applying fails, the phone still switches to the update the next time the app is opened from scratch.
 * An update is only accepted when it is signed with the certificate built into the app.
 */
export function UpdateBar() {
  useEffect(() => {
    if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
    const startedAt = Date.now();
    let lastCheck = 0;
    let ready = false;
    let applying = false;
    const apply = () => {
      if (applying) return;
      applying = true;
      Updates.reloadAsync().catch(() => { applying = false; });
    };
    const look = async () => {
      if (ready || Date.now() - lastCheck < CHECK_EVERY_MS) return;
      lastCheck = Date.now();
      try {
        const found = await Updates.checkForUpdateAsync();
        if (!found.isAvailable) return;
        const got = await Updates.fetchUpdateAsync();
        if (!got.isNew) return;
        ready = true;
        if (Date.now() - startedAt < LAUNCH_WINDOW_MS || AppState.currentState !== 'active') apply();
      } catch {
        // No network or no answer from the update server: try again next time.
      }
    };
    look();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') look();
      else if (state === 'background' && ready) apply();
    });
    return () => sub.remove();
  }, []);

  return null;
}
