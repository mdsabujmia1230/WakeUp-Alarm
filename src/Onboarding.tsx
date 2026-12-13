import * as Notifications from 'expo-notifications';
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ensureChannels } from './scheduling';

export default function Onboarding({ onDone }: { onDone: () => void }) {
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);
  const [exactGranted, setExactGranted] = useState<boolean | null>(null);

  const refresh = useCallback(async () => {
    await ensureChannels();
    const n = await Notifications.getPermissionsAsync();
    setNotifGranted(n.granted);
    if (Platform.OS === 'android') {
      const e = await Notifications.getExactAlarmPermissionsAsync();
      setExactGranted(e.granted);
    } else setExactGranted(true);
  }, []);

  useEffect(() => {
    // Syncing permission state from the OS on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  const status = (v: boolean | null) => (v === null ? '…' : v ? '✅ Allowed' : '❌ Not allowed');

  return (
    <ScrollView contentContainerStyle={styles.root}>
      <Text style={styles.title}>Make alarms reliable</Text>
      <Text style={styles.body}>
        WakeUp Alarm works fully offline. For alarms to ring on time — even when the phone is locked or
        battery saving is on — Android needs these permissions:
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>1. Notifications {status(notifGranted)}</Text>
        <Text style={styles.body}>So the alarm can appear and ring.</Text>
        {!notifGranted && (
          <Pressable
            style={styles.btn}
            onPress={async () => {
              await ensureChannels();
              await Notifications.requestPermissionsAsync();
              refresh();
            }}>
            <Text style={styles.btnText}>Allow notifications</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>2. Exact alarms {status(exactGranted)}</Text>
        <Text style={styles.body}>
          So alarms fire at the exact minute, not “around” it. Android may open a settings screen — turn on
          “Alarms & reminders” for WakeUp Alarm, then come back.
        </Text>
        {Platform.OS === 'android' && !exactGranted && (
          <Pressable
            style={styles.btn}
            onPress={async () => {
              try {
                await Notifications.requestExactAlarmPermissionsAsync();
              } catch {
                // settings screen unavailable; user can enable manually
              }
              refresh();
            }}>
            <Text style={styles.btnText}>Allow exact alarms</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>3. Battery optimisation</Text>
        <Text style={styles.body}>
          Some phones (Xiaomi, Samsung, Oppo…) kill background apps aggressively. In Android Settings →
          Apps → WakeUp Alarm → Battery, choose “Unrestricted”. Also allow “Display over lock screen” /
          full-screen notifications if your phone asks.
        </Text>
        <Pressable style={styles.btn} onPress={() => Linking.openSettings()}>
          <Text style={styles.btnText}>Open app settings</Text>
        </Pressable>
      </View>

      <Pressable style={styles.doneBtn} onPress={onDone}>
        <Text style={styles.doneText}>Done — start using WakeUp Alarm</Text>
      </Pressable>
      <Text style={styles.body}>You can revisit this anytime in Settings → Permissions & reliability.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: 20, paddingBottom: 40 },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 12 },
  body: { color: '#475569', fontSize: 15, lineHeight: 21, marginTop: 6 },
  card: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 16, marginTop: 16 },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  btn: { backgroundColor: '#2563eb', borderRadius: 8, paddingVertical: 12, alignItems: 'center', marginTop: 12 },
  btnText: { color: '#fff', fontWeight: '600' },
  doneBtn: { backgroundColor: '#16a34a', borderRadius: 12, paddingVertical: 16, alignItems: 'center', marginTop: 24 },
  doneText: { color: '#fff', fontSize: 17, fontWeight: '700' },
});
