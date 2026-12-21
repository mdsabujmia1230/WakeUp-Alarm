import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Notifications from 'expo-notifications';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { nativeAlarm } from '../modules/wakeup-alarm-native/src';
import { ensureChannels } from './scheduling';
import { Palette, palette } from './theme';
import { Settings } from './types';
import { MciName, ScalePressable, ScreenFadeIn } from './ui';
import { cardShadow } from './views/shared';

export default function Onboarding({ settings, onDone }: { settings: Settings; onDone: () => void }) {
  const p = palette(settings);
  const styles = useMemo(() => makeStyles(p), [p]);
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);
  const [exactGranted, setExactGranted] = useState<boolean | null>(null);
  const [fullScreenGranted, setFullScreenGranted] = useState<boolean | null>(null);
  const [batteryOk, setBatteryOk] = useState<boolean | null>(null);

  const refresh = useCallback(async () => {
    await ensureChannels();
    const n = await Notifications.getPermissionsAsync();
    setNotifGranted(n.granted);
    if (Platform.OS === 'android') {
      const e = await Notifications.getExactAlarmPermissionsAsync();
      setExactGranted(e.granted);
    } else setExactGranted(true);
    if (nativeAlarm) {
      setFullScreenGranted(await nativeAlarm.canUseFullScreenIntent().catch(() => true));
      setBatteryOk(await nativeAlarm.isIgnoringBatteryOptimizations().catch(() => false));
    } else {
      setFullScreenGranted(true);
      setBatteryOk(true);
    }
  }, []);

  useEffect(() => {
    // Syncing permission state from the OS on mount and whenever the user
    // returns from system settings (exact alarms / app settings).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const statusPill = (v: boolean | null) =>
    v === null ? (
      <View style={[styles.pill, { backgroundColor: p.surfaceSunken }]}>
        <Text style={[styles.pillText, { color: p.muted }]}>Checking</Text>
      </View>
    ) : v ? (
      <View style={[styles.pill, { backgroundColor: p.successSoft }]}>
        <MaterialCommunityIcons name="check-circle-outline" size={14} color={p.success} />
        <Text style={[styles.pillText, { color: p.success }]}>Allowed</Text>
      </View>
    ) : (
      <View style={[styles.pill, { backgroundColor: p.dangerSoft }]}>
        <MaterialCommunityIcons name="alert-circle-outline" size={14} color={p.danger} />
        <Text style={[styles.pillText, { color: p.danger }]}>Required</Text>
      </View>
    );

  const stepCard = (
    icon: MciName,
    step: string,
    title: string,
    status: boolean | null | undefined,
    body: string,
    action?: { label: string; onPress: () => void; secondary?: boolean },
  ) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.iconBadge}>
          <MaterialCommunityIcons name={icon} size={21} color={p.accentText} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.stepEyebrow}>{step}</Text>
          <Text style={styles.cardTitle}>{title}</Text>
        </View>
        {status !== undefined ? statusPill(status) : null}
      </View>
      <Text style={styles.body}>{body}</Text>
      {action ? (
        <ScalePressable
          style={[
            styles.cardBtn,
            action.secondary && styles.cardBtnSecondary,
          ]}
          onPress={action.onPress}
        >
          <Text
            style={[
              styles.cardBtnText,
              action.secondary && { color: p.text },
            ]}
          >
            {action.label}
          </Text>
        </ScalePressable>
      ) : null}
    </View>
  );

  return (
    <ScreenFadeIn style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.heroIconWrap}>
            <MaterialCommunityIcons name="alarm" size={38} color={p.onAccent} />
          </View>
          <Text style={styles.eyebrow}>SETUP & RELIABILITY</Text>
          <Text style={styles.title}>Make alarms reliable</Text>
          <Text style={styles.heroSub}>
            WakeUp Alarm works completely offline. Grant these permissions so alarms ring on time —
            even while locked or in battery saver mode.
          </Text>
        </View>

        {stepCard(
          'bell-ring-outline',
          'STEP 1',
          'Notifications',
          notifGranted,
          'Allows alarms and timers to appear and sound on schedule.',
          !notifGranted
            ? {
                label: 'Allow notifications',
                onPress: async () => {
                  await ensureChannels();
                  const res = await Notifications.requestPermissionsAsync();
                  if (!res.granted && !res.canAskAgain) {
                    await nativeAlarm?.openNotificationSettings().catch(() => Linking.openSettings());
                  }
                  refresh();
                },
              }
            : undefined,
        )}

        {stepCard(
          'clock-check-outline',
          'STEP 2',
          'Exact alarms',
          exactGranted,
          'Ensures alarms fire on the exact minute. Android may open system settings — enable “Alarms & reminders” for WakeUp Alarm, then return.',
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

        {stepCard(
          'fullscreen',
          'STEP 3',
          'Full-screen alarm',
          fullScreenGranted,
          'Lets the ringing screen appear over the lock screen. Without this, the alarm only shows as a notification. Android may open system settings — allow “Full-screen notifications” for WakeUp Alarm, then return.',
          Platform.OS === 'android' && !fullScreenGranted
            ? {
                label: 'Allow full-screen alarm',
                onPress: async () => {
                  await nativeAlarm?.openFullScreenIntentSettings().catch(() => {});
                  refresh();
                },
              }
            : undefined,
        )}

        {stepCard(
          'battery-charging-high',
          'STEP 4',
          'Battery optimisation',
          batteryOk,
          'Some devices (Xiaomi, Samsung, Oppo) restrict background apps and delay alarms. Allow WakeUp Alarm to run unrestricted, then also check Settings → Apps → WakeUp Alarm → Battery → “Unrestricted”.',
          Platform.OS === 'android' && !batteryOk
            ? {
                label: 'Allow unrestricted battery',
                onPress: async () => {
                  await nativeAlarm?.requestIgnoreBatteryOptimizations().catch(() => {});
                  refresh();
                },
              }
            : {
                label: 'Open app settings',
                onPress: () => Linking.openSettings(),
                secondary: true,
              },
        )}

        {(() => {
          const blocked = notifGranted === false || exactGranted === false || fullScreenGranted === false;
          return (
            <>
              {blocked ? (
                <Text style={[styles.footerNote, { color: p.danger, marginTop: 22 }]}>
                  Alarm notification dekhate hole uporer Required permission gulo lagbei.
                  Permission chara alarm bajbe kintu notification / Dismiss button asbe na.
                </Text>
              ) : null}
              <ScalePressable
                style={[styles.doneBtn, blocked && { opacity: 0.45 }]}
                onPress={blocked ? undefined : onDone}
              >
                <MaterialCommunityIcons name="check" size={20} color={p.onAccent} />
                <Text style={styles.doneText}>
                  {blocked ? 'Age permission gulo dao' : 'Start using WakeUp Alarm'}
                </Text>
              </ScalePressable>
            </>
          );
        })()}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>realme / Oppo / Xiaomi phone?</Text>
          <Text style={styles.body}>
            Ei phone gulo background app block kore. Settings → Apps → WakeUp Alarm-e giye:{'\n'}
            1. Notifications → Allow + Lock screen notifications ON{ '\n'}
            2. Battery → Allow background activity / Don’t optimize{ '\n'}
            3. Auto-launch / Allow auto-launch thakle ON koro{ '\n'}
            4. Pop-up / display over other apps permission thakle Allow koro
          </Text>
          <ScalePressable
            style={[styles.cardBtn, styles.cardBtnSecondary]}
            onPress={() => Linking.openSettings()}
          >
            <Text style={[styles.cardBtnText, { color: p.text }]}>Open app settings</Text>
          </ScalePressable>
        </View>

        <Text style={styles.footerNote}>
          You can review these anytime in Settings → Permissions & reliability.
        </Text>
      </ScrollView>
    </ScreenFadeIn>
  );
}

