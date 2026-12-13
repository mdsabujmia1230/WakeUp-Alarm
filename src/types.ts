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
  theme: 'dark',
  accent: '#2563eb',
  upcomingNotification: true,
};

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const pad = (n: number) => n.toString().padStart(2, '0');

const CHALLENGE_TYPES: ChallengeType[] = ['none', 'math', 'password', 'qr', 'shake'];
const RINGTONE_IDS: RingtoneId[] = ['alarm', 'bell', 'gentle', 'urgent', 'custom', 'random', 'none'];
const clampInt = (v: number | undefined, min: number, max: number, fallback: number) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v as number))) : fallback;

export function normalizeAlarm(raw: Partial<Alarm> & { id: string }): Alarm {
  const challengeType: ChallengeType =
    raw.challengeType && CHALLENGE_TYPES.includes(raw.challengeType)
      ? raw.challengeType
      : raw.mathChallenge === false
        ? 'none'
        : 'math';
  return {
    id: raw.id,
    hour: clampInt(raw.hour, 0, 23, 7),
    minute: clampInt(raw.minute, 0, 59, 0),
    label: typeof raw.label === 'string' ? raw.label.trim() || 'Alarm' : 'Alarm',
    days: Array.isArray(raw.days)
      ? [...new Set(raw.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
      : [1, 2, 3, 4, 5],
    enabled: raw.enabled ?? true,
    mathChallenge: challengeType === 'math',
    mathDifficulty: clampInt(raw.mathDifficulty, 1, 3, 1) as 1 | 2 | 3,
    mathCount: clampInt(raw.mathCount, 1, 5, 1),
    snoozeIntervalMin: clampInt(raw.snoozeIntervalMin, 1, 60, 5),
    maxSnoozes: clampInt(raw.maxSnoozes, 0, 20, 3),
    decreasingSnooze: raw.decreasingSnooze ?? true,
    challengeType,
    password: typeof raw.password === 'string' ? raw.password.slice(0, 10) : '',
    qrCode: typeof raw.qrCode === 'string' ? raw.qrCode : '',
    shakeCount: clampInt(raw.shakeCount, 3, 50, 10),
    ringtone: raw.ringtone && RINGTONE_IDS.includes(raw.ringtone) ? raw.ringtone : 'alarm',
    customToneUri: typeof raw.customToneUri === 'string' ? raw.customToneUri : '',
    customToneName: typeof raw.customToneName === 'string' ? raw.customToneName : '',
    wakeUpCheckMin: clampInt(raw.wakeUpCheckMin, 0, 120, 0),
    quick: raw.quick ?? false,
  };
}

export function normalizeSettings(raw: Partial<Settings> | null | undefined): Settings {
  const s = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  return {
    vibration: s.vibration !== false,
    gradualVolume: s.gradualVolume !== false,
    mathDefault: s.mathDefault !== false,
    snoozeIntervalMin: clampInt(s.snoozeIntervalMin, 1, 60, DEFAULT_SETTINGS.snoozeIntervalMin),
    maxSnoozes: clampInt(s.maxSnoozes, 0, 20, DEFAULT_SETTINGS.maxSnoozes),
    onboarded: s.onboarded === true,
    // Fresh installs (and any corrupt value) default to dark.
    theme: s.theme === 'light' ? 'light' : 'dark',
    accent: typeof s.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.accent) ? s.accent : DEFAULT_SETTINGS.accent,
    upcomingNotification: s.upcomingNotification !== false,
  };
}

const REMINDER_REPEATS: ReminderRepeat[] = ['once', 'hourly', 'daily', 'weekly', 'monthly', 'yearly'];

export function normalizeReminder(raw: Partial<Reminder> & { id: string }): Reminder {
  const date = raw.dateISO ? new Date(raw.dateISO) : null;
  return {
    id: raw.id,
    title: typeof raw.title === 'string' ? raw.title.trim() || 'Reminder' : 'Reminder',
    icon: typeof raw.icon === 'string' && raw.icon ? raw.icon : '🔔',
    dateISO: date && !isNaN(date.getTime()) ? date.toISOString() : new Date().toISOString(),
    repeat: raw.repeat && REMINDER_REPEATS.includes(raw.repeat) ? raw.repeat : 'once',
    ringtone: raw.ringtone && RINGTONE_IDS.includes(raw.ringtone) ? raw.ringtone : 'bell',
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

/** Add months keeping the anchor day, clamped to the target month's length
 *  (Jan 31 + 1mo = Feb 28, + 2mo = Mar 31 again — no drift). */
function addMonthsClamped(base: Date, months: number): Date {
  const d = new Date(base);
  const day = base.getDate();
  d.setDate(1);
  d.setMonth(base.getMonth() + months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

export function nextReminderDate(r: Reminder, from = new Date()): Date {
  const base = new Date(r.dateISO);
  if (isNaN(base.getTime())) return new Date(from.getTime() + 60_000);
  if (base.getTime() > from.getTime() || r.repeat === 'once') return base;

  if (r.repeat === 'hourly') {
    const hours = Math.ceil((from.getTime() - base.getTime() + 1) / 3600_000);
    return new Date(base.getTime() + hours * 3600_000);
  }
  if (r.repeat === 'daily' || r.repeat === 'weekly') {
    const stepDays = r.repeat === 'daily' ? 1 : 7;
    const d = new Date(base);
    // Jump close arithmetically, then step (keeps wall-clock time across DST).
    const approx = Math.floor((from.getTime() - base.getTime()) / (stepDays * 86400_000));
    if (approx > 0) d.setDate(d.getDate() + approx * stepDays);
    while (d.getTime() <= from.getTime()) d.setDate(d.getDate() + stepDays);
    return d;
  }
  // monthly / yearly: anchored on the original day-of-month.
  const stepMonths = r.repeat === 'monthly' ? 1 : 12;
  let k =
    Math.floor(
      ((from.getFullYear() - base.getFullYear()) * 12 + (from.getMonth() - base.getMonth())) /
        stepMonths,
    ) - 1;
  if (k < 0) k = 0;
  let d = addMonthsClamped(base, k * stepMonths);
  while (d.getTime() <= from.getTime()) {
    k += 1;
    d = addMonthsClamped(base, k * stepMonths);
  }
  return d;
}
