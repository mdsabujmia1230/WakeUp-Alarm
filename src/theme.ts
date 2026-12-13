import { Settings } from './types';

export type Palette = {
  bg: string; card: string; text: string; muted: string; border: string;
  accent: string; onAccent: string; inputBg: string; danger: string;
};

export const ACCENTS = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#db2777'];

export function palette(settings: Settings): Palette {
  const dark = settings.theme === 'dark';
  return {
    bg: dark ? '#0f172a' : '#ffffff',
    card: dark ? '#1e293b' : '#ffffff',
    text: dark ? '#f1f5f9' : '#111827',
    muted: dark ? '#94a3b8' : '#666666',
    border: dark ? '#334155' : '#eeeeee',
    accent: settings.accent || '#2563eb',
    onAccent: '#ffffff',
    inputBg: dark ? '#1e293b' : '#ffffff',
    danger: '#dc2626',
  };
}
