// Design tokens taken from the approved purple mock-up (design 3).
export const colors = {
  bg: '#100C22',
  surface: '#19132F',
  surfaceRaised: '#211A3E',
  surfaceHigh: '#2A2150',
  line: 'rgba(160, 140, 255, 0.16)',
  lineStrong: 'rgba(160, 140, 255, 0.32)',
  primary: '#7C3AED',
  primaryBright: '#8B5CF6',
  primarySoft: 'rgba(124, 58, 237, 0.18)',
  gold: '#F5B82E',
  goldSoft: 'rgba(245, 184, 46, 0.14)',
  success: '#22C55E',
  successSoft: 'rgba(34, 197, 94, 0.12)',
  danger: '#F04B5B',
  dangerSoft: 'rgba(240, 75, 91, 0.12)',
  text: '#FFFFFF',
  textSoft: '#D9D3F5',
  muted: '#9C94C2',
} as const;

export const gradients = {
  primary: ['#8B5CF6', '#6D28D9'] as const,
  hero: ['#2A1B5C', '#140F2B'] as const,
  gold: ['#FCD34D', '#F59E0B'] as const,
};

export const radius = { sm: 10, md: 14, lg: 18, xl: 22, pill: 999 } as const;
export const space = (n: number) => n * 4;

export const fonts = {
  regular: 'Tajawal_500Medium',
  bold: 'Tajawal_700Bold',
  heavy: 'Tajawal_800ExtraBold',
  number: 'Inter_700Bold',
} as const;

export const shadow = {
  glow: {
    shadowColor: '#7C3AED',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
} as const;
