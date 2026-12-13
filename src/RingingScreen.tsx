import Ionicons from '@expo/vector-icons/Ionicons';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { Accelerometer } from 'expo-sensors';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, TextInput, Vibration, View } from 'react-native';
import QrScanner from './QrScanner';
import { palette } from './theme';
import { toneSourceFor } from './tones';
import { Alarm, Settings, pad } from './types';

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
  onSnooze,
  onDismiss,
}: {
  alarm: Alarm;
  settings: Settings;
  snoozeCount: number;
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
    [alarm.password]
  );

  const canSnooze = alarm.maxSnoozes === 0 || snoozeCount < alarm.maxSnoozes;
  const nextSnoozeMin = useMemo(
    () =>
      alarm.decreasingSnooze
        ? Math.max(1, Math.round(alarm.snoozeIntervalMin / (snoozeCount + 1)))
        : alarm.snoozeIntervalMin,
    [alarm, snoozeCount]
  );
  const challengeLabel =
    alarm.challengeType === 'math'
      ? 'Dismiss (solve math)'
      : alarm.challengeType === 'password'
        ? 'Dismiss (type password)'
        : alarm.challengeType === 'qr'
          ? 'Dismiss (scan QR code)'
          : alarm.challengeType === 'shake'
            ? `Dismiss (shake ${alarm.shakeCount}×)`
            : 'Dismiss';

  // Sound + vibration
  useEffect(() => {
    const clock = setInterval(() => setNow(new Date()), 1000);
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    const source = toneSourceFor(alarm);
    const player = source ? createAudioPlayer(source) : null;
    let ramp: ReturnType<typeof setInterval> | undefined;
    if (player) {
      player.loop = true;
      player.volume = settings.gradualVolume ? 0.15 : 1;
      player.play();
      let vol = settings.gradualVolume ? 0.15 : 1;
      if (settings.gradualVolume) {
        ramp = setInterval(() => {
          vol = Math.min(1, vol + 0.085);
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
      player?.pause();
      player?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Shake detection
  const lastShake = useRef(0);
  useEffect(() => {
    if (!solving || alarm.challengeType !== 'shake') return;
    Accelerometer.setUpdateInterval(100);
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      const mag = Math.sqrt(x * x + y * y + z * z);
      const t = Date.now();
      if (mag > 1.8 && t - lastShake.current > 350) {
        lastShake.current = t;
        setShakes((s) => {
          const next = s + 1;
          if (next >= alarm.shakeCount) setTimeout(onDismiss, 50);
          return next;
        });
      }
    });
    return () => sub.remove();
  }, [solving, alarm.challengeType, alarm.shakeCount, onDismiss]);

  const submitMath = () => {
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
    if (input.trim() === passwordTarget) onDismiss();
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

  const p = palette(settings);
  const styles = useMemo(() => makeStyles(p.accent), [p.accent]);
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1600, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const ringStyle = (delay: number) => ({
    opacity: pulse.interpolate({
      inputRange: [0, 1],
      outputRange: [0.5 - delay * 0.18, 0],
    }),
    transform: [
      {
        scale: pulse.interpolate({
          inputRange: [0, 1],
          outputRange: [1 + delay * 0.35, 1.9 + delay * 0.35],
        }),
      },
    ],
  });

  const ampm = now.getHours() >= 12 ? 'PM' : 'AM';
  const hour12 = now.getHours() % 12 === 0 ? 12 : now.getHours() % 12;
  const alarmAmpm = alarm.hour >= 12 ? 'PM' : 'AM';
  const alarmHour12 = alarm.hour % 12 === 0 ? 12 : alarm.hour % 12;

  return (
    <View style={styles.root}>
      {/* layered glow, darkest at the edges */}
      <View style={styles.glowOuter} />
      <View style={styles.glowInner} />

      <View style={styles.bellWrap}>
        <Animated.View style={[styles.pulseRing, ringStyle(0)]} />
        <Animated.View style={[styles.pulseRing, ringStyle(1)]} />
        <View style={styles.bellCircle}>
          <Ionicons name="alarm" size={40} color="#ffffff" />
        </View>
      </View>

      <Text style={styles.label}>{alarm.label}</Text>
      <View style={styles.timeRow}>
        <Text style={styles.time}>
          {hour12}:{pad(now.getMinutes())}
        </Text>
        <Text style={styles.ampm}>{ampm}</Text>
      </View>
      <Text style={styles.meta}>
        Alarm {alarmHour12}:{pad(alarm.minute)} {alarmAmpm}
        {snoozeCount > 0 ? ` · snoozed ${snoozeCount}×` : ''}
      </Text>
      {qrMsg ? <Text style={styles.warn}>{qrMsg}</Text> : null}

      {solving && alarm.challengeType === 'math' ? (
        <View style={styles.challenge}>
          <Text style={styles.problem}>{problem.text}</Text>
          <Text style={styles.meta}>
            Problem {solved + 1} of {alarm.mathCount}
            {wrong ? ' · wrong, try this one' : ''}
          </Text>
          <TextInput
            style={styles.answer}
            value={input}
            onChangeText={setInput}
            keyboardType="number-pad"
            autoFocus
            placeholder="Answer"
            placeholderTextColor="#64748b"
            onSubmitEditing={submitMath}
          />
          <Pressable style={styles.dismissBtn} onPress={submitMath}>
            <Text style={styles.dismissText}>Submit</Text>
          </Pressable>
        </View>
      ) : solving && alarm.challengeType === 'password' ? (
        <View style={styles.challenge}>
          <Text style={styles.meta}>Type this exactly to dismiss:</Text>
          <Text style={styles.problem}>{passwordTarget}</Text>
          {wrong && <Text style={styles.warn}>Wrong — check capital letters</Text>}
          <TextInput
            style={styles.answer}
            value={input}
            onChangeText={setInput}
            autoFocus
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="Password"
            placeholderTextColor="#64748b"
            onSubmitEditing={submitPassword}
          />
          <Pressable style={styles.dismissBtn} onPress={submitPassword}>
            <Text style={styles.dismissText}>Submit</Text>
          </Pressable>
        </View>
      ) : solving && alarm.challengeType === 'shake' ? (
        <View style={styles.challenge}>
          <Text style={styles.problem}>
            {shakes} / {alarm.shakeCount}
          </Text>
          <View style={styles.shakeTrack}>
            <View
              style={[
                styles.shakeFill,
                { width: `${Math.min(100, (shakes / Math.max(1, alarm.shakeCount)) * 100)}%` },
              ]}
            />
          </View>
          <Text style={styles.meta}>Shake your phone to dismiss!</Text>
        </View>
      ) : (
        <View style={styles.buttons}>
          {canSnooze && (
            <Pressable style={styles.snoozeBtn} onPress={onSnooze}>
              <Ionicons name="moon" size={26} color="#111827" />
              <Text style={styles.snoozeText}>Snooze {nextSnoozeMin} min</Text>
            </Pressable>
          )}
          <Pressable style={styles.dismissBtn} onPress={startDismiss}>
            <Text style={styles.dismissText}>{challengeLabel}</Text>
          </Pressable>
          {!canSnooze && <Text style={styles.meta}>Snooze limit reached — time to get up!</Text>}
        </View>
      )}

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
    </View>
  );
}

function makeStyles(accent: string) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: '#070b14',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      overflow: 'hidden',
    },
    glowOuter: {
      position: 'absolute',
      width: 560,
      height: 560,
      borderRadius: 280,
      backgroundColor: accent,
      opacity: 0.14,
      top: -180,
    },
    glowInner: {
      position: 'absolute',
      width: 380,
      height: 380,
      borderRadius: 190,
      backgroundColor: accent,
      opacity: 0.16,
      top: -90,
    },
    bellWrap: { width: 120, height: 120, alignItems: 'center', justifyContent: 'center', marginBottom: 26 },
    pulseRing: {
      position: 'absolute',
      width: 96,
      height: 96,
      borderRadius: 48,
      borderWidth: 2,
      borderColor: accent,
    },
    bellCircle: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: accent,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: accent,
      shadowOpacity: 0.6,
      shadowRadius: 28,
      shadowOffset: { width: 0, height: 10 },
      elevation: 12,
    },
    label: {
      color: '#c7d2fe',
      fontSize: 15,
      fontWeight: '800',
      letterSpacing: 2,
      textTransform: 'uppercase',
      textAlign: 'center',
    },
    timeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginVertical: 6 },
    time: {
      color: '#ffffff',
      fontSize: 96,
      fontWeight: '800',
      letterSpacing: -2,
      fontVariant: ['tabular-nums'],
    },
    ampm: { color: accent, fontSize: 28, fontWeight: '800', marginBottom: 20 },
    meta: { color: '#94a3b8', fontSize: 15, textAlign: 'center' },
    warn: { color: '#f87171', fontSize: 15, fontWeight: '600', textAlign: 'center', marginTop: 10 },
    buttons: { marginTop: 52, width: '100%', gap: 16, alignItems: 'center' },
    snoozeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      backgroundColor: '#f59e0b',
      borderRadius: 999,
      paddingVertical: 26,
      width: '100%',
      shadowColor: '#f59e0b',
      shadowOpacity: 0.45,
      shadowRadius: 22,
      shadowOffset: { width: 0, height: 10 },
      elevation: 10,
    },
    snoozeText: { color: '#111827', fontSize: 25, fontWeight: '800' },
    dismissBtn: {
      backgroundColor: accent,
      borderRadius: 999,
      paddingVertical: 19,
      alignItems: 'center',
      marginTop: 8,
      width: '100%',
    },
    dismissText: { color: '#ffffff', fontSize: 19, fontWeight: '700' },
    challenge: {
      marginTop: 36,
      width: '100%',
      alignItems: 'center',
      gap: 14,
      backgroundColor: 'rgba(21,28,46,0.85)',
      borderWidth: 1,
      borderColor: '#232e47',
      borderRadius: 24,
      padding: 24,
    },
    problem: { color: '#ffffff', fontSize: 46, fontWeight: '800', letterSpacing: 1 },
    answer: {
      backgroundColor: '#0f1524',
      borderWidth: 1,
      borderColor: '#2b3752',
      color: '#ffffff',
      fontSize: 28,
      fontWeight: '700',
      textAlign: 'center',
      borderRadius: 16,
      paddingVertical: 15,
      width: '80%',
    },
    shakeTrack: {
      width: '85%',
      height: 10,
      borderRadius: 5,
      backgroundColor: '#1c2539',
      overflow: 'hidden',
    },
    shakeFill: { height: 10, borderRadius: 5, backgroundColor: accent },
  });
}
