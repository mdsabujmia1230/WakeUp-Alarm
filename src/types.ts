export type ChallengeType = 'none' | 'math' | 'password' | 'qr' | 'shake';
export type RingtoneId = 'alarm' | 'bell' | 'gentle' | 'urgent' | 'custom' | 'random' | 'none';

export type Alarm = {
  id: string;
  hour: number;
  minute: number;
  label: string;
  days: number[]; // 0=Sun..6=Sat, empty=once
  enabled: boolean;
  mathChallenge: boolean; // legacy, migrated to challengeType
  mathDifficulty: 1 | 2 | 3;
  mathCount: number;
  snoozeIntervalMin: number;
  maxSnoozes: number; // 0 = unlimited
  decreasingSnooze: boolean;
  challengeType: ChallengeType;
  password: string; // for password challenge (shown text if empty = random)
  qrCode: string; // saved QR/barcode data for QR challenge
  shakeCount: number; // shakes needed
  ringtone: RingtoneId;
  customToneUri: string;
  customToneName: string;
  wakeUpCheckMin: number; // 0 = off, else minutes after dismiss
  quick: boolean; // created via quick/nap alarm
};

export type ReminderRepeat = 'once' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type Reminder = {
  id: string;
  title: string;
  icon: string;
  dateISO: string; // first/next occurrence base
  repeat: ReminderRepeat;
  ringtone: RingtoneId;
  enabled: boolean;
};

export type ThemeMode = 'light' | 'dark';
export type Settings = {
  vibration: boolean;
  gradualVolume: boolean;
  mathDefault: boolean;
  snoozeIntervalMin: number;
  maxSnoozes: number;
  onboarded: boolean;
  theme: ThemeMode;
  accent: string;
  upcomingNotification: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  vibration: true,
  gradualVolume: true,
  mathDefault: true,
  snoozeIntervalMin: 5,
  maxSnoozes: 3,
  onboarded: false,
  theme: 'light',
  accent: '#2563eb',
  upcomingNotification: true,
};

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const pad = (n: number) => n.toString().padStart(2, '0');

export function normalizeAlarm(raw: Partial<Alarm> & { id: string }): Alarm {
  const challengeType: ChallengeType =
    raw.challengeType ?? (raw.mathChallenge === false ? 'none' : 'math');
  return {
    id: raw.id,
    hour: Math.min(23, Math.max(0, raw.hour ?? 7)),
    minute: Math.min(59, Math.max(0, raw.minute ?? 0)),
    label: raw.label?.trim() || 'Alarm',
    days: Array.isArray(raw.days) ? raw.days.filter((d) => d >= 0 && d <= 6) : [1, 2, 3, 4, 5],
    enabled: raw.enabled ?? true,
    mathChallenge: challengeType === 'math',
    mathDifficulty: raw.mathDifficulty ?? 1,
    mathCount: Math.min(5, Math.max(1, raw.mathCount ?? 1)),
    snoozeIntervalMin: raw.snoozeIntervalMin ?? 5,
    maxSnoozes: raw.maxSnoozes ?? 3,
    decreasingSnooze: raw.decreasingSnooze ?? true,
    challengeType,
    password: (raw.password ?? '').slice(0, 10),
    qrCode: raw.qrCode ?? '',
    shakeCount: Math.min(50, Math.max(3, raw.shakeCount ?? 10)),
    ringtone: raw.ringtone ?? 'alarm',
    customToneUri: raw.customToneUri ?? '',
    customToneName: raw.customToneName ?? '',
    wakeUpCheckMin: raw.wakeUpCheckMin ?? 0,
    quick: raw.quick ?? false,
  };
}

export function normalizeReminder(raw: Partial<Reminder> & { id: string }): Reminder {
  return {
    id: raw.id,
    title: raw.title?.trim() || 'Reminder',
    icon: raw.icon || '🔔',
    dateISO: raw.dateISO || new Date().toISOString(),
    repeat: raw.repeat ?? 'once',
    ringtone: raw.ringtone ?? 'bell',
    enabled: raw.enabled ?? true,
  };
}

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

export function nextReminderDate(r: Reminder, from = new Date()): Date {
  let d = new Date(r.dateISO);
  if (isNaN(d.getTime())) d = new Date();
  if (d.getTime() > from.getTime()) return d;
  // advance until future
  for (let i = 0; i < 10000 && d.getTime() <= from.getTime(); i++) {
    if (r.repeat === 'hourly') d = new Date(d.getTime() + 3600_000);
    else if (r.repeat === 'daily') d.setDate(d.getDate() + 1);
    else if (r.repeat === 'weekly') d.setDate(d.getDate() + 7);
    else if (r.repeat === 'monthly') d.setMonth(d.getMonth() + 1);
    else if (r.repeat === 'yearly') d.setFullYear(d.getFullYear() + 1);
    else break;
  }
  return d;
}
