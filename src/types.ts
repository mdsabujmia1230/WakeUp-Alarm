export type Alarm = {
  id: string;
  hour: number;
  minute: number;
  label: string;
  days: number[]; // 0=Sun..6=Sat, empty=once
  enabled: boolean;
  mathChallenge: boolean;
  mathDifficulty: 1 | 2 | 3; // easy / medium / hard
  mathCount: number; // 1..5 problems to dismiss
  snoozeIntervalMin: number;
  maxSnoozes: number; // 0 = unlimited
  decreasingSnooze: boolean;
};

export type Settings = {
  vibration: boolean;
  gradualVolume: boolean;
  mathDefault: boolean;
  snoozeIntervalMin: number;
  maxSnoozes: number;
  onboarded: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  vibration: true,
  gradualVolume: true,
  mathDefault: true,
  snoozeIntervalMin: 5,
  maxSnoozes: 3,
  onboarded: false,
};

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const pad = (n: number) => n.toString().padStart(2, '0');

export function normalizeAlarm(raw: Partial<Alarm> & { id: string }): Alarm {
  return {
    id: raw.id,
    hour: Math.min(23, Math.max(0, raw.hour ?? 7)),
    minute: Math.min(59, Math.max(0, raw.minute ?? 0)),
    label: raw.label?.trim() || 'Alarm',
    days: Array.isArray(raw.days) ? raw.days.filter((d) => d >= 0 && d <= 6) : [1, 2, 3, 4, 5],
    enabled: raw.enabled ?? true,
    mathChallenge: raw.mathChallenge ?? true,
    mathDifficulty: raw.mathDifficulty ?? 1,
    mathCount: Math.min(5, Math.max(1, raw.mathCount ?? 1)),
    snoozeIntervalMin: raw.snoozeIntervalMin ?? 5,
    maxSnoozes: raw.maxSnoozes ?? 3,
    decreasingSnooze: raw.decreasingSnooze ?? true,
  };
}

/** Next fire date for an alarm (for display / once alarms). */
export function nextFireDate(alarm: Alarm, from = new Date()): Date {
  for (let add = 0; add < 8; add++) {
    const d = new Date(from);
    d.setDate(d.getDate() + add);
    d.setHours(alarm.hour, alarm.minute, 0, 0);
    if (d.getTime() <= from.getTime()) continue;
    if (alarm.days.length === 0 || alarm.days.includes(d.getDay())) return d;
  }
  const d = new Date(from);
  d.setDate(d.getDate() + 1);
  d.setHours(alarm.hour, alarm.minute, 0, 0);
  return d;
}
