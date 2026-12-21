import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { AlarmDiagnostics, nativeAlarm } from '../../modules/wakeup-alarm-native/src';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ACCENTS, Palette, palette } from '../theme';
import { Settings } from '../types';
import { MciName, ScalePressable, ScreenFadeIn, SegmentedControl } from '../ui';
import {
  GroupCard,
  IconBadge,
  MAX_SNOOZE_OPTIONS,
  SNOOZE_INTERVALS,
  SectionLabel,
  ToggleRow,
  cardShadow,
} from './shared';

export function SettingsScreen({
  settings,
  onChange,
  onOpenPermissions,
}: {
  settings: Settings;
  onChange: (s: Settings) => void;
  onOpenPermissions: () => void;
}) {
  const p = palette(settings);
  const styles = useMemo(() => makeStyles(p), [p]);
  const [diag, setDiag] = useState<AlarmDiagnostics | null>(null);
  const refreshDiag = useCallback(() => {
    nativeAlarm?.getDiagnostics().then(setDiag).catch(() => setDiag(null));
  }, []);
  useEffect(() => {
    refreshDiag();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') refreshDiag(); });
    return () => sub.remove();
  }, [refreshDiag]);

  const behaviourRows: [MciName, string, string, boolean, (v: boolean) => void][] = [
    [
      'vibrate',
      'Vibration',
      'Vibrate while alarm rings',
      settings.vibration,
      (v) => onChange({ ...settings, vibration: v }),
    ],
    [
      'trending-up',
      'Gradual volume',
      'Starts gentle and increases over time',
      settings.gradualVolume,
      (v) => onChange({ ...settings, gradualVolume: v }),
    ],
    [
      'calculator-variant-outline',
      'Math challenge by default',
      'Require math on newly created alarms',
      settings.mathDefault,
      (v) => onChange({ ...settings, mathDefault: v }),
    ],
    [
      'bell-ring-outline',
      'Upcoming alarm alert',
      'Notify 30 minutes before an alarm rings',
      settings.upcomingNotification,
      (v) => onChange({ ...settings, upcomingNotification: v }),
    ],
  ];

  return (
    <ScreenFadeIn style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Settings</Text>

        {/* Appearance */}
        <SectionLabel title="Appearance" icon="palette-outline" p={p} first />
        <GroupCard p={p}>
          <Text style={styles.subLabel}>THEME</Text>
          <SegmentedControl
            value={settings.theme}
            onChange={(theme) => onChange({ ...settings, theme })}
            p={p}
            options={[
              { id: 'dark' as const, label: 'Dark', icon: 'weather-night' },
              { id: 'light' as const, label: 'Light', icon: 'white-balance-sunny' },
            ]}
          />

          <Text style={[styles.subLabel, { marginTop: 20 }]}>ACCENT COLOR</Text>
          <View style={styles.swatchGrid}>
            {[ACCENTS.slice(0, 4), ACCENTS.slice(4, 8)].map((row, rowIdx) => (
              <View key={rowIdx} style={styles.swatchRow}>
                {row.map((color) => {
                  const selected = settings.accent.toLowerCase() === color.toLowerCase();
                  return (
                    <ScalePressable
                      key={color}
                      scaleTo={0.9}
                      onPress={() => onChange({ ...settings, accent: color })}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`Accent ${color}`}
                      style={[
                        styles.swatchOuter,
                        selected && { borderColor: color },
                      ]}
                    >
                      <View style={[styles.swatchInner, { backgroundColor: color }]}>
                        {selected ? (
                          <MaterialCommunityIcons
                            name="check"
                            size={18}
                            color={color === '#f59e0b' ? '#0B0E14' : '#ffffff'}
                          />
                        ) : null}
                      </View>
                    </ScalePressable>
                  );
                })}
              </View>
            ))}
          </View>
        </GroupCard>

        {/* Alarm Behaviour */}
        <SectionLabel title="Alarm Behaviour" icon="tune-variant" p={p} />
        <GroupCard p={p}>
          {behaviourRows.map(([icon, name, desc, value, setter], i) => (
            <ToggleRow
              key={name}
              icon={icon}
              title={name}
              desc={desc}
              value={value}
              onChange={setter}
              p={p}
              divider={i > 0}
            />
          ))}
        </GroupCard>

        {/* Snooze Defaults */}
        <SectionLabel title="Snooze Defaults" icon="alarm-snooze" p={p} />
        <GroupCard p={p}>
          <Text style={styles.subLabel}>DEFAULT INTERVAL</Text>
          <SegmentedControl
            value={settings.snoozeIntervalMin}
            onChange={(min) => onChange({ ...settings, snoozeIntervalMin: min })}
            p={p}
            options={SNOOZE_INTERVALS.map((min) => ({ id: min, label: `${min}m` }))}
          />

          <Text style={[styles.subLabel, { marginTop: 18 }]}>DEFAULT MAX SNOOZES</Text>
          <SegmentedControl
            value={settings.maxSnoozes}
            onChange={(n) => onChange({ ...settings, maxSnoozes: n })}
            p={p}
            options={MAX_SNOOZE_OPTIONS.map((n) => ({ id: n, label: n === 0 ? '∞' : String(n) }))}
          />
        </GroupCard>

        {/* Reliability */}
        <SectionLabel title="Reliability" icon="shield-check-outline" p={p} />
        <ScalePressable
          scaleTo={0.985}
          onPress={onOpenPermissions}
          style={styles.navCard}
          accessibilityRole="button"
        >
          <IconBadge icon="shield-check-outline" p={p} size={40} iconSize={20} />
          <View style={{ flex: 1 }}>
            <Text style={styles.navTitle}>Permissions & reliability</Text>
            <Text style={styles.navSub}>Notifications, exact alarms, battery</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={p.faint} />
        </ScalePressable>

        {/* Diagnostics: screenshot this if an alarm misbehaves */}
        <SectionLabel title="Diagnostics" icon="stethoscope" p={p} />
        <GroupCard p={p}>
          {diag ? (
            <>
              {([
                ['App version', `${diag.versionName} (${diag.versionCode})`, diag.versionName === '1.0.2'],
                ['Device', `${diag.device} · Android API ${diag.sdkInt}`, true],
                ['Notifications', diag.notificationsEnabled && diag.postNotificationsGranted ? 'Allowed' : 'BLOCKED', diag.notificationsEnabled && diag.postNotificationsGranted],
                ['Alarm channel importance', String(diag.channelImportance) + ' (4=high)', diag.channelImportance >= 4],
                ['Exact alarm', diag.exactAlarm ? 'Allowed' : 'BLOCKED', diag.exactAlarm],
                ['Full-screen alarm', diag.canFullScreen ? 'Allowed' : 'BLOCKED', diag.canFullScreen],
                ['Battery unrestricted', diag.batteryUnrestricted ? 'Yes' : 'No — realme may block', diag.batteryUnrestricted],
                ['Next alarm', diag.nextAlarmMs ? new Date(diag.nextAlarmMs).toLocaleString() : 'None scheduled', diag.nextAlarmMs > 0],
                ['Pending ring', diag.pendingRingId || 'None', true],
              ] as [string, string, boolean][]).map(([k, v, ok]) => (
                <View key={k} style={styles.diagRow}>
                  <MaterialCommunityIcons name={ok ? 'check-circle' : 'alert-circle'} size={17} color={ok ? p.success : p.danger} />
                  <Text style={styles.diagKey}>{k}</Text>
                  <Text style={[styles.diagVal, !ok && { color: p.danger }]}>{v}</Text>
                </View>
              ))}
              <Text style={[styles.subLabel, { marginTop: 16 }]}>LAST RING LOG</Text>
              <Text style={styles.diagLog}>{diag.ringLog || 'No ring events yet. Set a test alarm in 2 minutes.'}</Text>
              <Text style={[styles.body, { marginTop: 12 }]}>
                realme phone: Settings → Apps → WakeUp Alarm → Notifications Allow + Lock screen ON,
                Battery → Allow background activity, Auto-launch ON (thakle).
              </Text>
            </>
          ) : (
            <Text style={styles.body}>Native diagnostics unavailable (Expo Go / old build).</Text>
          )}
          <ScalePressable style={styles.diagBtn} onPress={refreshDiag}>
            <Text style={styles.diagBtnText}>Refresh diagnostics</Text>
          </ScalePressable>
        </GroupCard>

        <Text style={styles.footerNote}>
          WakeUp Alarm v1.0.2 · runs offline. Weather on My Day uses Open-Meteo.
        </Text>
      </ScrollView>
    </ScreenFadeIn>
  );
}

