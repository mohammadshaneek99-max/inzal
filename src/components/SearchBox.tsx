import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, StyleSheet, TextInput, View } from 'react-native';
import { fetchSuggestions, type Suggestion } from '../data/api';
import { categoryKeyFor } from '../data/filters';
import { ar } from '../i18n/ar';
import { t as tx } from '../lib/texts';
import { textStart } from '../lib/rtl';
import { colors, fonts, radius, space } from '../theme';
import { Label, Tap, tick } from './ui';

const kindIcon: Record<Suggestion['kind'], 'search' | 'cube-outline' | 'storefront-outline'> = {
  listing: 'search', metro: 'cube-outline', store: 'storefront-outline',
};

/**
 * The search field with suggestions that appear from the first letter. From the home screen it
 * suggests from every section and from store names; inside a section (`category`, a database slug)
 * only from that section. Picking a store opens it; picking anything else searches for it.
 * The field lights up while focused, and a clear button appears once something is typed.
 */
export function SearchBox({ value, onChangeText, onSubmit, onPick, category, autoFocus, trailing, placeholder }: {
  value: string; onChangeText: (t: string) => void; onSubmit?: (t: string) => void;
  /** What to do with a picked suggestion that isn't a store. Defaults to the global search page. */
  onPick?: (s: Suggestion) => void; category?: string | null; autoFocus?: boolean; trailing?: ReactNode; placeholder?: string;
}) {
  const [focused, setFocused] = useState(false);
  const [list, setList] = useState<Suggestion[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const shown = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const native = Platform.OS !== 'web';

  // Ask for suggestions after a short pause in typing; drop answers to older text.
  useEffect(() => {
    const term = value.trim();
    if (!term || term === picked) { setList([]); return; }
    let live = true;
    const t = setTimeout(() => { fetchSuggestions(term, category).then((r) => { if (live) setList(r); }); }, 140);
    return () => { live = false; clearTimeout(t); };
  }, [value, category, picked]);

  const open = focused && list.length > 0;
  useEffect(() => {
    Animated.timing(shown, { toValue: open ? 1 : 0, duration: open ? 180 : 120, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [open, shown, native]);
  useEffect(() => {
    Animated.timing(glow, { toValue: focused ? 1 : 0, duration: 180, useNativeDriver: false }).start();
  }, [focused, glow]);

  const pick = (s: Suggestion) => {
    setPicked(s.label);
    setList([]);
    if (s.kind === 'store') { router.push(`/store/${s.ref}`); return; }
    onChangeText(s.label);
    if (onPick) onPick(s);
    else {
      // From a section's suggestion on the global search, go into that section with the text.
      const key = categoryKeyFor(s.ref);
      if (!category && key && s.kind === 'metro') router.push(`/category/${key}`);
      else router.push({ pathname: '/search', params: { q: s.label } });
    }
  };

  const term = value.trim();
  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.field, {
        borderColor: glow.interpolate({ inputRange: [0, 1], outputRange: [colors.line, colors.primary] }),
      }]}>
        <Ionicons name="search" size={20} color={focused ? colors.primary : colors.muted} />
        <TextInput value={value} onChangeText={(t) => { setPicked(null); onChangeText(t); }} autoFocus={autoFocus}
          placeholder={tx(placeholder ?? ar.searchPlaceholder)} placeholderTextColor={colors.muted} returnKeyType="search"
          onFocus={() => setFocused(true)} onBlur={() => setTimeout(() => setFocused(false), 150)}
          onSubmitEditing={() => { setList([]); if (term) onSubmit?.(term); }}
          style={styles.input} accessibilityLabel={placeholder ?? ar.searchPlaceholder} autoCorrect={false} />
        {value.length > 0 && (
          <Tap label="امسح" onPress={() => { onChangeText(''); setPicked(null); }} scaleTo={0.8} hitSlop={10} style={styles.clear}>
            <Ionicons name="close" size={14} color={colors.text} />
          </Tap>
        )}
        {trailing}
      </Animated.View>
      {open && (
        <Animated.View style={[styles.list, {
          opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }) }],
        }]} accessibilityRole="menu">
          {list.map((s, i) => (
            <Tap key={`${s.kind}-${s.label}-${i}`} label={s.kind === 'store' ? `متجر ${s.label}` : s.label}
              onPress={() => { tick(); pick(s); }} haptic={false} scaleTo={0.98} style={[styles.row, i > 0 && styles.rowLine]}>
              <View style={[styles.icon, s.kind === 'store' && { backgroundColor: colors.primarySoft }]}>
                <Ionicons name={kindIcon[s.kind]} size={16} color={s.kind === 'store' ? colors.primary : colors.icon} />
              </View>
              <Highlight text={s.label} term={term} />
              <View style={{ flex: 1 }} />
              {s.kind === 'store' && <Label size={11} color={colors.muted}>متجر</Label>}
              <Ionicons name="arrow-up-outline" size={16} color={colors.muted} style={{ transform: [{ rotate: '-45deg' }] }} />
            </Tap>
          ))}
        </Animated.View>
      )}
    </View>
  );
}

/** The typed part in bold yellow, the rest plain. */
function Highlight({ text, term }: { text: string; term: string }) {
  // The word that starts with the typed text (that's how suggestions are matched), else any match.
  const at = !term ? -1 : text.startsWith(term) ? 0 : text.indexOf(` ${term}`) >= 0 ? text.indexOf(` ${term}`) + 1 : text.indexOf(term);
  if (at < 0) return <Label size={15} weight="bold" numberOfLines={1} style={{ flexShrink: 1 }}>{text}</Label>;
  return (
    <Label size={15} weight="bold" numberOfLines={1} style={{ flexShrink: 1 }}>
      {text.slice(0, at)}
      <Label size={15} weight="heavy" color={colors.primary}>{text.slice(at, at + term.length)}</Label>
      {text.slice(at + term.length)}
    </Label>
  );
}

const styles = StyleSheet.create({
  wrap: { zIndex: 10 },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), height: 52, borderRadius: radius.pill,
    backgroundColor: colors.surface, borderWidth: 1.5, paddingHorizontal: space(4),
  },
  input: { flex: 1, minWidth: 0, color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: textStart, outlineStyle: 'none' } as never,
  clear: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  list: {
    marginTop: space(2), borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line,
    paddingVertical: space(1), overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 50, paddingHorizontal: space(4) },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  icon: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
});
