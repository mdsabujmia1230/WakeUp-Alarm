import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Onboarding from './src/Onboarding';
import RingingScreen from './src/RingingScreen';
import {
  AlarmScreen,
  MyDayScreen,
  RemindersScreen,
  SettingsScreen,
  StopwatchScreen,
  TimerScreen,
} from './src/screens';
import {
  cancelWakeUpReRing,
  ensureCategory,
  ensureChannels,
  scheduleSnooze,
  scheduleWakeUpCheck,
  syncAlarmSchedules,
  syncReminderSchedules,
} from './src/scheduling';
import { palette } from './src/theme';
import {
  Alarm,
  DEFAULT_SETTINGS,
  Reminder,
  Settings,
  normalizeAlarm,
  normalizeReminder,
} from './src/types';

const ALARMS_KEY = 'alarms-v1';
const REMINDERS_KEY = 'reminders-v1';
const SETTINGS_KEY = 'settings-v1';
const TABS = ['My Day', 'Alarm', 'Timer', 'Stopwatch', 'Reminders', 'Settings'] as const;

const TAB_ICONS: Record<
  (typeof TABS)[number],
  { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap }
> = {
  'My Day': { active: 'sunny', inactive: 'sunny-outline' },
  Alarm: { active: 'alarm', inactive: 'alarm-outline' },
  Timer: { active: 'timer', inactive: 'timer-outline' },
  Stopwatch: { active: 'stopwatch', inactive: 'stopwatch-outline' },
  Reminders: { active: 'notifications', inactive: 'notifications-outline' },
  Settings: { active: 'settings', inactive: 'settings-outline' },
};

type Ringing = { alarm: Alarm; snoozeCount: number };

