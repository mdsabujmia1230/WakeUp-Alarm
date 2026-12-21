import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { nativeAlarm } from './modules/wakeup-alarm-native/src';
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
  stopNativeRinging,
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
  normalizeSettings,
} from './src/types';

const ALARMS_KEY = 'alarms-v1';
const REMINDERS_KEY = 'reminders-v1';
const SETTINGS_KEY = 'settings-v1';
const TABS = ['My Day', 'Alarm', 'Timer', 'Stopwatch', 'Reminders', 'Settings'] as const;

const TAB_ICONS: Record<
  (typeof TABS)[number],
  { active: keyof typeof MaterialCommunityIcons.glyphMap; inactive: keyof typeof MaterialCommunityIcons.glyphMap }
> = {
  'My Day': { active: 'view-dashboard', inactive: 'view-dashboard-outline' },
  Alarm: { active: 'alarm', inactive: 'alarm' },
  Timer: { active: 'timer-sand', inactive: 'timer-sand-empty' },
  Stopwatch: { active: 'timer', inactive: 'timer-outline' },
  Reminders: { active: 'bell', inactive: 'bell-outline' },
  Settings: { active: 'cog', inactive: 'cog-outline' },
};

type Ringing = { alarm: Alarm; snoozeCount: number; wakeUpReRing: boolean; native?: boolean };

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
    alarmsRef.current = sorted;
    setAlarms(sorted);
    AsyncStorage.setItem(ALARMS_KEY, JSON.stringify(sorted)).catch(() => {});
    syncAlarmSchedules(sorted, settingsRef.current.upcomingNotification, settingsRef.current).catch(() => {});
  }, []);

  const persistReminders = useCallback((next: Reminder[]) => {
    setReminders(next);
    AsyncStorage.setItem(REMINDERS_KEY, JSON.stringify(next)).catch(() => {});
    syncReminderSchedules(next).catch(() => {});
  }, []);

  const persistSettings = useCallback((next: Settings) => {
    const upcomingChanged =
      settingsRef.current.upcomingNotification !== next.upcomingNotification ||
      settingsRef.current.vibration !== next.vibration ||
      settingsRef.current.gradualVolume !== next.gradualVolume;
    settingsRef.current = next;
    setSettings(next);
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(() => {});
    // Only the upcoming-alert toggle affects schedules; theme/accent changes
    // must not churn (cancel + recreate) every alarm notification.
    if (upcomingChanged) {
      syncAlarmSchedules(alarmsRef.current, next.upcomingNotification, next).catch(() => {});
    }
  }, []);

  const openRinging = useCallback(
    (alarmId: string, snoozeCount: number, wakeUpReRing = false) => {
      const alarm = alarmsRef.current.find((a) => a.id === alarmId);
      if (alarm) setRinging({ alarm, snoozeCount, wakeUpReRing });
    },
    [],
  );

  useEffect(() => {
    (async () => {
      await ensureChannels();
      await ensureCategory();
      // Parse each key independently: one corrupt value must not wipe the
      // others (previously a bad settings blob also dropped every alarm,
      // and the next save would overwrite the stored alarms for good).
      const parseList = <T extends { id: string }>(
        raw: string | null,
        normalize: (item: T) => T,
      ): T[] => {
        try {
          const parsed: unknown = raw ? JSON.parse(raw) : [];
          if (!Array.isArray(parsed)) return [];
          return parsed
            .filter(
              (item): item is T =>
                !!item && typeof item === 'object' && typeof (item as T).id === 'string',
            )
            .map(normalize);
        } catch {
          return [];
        }
      };
      try {
        const [rawAlarms, rawReminders, rawSettings] = await Promise.all([
          AsyncStorage.getItem(ALARMS_KEY),
          AsyncStorage.getItem(REMINDERS_KEY),
          AsyncStorage.getItem(SETTINGS_KEY),
        ]);
        const parsedAlarms = parseList<Alarm>(rawAlarms, (a) => normalizeAlarm(a));
        const parsedReminders = parseList<Reminder>(rawReminders, (r) => normalizeReminder(r));
        let parsedSettings = normalizeSettings(null);
        try {
          parsedSettings = normalizeSettings(rawSettings ? JSON.parse(rawSettings) : null);
        } catch {
          // keep defaults (dark theme) for corrupt settings
        }
        // Set refs before state so a cold-start notification tap handled
        // below can already find its alarm.
        alarmsRef.current = parsedAlarms;
        settingsRef.current = parsedSettings;
        setAlarms(parsedAlarms);
        setReminders(parsedReminders);
        setSettings(parsedSettings);
        await syncAlarmSchedules(parsedAlarms, parsedSettings.upcomingNotification, parsedSettings);
        await syncReminderSchedules(parsedReminders);
      } catch {
        // storage unavailable: start clean rather than crash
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
          scheduleSnooze(alarm, snoozeCount + 1, settingsRef.current).catch(() => {});
          return;
        }
        // Snooze limit reached: fall through and open the ringing screen
        // instead of silently dropping the alarm.
      }
      openRinging(alarmId, snoozeCount, data.wakeUpReRing === true);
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


  // Native alarm fired (full-screen intent / background): the receiver
  // stores a pending ring; poll for it so the ringing screen opens even
  // when the app was already running or just cold-started over lock screen.
  useEffect(() => {
    const native = nativeAlarm;
    if (!native || !loaded) return;
    let stopped = false;
    const check = async () => {
      const pending = await native.getPendingRing().catch(() => null);
      if (stopped || !pending) return;
      // Snooze / wake-up re-ring specs carry suffixed ids.
      const baseId = pending.alarmId.replace(/-(snooze|wakeup-rering)$/, '');
      const alarm = alarmsRef.current.find((a) => a.id === baseId);
      // NEVER clear pending here: on cold start alarms may not be loaded
      // yet, and clearing destroyed the only record of the ringing alarm
      // (ringing screen never showed inside the app). Pending is cleared
      // by stopRinging() on snooze/dismiss.
      // If the alarm record is gone (deleted/quick), still show a ringing
      // screen with a working Dismiss — never leave sound unstoppable.
      const effective: Alarm = alarm ?? {
        ...normalizeAlarm({ id: baseId } as Alarm),
        label: pending.label || 'Alarm',
        enabled: true,
        challengeType: 'none',
        mathChallenge: false,
      };
      setRinging((cur) =>
        cur && cur.alarm.id === effective.id
          ? cur
          : { alarm: effective, snoozeCount: pending.snoozeCount, wakeUpReRing: pending.wakeUpReRing, native: true },
      );
    };
    check();
    const interval = setInterval(check, 1500);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => { stopped = true; clearInterval(interval); sub.remove(); };
  }, [loaded]);

  // Permission recheck on EVERY launch, even for already-onboarded users:
  // upgrading from a build without the hard gate (or revoking a permission
  // in Settings) must not silently return to "alarm rings, no notification,
  // no Dismiss". Android 15 realme: full-screen + notifications are the two
  // that decide whether a stop path is visible.
  useEffect(() => {
    if (!loaded || !nativeAlarm) return;
    (async () => {
      const diag = await nativeAlarm.getDiagnostics().catch(() => null);
      if (diag && (!diag.notificationsEnabled || !diag.canFullScreen)) {
        setShowPermissions(true);
      }
    })();
  }, [loaded]);

  if (!loaded) return null;

  const colors = palette(settings);
  const statusStyle = settings.theme !== 'light' ? 'light' : 'dark';

  if ((!settings.onboarded || showPermissions) && !ringing) {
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
        {/* Timer/Stopwatch stay mounted (hidden) so running timers/laps and
            the timer-finish sound survive tab switches. */}
        <View style={{ flex: 1, display: tab === 'Timer' ? 'flex' : 'none' }}>
          <TimerScreen settings={settings} />
        </View>
        <View style={{ flex: 1, display: tab === 'Stopwatch' ? 'flex' : 'none' }}>
          <StopwatchScreen settings={settings} />
        </View>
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
              <Pressable
                key={t}
                style={styles.tab}
                onPress={() => setTab(t)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <View style={[styles.tabIconPill, active && { backgroundColor: colors.accentSoft }]}>
                  <MaterialCommunityIcons
                    name={active ? TAB_ICONS[t].active : TAB_ICONS[t].inactive}
                    size={21}
                    color={active ? colors.accentText : colors.faint}
                  />
                </View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={[
                    styles.tabText,
                    { color: colors.faint },
                    active && { color: colors.accentText, fontWeight: '600' },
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
              nativeRinging={ringing.native}
              onSnooze={async () => {
                await stopNativeRinging();
                await scheduleSnooze(ringing.alarm, ringing.snoozeCount + 1, settings).catch(() => {});
                setRinging(null);
              }}
              onDismiss={() => {
                stopNativeRinging().catch(() => {});
                if (ringing.alarm.days.length === 0) {
                  persistAlarms(alarmsRef.current.map((a) => (a.id === ringing.alarm.id ? { ...a, enabled: false } : a)));
                }
                if (!ringing.wakeUpReRing) {
                  scheduleWakeUpCheck(ringing.alarm, settings).catch(() => {});
                }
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
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
    paddingBottom: 8,
    paddingHorizontal: 6,
  },
  tab: {
    flex: 1,
    minHeight: 52,
    paddingHorizontal: 2,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  tabIconPill: {
    width: 46,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: {
    fontSize: 10.5,
    fontWeight: '500',
    letterSpacing: 0.1,
  },
});
