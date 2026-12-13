import { Settings } from './types';

export type Palette = {
  isDark: boolean;
  bg: string;
  /** Standard card surface */
  card: string;
  /** Raised surface (FAB-adjacent, hero, tab bar) */
  surfaceElevated: string;
  /** Sunken surface (inputs, chip tracks, segmented control) */
  surfaceSunken: string;
  text: string;
  muted: string;
  faint: string;
  border: string;
  accent: string;
  /** Accent at low opacity, for icon badges / tinted cards / active pills */
  accentSoft: string;
  /** Accent at medium opacity, for tinted card borders */
  accentBorder: string;
  onAccent: string;
  inputBg: string;
  danger: string;
  dangerSoft: string;
  success: string;
  switchOff: string;
  shadowOpacity: number;
};

export const ACCENTS = [
  '#2563eb',
  '#0ea5e9',
  '#16a34a',
  '#f59e0b',
  '#ea580c',
  '#dc2626',
  '#db2777',
  '#9333ea',
];

/** Append an alpha channel to a #rrggbb color. */
function alpha(hex: string, a: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}${a}` : hex;
}

export function palette(settings: Settings): Palette {
  const dark = settings.theme === 'dark';
  const accent = settings.accent || '#2563eb';
  if (dark) {
    return {
      isDark: true,
      bg: '#0b0f1a',
      card: '#151c2e',
      surfaceElevated: '#1c2539',
      surfaceSunken: '#0f1524',
      text: '#f4f7ff',
      muted: '#93a0b8',
      faint: '#5c6b87',
      border: '#232e47',
      accent,
      accentSoft: alpha(accent, '26'),
      accentBorder: alpha(accent, '55'),
      onAccent: '#ffffff',
      inputBg: '#0f1524',
      danger: '#f87171',
      dangerSoft: 'rgba(248,113,113,0.14)',
      success: '#4ade80',
      switchOff: '#2b3752',
      shadowOpacity: 0.35,
    };
  }
  return {
    isDark: false,
    bg: '#eef1f8',
    card: '#ffffff',
    surfaceElevated: '#ffffff',
    surfaceSunken: '#e6ebf5',
    text: '#0e1626',
    muted: '#5b6b84',
    faint: '#94a3b8',
    border: '#dde4f0',
    accent,
    accentSoft: alpha(accent, '1a'),
    accentBorder: alpha(accent, '44'),
    onAccent: '#ffffff',
    inputBg: '#eef1f8',
    danger: '#dc2626',
    dangerSoft: 'rgba(220,38,38,0.10)',
    success: '#16a34a',
    switchOff: '#cbd5e1',
    shadowOpacity: 0.08,
  };
}