export default function App() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Alarm');
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [ringing, setRinging] = useState<Ringing | null>(null);
  const [showPermissions, setShowPermissions] = useState(false);
  const alarmsRef = useRef<Alarm[]>([]);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  useEffect(() => { alarmsRef.current = alarms; }, [alarms]);
  useEffect(() => { settingsRef.current = settings; }, [settings]);

  const persistAlarms = useCallback((next: Alarm[]) => {
    const sorted = [...next].sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
    setAlarms(sorted);
    AsyncStorage.setItem(ALARMS_KEY, JSON.stringify(sorted));
    syncAlarmSchedules(sorted, settingsRef.current.upcomingNotification).catch(() => {});
  }, []);

  const persistReminders = useCallback((next: Reminder[]) => {
    setReminders(next);
    AsyncStorage.setItem(REMINDERS_KEY, JSON.stringify(next));
    syncReminderSchedules(next).catch(() => {});
  }, []);

  const persistSettings = useCallback((next: Settings) => {
    setSettings(next);
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    syncAlarmSchedules(alarmsRef.current, next.upcomingNotification).catch(() => {});
  }, []);

  const openRinging = useCallback((alarmId: string, snoozeCount: number) => {
    const alarm = alarmsRef.current.find((a) => a.id === alarmId);
    if (alarm) setRinging({ alarm, snoozeCount });
  }, []);

  useEffect(() => {
    (async () => {
      await ensureChannels();
      await ensureCategory();
      try {
        const [rawAlarms, rawReminders, rawSettings] = await Promise.all([
          AsyncStorage.getItem(ALARMS_KEY),
          AsyncStorage.getItem(REMINDERS_KEY),
          AsyncStorage.getItem(SETTINGS_KEY),
        ]);
        const parsedAlarms: Alarm[] = rawAlarms
          ? (JSON.parse(rawAlarms) as Partial<Alarm>[]).map((a) => normalizeAlarm(a as Alarm))
          : [];
        const parsedReminders: Reminder[] = rawReminders
          ? (JSON.parse(rawReminders) as Partial<Reminder>[]).map((r) => normalizeReminder(r as Reminder))
          : [];
        const parsedSettings: Settings = rawSettings
          ? { ...DEFAULT_SETTINGS, ...JSON.parse(rawSettings) }
          : DEFAULT_SETTINGS;
        setAlarms(parsedAlarms);
        setReminders(parsedReminders);
        setSettings(parsedSettings);
        await syncAlarmSchedules(parsedAlarms, parsedSettings.upcomingNotification);
        await syncReminderSchedules(parsedReminders);
      } catch {
        // corrupted storage: start clean rather than crash
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    const handleData = (data: Record<string, unknown> | undefined, actionId?: string) => {
      if (!data || typeof data.alarmId !== 'string') return;
      const alarmId = data.alarmId;
      const alarm = alarmsRef.current.find((a) => a.id === alarmId);
      if (data.kind === 'upcoming') {
        // "Dismiss this alarm" before it rings: turn off once-alarms,
        // skip today's occurrence for repeat alarms by disabling until
        // next sync (user can re-enable in the app).
        if (actionId === 'dismiss-upcoming' && alarm) {
          persistAlarms(alarmsRef.current.map((a) => (a.id === alarmId ? { ...a, enabled: false } : a)));
        }
        return;
      }
      if (data.kind === 'wakeup-check') {
        if (actionId === 'awake') cancelWakeUpReRing(alarmId).catch(() => {});
        return;
      }
      if (data.kind !== 'alarm') return;
      const snoozeCount = typeof data.snoozeCount === 'number' ? data.snoozeCount : 0;
      if (actionId === 'snooze') {
        if (alarm && (alarm.maxSnoozes === 0 || snoozeCount < alarm.maxSnoozes)) {
          scheduleSnooze(alarm, snoozeCount + 1).catch(() => {});
        }
        return;
      }
      openRinging(alarmId, snoozeCount);
    };

    const received = Notifications.addNotificationReceivedListener((n) => {
      if (AppState.currentState === 'active') handleData(n.request.content.data);
    });
    const responded = Notifications.addNotificationResponseReceivedListener((r) => {
      handleData(r.notification.request.content.data, r.actionIdentifier);
      Notifications.dismissNotificationAsync(r.notification.request.identifier).catch(() => {});
    });
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      const t = setTimeout(
        () => handleData(last.notification.request.content.data, last.actionIdentifier),
        600
      );
      return () => {
        clearTimeout(t);
        received.remove();
        responded.remove();
      };
    }
    return () => {
      received.remove();
      responded.remove();
    };
  }, [openRinging, persistAlarms]);

  if (!loaded) return null;

  const colors = palette(settings);
  const statusStyle = settings.theme === 'dark' ? 'light' : 'dark';

  if (!settings.onboarded || showPermissions) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]}>
          <StatusBar style={statusStyle} />
          <Onboarding
            settings={settings}
            onDone={() => {
              persistSettings({ ...settings, onboarded: true });
              setShowPermissions(false);
            }}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]}>
        <StatusBar style={statusStyle} />
        {tab === 'My Day' && <MyDayScreen alarms={alarms} reminders={reminders} settings={settings} />}
        {tab === 'Alarm' && <AlarmScreen alarms={alarms} settings={settings} onChange={persistAlarms} />}
        {tab === 'Timer' && <TimerScreen settings={settings} />}
        {tab === 'Stopwatch' && <StopwatchScreen settings={settings} />}
        {tab === 'Reminders' && (
          <RemindersScreen reminders={reminders} settings={settings} onChange={persistReminders} />
        )}
        {tab === 'Settings' && (
          <SettingsScreen settings={settings} onChange={persistSettings} onOpenPermissions={() => setShowPermissions(true)} />
        )}
        <View style={[styles.tabBar, { borderTopColor: colors.border, backgroundColor: colors.card }]}>
          {TABS.map((t) => {
            const active = tab === t;
            return (
              <Pressable key={t} style={styles.tab} onPress={() => setTab(t)}>
                <View style={[styles.tabIconPill, active && { backgroundColor: colors.accentSoft }]}>
                  <Ionicons
                    name={active ? TAB_ICONS[t].active : TAB_ICONS[t].inactive}
                    size={22}
                    color={active ? colors.accent : colors.faint}
                  />
                </View>
                <Text
                  style={[
                    styles.tabText,
                    { color: colors.faint },
                    active && { color: colors.accent, fontWeight: '700' },
                  ]}
                >
                  {t}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Modal visible={!!ringing} animationType="fade" onRequestClose={() => {}}>
          {ringing && (
            <RingingScreen
              alarm={ringing.alarm}
              settings={settings}
              snoozeCount={ringing.snoozeCount}
              onSnooze={async () => {
                await scheduleSnooze(ringing.alarm, ringing.snoozeCount + 1).catch(() => {});
                setRinging(null);
              }}
              onDismiss={() => {
                if (ringing.alarm.days.length === 0) {
                  persistAlarms(alarmsRef.current.map((a) => (a.id === ringing.alarm.id ? { ...a, enabled: false } : a)));
                }
                scheduleWakeUpCheck(ringing.alarm).catch(() => {});
                setRinging(null);
              }}
            />
          )}
        </Modal>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 8, paddingBottom: 8, paddingHorizontal: 4 },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  tabIconPill: {
    width: 52,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: { fontSize: 10.5, fontWeight: '500' },
});
