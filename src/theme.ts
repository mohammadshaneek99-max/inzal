// Design tokens: graphite + PUBG yellow (research round, 2026-12-11).
// Flat surfaces, one accent, no glow and no gradients in the interface; depth comes from a
// slightly lighter surface. Yellow fills only the main action and the active tab.
export const colors = {
  bg: '#0E0F11',
  bgTop: '#0E0F11',
  surface: '#17191C',
  surfaceRaised: '#202327',
  surfaceHigh: '#2A2E33',
  line: '#2B2F34',
  lineStrong: '#3A3F46',
  primary: '#F5B31B',
  primaryBright: '#F5B31B',
  primaryPressed: '#D9990F',
  primarySoft: 'rgba(245, 179, 27, 0.14)',
  onPrimary: '#14110A',
  gold: '#F3D08A',
  goldSoft: 'rgba(243, 208, 138, 0.12)',
  success: '#34C77B',
  successSoft: 'rgba(52, 199, 123, 0.14)',
  danger: '#FF5A52',
  dangerSoft: 'rgba(255, 90, 82, 0.14)',
  warn: '#FF8A3D',
  warnSoft: 'rgba(255, 138, 61, 0.10)',
  text: '#F5F5F2',
  textSoft: '#A9ADB3',
  muted: '#7D838B',
  /** Line icons that decorate a row or a field. */
  icon: '#C7CBD1',
  tabBar: '#121416',
  /** Dark veil over photos (offer timers, sold items). */
  scrim: 'rgba(14, 15, 17, 0.6)',
} as const;

export const gradients = {
  primary: [colors.primary, colors.primary] as const,
  screen: [colors.bg, colors.bg] as const,
  card: [colors.surface, colors.surface] as const,
  gold: [colors.primary, colors.primary] as const,
};

export const radius = { sm: 10, md: 12, lg: 16, xl: 24, pill: 999 } as const;
export const space = (n: number) => n * 4;

export const fonts = {
  regular: 'Tajawal_500Medium',
  bold: 'Tajawal_700Bold',
  heavy: 'Tajawal_800ExtraBold',
  number: 'Inter_700Bold',
} as const;

const none = { shadowColor: 'transparent', shadowOpacity: 0, shadowRadius: 0, shadowOffset: { width: 0, height: 0 }, elevation: 0 };
export const shadow = { glow: none, gold: none } as const;

/** Motion, in milliseconds: short presses, native-length screen moves. */
export const motion = { pressScale: 0.97, pressIn: 120, pressOut: 200, fade: 200 } as const;
