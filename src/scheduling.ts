import * as Notifications from 'expo-notifications';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  AndroidNotificationPriority,
  AndroidNotificationVisibility,
} from 'expo-notifications';
import { Platform } from 'react-native';
import { Alarm, Reminder, nextFireDate, nextReminderDate, pad } from './types';

export const ALARM_CHANNEL = 'alarms';
export const TIMER_CHANNEL = 'timers';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ALARM_CHANNEL, {
    name: 'Alarms',
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 500, 250, 500, 250, 500],
    sound: 'alarm.wav',
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    bypassDnd: true,
    audioAttributes: {
      usage: AndroidAudioUsage.ALARM,
      contentType: AndroidAudioContentType.SONIFICATION,
    },
  });
  await Notifications.setNotificationChannelAsync(TIMER_CHANNEL, {
    name: 'Timers',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 300, 200, 300],
    sound: 'alarm.wav',
    audioAttributes: {
      usage: AndroidAudioUsage.ALARM,
      contentType: AndroidAudioContentType.SONIFICATION,
    },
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

function alarmContent(alarm: Alarm, snoozeCount: number) {
  return {
    title: `⏰ ${alarm.label}`,
    body: `${pad(alarm.hour)}:${pad(alarm.minute)} — tap to open WakeUp Alarm`,
    sound: 'alarm.wav' as const,
    sticky: true,
    autoDismiss: false,
    priority: AndroidNotificationPriority.MAX,
    categoryIdentifier: 'alarm',
    interruptionLevel: 'timeSensitive' as const,
    data: { kind: 'alarm', alarmId: alarm.id, snoozeCount },
  };
}

/**
 * (Re)schedule every enabled alarm. Repeat alarms use WEEKLY triggers
 * (one per selected day, or DAILY for all 7); once alarms use a DATE trigger.
 * Android uses delivery:'alarmClock' (setAlarmClock) so Doze/OEM battery
 * saving cannot defer it, given the exact-alarm permission.
 */
export async function syncAlarmSchedules(alarms: Alarm[], upcomingEnabled = true) {
  await ensureChannels();
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled) {
    const kind = (n.content.data as { kind?: string } | undefined)?.kind;
    if (kind === 'alarm' || kind === 'upcoming') await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
  for (const alarm of alarms) {
    if (!alarm.enabled) continue;
    const content = alarmContent(alarm, 0);
    if (alarm.days.length === 7) {
      await Notifications.scheduleNotificationAsync({
        identifier: `alarm-${alarm.id}-daily`,
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: alarm.hour,
          minute: alarm.minute,
          channelId: ALARM_CHANNEL,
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
            channelId: ALARM_CHANNEL,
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
          channelId: ALARM_CHANNEL,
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
}

/** Snooze: one-off DATE trigger. Interval shrinks each snooze if enabled. */
export async function scheduleSnooze(alarm: Alarm, snoozeCount: number) {
  const base = alarm.snoozeIntervalMin;
  const minutes = alarm.decreasingSnooze
    ? Math.max(1, Math.round(base / (snoozeCount + 1)))
    : base;
  const date = new Date(Date.now() + minutes * 60_000);
  await Notifications.scheduleNotificationAsync({
    identifier: `alarm-${alarm.id}-snooze-${snoozeCount}`,
    content: alarmContent(alarm, snoozeCount),
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date,
      channelId: ALARM_CHANNEL,
      delivery: 'alarmClock',
    },
  });
  return minutes;
}

export async function scheduleTimerNotification(id: string, label: string, seconds: number) {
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
}

export async function cancelTimerNotification(id: string) {
  await Notifications.cancelScheduledNotificationAsync(`timer-${id}`);
}

/** Wake-up check: after dismiss, ask "are you awake?" in X minutes.
 *  If the user taps "I'm awake" we cancel the re-ring; otherwise the
 *  alarm rings again 2 minutes after the check. */
export async function scheduleWakeUpCheck(alarm: Alarm) {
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
    content: alarmContent(alarm, 0),
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(checkAt.getTime() + 2 * 60_000),
      channelId: ALARM_CHANNEL,
      delivery: 'alarmClock',
    },
  });
}

export async function cancelWakeUpReRing(alarmId: string) {
  await Notifications.cancelScheduledNotificationAsync(`alarm-${alarmId}-wakeup-rering`);
  await Notifications.cancelScheduledNotificationAsync(`wakeup-check-${alarmId}`);
}

/** Reminders: one DATE trigger for next occurrence; resynced on app open
 *  and whenever reminders change. Hourly/daily use interval triggers. */
export async function syncReminderSchedules(reminders: Reminder[]) {
  await ensureChannels();
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled) {
    const kind = (n.content.data as { kind?: string } | undefined)?.kind;
    if (kind === 'reminder') await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
  for (const r of reminders) {
    if (!r.enabled) continue;
    const next = nextReminderDate(r);
    if (r.repeat === 'once' && next.getTime() <= Date.now()) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: `reminder-${r.id}`,
      content: {
        title: `${r.icon} ${r.title}`,
        body: 'Reminder from WakeUp Alarm',
        sound: 'alarm.wav',
        priority: AndroidNotificationPriority.HIGH,
        data: { kind: 'reminder', reminderId: r.id },
      },
      trigger:
        r.repeat === 'hourly'
          ? { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3600, repeats: true, channelId: TIMER_CHANNEL }
          : r.repeat === 'daily'
            ? { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: next.getHours(), minute: next.getMinutes(), channelId: TIMER_CHANNEL }
            : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: next, channelId: TIMER_CHANNEL },
    });
  }
}
