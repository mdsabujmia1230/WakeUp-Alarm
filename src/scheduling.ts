import * as Notifications from 'expo-notifications';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  AndroidNotificationPriority,
  AndroidNotificationVisibility,
} from 'expo-notifications';
import { Platform } from 'react-native';
import { Alarm, Reminder, RingtoneId, nextFireDate, nextReminderDate, pad } from './types';

export const ALARM_CHANNEL = 'alarms';
export const TIMER_CHANNEL = 'timers';

/**
 * All scheduling mutations run through one queue. Without it, a resync
 * (cancel-all + reschedule) racing a snooze/wake-up schedule could cancel
 * the notification that was just created, and two rapid resyncs could
 * cancel each other's freshly scheduled alarms.
 */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const kind = (notification.request.content.data as { kind?: string } | undefined)?.kind;
    // Timers finish with in-app sound/vibration (Timer screen stays mounted),
    // so a foreground banner + channel sound would double up.
    if (kind === 'timer') {
      return {
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      };
    }
    return {
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    };
  },
});

/** Bundled tone -> notification sound file. Custom files can't be a
 *  notification sound (must be bundled), so they fall back to classic;
 *  the in-app ringing screen still plays the custom file. */
const TONE_FILES: Partial<Record<RingtoneId, string>> = {
  alarm: 'alarm.wav',
  bell: 'tone_bell.wav',
  gentle: 'tone_gentle.wav',
  urgent: 'tone_urgent.wav',
};
const TONE_NAMES: Partial<Record<RingtoneId, string>> = {
  bell: 'Bell',
  gentle: 'Gentle Wake',
  urgent: 'Urgent',
};

function toneFile(ringtone: RingtoneId): string | null {
  if (ringtone === 'none') return null;
  if (ringtone === 'random') {
    const files = Object.values(TONE_FILES);
    return files[Math.floor(Math.random() * files.length)];
  }
  return TONE_FILES[ringtone] ?? 'alarm.wav';
}

/** Android plays the channel's sound, so each tone needs its own channel. */
function channelFor(prefix: 'alarms' | 'reminders', ringtone: RingtoneId): string {
  if (ringtone === 'none') return `${prefix}-silent`;
  if (ringtone === 'bell' || ringtone === 'gentle' || ringtone === 'urgent') {
    return `${prefix}-${ringtone}`;
  }
  return prefix; // classic / custom / random use the base channel
}

export async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  const alarmAudio = {
    usage: AndroidAudioUsage.ALARM,
    contentType: AndroidAudioContentType.SONIFICATION,
  };
  const variants: { suffix: string; label: string; sound: string | null }[] = [
    { suffix: '', label: '', sound: 'alarm.wav' },
    { suffix: '-bell', label: ` · ${TONE_NAMES.bell}`, sound: 'tone_bell.wav' },
    { suffix: '-gentle', label: ` · ${TONE_NAMES.gentle}`, sound: 'tone_gentle.wav' },
    { suffix: '-urgent', label: ` · ${TONE_NAMES.urgent}`, sound: 'tone_urgent.wav' },
    { suffix: '-silent', label: ' · Vibration only', sound: null },
  ];
  for (const v of variants) {
    await Notifications.setNotificationChannelAsync(`${ALARM_CHANNEL}${v.suffix}`, {
      name: `Alarms${v.label}`,
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 500, 250, 500, 250, 500],
      sound: v.sound,
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
      bypassDnd: true,
      audioAttributes: alarmAudio,
    });
    await Notifications.setNotificationChannelAsync(`reminders${v.suffix}`, {
      name: `Reminders${v.label}`,
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 300, 200, 300],
      sound: v.sound,
      audioAttributes: alarmAudio,
    });
  }
  await Notifications.setNotificationChannelAsync(TIMER_CHANNEL, {
    name: 'Timers',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 300, 200, 300],
    sound: 'alarm.wav',
    audioAttributes: alarmAudio,
  });
}

export async function ensureCategory() {
  await Notifications.setNotificationCategoryAsync('alarm', [
    { identifier: 'snooze', buttonTitle: 'Snooze', options: { opensAppToForeground: false } },
    { identifier: 'dismiss', buttonTitle: 'Dismiss', options: { opensAppToForeground: true } },
  ]);
  await Notifications.setNotificationCategoryAsync('upcoming', [
    { identifier: 'dismiss-upcoming', buttonTitle: 'Dismiss this alarm', options: { opensAppToForeground: false } },
  ]);
  await Notifications.setNotificationCategoryAsync('wakeup-check', [
    { identifier: 'awake', buttonTitle: "I'm awake", options: { opensAppToForeground: false } },
  ]);
}

