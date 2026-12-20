import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { Accelerometer } from 'expo-sensors';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QrScanner from './QrScanner';
import { Palette, palette } from './theme';
import { toneSourceFor } from './tones';
import { Alarm, Settings, pad } from './types';
import { CircularProgressRing, MciName, ScalePressable } from './ui';

type Problem = { text: string; answer: number };

function makeProblem(difficulty: 1 | 2 | 3): Problem {
  const rand = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
  if (difficulty === 1) {
    const a = rand(3, 19);
    const b = rand(3, 19);
    return { text: `${a} + ${b} = ?`, answer: a + b };
  }
  if (difficulty === 2) {
    const a = rand(12, 49);
    const b = rand(12, 49);
    return Math.random() < 0.5
      ? { text: `${a} + ${b} = ?`, answer: a + b }
      : { text: `${a + b} − ${b} = ?`, answer: a };
  }
  const a = rand(6, 15);
  const b = rand(6, 15);
  const c = rand(3, 29);
  return { text: `${a} × ${b} + ${c} = ?`, answer: a * b + c };
}

function randomPassword() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

export default function RingingScreen({
  alarm,
  settings,
  snoozeCount,
  nativeRinging,
  onSnooze,
  onDismiss,
}: {
  alarm: Alarm;
  settings: Settings;
  snoozeCount: number;
  nativeRinging?: boolean;
  onSnooze: () => void;
  onDismiss: () => void;
}) {
  const [now, setNow] = useState(new Date());
  const [solving, setSolving] = useState(false);
  const [solved, setSolved] = useState(0);
  const [problem, setProblem] = useState<Problem>(() => makeProblem(alarm.mathDifficulty));
  const [input, setInput] = useState('');
  const [wrong, setWrong] = useState(false);
  const [shakes, setShakes] = useState(0);
  const [showQr, setShowQr] = useState(false);
  const [qrMsg, setQrMsg] = useState('');
  const passwordTarget = useMemo(
    () => (alarm.password ? alarm.password : randomPassword()),
    [alarm.password],
  );

  const canSnooze = alarm.maxSnoozes === 0 || snoozeCount < alarm.maxSnoozes;
  const nextSnoozeMin = useMemo(
    () =>
      alarm.decreasingSnooze
        ? Math.max(1, Math.round(alarm.snoozeIntervalMin / (snoozeCount + 1)))
        : alarm.snoozeIntervalMin,
    [alarm, snoozeCount],
  );

  const challengeMeta: { label: string; icon: MciName } =
    alarm.challengeType === 'math'
      ? { label: 'Dismiss · Solve math', icon: 'calculator-variant-outline' }
      : alarm.challengeType === 'password'
        ? { label: 'Dismiss · Type password', icon: 'lock-outline' }
        : alarm.challengeType === 'qr'
          ? { label: 'Dismiss · Scan QR code', icon: 'qrcode-scan' }
          : alarm.challengeType === 'shake'
            ? { label: `Dismiss · Shake ${alarm.shakeCount}×`, icon: 'vibrate' }
            : { label: 'Dismiss', icon: 'check-circle-outline' };

  // Sound + vibration
  useEffect(() => {
    const clock = setInterval(() => setNow(new Date()), 1000);
    if (nativeRinging) return () => clearInterval(clock);
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    const source = toneSourceFor(alarm);
    const player = source ? createAudioPlayer(source) : null;
    let ramp: ReturnType<typeof setInterval> | undefined;
    if (player) {
      player.loop = true;
      player.volume = settings.gradualVolume ? 0.4 : 1;
      player.play();
      let vol = settings.gradualVolume ? 0.4 : 1;
      if (settings.gradualVolume) {
        ramp = setInterval(() => {
          vol = Math.min(1, vol + 0.075);
          player.volume = vol;
          if (vol >= 1 && ramp) clearInterval(ramp);
        }, 1000);
      }
    }
    if (settings.vibration || alarm.ringtone === 'none') Vibration.vibrate([0, 600, 300, 600, 300], true);
    return () => {
      clearInterval(clock);
      if (ramp) clearInterval(ramp);
      Vibration.cancel();
      try {
        player?.pause();
        player?.remove();
      } catch {
        // player may already be gone
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Shake detection
  const lastShake = useRef(0);
  const shakesRef = useRef(0);
  useEffect(() => {
    if (!solving || alarm.challengeType !== 'shake') return;
    Accelerometer.setUpdateInterval(100);
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      const mag = Math.sqrt(x * x + y * y + z * z);
      const t = Date.now();
      if (mag > 1.8 && t - lastShake.current > 350) {
        lastShake.current = t;
        shakesRef.current += 1;
        setShakes(shakesRef.current);
        if (shakesRef.current >= alarm.shakeCount) setTimeout(onDismiss, 50);
      }
    });
    return () => sub.remove();
  }, [solving, alarm.challengeType, alarm.shakeCount, onDismiss]);

  const submitMath = () => {
    if (!input.trim()) return;
    if (parseInt(input, 10) === problem.answer) {
      const next = solved + 1;
      setInput('');
      setWrong(false);
      if (next >= alarm.mathCount) onDismiss();
      else {
        setSolved(next);
        setProblem(makeProblem(alarm.mathDifficulty));
      }
    } else {
      setWrong(true);
      setInput('');
      setProblem(makeProblem(alarm.mathDifficulty));
    }
  };

  const submitPassword = () => {
    if (input.trim().toUpperCase() === passwordTarget.toUpperCase()) onDismiss();
    else {
      setWrong(true);
      setInput('');
    }
  };

  const startDismiss = () => {
    if (alarm.challengeType === 'none') onDismiss();
    else if (alarm.challengeType === 'qr') {
      if (!alarm.qrCode) {
        // No code saved: don't trap the user.
        onDismiss();
      } else setShowQr(true);
    } else setSolving(true);
  };

  // Ringing screen is always dark atmospheric obsidian with user's accent
  const p = palette({ ...settings, theme: 'dark' });
  const styles = useMemo(() => makeStyles(p), [p]);

  // 3 staggered concentric pulsing rings
  const [rings] = useState(() => [
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]);

  useEffect(() => {
    const loops: Animated.CompositeAnimation[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];

    rings.forEach((val, idx) => {
      const start = () => {
        const loop = Animated.loop(
          Animated.timing(val, {
            toValue: 1,
            duration: 2400,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        );
        loops.push(loop);
        loop.start();
      };
      if (idx === 0) start();
      else timers.push(setTimeout(start, idx * 800));
    });

    return () => {
      timers.forEach(clearTimeout);
      loops.forEach((l) => l.stop());
    };
  }, [rings]);

  const ringAnimStyle = (val: Animated.Value) => ({
    opacity: val.interpolate({
      inputRange: [0, 0.15, 1],
      outputRange: [0, 0.5, 0],
    }),
    transform: [
      {
        scale: val.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 2.35],
        }),
      },
    ],
  });

  const ampm = now.getHours() >= 12 ? 'PM' : 'AM';
  const hour12 = now.getHours() % 12 === 0 ? 12 : now.getHours() % 12;
  const alarmAmpm = alarm.hour >= 12 ? 'PM' : 'AM';
  const alarmHour12 = alarm.hour % 12 === 0 ? 12 : alarm.hour % 12;

  return (
    <SafeAreaView style={styles.root}>
      {/* Subtle atmospheric radial halo */}
      <View pointerEvents="none" style={styles.glowOuter} />
      <View pointerEvents="none" style={styles.glowInner} />

      <KeyboardAvoidingView
        style={{ flex: 1, width: '100%' }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            solving && styles.scrollContentSolving,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Top Visual + Clock */}
          <View style={styles.heroCenter}>
            {!solving && (
              <View style={styles.bellWrap}>
                {rings.map((val, i) => (
                  <Animated.View key={i} style={[styles.pulseRing, ringAnimStyle(val)]} />
                ))}
                <View style={styles.bellCircle}>
                  <MaterialCommunityIcons name="alarm" size={38} color={p.onAccent} />
                </View>
              </View>
            )}

            <Text style={styles.label} numberOfLines={2}>
              {alarm.label}
            </Text>

            <View style={styles.timeRow}>
              <Text
                style={[styles.time, solving && styles.timeCompact]}
                adjustsFontSizeToFit
                numberOfLines={1}
              >
                {hour12}:{pad(now.getMinutes())}
              </Text>
              <Text style={[styles.ampm, solving && styles.ampmCompact]}>{ampm}</Text>
            </View>

            <View style={styles.metaPill}>
              <MaterialCommunityIcons name="clock-outline" size={13} color={p.muted} />
              <Text style={styles.metaText}>
                Alarm {alarmHour12}:{pad(alarm.minute)} {alarmAmpm}
                {snoozeCount > 0 ? ` · Snoozed ${snoozeCount}×` : ''}
              </Text>
            </View>

            {qrMsg ? (
              <View style={styles.warnBanner}>
                <MaterialCommunityIcons name="alert-circle-outline" size={16} color={p.danger} />
                <Text style={styles.warnText}>{qrMsg}</Text>
              </View>
            ) : null}
          </View>

          {/* Bottom Controls or Active Challenge */}
          {solving && alarm.challengeType === 'math' ? (
            <View style={styles.challengeCard}>
              <View style={styles.challengeHeader}>
                <View style={styles.challengeTag}>
                  <MaterialCommunityIcons
                    name="calculator-variant-outline"
                    size={15}
                    color={p.accentText}
                  />
                  <Text style={styles.challengeTagText}>MATH CHALLENGE</Text>
                </View>
                <View style={styles.stepDots}>
                  {Array.from({ length: alarm.mathCount }, (_, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.stepDot,
                        idx < solved && { backgroundColor: p.success },
                        idx === solved && { backgroundColor: p.accent, width: 18 },
                      ]}
                    />
                  ))}
                </View>
              </View>

              <Text style={styles.problemText}>{problem.text}</Text>

              {wrong ? (
                <Text style={styles.challengeError}>Incorrect — solve the new equation</Text>
              ) : (
                <Text style={styles.challengeHint}>
                  Problem {solved + 1} of {alarm.mathCount}
                </Text>
              )}

              <TextInput
                style={styles.answerInput}
                value={input}
                onChangeText={setInput}
                keyboardType="number-pad"
                autoFocus
                placeholder="Type answer"
                placeholderTextColor={p.faint}
                onSubmitEditing={submitMath}
              />

              <ScalePressable style={styles.submitBtn} onPress={submitMath}>
                <MaterialCommunityIcons name="check" size={20} color={p.onAccent} />
                <Text style={styles.submitBtnText}>Submit Answer</Text>
              </ScalePressable>
            </View>
          ) : solving && alarm.challengeType === 'password' ? (
            <View style={styles.challengeCard}>
              <View style={styles.challengeTag}>
                <MaterialCommunityIcons name="lock-outline" size={15} color={p.accentText} />
                <Text style={styles.challengeTagText}>TYPE TO DISMISS</Text>
              </View>

              <View style={styles.passwordBox}>
                <Text style={styles.passwordCode}>{passwordTarget}</Text>
              </View>

              {wrong ? (
                <Text style={styles.challengeError}>Does not match — try again</Text>
              ) : (
                <Text style={styles.challengeHint}>Enter the code exactly as shown above</Text>
              )}

              <TextInput
                style={styles.answerInput}
                value={input}
                onChangeText={setInput}
                autoFocus
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="Enter code"
                placeholderTextColor={p.faint}
                onSubmitEditing={submitPassword}
              />

              <ScalePressable style={styles.submitBtn} onPress={submitPassword}>
                <MaterialCommunityIcons name="check" size={20} color={p.onAccent} />
                <Text style={styles.submitBtnText}>Unlock & Dismiss</Text>
              </ScalePressable>
            </View>
          ) : solving && alarm.challengeType === 'shake' ? (
            <View style={styles.challengeCard}>
              <View style={styles.challengeTag}>
                <MaterialCommunityIcons name="vibrate" size={15} color={p.accentText} />
                <Text style={styles.challengeTagText}>SHAKE CHALLENGE</Text>
              </View>

              <View style={{ marginVertical: 12 }}>
                <CircularProgressRing
                  size={156}
                  strokeWidth={7}
                  progress={shakes / Math.max(1, alarm.shakeCount)}
                  trackColor="#1B2333"
                  activeColor={p.accent}
                >
                  <MaterialCommunityIcons name="vibrate" size={24} color={p.accentText} />
                  <Text style={styles.shakeCounter}>
                    {shakes}
                    <Text style={styles.shakeTotal}> / {alarm.shakeCount}</Text>
                  </Text>
                </CircularProgressRing>
              </View>

              <Text style={styles.challengeHint}>Shake your phone firmly until full</Text>
            </View>
          ) : (
            <View style={styles.actionsWrap}>
              {canSnooze ? (
                <ScalePressable
                  scaleTo={0.96}
                  style={styles.snoozeBtn}
                  onPress={onSnooze}
                  accessibilityRole="button"
                  accessibilityLabel={`Snooze for ${nextSnoozeMin} minutes`}
                >
                  <MaterialCommunityIcons name="alarm-snooze" size={28} color={p.onAccent} />
                  <Text style={styles.snoozeText}>Snooze {nextSnoozeMin} min</Text>
                </ScalePressable>
              ) : (
                <View style={styles.limitBanner}>
                  <MaterialCommunityIcons name="alert-circle-outline" size={16} color={p.muted} />
                  <Text style={styles.limitText}>Snooze limit reached — time to get up</Text>
                </View>
              )}

              <ScalePressable
                scaleTo={0.97}
                style={styles.dismissBtn}
                onPress={startDismiss}
                accessibilityRole="button"
                accessibilityLabel={challengeMeta.label}
              >
                <MaterialCommunityIcons name={challengeMeta.icon} size={20} color="#FFFFFF" />
                <Text style={styles.dismissText}>{challengeMeta.label}</Text>
              </ScalePressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {showQr && (
        <QrScanner
          title="Scan your code"
          hint="Scan the same QR/barcode you saved for this alarm to dismiss it."
          onClose={() => setShowQr(false)}
          onScanned={(data) => {
            setShowQr(false);
            if (data === alarm.qrCode) onDismiss();
            else setQrMsg('That is not the saved code — try again.');
          }}
        />
      )}
    </SafeAreaView>
  );
}

function makeStyles(p: Palette) {
  const tabular = { fontVariant: ['tabular-nums'] as const };
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: '#06080E',
      overflow: 'hidden',
    },
    glowOuter: {
      position: 'absolute',
      width: 520,
      height: 520,
      borderRadius: 260,
      backgroundColor: p.accent,
      opacity: 0.1,
      top: -190,
      alignSelf: 'center',
    },
    glowInner: {
      position: 'absolute',
      width: 300,
      height: 300,
      borderRadius: 150,
      backgroundColor: p.accent,
      opacity: 0.14,
      top: -70,
      alignSelf: 'center',
    },
    scrollContent: {
      flexGrow: 1,
      justifyContent: 'space-between',
      paddingHorizontal: 24,
      paddingTop: 40,
      paddingBottom: 32,
    },
    scrollContentSolving: {
      justifyContent: 'center',
      paddingTop: 20,
      gap: 24,
    },
    heroCenter: {
      alignItems: 'center',
    },
    bellWrap: {
      width: 140,
      height: 140,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 24,
    },
    pulseRing: {
      position: 'absolute',
      width: 88,
      height: 88,
      borderRadius: 44,
      borderWidth: 1.5,
      borderColor: p.accentText,
    },
    bellCircle: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: p.accent,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: p.accent,
      shadowOpacity: 0.25,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
      elevation: 4,
    },
    label: {
      color: p.accentText,
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: 2.2,
      textTransform: 'uppercase',
      textAlign: 'center',
      marginBottom: 4,
    },
    timeRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 8,
    },
    time: {
      color: '#FFFFFF',
      fontSize: 92,
      fontWeight: '200',
      letterSpacing: -3.5,
      ...tabular,
    },
    timeCompact: {
      fontSize: 54,
      letterSpacing: -2,
    },
    ampm: {
      color: p.accentText,
      fontSize: 24,
      fontWeight: '600',
      letterSpacing: 0.6,
    },
    ampmCompact: {
      fontSize: 17,
    },
    metaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(255,255,255,0.05)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.08)',
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 7,
      marginTop: 8,
    },
    metaText: {
      color: p.muted,
      fontSize: 13,
      fontWeight: '500',
      ...tabular,
    },
    warnBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: p.dangerSoft,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 9,
      marginTop: 14,
    },
    warnText: {
      color: p.danger,
      fontSize: 13.5,
      fontWeight: '600',
    },

    /* Primary Actions */
    actionsWrap: {
      width: '100%',
      gap: 14,
      marginTop: 32,
    },
    snoozeBtn: {
      width: '100%',
      minHeight: 76,
      paddingHorizontal: 24,
      paddingVertical: 16,
      borderRadius: 38,
      backgroundColor: p.accent,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      shadowColor: p.accent,
      shadowOpacity: 0.22,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 3,
    },
    snoozeText: {
      color: p.onAccent,
      fontSize: 22,
      fontWeight: '700',
      letterSpacing: -0.3,
    },
    dismissBtn: {
      width: '100%',
      minHeight: 60,
      paddingHorizontal: 24,
      paddingVertical: 14,
      borderRadius: 29,
      backgroundColor: '#131926',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.16)',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    dismissText: {
      color: '#FFFFFF',
      fontSize: 16.5,
      fontWeight: '600',
    },
    limitBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 10,
    },
    limitText: {
      color: p.muted,
      fontSize: 14,
      fontWeight: '500',
    },

    /* Challenge Card */
    challengeCard: {
      width: '100%',
      backgroundColor: '#111622',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.1)',
      borderRadius: 24,
      padding: 24,
      alignItems: 'center',
      gap: 14,
    },
    challengeHeader: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    challengeTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: p.accentSoft,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    challengeTagText: {
      color: p.accentText,
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1.2,
    },
    stepDots: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    stepDot: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: '#253047',
    },
    problemText: {
      color: '#FFFFFF',
      fontSize: 42,
      fontWeight: '300',
      letterSpacing: -0.5,
      marginTop: 4,
      ...tabular,
    },
    passwordBox: {
      backgroundColor: '#0A0D14',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.1)',
      borderRadius: 16,
      paddingHorizontal: 22,
      paddingVertical: 14,
    },
    passwordCode: {
      color: '#FFFFFF',
      fontSize: 30,
      fontWeight: '600',
      letterSpacing: 5,
      ...tabular,
    },
    challengeHint: {
      color: p.muted,
      fontSize: 13.5,
      textAlign: 'center',
    },
    challengeError: {
      color: p.danger,
      fontSize: 13.5,
      fontWeight: '600',
      textAlign: 'center',
    },
    answerInput: {
      width: '100%',
      backgroundColor: '#0A0D14',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.16)',
      borderRadius: 16,
      paddingVertical: 15,
      paddingHorizontal: 16,
      color: '#FFFFFF',
      fontSize: 24,
      fontWeight: '600',
      textAlign: 'center',
      ...tabular,
    },
    submitBtn: {
      width: '100%',
      minHeight: 56,
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderRadius: 16,
      backgroundColor: p.accent,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    submitBtnText: {
      color: p.onAccent,
      fontSize: 16,
      fontWeight: '700',
    },
    shakeCounter: {
      color: '#FFFFFF',
      fontSize: 32,
      fontWeight: '400',
      marginTop: 4,
      ...tabular,
    },
    shakeTotal: {
      color: p.muted,
      fontSize: 18,
      fontWeight: '400',
    },
  });
}
