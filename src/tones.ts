import { Alarm, RingtoneId } from './types';

export const BUNDLED_TONES: { id: RingtoneId; name: string; source: number }[] = [
  { id: 'alarm', name: 'Classic Alarm', source: require('../assets/alarm.wav') },
  { id: 'bell', name: 'Bell', source: require('../assets/tone_bell.wav') },
  { id: 'gentle', name: 'Gentle Wake', source: require('../assets/tone_gentle.wav') },
  { id: 'urgent', name: 'Urgent', source: require('../assets/tone_urgent.wav') },
];

export const RINGTONE_OPTIONS: { id: RingtoneId; name: string }[] = [
  ...BUNDLED_TONES.map((t) => ({ id: t.id, name: t.name })),
  { id: 'random', name: 'Random tone' },
  { id: 'custom', name: 'My music file…' },
  { id: 'none', name: 'None (vibration only)' },
];

/** Resolve what to play for an alarm. Returns null for vibration-only. */
export function toneSourceFor(alarm: Alarm): number | { uri: string } | null {
  if (alarm.ringtone === 'none') return null;
  if (alarm.ringtone === 'custom' && alarm.customToneUri) return { uri: alarm.customToneUri };
  if (alarm.ringtone === 'random') {
    return BUNDLED_TONES[Math.floor(Math.random() * BUNDLED_TONES.length)].source;
  }
  return BUNDLED_TONES.find((t) => t.id === alarm.ringtone)?.source ?? BUNDLED_TONES[0].source;
}

export function toneNameFor(alarm: Alarm): string {
  if (alarm.ringtone === 'custom') return alarm.customToneName || 'My music';
  return RINGTONE_OPTIONS.find((t) => t.id === alarm.ringtone)?.name ?? 'Classic Alarm';
}