function makeStyles(p: Palette) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: p.bg,
    },
    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 40,
    },
    title: {
      fontSize: 28,
      fontWeight: '600',
      letterSpacing: -0.6,
      color: p.textHero,
      marginBottom: 10,
    },
    subLabel: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1.3,
      color: p.muted,
      marginBottom: 10,
    },
    swatchGrid: {
      gap: 12,
    },
    swatchRow: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      alignItems: 'center',
    },
    swatchOuter: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchInner: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 13,
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 16,
      minHeight: 72,
      ...cardShadow(p),
    },
    navTitle: {
      fontSize: 15.5,
      fontWeight: '600',
      color: p.text,
    },
    navSub: {
      fontSize: 13,
      color: p.muted,
      marginTop: 2,
    },
    diagRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
    diagKey: { flex: 1, fontSize: 13.5, color: p.muted },
    diagVal: { fontSize: 13.5, fontWeight: '600', color: p.text, maxWidth: '52%', textAlign: 'right' },
    diagLog: { fontSize: 12, lineHeight: 17, color: p.text, fontFamily: 'monospace' },
    diagBtn: { marginTop: 16, minHeight: 46, borderRadius: 14, backgroundColor: p.surfaceSunken, borderWidth: StyleSheet.hairlineWidth, borderColor: p.borderStrong, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
    diagBtnText: { fontSize: 14, fontWeight: '600', color: p.text },
    body: { color: p.muted, fontSize: 13.5, lineHeight: 20 },
    footerNote: {
      fontSize: 12.5,
      lineHeight: 18,
      color: p.faint,
      textAlign: 'center',
      marginTop: 28,
      paddingHorizontal: 16,
    },
  });
}
