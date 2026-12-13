import { Settings } from './types';

export type Palette = {
  isDark: boolean;
  /** Primary deep background canvas */
  bg: string;
  /** Standard elevated card surface */
  card: string;
  /** Higher surface (modals, floating bars, raised pills) */
  surfaceElevated: string;
  /** Recessed surface (inputs, tracks, inactive pills, segmented wells) */
  surfaceSunken: string;
  /** Primary readable text */
  text: string;
  /** Pure high-contrast hero digits */
  textHero: string;
  /** Secondary descriptive text */
  muted: string;
  /** Tertiary subtle labels & disabled state */
  faint: string;
  /** Hairline border */
  border: string;
  /** Stronger border for interactive controls */
  borderStrong: string;
  /** Primary brand/user accent fill (FAB, switches, active pills) */
  accent: string;
  /** Contrast-checked accent for text/icons on card surfaces */
  accentText: string;
  /** Subtle accent wash for badges, active states, tinted highlights */
  accentSoft: string;
  /** Medium accent border for active surfaces */
  accentBorder: string;
  /** High-contrast foreground on solid accent backgrounds */
  onAccent: string;
  /** Text input fill */
  inputBg: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  switchOff: string;
  shadowOpacity: number;
};

export const ACCENTS = [
  '#2563eb',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#f97316',
  '#ef4444',
  '#ec4899',
  '#8b5cf6',
];

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const s = [r, g, b].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
}

function rgba(hex: string, opacity: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${opacity})`;
}

/** Lift dark-hue accents slightly so text/icons stay crisp on dark cards. */
function accentForText(hex: string, isDark: boolean): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const lum = relativeLuminance(rgb[0], rgb[1], rgb[2]);
  if (isDark && lum < 0.28) {
    const t = 0.34;
    return toHex(
      rgb[0] + (255 - rgb[0]) * t,
      rgb[1] + (255 - rgb[1]) * t,
      rgb[2] + (255 - rgb[2]) * t,
    );
  }
  if (!isDark && lum > 0.42) {
    const t = 0.28;
    return toHex(rgb[0] * (1 - t), rgb[1] * (1 - t), rgb[2] * (1 - t));
  }
  return hex;
}

function contrastOn(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return '#ffffff';
  const lum = relativeLuminance(rgb[0], rgb[1], rgb[2]);
  return lum > 0.46 ? '#0B0E14' : '#ffffff';
}

export function palette(settings: Settings): Palette {
  const dark = settings.theme !== 'light';
  const accent = settings.accent || '#2563eb';
  const accentText = accentForText(accent, dark);
  const onAccent = contrastOn(accent);

  if (dark) {
    return {
      isDark: true,
      bg: '#0B0E14',
      card: '#131823',
      surfaceElevated: '#1A2130',
      surfaceSunken: '#0E121A',
      text: '#EFF3FA',
      textHero: '#FFFFFF',
      muted: '#8D99AE',
      faint: '#67748B',
      border: 'rgba(255, 255, 255, 0.10)',
      borderStrong: 'rgba(255, 255, 255, 0.18)',
      accent,
      accentText,
      accentSoft: rgba(accent, 0.15),
      accentBorder: rgba(accent, 0.34),
      onAccent,
      inputBg: '#0E121A',
      danger: '#F26464',
      dangerSoft: 'rgba(242, 100, 100, 0.14)',
      success: '#34D399',
      successSoft: 'rgba(52, 211, 153, 0.14)',
      switchOff: '#252E40',
      shadowOpacity: 0.22,
    };
  }

  return {
    isDark: false,
    bg: '#EEF1F7',
    card: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceSunken: '#E7ECF4',
    text: '#0F172A',
    textHero: '#090D16',
    muted: '#536179',
    faint: '#8B98AE',
    border: 'rgba(15, 23, 42, 0.12)',
    borderStrong: 'rgba(15, 23, 42, 0.20)',
    accent,
    accentText,
    accentSoft: rgba(accent, 0.11),
    accentBorder: rgba(accent, 0.28),
    onAccent,
    inputBg: '#EFF2F8',
    danger: '#DC2626',
    dangerSoft: 'rgba(220, 38, 38, 0.10)',
    success: '#059669',
    successSoft: 'rgba(5, 150, 105, 0.12)',
    switchOff: '#CBD5E1',
    shadowOpacity: 0.05,
  };
}
