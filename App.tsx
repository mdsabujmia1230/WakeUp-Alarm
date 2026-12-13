import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Onboarding from './src/Onboarding';
import RingingScreen from './src/RingingScreen';
import { AlarmScreen, SettingsScreen, StopwatchScreen, TimerScreen } from './src/screens';
import { ensureCategory, ensureChannels, scheduleSnooze, syncAlarmSchedules } from './src/scheduling';
import { Alarm, DEFAULT_SETTINGS, Settings, normalizeAlarm } from './src/types';

const ALARMS_KEY = 'alarms-v1';
const SETTINGS_KEY = 'settings-v1';
const TABS = ['Alarm', 'Timer', 'Stopwatch', 'Settings'] as const;

type Ringing = { alarm: Alarm; snoozeCount: number };

export default function App() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Alarm');
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [ringing, setRinging] = useState<Ringing | null>(null);
  const [showPermissions, setShowPermissions] = useState(false);
  const alarmsRef = useRef<Alarm[]>([]);
  useEffect(() => { alarmsRef.current = alarms; }, [alarms]);

  const persistAlarms = useCallback((next: Alarm[]) => {
    const sorted = [...next].sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
    setAlarms(sorted);
    AsyncStorage.setItem(ALARMS_KEY, JSON.stringify(sorted));
    syncAlarmSchedules(sorted).catch(() => {});
  }, []);

  const persistSettings = useCallback((next: Settings) => {
    setSettings(next);
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  }, []);

  const openRinging = useCallback((alarmId: string, snoozeCount: number) => {
    const alarm = alarmsRef.current.find((a) => a.id === alarmId);
    if (alarm) setRinging({ alarm, snoozeCount });
  }, []);

  // Load persisted state, set up channels/categories, resync schedules.
  useEffect(() => {
    (async () => {
      await ensureChannels();
      await ensureCategory();
      try {
        const [rawAlarms, rawSettings] = await Promise.all([
          AsyncStorage.getItem(ALARMS_KEY),
          AsyncStorage.getItem(SETTINGS_KEY),
        ]);
        const parsedAlarms: Alarm[] = rawAlarms
          ? (JSON.parse(rawAlarms) as Partial<Alarm>[]).map((a) => normalizeAlarm(a as Alarm))
          : [];
        setAlarms(parsedAlarms);
        if (rawSettings) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(rawSettings) });
        await syncAlarmSchedules(parsedAlarms);
      } catch {
        // corrupted storage: start clean rather than crash
      }
      setLoaded(true);
    })();
  }, []);

  // Alarm fired while app is in foreground, or user tapped the notification /
  // its Snooze/Dismiss actions, or app was cold-started from a notification.
  useEffect(() => {
    const handleData = (data: Record<string, unknown> | undefined, actionId?: string) => {
      if (!data || data.kind !== 'alarm' || typeof data.alarmId !== 'string') return;
      const snoozeCount = typeof data.snoozeCount === 'number' ? data.snoozeCount : 0;
      if (actionId === 'snooze') {
        const alarm = alarmsRef.current.find((a) => a.id === data.alarmId);
        if (alarm && (alarm.maxSnoozes === 0 || snoozeCount < alarm.maxSnoozes)) {
          scheduleSnooze(alarm, snoozeCount + 1).catch(() => {});
        }
        return;
      }
      openRinging(data.alarmId, snoozeCount);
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
      // Cold start from notification: wait a tick so alarms are loaded.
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
  }, [openRinging]);

  if (!loaded) return null;

  if (!settings.onboarded || showPermissions) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.container}>
          <StatusBar style="dark" />
          <Onboarding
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
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        {tab === 'Alarm' && <AlarmScreen alarms={alarms} settings={settings} onChange={persistAlarms} />}
        {tab === 'Timer' && <TimerScreen settings={settings} />}
        {tab === 'Stopwatch' && <StopwatchScreen />}
        {tab === 'Settings' && (
          <SettingsScreen settings={settings} onChange={persistSettings} onOpenPermissions={() => setShowPermissions(true)} />
        )}
        <View style={styles.tabBar}>
          {TABS.map((t) => (
            <Pressable key={t} style={styles.tab} onPress={() => setTab(t)}>
              <Text style={[styles.tabText, tab === t && styles.tabActive]}>{t}</Text>
            </Pressable>
          ))}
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
                // Once-alarms turn themselves off after firing.
                if (ringing.alarm.days.length === 0) {
                  persistAlarms(alarmsRef.current.map((a) => (a.id === ringing.alarm.id ? { ...a, enabled: false } : a)));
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
  container: { flex: 1, backgroundColor: '#fff' },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#eee' },
  tab: { flex: 1, paddingVertical: 14, alignItems: 'center' },
  tabText: { color: '#888' },
  tabActive: { color: '#2563eb', fontWeight: '700' },
});
