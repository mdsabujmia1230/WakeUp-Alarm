import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Vibration,
  View,
} from 'react-native';
import { cancelTimerNotification, scheduleTimerNotification } from '../scheduling';
import { Palette, palette } from '../theme';
import { Settings, pad } from '../types';
import { CircularProgressRing, ScalePressable, ScreenFadeIn } from '../ui';
import { PillChip, SectionLabel, TIMER_PRESETS, cardShadow, uid } from './shared';

const alarmSound = require('../../assets/alarm.wav');

type TimerItem = {
  id: string;
  label: string;
  totalSec: number;
  endsAt: number | null; // epoch ms when running
  remainingSec: number; // when paused
  done: boolean;
};

export function TimerScreen({ settings }: { settings: Settings }) {
  const p = palette(settings);
  const styles = useMemo(() => makeStyles(p), [p]);
  const [timers, setTimers] = useState<TimerItem[]>([]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [showCreator, setShowCreator] = useState(false);
  const [minutes, setMinutes] = useState('5');
  const [seconds, setSeconds] = useState('0');
  const [label, setLabel] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const finishedRef = useRef<Set<string>>(new Set());
  const playersRef = useRef<Map<string, ReturnType<typeof createAudioPlayer>>>(new Map());
  const hasRunning = timers.some((t) => t.endsAt !== null);

  // Tick only while a timer is running (screen stays mounted across tabs).
  useEffect(() => {
    if (!hasRunning) return;
    const i = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(i);
  }, [hasRunning]);

  // Stop any finish sounds when the screen finally unmounts.
  useEffect(() => {
    const players = playersRef.current;
    return () => {
      players.forEach((player) => {
        try {
          player.pause();
          player.remove();
        } catch {
          // already removed
        }
      });
      players.clear();
    };
  }, []);

  useEffect(() => {
    for (const t of timers) {
      if (t.endsAt && t.endsAt <= Date.now() && !finishedRef.current.has(t.id)) {
        finishedRef.current.add(t.id);
        setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
        const player = createAudioPlayer(alarmSound);
        playersRef.current.set(t.id, player);
        player.play();
        setTimeout(() => {
          try {
            player.remove();
          } catch {
            // already removed
          }
          playersRef.current.delete(t.id);
        }, 15000);
        if (settings.vibration) Vibration.vibrate([0, 400, 200, 400]);
        setTimers((prev) =>
          prev.map((x) => (x.id === t.id ? { ...x, endsAt: null, remainingSec: 0, done: true } : x)),
        );
      }
    }
  }, [timers, settings.vibration]);

  const startTimer = (total: number, timerLabel: string) => {
    if (total <= 0) return;
    const item: TimerItem = {
      id: uid(),
      label: timerLabel.trim() || 'Timer',
      totalSec: total,
      endsAt: Date.now() + total * 1000,
      remainingSec: total,
      done: false,
    };
    setNowMs(Date.now());
    setTimers((prev) => [item, ...prev]);
    setFocusedId(item.id);
    setShowCreator(false);
    scheduleTimerNotification(item.id, item.label, total).catch(() => {});
  };

  const add = () => {
    const total = (parseInt(minutes, 10) || 0) * 60 + (parseInt(seconds, 10) || 0);
    startTimer(total, label);
    setLabel('');
  };

  const remainingOf = (t: TimerItem) =>
    t.endsAt ? Math.max(0, Math.ceil((t.endsAt - nowMs) / 1000)) : t.remainingSec;

  const fmt = (s: number) => {
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  };

  const pauseTimer = (item: TimerItem) => {
    cancelTimerNotification(item.id).catch(() => {});
    setTimers((prev) =>
      prev.map((x) =>
        x.id === item.id
          ? // Never pause at 0: resuming would fire instantly + a stray notification.
            { ...x, endsAt: null, remainingSec: Math.max(1, remainingOf(x)) }
          : x,
      ),
    );
  };

  const resumeTimer = (item: TimerItem) => {
    if (item.remainingSec <= 0) return;
    finishedRef.current.delete(item.id);
    setNowMs(Date.now());
    scheduleTimerNotification(item.id, item.label, item.remainingSec).catch(() => {});
    setTimers((prev) =>
      prev.map((x) => (x.id === item.id ? { ...x, endsAt: Date.now() + x.remainingSec * 1000 } : x)),
    );
  };

  const removeTimer = (id: string) => {
    cancelTimerNotification(id).catch(() => {});
    finishedRef.current.delete(id);
    const player = playersRef.current.get(id);
    if (player) {
      try {
        player.pause();
        player.remove();
      } catch {
        // already removed
      }
      playersRef.current.delete(id);
    }
    setTimers((prev) => prev.filter((x) => x.id !== id));
    if (focusedId === id) setFocusedId(null);
  };

  const activeTimer = timers.find((t) => t.id === focusedId) ?? timers[0] ?? null;
  const otherTimers = activeTimer ? timers.filter((t) => t.id !== activeTimer.id) : [];

  const previewSec = (parseInt(minutes, 10) || 0) * 60 + (parseInt(seconds, 10) || 0);

  return (
    <ScreenFadeIn style={styles.screen}>
      <View style={styles.topBar}>
        <Text style={styles.title}>Timer</Text>
        {timers.length > 0 ? (
          <ScalePressable
            onPress={() => setShowCreator((s) => !s)}
            style={styles.addToggleBtn}
            accessibilityLabel="Add custom timer"
          >
            <MaterialCommunityIcons
              name={showCreator ? 'close' : 'plus'}
              size={16}
              color={p.accentText}
            />
            <Text style={styles.addToggleText}>{showCreator ? 'Close' : 'Custom'}</Text>
          </ScalePressable>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Hero Circular Progress Ring (when a timer is active) */}
        {activeTimer ? (
          <View style={styles.heroCard}>
            <CircularProgressRing
              size={236}
              strokeWidth={7}
              progress={
                activeTimer.done
                  ? 0
                  : activeTimer.totalSec > 0
                    ? remainingOf(activeTimer) / activeTimer.totalSec
                    : 0
              }
              trackColor={p.surfaceSunken}
              activeColor={activeTimer.done ? p.success : p.accent}
              showTicks
              tickColor={p.borderStrong}
            >
              <Text style={styles.heroTimerLabel} numberOfLines={1}>
                {activeTimer.label}
              </Text>
              <Text
                style={[
                  styles.heroDigits,
                  activeTimer.done && { color: p.success },
                ]}
                adjustsFontSizeToFit
                numberOfLines={1}
              >
                {fmt(remainingOf(activeTimer))}
              </Text>
              <View style={styles.heroStatusPill}>
                <Text
                  style={[
                    styles.heroStatusText,
                    activeTimer.done && { color: p.success },
                  ]}
                >
                  {activeTimer.done
                    ? 'FINISHED'
                    : activeTimer.endsAt
                      ? `OF ${fmt(activeTimer.totalSec)}`
                      : 'PAUSED'}
                </Text>
              </View>
            </CircularProgressRing>

            <View style={styles.heroControls}>
              <ScalePressable
                onPress={() => removeTimer(activeTimer.id)}
                style={styles.roundSecondaryBtn}
                accessibilityLabel="Cancel timer"
              >
                <MaterialCommunityIcons name="close" size={24} color={p.danger} />
              </ScalePressable>

              {!activeTimer.done ? (
                <ScalePressable
                  onPress={() =>
                    activeTimer.endsAt ? pauseTimer(activeTimer) : resumeTimer(activeTimer)
                  }
                  style={styles.roundPrimaryBtn}
                  accessibilityLabel={activeTimer.endsAt ? 'Pause timer' : 'Resume timer'}
                >
                  <MaterialCommunityIcons
                    name={activeTimer.endsAt ? 'pause' : 'play'}
                    size={30}
                    color={p.onAccent}
                  />
                </ScalePressable>
              ) : (
                <ScalePressable
                  onPress={() => {
                    const total = activeTimer.totalSec;
                    const lbl = activeTimer.label;
                    removeTimer(activeTimer.id);
                    startTimer(total, lbl);
                  }}
                  style={styles.roundPrimaryBtn}
                  accessibilityLabel="Restart timer"
                >
                  <MaterialCommunityIcons name="restart" size={28} color={p.onAccent} />
                </ScalePressable>
              )}
            </View>
          </View>
        ) : null}

        {/* Setup / Creator Card (shown by default when idle, or toggled when timers running) */}
        {(!activeTimer || showCreator) && (
          <View style={styles.setupCard}>
            {!activeTimer && (
              <View style={styles.idleRingWrap}>
                <CircularProgressRing
                  size={224}
                  strokeWidth={6}
                  progress={previewSec > 0 ? 1 : 0}
                  trackColor={p.surfaceSunken}
                  activeColor={p.accentBorder}
                  showTicks
                  tickColor={p.borderStrong}
                >
                  <View style={styles.ringInputRow}>
                    <View style={styles.ringField}>
                      <TextInput
                        style={styles.ringTimeInput}
                        value={minutes}
                        onChangeText={setMinutes}
                        keyboardType="number-pad"
                        maxLength={3}
                        placeholder="00"
                        placeholderTextColor={p.faint}
                        selectTextOnFocus
                      />
                      <Text style={styles.ringUnit}>MIN</Text>
                    </View>
                    <Text style={styles.ringColon}>:</Text>
                    <View style={styles.ringField}>
                      <TextInput
                        style={styles.ringTimeInput}
                        value={seconds}
                        onChangeText={setSeconds}
                        keyboardType="number-pad"
                        maxLength={2}
                        placeholder="00"
                        placeholderTextColor={p.faint}
                        selectTextOnFocus
                      />
                      <Text style={styles.ringUnit}>SEC</Text>
                    </View>
                  </View>
                </CircularProgressRing>
              </View>
            )}

            {activeTimer && showCreator && (
              <View style={styles.compactInputRow}>
                <View style={styles.compactField}>
                  <TextInput
                    style={styles.compactTimeInput}
                    value={minutes}
                    onChangeText={setMinutes}
                    keyboardType="number-pad"
                    maxLength={3}
                    placeholder="05"
                    placeholderTextColor={p.faint}
                  />
                  <Text style={styles.ringUnit}>MIN</Text>
                </View>
                <Text style={styles.compactColon}>:</Text>
                <View style={styles.compactField}>
                  <TextInput
                    style={styles.compactTimeInput}
                    value={seconds}
                    onChangeText={setSeconds}
                    keyboardType="number-pad"
                    maxLength={2}
                    placeholder="00"
                    placeholderTextColor={p.faint}
                  />
                  <Text style={styles.ringUnit}>SEC</Text>
                </View>
              </View>
            )}

            <View style={styles.labelStartRow}>
              <TextInput
                style={styles.labelInput}
                value={label}
                onChangeText={setLabel}
                placeholder="Timer label (optional)"
                placeholderTextColor={p.faint}
              />
              <ScalePressable
                onPress={add}
                disabled={previewSec <= 0}
                style={[styles.startCircleBtn, previewSec <= 0 && styles.btnDisabled]}
                accessibilityLabel="Start timer"
              >
                <MaterialCommunityIcons name="play" size={24} color={p.onAccent} />
              </ScalePressable>
            </View>
          </View>
        )}

        {/* Quick Preset Chips */}
        <SectionLabel title="Quick Presets" icon="timer-sand" p={p} first={false} />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.presetRow}
        >
          {TIMER_PRESETS.map((min) => (
            <PillChip
              key={min}
              p={p}
              icon="timer-play-outline"
              label={`${min} min`}
              active={false}
              onPress={() => {
                startTimer(min * 60, label);
                setLabel('');
              }}
            />
          ))}
        </ScrollView>

        {/* Additional Concurrent Timers */}
        {otherTimers.length > 0 && (
          <>
            <SectionLabel
              title="Other Timers"
              icon="timer-outline"
              right={<Text style={styles.sectionCount}>{otherTimers.length}</Text>}
              p={p}
            />
            {otherTimers.map((item) => {
              const remaining = remainingOf(item);
              const progress = item.totalSec > 0 ? remaining / item.totalSec : 0;
              return (
                <ScalePressable
                  key={item.id}
                  scaleTo={0.985}
                  onPress={() => setFocusedId(item.id)}
                  style={styles.timerCard}
                >
                  <CircularProgressRing
                    size={64}
                    strokeWidth={4}
                    progress={item.done ? 0 : progress}
                    trackColor={p.surfaceSunken}
                    activeColor={item.done ? p.success : p.accent}
                  >
                    <MaterialCommunityIcons
                      name={item.done ? 'check' : item.endsAt ? 'timer-sand' : 'pause'}
                      size={20}
                      color={item.done ? p.success : p.accentText}
                    />
                  </CircularProgressRing>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardLabel} numberOfLines={1}>
                      {item.label}
                    </Text>
                    <Text
                      style={[
                        styles.cardDigits,
                        item.done && { color: p.success },
                      ]}
                    >
                      {fmt(remaining)}
                    </Text>
                    <Text style={styles.cardMeta}>
                      {item.done ? 'Finished' : item.endsAt ? `of ${fmt(item.totalSec)}` : 'Paused'}
                    </Text>
                  </View>

                  <View style={styles.cardBtns}>
                    {!item.done && (
                      <ScalePressable
                        onPress={() => (item.endsAt ? pauseTimer(item) : resumeTimer(item))}
                        style={styles.smallCircleAccent}
                        accessibilityLabel={item.endsAt ? 'Pause' : 'Resume'}
                      >
                        <MaterialCommunityIcons
                          name={item.endsAt ? 'pause' : 'play'}
                          size={19}
                          color={p.onAccent}
                        />
                      </ScalePressable>
                    )}
                    <ScalePressable
                      onPress={() => removeTimer(item.id)}
                      style={styles.smallCircleCancel}
                      accessibilityLabel="Delete timer"
                    >
                      <MaterialCommunityIcons name="close" size={19} color={p.danger} />
                    </ScalePressable>
                  </View>
                </ScalePressable>
              );
            })}
          </>
        )}
      </ScrollView>
    </ScreenFadeIn>
  );
}