function makeStyles(p: Palette) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: p.bg,
    },
    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 24,
      paddingBottom: 44,
    },
    hero: {
      alignItems: 'center',
      paddingBottom: 14,
    },
    heroIconWrap: {
      width: 78,
      height: 78,
      borderRadius: 24,
      backgroundColor: p.accent,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 18,
    },
    eyebrow: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1.6,
      color: p.accentText,
      marginBottom: 6,
    },
    title: {
      fontSize: 28,
      fontWeight: '600',
      letterSpacing: -0.6,
      color: p.textHero,
      textAlign: 'center',
    },
    heroSub: {
      color: p.muted,
      fontSize: 14.5,
      lineHeight: 21,
      textAlign: 'center',
      marginTop: 10,
      paddingHorizontal: 8,
    },
    card: {
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 22,
      padding: 20,
      marginTop: 14,
      ...cardShadow(p),
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    iconBadge: {
      width: 42,
      height: 42,
      borderRadius: 13,
      backgroundColor: p.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepEyebrow: {
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 1.3,
      color: p.accentText,
    },
    cardTitle: {
      fontSize: 16.5,
      fontWeight: '600',
      color: p.textHero,
      marginTop: 1,
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    pillText: {
      fontSize: 12,
      fontWeight: '600',
    },
    body: {
      color: p.muted,
      fontSize: 13.5,
      lineHeight: 20,
      marginTop: 12,
    },
    cardBtn: {
      backgroundColor: p.accent,
      borderRadius: 14,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 14,
      paddingHorizontal: 20,
      paddingVertical: 12,
    },
    cardBtnSecondary: {
      backgroundColor: p.surfaceSunken,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.borderStrong,
    },
    cardBtnText: {
      color: p.onAccent,
      fontSize: 14.5,
      fontWeight: '600',
    },
    doneBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: p.accent,
      borderRadius: 18,
      minHeight: 56,
      marginTop: 26,
      paddingHorizontal: 24,
      paddingVertical: 14,
    },
    doneText: {
      color: p.onAccent,
      fontSize: 16,
      fontWeight: '700',
    },
    footerNote: {
      color: p.faint,
      fontSize: 12.5,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 14,
    },
  });
}