function alarmContent(alarm: Alarm, snoozeCount: number, wakeUpReRing = false) {
  const sound = toneFile(alarm.ringtone);
  return {
    title: `⏰ ${alarm.label}`,
    body: `${pad(alarm.hour)}:${pad(alarm.minute)} — tap to open WakeUp Alarm`,
    sound: sound ?? (false as const),
    sticky: true,
    autoDismiss: false,
    priority: AndroidNotificationPriority.MAX,
    categoryIdentifier: 'alarm',
    interruptionLevel: 'timeSensitive' as const,
    data: { kind: 'alarm', alarmId: alarm.id, snoozeCount, wakeUpReRing },
  };
}

/**
 * (Re)schedule every enabled alarm. Repeat alarms use WEEKLY triggers
 * (one per selected day, or DAILY for all 7); once alarms use a DATE trigger.
 * Android uses delivery:'alarmClock' (setAlarmClock) so Doze/OEM battery
 * saving cannot defer it, given the exact-alarm permission.
 *
 * Only regular/upcoming identifiers are cancelled here — a pending snooze
 * or wake-up re-ring must survive resyncs (toggling another alarm, changing
 * a setting). Snoozes of disabled/deleted alarms and wake-up re-rings of
 * deleted alarms are cleaned up explicitly.
 */
export function syncAlarmSchedules(alarms: Alarm[], upcomingEnabled = true) {
  return enqueue(async () => {
    await ensureChannels();
    const byId = new Map(alarms.map((a) => [a.id, a]));
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      const id = n.identifier;
      // Snooze/wake-up first: "...-snooze-1" would also match the weekly pattern.
      const snooze = /^alarm-(.+)-snooze-\d+$/.exec(id);
      if (snooze) {
        const owner = byId.get(snooze[1]);
        if (!owner || !owner.enabled) await Notifications.cancelScheduledNotificationAsync(id);
        continue;
      }
      const rering = /^alarm-(.+)-wakeup-rering$/.exec(id);
      if (rering) {
        if (!byId.has(rering[1])) {
          await Notifications.cancelScheduledNotificationAsync(id);
          await Notifications.cancelScheduledNotificationAsync(`wakeup-check-${rering[1]}`);
        }
        continue;
      }
      if (/^upcoming-/.test(id) || /^alarm-.+-(daily|once|[0-6])$/.test(id)) {
        await Notifications.cancelScheduledNotificationAsync(id);
      }
    }
    for (const alarm of alarms) {
      if (!alarm.enabled) continue;
      const content = alarmContent(alarm, 0);
      const channelId = channelFor('alarms', alarm.ringtone);
      if (alarm.days.length === 7) {
        await Notifications.scheduleNotificationAsync({
          identifier: `alarm-${alarm.id}-daily`,
          content,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour: alarm.hour,
            minute: alarm.minute,
            channelId,
            delivery: 'alarmClock',
          },
        });
      } else if (alarm.days.length > 0) {
        for (const day of alarm.days) {
          await Notifications.scheduleNotificationAsync({
            identifier: `alarm-${alarm.id}-${day}`,
            content,
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
              weekday: day + 1, // 1=Sunday
              hour: alarm.hour,
              minute: alarm.minute,
              channelId,
              delivery: 'alarmClock',
            },
          });
        }
      } else {
        await Notifications.scheduleNotificationAsync({
          identifier: `alarm-${alarm.id}-once`,
          content,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: nextFireDate(alarm),
            channelId,
            delivery: 'alarmClock',
          },
        });
      }
      // Upcoming-alarm notification 30 min before next fire, with dismiss action.
      if (upcomingEnabled) {
        const fire = nextFireDate(alarm);
        const warnAt = new Date(fire.getTime() - 30 * 60_000);
        if (warnAt.getTime() > Date.now()) {
          await Notifications.scheduleNotificationAsync({
            identifier: `upcoming-${alarm.id}`,
            content: {
              title: `Upcoming alarm ${pad(alarm.hour)}:${pad(alarm.minute)}`,
              body: `${alarm.label} rings in 30 minutes. Dismiss it now if you are already up.`,
              categoryIdentifier: 'upcoming',
              data: { kind: 'upcoming', alarmId: alarm.id },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: warnAt,
              channelId: TIMER_CHANNEL,
            },
          });
        }
      }
    }
  });
}

/**
 * Snooze: one-off DATE trigger. `snoozeCount` is the count AFTER this
 * snooze (1 for the first), matching what the ringing screen displays:
 * decreasing snooze gives base, base/2, base/3, … (min 1 minute).
 */
