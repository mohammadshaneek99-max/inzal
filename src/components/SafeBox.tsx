import { Component, type ReactNode } from 'react';
import { Platform } from 'react-native';
import * as Updates from 'expo-updates';
import { supabase } from '../lib/supabase';

/** Records a crash (error text and where) for the admins, so it can be fixed without guessing. */
export async function reportCrash(error: unknown, screen: string | null) {
  try {
    if (!supabase || !error) return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    const e = error as { message?: string; stack?: string };
    await supabase.from('client_errors').insert({
      screen: (screen ?? '').slice(0, 200), message: String(e.message ?? error).slice(0, 600),
      stack: String(e.stack ?? '').slice(0, 3000), platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
      app_version: String(Updates.updateId ?? 'embedded').slice(0, 60),
    });
  } catch { /* reporting must never break anything */ }
}

/**
 * Keeps one part of a screen from taking the whole screen down: if what is inside fails to draw,
 * it shows `fallback` (nothing by default), records the error, and the rest of the screen still works.
 */
export class SafeBox extends Component<{ name: string; children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { reportCrash(error, `part:${this.props.name}`); }
  render() { return this.state.failed ? (this.props.fallback ?? null) : this.props.children; }
}
