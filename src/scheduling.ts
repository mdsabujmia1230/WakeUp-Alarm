import * as Notifications from 'expo-notifications';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  AndroidNotificationPriority,
  AndroidNotificationVisibility,
} from 'expo-notifications';
import { Platform } from 'react-native';
import { Alarm, nextFireDate, pad } from './types';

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
export async function syncAlarmSchedules(alarms: Alarm[]) {
  await ensureChannels();
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled) {
    const kind = (n.content.data as { kind?: string } | undefined)?.kind;
    if (kind === 'alarm') await Notifications.cancelScheduledNotificationAsync(n.identifier);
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