function makeStyles(p: Palette) {
  const tabular = { fontVariant: ['tabular-nums'] as const };
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: p.bg,
      paddingHorizontal: 20,
      paddingTop: 12,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    title: {
      fontSize: 28,
      fontWeight: '600',
      letterSpacing: -0.6,
      color: p.textHero,
    },
    addToggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: p.accentSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.accentBorder,
      borderRadius: 999,
      paddingHorizontal: 16,
      paddingVertical: 10,
      minHeight: 44,
    },
    addToggleText: {
      fontSize: 13,
      fontWeight: '600',
      color: p.accentText,
    },
    scrollContent: {
      paddingBottom: 40,
    },

    /* Hero Timer Card */
    heroCard: {
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 24,
      paddingVertical: 26,
      paddingHorizontal: 20,
      alignItems: 'center',
      marginBottom: 14,
      ...cardShadow(p),
    },
    heroTimerLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: p.muted,
      maxWidth: 160,
      marginBottom: 4,
    },
    heroDigits: {
      fontSize: 48,
      fontWeight: '300',
      letterSpacing: -1.5,
      color: p.textHero,
      maxWidth: 190,
      ...tabular,
    },
    heroStatusPill: {
      marginTop: 6,
      backgroundColor: p.surfaceSunken,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 5,
    },
    heroStatusText: {
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 1.2,
      color: p.muted,
      ...tabular,
    },
    heroControls: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 24,
      marginTop: 24,
    },
    roundPrimaryBtn: {
      width: 68,
      height: 68,
      borderRadius: 34,
      backgroundColor: p.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    roundSecondaryBtn: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: p.surfaceSunken,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },

    /* Setup Card */
    setupCard: {
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 24,
      padding: 20,
      marginBottom: 8,
      ...cardShadow(p),
    },
    idleRingWrap: {
      alignItems: 'center',
      paddingTop: 6,
      paddingBottom: 20,
    },
    ringInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    ringField: {
      alignItems: 'center',
    },
    ringTimeInput: {
      fontSize: 40,
      fontWeight: '300',
      color: p.textHero,
      minWidth: 72,
      textAlign: 'center',
      paddingHorizontal: 8,
      paddingVertical: 6,
      backgroundColor: p.surfaceSunken,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      ...tabular,
    },
    ringColon: {
      fontSize: 34,
      fontWeight: '300',
      color: p.faint,
      marginBottom: 16,
    },
    ringUnit: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 1.2,
      color: p.faint,
      marginTop: 2,
    },
    compactInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      marginBottom: 14,
    },
    compactField: {
      alignItems: 'center',
    },
    compactTimeInput: {
      backgroundColor: p.inputBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.borderStrong,
      borderRadius: 14,
      fontSize: 28,
      fontWeight: '400',
      color: p.textHero,
      minWidth: 82,
      paddingHorizontal: 10,
      paddingVertical: 10,
      textAlign: 'center',
      ...tabular,
    },
    compactColon: {
      fontSize: 28,
      fontWeight: '300',
      color: p.faint,
      marginBottom: 16,
    },
    labelStartRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    labelInput: {
      flex: 1,
      backgroundColor: p.inputBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.borderStrong,
      borderRadius: 16,
      paddingHorizontal: 16,
      height: 52,
      fontSize: 15,
      color: p.text,
    },
    startCircleBtn: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: p.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    btnDisabled: {
      opacity: 0.4,
    },

    /* Presets */
    presetRow: {
      flexDirection: 'row',
      gap: 10,
      paddingVertical: 2,
      paddingRight: 4,
    },
    sectionCount: {
      fontSize: 12,
      fontWeight: '600',
      color: p.faint,
      ...tabular,
    },

    /* Multi-timer Cards */
    timerCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 16,
      marginBottom: 10,
      ...cardShadow(p),
    },
    cardLabel: {
      fontSize: 13.5,
      fontWeight: '600',
      color: p.muted,
    },
    cardDigits: {
      fontSize: 26,
      fontWeight: '400',
      letterSpacing: -0.8,
      color: p.textHero,
      marginTop: 1,
      ...tabular,
    },
    cardMeta: {
      fontSize: 12,
      color: p.faint,
      marginTop: 1,
      ...tabular,
    },
    cardBtns: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    smallCircleAccent: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: p.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    smallCircleCancel: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: p.surfaceSunken,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
