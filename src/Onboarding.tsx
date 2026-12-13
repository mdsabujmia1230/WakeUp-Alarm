import Ionicons from '@expo/vector-icons/Ionicons';
import * as Notifications from 'expo-notifications';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ensureChannels } from './scheduling';
import { Palette, palette } from './theme';
import { Settings } from './types';

type IconName = keyof typeof Ionicons.glyphMap;

export default function Onboarding({ settings, onDone }: { settings: Settings; onDone: () => void }) {
  const p = palette(settings);
  const styles = useMemo(() => makeStyles(p), [p]);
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

  const statusPill = (v: boolean | null) =>
    v === null ? (
      <View style={[styles.pill, { backgroundColor: p.surfaceSunken }]}>
        <Text style={[styles.pillText, { color: p.muted }]}>Checking…</Text>
      </View>
    ) : v ? (
      <View style={[styles.pill, { backgroundColor: 'rgba(74,222,128,0.16)' }]}>
        <Ionicons name="checkmark-circle" size={14} color={p.success} />
        <Text style={[styles.pillText, { color: p.success }]}>Allowed</Text>
      </View>
    ) : (
      <View style={[styles.pill, { backgroundColor: p.dangerSoft }]}>
        <Ionicons name="close-circle" size={14} color={p.danger} />
        <Text style={[styles.pillText, { color: p.danger }]}>Not allowed</Text>
      </View>
    );

  const card = (
    icon: IconName,
    step: string,
    title: string,
    status: boolean | null | undefined,
    body: string,
    action?: { label: string; onPress: () => void },
  ) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.iconBadge}>
          <Ionicons name={icon} size={21} color={p.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.step}>{step}</Text>
          <Text style={styles.cardTitle}>{title}</Text>
        </View>
        {status !== undefined ? statusPill(status) : null}
      </View>
      <Text style={styles.body}>{body}</Text>
      {action ? (
        <Pressable style={styles.btn} onPress={action.onPress}>
          <Text style={styles.btnText}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={styles.root}>
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <Ionicons name="alarm" size={42} color={p.onAccent} />
        </View>
        <Text style={styles.title}>Make alarms reliable</Text>
        <Text style={[styles.body, styles.heroBody]}>
          WakeUp Alarm works fully offline. For alarms to ring on time — even when the phone is locked or
          battery saving is on — Android needs these permissions:
        </Text>
      </View>

      {card(
        'notifications-outline',
        'Step 1',
        'Notifications',
        notifGranted,
        'So the alarm can appear and ring.',
        !notifGranted
          ? {
              label: 'Allow notifications',
              onPress: async () => {
                await ensureChannels();
                await Notifications.requestPermissionsAsync();
                refresh();
              },
            }
          : undefined,
      )}

      {card(
        'time-outline',
        'Step 2',
        'Exact alarms',
        exactGranted,
        'So alarms fire at the exact minute, not “around” it. Android may open a settings screen — turn on “Alarms & reminders” for WakeUp Alarm, then come back.',
        Platform.OS === 'android' && !exactGranted
          ? {
              label: 'Allow exact alarms',
              onPress: async () => {
                try {
                  await Notifications.requestExactAlarmPermissionsAsync();
                } catch {
                  // settings screen unavailable; user can enable manually
                }
                refresh();
              },
            }
          : undefined,
      )}

      {card(
        'battery-charging-outline',
        'Step 3',
        'Battery optimisation',
        undefined,
        'Some phones (Xiaomi, Samsung, Oppo…) kill background apps aggressively. In Android Settings → Apps → WakeUp Alarm → Battery, choose “Unrestricted”. Also allow “Display over lock screen” / full-screen notifications if your phone asks.',
        { label: 'Open app settings', onPress: () => Linking.openSettings() },
      )}

      <Pressable style={styles.doneBtn} onPress={onDone}>
        <Ionicons name="checkmark" size={20} color={p.onAccent} />
        <Text style={styles.doneText}>Done — start using WakeUp Alarm</Text>
      </Pressable>
      <Text style={[styles.body, styles.footerNote]}>
        You can revisit this anytime in Settings → Permissions & reliability.
      </Text>
    </ScrollView>
  );
}

function makeStyles(p: Palette) {
  return StyleSheet.create({
    root: { padding: 20, paddingBottom: 44, backgroundColor: p.bg },
    hero: { alignItems: 'center', paddingTop: 26, paddingBottom: 8 },
    heroIcon: {
      width: 88,
      height: 88,
      borderRadius: 28,
      backgroundColor: p.accent,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 20,
      shadowColor: p.accent,
      shadowOpacity: 0.45,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 10 },
      elevation: 10,
    },
    title: { fontSize: 29, fontWeight: '800', letterSpacing: -0.5, color: p.text, textAlign: 'center' },
    heroBody: { textAlign: 'center', marginTop: 10 },
    body: { color: p.muted, fontSize: 14.5, lineHeight: 21, marginTop: 8 },
    card: {
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 20,
      padding: 18,
      marginTop: 14,
      shadowColor: '#000000',
      shadowOpacity: p.shadowOpacity,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 5 },
      elevation: 3,
    },
    cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 13 },
    iconBadge: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: p.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    step: {
      color: p.accent,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 1.2,
      textTransform: 'uppercase',
    },
    cardTitle: { fontSize: 17, fontWeight: '700', color: p.text, marginTop: 1 },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    pillText: { fontSize: 12, fontWeight: '700' },
    btn: {
      backgroundColor: p.accent,
      borderRadius: 14,
      paddingVertical: 13,
      alignItems: 'center',
      marginTop: 14,
    },
    btnText: { color: p.onAccent, fontWeight: '700', fontSize: 15 },
    doneBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      backgroundColor: '#16a34a',
      borderRadius: 16,
      paddingVertical: 17,
      marginTop: 26,
    },
    doneText: { color: '#ffffff', fontSize: 16.5, fontWeight: '800' },
    footerNote: { textAlign: 'center', marginTop: 14 },
  });
}