export function scheduleSnooze(alarm: Alarm, snoozeCount: number) {
  return enqueue(async () => {
    const base = alarm.snoozeIntervalMin;
    const minutes = alarm.decreasingSnooze
      ? Math.max(1, Math.round(base / Math.max(1, snoozeCount)))
      : base;
    const date = new Date(Date.now() + minutes * 60_000);
    await Notifications.scheduleNotificationAsync({
      identifier: `alarm-${alarm.id}-snooze-${snoozeCount}`,
      content: alarmContent(alarm, snoozeCount),
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date,
        channelId: channelFor('alarms', alarm.ringtone),
        delivery: 'alarmClock',
      },
    });
    return minutes;
  });
}

export function scheduleTimerNotification(id: string, label: string, seconds: number) {
  return enqueue(async () => {
    await ensureChannels();
    await Notifications.scheduleNotificationAsync({
      identifier: `timer-${id}`,
      content: {
        title: `⏱️ ${label}`,
        body: 'Timer finished',
        sound: 'alarm.wav',
        priority: AndroidNotificationPriority.HIGH,
        data: { kind: 'timer', timerId: id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(1, Math.round(seconds)),
        channelId: TIMER_CHANNEL,
      },
    });
  });
}

export function cancelTimerNotification(id: string) {
  return enqueue(() => Notifications.cancelScheduledNotificationAsync(`timer-${id}`));
}

/** Wake-up check: after dismiss, ask "are you awake?" in X minutes.
 *  If the user taps "I'm awake" we cancel the re-ring; otherwise the
 *  alarm rings again 2 minutes after the check. */
export function scheduleWakeUpCheck(alarm: Alarm) {
  return enqueue(async () => {
    if (!alarm.wakeUpCheckMin) return;
    const checkAt = new Date(Date.now() + alarm.wakeUpCheckMin * 60_000);
    await Notifications.scheduleNotificationAsync({
      identifier: `wakeup-check-${alarm.id}`,
      content: {
        title: 'Wake-up check',
        body: `Are you awake? Tap "I'm awake" or ${alarm.label} will ring again.`,
        categoryIdentifier: 'wakeup-check',
        data: { kind: 'wakeup-check', alarmId: alarm.id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: checkAt,
        channelId: TIMER_CHANNEL,
      },
    });
    await Notifications.scheduleNotificationAsync({
      identifier: `alarm-${alarm.id}-wakeup-rering`,
      content: alarmContent(alarm, 0, true),
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(checkAt.getTime() + 2 * 60_000),
        channelId: channelFor('alarms', alarm.ringtone),
        delivery: 'alarmClock',
      },
    });
  });
}

export function cancelWakeUpReRing(alarmId: string) {
  return enqueue(async () => {
    await Notifications.cancelScheduledNotificationAsync(`alarm-${alarmId}-wakeup-rering`);
    await Notifications.cancelScheduledNotificationAsync(`wakeup-check-${alarmId}`);
    // Also clear the already-delivered check notification from the tray.
    await Notifications.dismissNotificationAsync(`wakeup-check-${alarmId}`).catch(() => {});
  });
}

/**
 * Reminders. Daily uses a repeating DAILY trigger. Other repeats schedule
 * the next few occurrences as DATE triggers (aligned to the chosen time —
 * an hourly TIME_INTERVAL trigger would drift to whenever the app last
 * synced), resynced on app open and whenever reminders change.
 */
export function syncReminderSchedules(reminders: Reminder[]) {
  return enqueue(async () => {
    await ensureChannels();
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      const kind = (n.content.data as { kind?: string } | undefined)?.kind;
      if (kind === 'reminder') await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
    for (const r of reminders) {
      if (!r.enabled) continue;
      const next = nextReminderDate(r);
      if (next.getTime() <= Date.now()) continue; // past once-reminder
      const sound = toneFile(r.ringtone);
      const content = {
        title: `${r.icon} ${r.title}`,
        body: 'Reminder from WakeUp Alarm',
        sound: sound ?? (false as const),
        priority: AndroidNotificationPriority.HIGH,
        data: { kind: 'reminder', reminderId: r.id },
      };
      const channelId = channelFor('reminders', r.ringtone);
      if (r.repeat === 'daily') {
        await Notifications.scheduleNotificationAsync({
          identifier: `reminder-${r.id}`,
          content,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour: next.getHours(),
            minute: next.getMinutes(),
            channelId,
          },
        });
      } else {
        const occurrences = r.repeat === 'once' ? 1 : 6;
        let occurrence = next;
        for (let i = 0; i < occurrences; i++) {
          await Notifications.scheduleNotificationAsync({
            identifier: i === 0 ? `reminder-${r.id}` : `reminder-${r.id}-${i}`,
            content,
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: occurrence,
              channelId,
            },
          });
          occurrence = nextReminderDate(r, occurrence);
        }
      }
    }
  });
}
