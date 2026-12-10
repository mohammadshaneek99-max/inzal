// Design tokens taken from the approved mock-up (ChatGPT round, 2026-12-10).
export const colors = {
  bg: '#0D0920',
  bgTop: '#1A1040',
  surface: '#161130',
  surfaceRaised: '#1E1740',
  surfaceHigh: '#2A2150',
  line: 'rgba(150, 120, 255, 0.14)',
  lineStrong: 'rgba(150, 120, 255, 0.34)',
  primary: '#7C3AED',
  primaryBright: '#8B5CF6',
  primarySoft: 'rgba(124, 58, 237, 0.20)',
  gold: '#F7B731',
  goldSoft: 'rgba(247, 183, 49, 0.14)',
  success: '#22C55E',
  successSoft: 'rgba(34, 197, 94, 0.14)',
  danger: '#F04B5B',
  dangerSoft: 'rgba(240, 75, 91, 0.14)',
  warn: '#F5A524',
  warnSoft: 'rgba(245, 165, 36, 0.10)',
  text: '#FFFFFF',
  textSoft: '#D9D3F5',
  muted: '#8F87B5',
} as const;

export const gradients = {
  primary: ['#8B5CF6', '#6D28D9'] as const,
  screen: ['#1A1040', '#0D0920'] as const,
  card: ['#1F1744', '#151030'] as const,
  gold: ['#FFD25E', '#F2A516'] as const,
};

export const radius = { sm: 10, md: 14, lg: 18, xl: 22, pill: 999 } as const;
export const space = (n: number) => n * 4;

export const fonts = {
  regular: 'Tajawal_500Medium',
  bold: 'Tajawal_700Bold',
  heavy: 'Tajawal_800ExtraBold',
  number: 'Inter_700Bold',
  /** Heavy condensed digits for game-style emblems (collection level). */
  emblem: 'BarlowCondensed_900Black',
} as const;

export const shadow = {
  glow: {
    shadowColor: '#7C3AED',
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  gold: {
    shadowColor: '#F7B731',
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
} as const;
