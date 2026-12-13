import DateTimePicker from '@react-native-community/datetimepicker';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as Location from 'expo-location';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QrScanner from './QrScanner';
import { cancelTimerNotification, scheduleTimerNotification } from './scheduling';
import { ACCENTS, Palette, palette } from './theme';
import { BUNDLED_TONES, RINGTONE_OPTIONS, toneNameFor, toneSourceFor } from './tones';
import {
  Alarm,
  ChallengeType,
  DAY_NAMES,
  Reminder,
  ReminderRepeat,
  RingtoneId,
  Settings,
  nextFireDate,
  nextReminderDate,
  normalizeAlarm,
  normalizeReminder,
  pad,
} from './types';

const alarmSound = require('../assets/alarm.wav');

const SNOOZE_INTERVALS = [1, 3, 5, 10, 15];
const MAX_SNOOZE_OPTIONS = [0, 1, 2, 3, 5, 10];
const QUICK_MINUTES = [5, 10, 15, 30, 60];
const NAP_MINUTES = [20, 30, 45, 90];
const SHAKE_OPTIONS = [5, 10, 20, 30];
const WAKE_CHECK_OPTIONS = [0, 5, 10, 15];
const REMINDER_ICONS = ['🔔', '💊', '🎂', '💼', '🏃', '📞', '🛒', '✈️'];
const REMINDER_REPEATS: { id: ReminderRepeat; label: string }[] = [
  { id: 'once', label: 'Once' },
  { id: 'hourly', label: 'Hourly' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
];
const CHALLENGES: { id: ChallengeType; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'math', label: 'Math' },
  { id: 'password', label: 'Password' },
  { id: 'qr', label: 'QR code' },
  { id: 'shake', label: 'Shake' },
];

const uid = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
// Alarms fire on whole minutes; round up so "in 5 min" never lands in the past.
const minutesFromNow = (minutes: number) =>
  new Date(Math.ceil((Date.now() + minutes * 60_000) / 60_000) * 60_000);
const fmtTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fmtDateTime = (d: Date) =>
  `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} ${fmtTime(d)}`;

function challengeSummary(a: Alarm): string {
  switch (a.challengeType) {
    case 'math':
      return `Math ×${a.mathCount}`;
    case 'password':
      return 'Password';
    case 'qr':
      return 'QR scan';
    case 'shake':
      return `Shake ×${a.shakeCount}`;
    default:
      return '';
  }
}

/* ---------- shared bits ---------- */

type Styles = ReturnType<typeof makeStyles>;

function Chip({
  label,
  active,
  onPress,
  styles,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  styles: Styles;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Section({ title, styles }: { title: string; styles: Styles }) {
  return <Text style={styles.section}>{title}</Text>;
}

function ToggleRow({
  title,
  desc,
  value,
  onChange,
  styles,
  p,
}: {
  title: string;
  desc?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  styles: Styles;
  p: Palette;
}) {
  return (
    <View style={styles.card}>
      <View style={{ flex: 1 }}>
        <Text style={styles.cardTitle}>{title}</Text>
        {!!desc && <Text style={styles.meta}>{desc}</Text>}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: p.border, true: p.accent }}
        thumbColor={p.card}
      />
    </View>
  );
}

function EditorHeader({
  title,
  onClose,
  onSave,
  styles,
}: {
  title: string;
  onClose: () => void;
  onSave: () => void;
  styles: Styles;
}) {
  return (
    <View style={styles.editorHeader}>
      <Pressable onPress={onClose}>
        <Text style={styles.link}>Cancel</Text>
      </Pressable>
      <Text style={styles.editorTitle}>{title}</Text>
      <Pressable onPress={onSave}>
        <Text style={[styles.link, styles.bold]}>Save</Text>
      </Pressable>
    </View>
  );
}

/* ---------- Alarm editor ---------- */

function AlarmEditor({
  alarm,
  isNew,
  settings,
  onSave,
  onDelete,
  onClose,
}: {
  alarm: Alarm;
  isNew: boolean;
  settings: Settings;
  onSave: (a: Alarm) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const p = palette(settings);
  const styles = useMemo(() => makeStyles(p), [p]);
  const [draft, setDraft] = useState<Alarm>(alarm);
  const [showPicker, setShowPicker] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [error, setError] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const playerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopPreview = useCallback(() => {
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = null;
    try {
      playerRef.current?.pause();
      playerRef.current?.remove();
    } catch {
      // player may already be gone
    }
    playerRef.current = null;
    setPreviewing(false);
  }, []);

  useEffect(() => stopPreview, [stopPreview]);

  const pickerDate = new Date();
  pickerDate.setHours(draft.hour, draft.minute, 0, 0);

  const toggleDay = (d: number) =>
    setDraft((prev) => ({
      ...prev,
      days: prev.days.includes(d) ? prev.days.filter((x) => x !== d) : [...prev.days, d].sort(),
    }));

  const pickCustomTone = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'audio/*',
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setDraft((prev) => ({
        ...prev,
        ringtone: 'custom',
        customToneUri: asset.uri,
        customToneName: asset.name || 'My music',
      }));
    } catch {
      setError('Could not open the file picker. Try again.');
    }
  };

  const chooseRingtone = (id: RingtoneId) => {
    stopPreview();
    if (id === 'custom') {
      setDraft((prev) => ({ ...prev, ringtone: 'custom' }));
      if (!draft.customToneUri) void pickCustomTone();
    } else {
      setDraft((prev) => ({ ...prev, ringtone: id }));
    }
  };

  const preview = async () => {
    if (previewing) {
      stopPreview();
      return;
    }
    const source = toneSourceFor(draft);
    if (!source) return;
    try {
      await setAudioModeAsync({ playsInSilentMode: true });
      const player = createAudioPlayer(source);
      playerRef.current = player;
      player.play();
      setPreviewing(true);
      previewTimer.current = setTimeout(stopPreview, 8000);
    } catch {
      setError('Could not play a preview of this tone.');
      stopPreview();
    }
  };

  const save = () => {
    if (draft.challengeType === 'password' && draft.password.length === 1) {
      setError('Password must be 2–10 characters, or leave it empty for a random code.');
      return;
    }
    if (draft.challengeType === 'qr' && !draft.qrCode) {
      setError('Scan a QR/barcode first — that exact code is what you will scan to dismiss.');
      return;
    }
    if (draft.ringtone === 'custom' && !draft.customToneUri) {
      setError('Choose a music file, or pick a built-in tone.');
      return;
    }
    stopPreview();
    onSave(normalizeAlarm({ ...draft, enabled: true }));
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.editor} keyboardShouldPersistTaps="handled">
          <EditorHeader title={isNew ? 'New Alarm' : 'Edit Alarm'} onClose={onClose} onSave={save} styles={styles} />

          <Pressable style={styles.timeButton} onPress={() => setShowPicker(true)}>
            <Text style={styles.bigTime}>
              {pad(draft.hour)}:{pad(draft.minute)}
            </Text>
            <Text style={styles.meta}>Tap to change time</Text>
          </Pressable>
          {showPicker && (
            <DateTimePicker
              value={pickerDate}
              mode="time"
              is24Hour
              themeVariant={settings.theme}
              display={Platform.OS === 'android' ? 'clock' : 'spinner'}
              onChange={(_, date) => {
                setShowPicker(Platform.OS === 'ios');
                if (date) setDraft((prev) => ({ ...prev, hour: date.getHours(), minute: date.getMinutes() }));
              }}
            />
          )}

          <Section title="Label" styles={styles} />
          <TextInput
            style={styles.input}
            value={draft.label}
            onChangeText={(label) => setDraft((prev) => ({ ...prev, label }))}
            placeholder="Alarm"
            placeholderTextColor={p.muted}
          />

          <Section title="Repeat" styles={styles} />
          <View style={styles.chipRow}>
            {DAY_NAMES.map((name, d) => {
              const active = draft.days.includes(d);
              return (
                <Pressable
                  key={name}
                  onPress={() => toggleDay(d)}
                  style={[styles.dayChip, active && styles.chipActive]}
                >
                  <Text style={[styles.dayText, active && styles.chipTextActive]}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.meta}>
            {draft.days.length === 0 ? 'Once (next occurrence)' : draft.days.map((d) => DAY_NAMES[d]).join(' ')}
          </Text>

          <Section title="Dismiss challenge" styles={styles} />
          <View style={styles.chipRow}>
            {CHALLENGES.map((c) => (
              <Chip
                key={c.id}
                label={c.label}
                styles={styles}
                active={draft.challengeType === c.id}
                onPress={() => setDraft((prev) => ({ ...prev, challengeType: c.id }))}
              />
            ))}
          </View>

          {draft.challengeType === 'math' && (
            <>
              <Section title="Math difficulty" styles={styles} />
              <View style={styles.chipRow}>
                {([1, 2, 3] as const).map((lvl) => (
                  <Chip
                    key={lvl}
                    styles={styles}
                    label={lvl === 1 ? 'Easy' : lvl === 2 ? 'Medium' : 'Hard'}
                    active={draft.mathDifficulty === lvl}
                    onPress={() => setDraft((prev) => ({ ...prev, mathDifficulty: lvl }))}
                  />
                ))}
              </View>
              <Section title="Problems to solve" styles={styles} />
              <View style={styles.chipRow}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Chip
                    key={n}
                    styles={styles}
                    label={String(n)}
                    active={draft.mathCount === n}
                    onPress={() => setDraft((prev) => ({ ...prev, mathCount: n }))}
                  />
                ))}
              </View>
            </>
          )}

          {draft.challengeType === 'password' && (
            <>
              <Section title="Password" styles={styles} />
              <TextInput
                style={styles.input}
                value={draft.password}
                onChangeText={(password) => setDraft((prev) => ({ ...prev, password: password.slice(0, 10) }))}
                placeholder="2–10 characters"
                placeholderTextColor={p.muted}
                maxLength={10}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Text style={styles.meta}>
                Type this exact password to dismiss. Leave it empty and a random code is shown on screen when the
                alarm rings — you copy it to dismiss.
              </Text>
            </>
          )}

          {draft.challengeType === 'qr' && (
            <>
              <Section title="QR / barcode" styles={styles} />
              <Text style={styles.meta}>
                {draft.qrCode
                  ? '✓ A code is saved. Scan that same code (e.g. on a book in another room) to dismiss.'
                  : 'No code saved yet. Scan a QR/barcode now — you will have to scan the same one to dismiss.'}
              </Text>
              <View style={[styles.chipRow, { marginTop: 10 }]}>
                <Pressable style={styles.primaryBtn} onPress={() => setShowQr(true)}>
                  <Text style={styles.primaryBtnText}>{draft.qrCode ? 'Scan a different code' : 'Scan code'}</Text>
                </Pressable>
                {!!draft.qrCode && (
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => setDraft((prev) => ({ ...prev, qrCode: '' }))}
                  >
                    <Text style={styles.secondaryBtnText}>Clear</Text>
                  </Pressable>
                )}
              </View>
            </>
          )}

          {draft.challengeType === 'shake' && (
            <>
              <Section title="Shakes needed" styles={styles} />
              <View style={styles.chipRow}>
                {SHAKE_OPTIONS.map((n) => (
                  <Chip
                    key={n}
                    styles={styles}
                    label={`${n} shakes`}
                    active={draft.shakeCount === n}
                    onPress={() => setDraft((prev) => ({ ...prev, shakeCount: n }))}
                  />
                ))}
              </View>
            </>
          )}

          <Section title="Ringtone" styles={styles} />
          <View style={styles.chipRow}>
            {RINGTONE_OPTIONS.map((opt) => (
              <Chip
                key={opt.id}
                styles={styles}
                label={opt.name}
                active={draft.ringtone === opt.id}
                onPress={() => chooseRingtone(opt.id)}
              />
            ))}
          </View>
          {draft.ringtone === 'custom' && (
            <View style={[styles.chipRow, { marginTop: 10, alignItems: 'center' }]}>
              <Text style={[styles.meta, { marginTop: 0 }]}>
                {draft.customToneName ? `♪ ${draft.customToneName}` : 'No file chosen yet'}
              </Text>
              <Pressable style={styles.secondaryBtn} onPress={() => void pickCustomTone()}>
                <Text style={styles.secondaryBtnText}>{draft.customToneUri ? 'Change file' : 'Choose file'}</Text>
              </Pressable>
            </View>
          )}
          <View style={[styles.chipRow, { marginTop: 12 }]}>
            <Pressable
              style={[styles.secondaryBtn, draft.ringtone === 'none' && styles.disabledBtn]}
              disabled={draft.ringtone === 'none'}
              onPress={() => void preview()}
            >
              <Text style={styles.secondaryBtnText}>
                {draft.ringtone === 'none' ? 'No sound to preview' : previewing ? '■ Stop preview' : '▶ Preview tone'}
              </Text>
            </Pressable>
          </View>

          <Section title="Wake-up check" styles={styles} />
          <View style={styles.chipRow}>
            {WAKE_CHECK_OPTIONS.map((min) => (
              <Chip
                key={min}
                styles={styles}
                label={min === 0 ? 'Off' : `${min} min`}
                active={draft.wakeUpCheckMin === min}
                onPress={() => setDraft((prev) => ({ ...prev, wakeUpCheckMin: min }))}
              />
            ))}
          </View>
          <Text style={styles.meta}>
            After you dismiss, we check you are really awake. No reply and the alarm rings again.
          </Text>

          <Section title="Snooze interval" styles={styles} />
          <View style={styles.chipRow}>
            {SNOOZE_INTERVALS.map((min) => (
              <Chip
                key={min}
                styles={styles}
                label={`${min} min`}
                active={draft.snoozeIntervalMin === min}
                onPress={() => setDraft((prev) => ({ ...prev, snoozeIntervalMin: min }))}
              />
            ))}
          </View>
          <Section title="Max snoozes" styles={styles} />
          <View style={styles.chipRow}>
            {MAX_SNOOZE_OPTIONS.map((n) => (
              <Chip
                key={n}
                styles={styles}
                label={n === 0 ? '∞' : String(n)}
                active={draft.maxSnoozes === n}
                onPress={() => setDraft((prev) => ({ ...prev, maxSnoozes: n }))}
              />
            ))}
          </View>
          <ToggleRow
            title="Decreasing snooze"
            desc="Each snooze gets shorter"
            value={draft.decreasingSnooze}
            onChange={(v) => setDraft((prev) => ({ ...prev, decreasingSnooze: v }))}
            styles={styles}
            p={p}
          />

          {!!error && <Text style={styles.error}>{error}</Text>}
          {!isNew && onDelete && (
            <Pressable style={styles.deleteBtn} onPress={onDelete}>
              <Text style={styles.delete}>Delete alarm</Text>
            </Pressable>
          )}
        </ScrollView>
        {showQr && (
          <QrScanner
            title="Scan your dismiss code"
            hint="Point the camera at the QR/barcode you will scan to dismiss this alarm."
            onScanned={(data) => {
              setDraft((prev) => ({ ...prev, qrCode: data }));
              setShowQr(false);
            }}
            onClose={() => setShowQr(false)}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

/* ---------- Alarms ---------- */

export function AlarmScreen({
  alarms,
  settings,
  onChange,
}: {
  alarms: Alarm[];
  settings: Settings;
  onChange: (next: Alarm[]) => void;
}) {
  const p = palette(settings);
  const styles = useMemo(() => makeStyles(p), [p]);
  const [editing, setEditing] = useState<{ alarm: Alarm; isNew: boolean } | null>(null);

  const baseAlarm = (): Partial<Alarm> => ({
    challengeType: settings.mathDefault ? 'math' : 'none',
    snoozeIntervalMin: settings.snoozeIntervalMin,
    maxSnoozes: settings.maxSnoozes,
  });

  const newAlarm = () =>
    normalizeAlarm({
      ...baseAlarm(),
      id: uid(),
      hour: 7,
      minute: 0,
      label: '',
      days: [1, 2, 3, 4, 5],
    });

  const addInMinutes = (minutes: number, label: string) => {
    const target = minutesFromNow(minutes);
    const alarm = normalizeAlarm({
      ...baseAlarm(),
      id: uid(),
      hour: target.getHours(),
      minute: target.getMinutes(),
      label,
      days: [],
      quick: true,
      enabled: true,
    });
    onChange([...alarms, alarm]);
  };

  const header = (
    <View>
      <Section title="Quick alarm" styles={styles} />
      <View style={styles.chipRow}>
        {QUICK_MINUTES.map((min) => (
          <Chip
            key={min}
            styles={styles}
            label={min === 60 ? '1 hour' : `${min} min`}
            active={false}
            onPress={() => addInMinutes(min, 'Quick alarm')}
          />
        ))}
      </View>
      <Section title="Nap" styles={styles} />
      <View style={[styles.chipRow, { marginBottom: 8 }]}>
        {NAP_MINUTES.map((min) => (
          <Chip
            key={min}
            styles={styles}
            label={`${min} min`}
            active={false}
            onPress={() => addInMinutes(min, 'Nap')}
          />
        ))}
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Alarms</Text>
        <Pressable style={styles.primaryBtn} onPress={() => setEditing({ alarm: newAlarm(), isNew: true })}>
          <Text style={styles.primaryBtnText}>+ Add</Text>
        </Pressable>
      </View>
      <FlatList
        data={alarms}
        keyExtractor={(a) => a.id}
        ListHeaderComponent={header}
        ListEmptyComponent={<Text style={styles.empty}>No alarms yet. Tap + Add, or use a quick alarm above.</Text>}
        renderItem={({ item }) => {
          const challenge = challengeSummary(item);
          const next = item.enabled ? nextFireDate(item) : null;
          return (
            <Pressable style={styles.card} onPress={() => setEditing({ alarm: item, isNew: false })}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.alarmTime, !item.enabled && styles.dimmed]}>
                  {pad(item.hour)}:{pad(item.minute)}
                </Text>
                <Text style={styles.alarmMeta}>
                  {item.label} · {item.days.length ? item.days.map((d) => DAY_NAMES[d]).join(' ') : 'Once'}
                  {challenge ? ` · ${challenge}` : ''} · {toneNameFor(item)} · Snooze {item.snoozeIntervalMin}m
                  {item.maxSnoozes > 0 ? ` ×${item.maxSnoozes}` : ''}
                  {item.wakeUpCheckMin ? ` · Wake check ${item.wakeUpCheckMin}m` : ''}
                </Text>
                {next && <Text style={styles.alarmMeta}>Next: {fmtDateTime(next)}</Text>}
              </View>
              <Switch
                value={item.enabled}
                trackColor={{ false: p.border, true: p.accent }}
                thumbColor={p.card}
                onValueChange={(v) => onChange(alarms.map((a) => (a.id === item.id ? { ...a, enabled: v } : a)))}
              />
            </Pressable>
          );
        }}
      />
      {editing && (
        <AlarmEditor
          alarm={editing.alarm}
          isNew={editing.isNew}
          settings={settings}
          onClose={() => setEditing(null)}
          onSave={(alarm) => {
            onChange(editing.isNew ? [...alarms, alarm] : alarms.map((a) => (a.id === alarm.id ? alarm : a)));
            setEditing(null);
          }}
          onDelete={
            editing.isNew
              ? undefined
              : () => {
                  onChange(alarms.filter((a) => a.id !== editing.alarm.id));
                  setEditing(null);
                }
          }
        />
      )}
    </View>
  );
}

/* ---------- Timers ---------- */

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
  const [minutes, setMinutes] = useState('5');
  const [seconds, setSeconds] = useState('0');
  const [label, setLabel] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const finishedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const i = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(i);
  }, []);

  useEffect(() => {
    for (const t of timers) {
      if (t.endsAt && t.endsAt <= Date.now() && !finishedRef.current.has(t.id)) {
        finishedRef.current.add(t.id);
        setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
        const player = createAudioPlayer(alarmSound);
        player.play();
        setTimeout(() => {
          try {
            player.remove();
          } catch {
            // already removed
          }
        }, 15000);
        if (settings.vibration) Vibration.vibrate([0, 400, 200, 400]);
        setTimers((prev) =>
          prev.map((x) => (x.id === t.id ? { ...x, endsAt: null, remainingSec: 0, done: true } : x)),
        );
      }
    }
  }, [timers, settings.vibration]);

  const add = () => {
    const total = (parseInt(minutes, 10) || 0) * 60 + (parseInt(seconds, 10) || 0);
    if (total <= 0) return;
    const item: TimerItem = {
      id: uid(),
      label: label.trim() || 'Timer',
      totalSec: total,
      endsAt: Date.now() + total * 1000,
      remainingSec: total,
      done: false,
    };
    setTimers((prev) => [item, ...prev]);
    setLabel('');
    scheduleTimerNotification(item.id, item.label, total).catch(() => {});
  };

  const remainingOf = (t: TimerItem) =>
    t.endsAt ? Math.max(0, Math.ceil((t.endsAt - nowMs) / 1000)) : t.remainingSec;
  const fmt = (s: number) => `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Timers</Text>
      <View style={styles.row}>
        <TextInput
          style={styles.timeInput}
          value={minutes}
          onChangeText={setMinutes}
          keyboardType="number-pad"
          placeholderTextColor={p.muted}
        />
        <Text style={styles.meta}>min</Text>
        <TextInput
          style={styles.timeInput}
          value={seconds}
          onChangeText={setSeconds}
          keyboardType="number-pad"
          placeholderTextColor={p.muted}
        />
        <Text style={styles.meta}>sec</Text>
      </View>
      <View style={styles.row}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          value={label}
          onChangeText={setLabel}
          placeholder="Label (e.g. Tea)"
          placeholderTextColor={p.muted}
        />
        <Pressable style={styles.primaryBtn} onPress={add}>
          <Text style={styles.primaryBtnText}>Start</Text>
        </Pressable>
      </View>
      <FlatList
        data={timers}
        keyExtractor={(t) => t.id}
        ListEmptyComponent={<Text style={styles.empty}>No timers. Start one above — you can run many at once.</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.alarmTime}>{fmt(remainingOf(item))}</Text>
              <Text style={styles.alarmMeta}>
                {item.label}
                {item.done ? ' · Done!' : item.endsAt ? ' · running' : ' · paused'}
              </Text>
            </View>
            {!item.done &&
              (item.endsAt ? (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => {
                    cancelTimerNotification(item.id).catch(() => {});
                    setTimers((prev) =>
                      prev.map((x) => (x.id === item.id ? { ...x, endsAt: null, remainingSec: remainingOf(x) } : x)),
                    );
                  }}
                >
                  <Text style={styles.secondaryBtnText}>Pause</Text>
                </Pressable>
              ) : (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => {
                    scheduleTimerNotification(item.id, item.label, item.remainingSec).catch(() => {});
                    setTimers((prev) =>
                      prev.map((x) => (x.id === item.id ? { ...x, endsAt: Date.now() + x.remainingSec * 1000 } : x)),
                    );
                  }}
                >
                  <Text style={styles.secondaryBtnText}>Resume</Text>
                </Pressable>
              ))}
            <Pressable
              onPress={() => {
                cancelTimerNotification(item.id).catch(() => {});
                setTimers((prev) => prev.filter((x) => x.id !== item.id));
              }}
            >
              <Text style={styles.delete}>Delete</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

/* ---------- Stopwatch ---------- */

export function StopwatchScreen({ settings }: { settings: Settings }) {
  const p = palette(settings);
  const styles = useMemo(() => makeStyles(p), [p]);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);
  const startRef = useRef(0);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (interval.current) clearInterval(interval.current);
    },
    [],
  );

  const toggle = () => {
    if (running) {
      if (interval.current) clearInterval(interval.current);
      setRunning(false);
    } else {
      startRef.current = Date.now() - elapsed;
      interval.current = setInterval(() => setElapsed(Date.now() - startRef.current), 50);
      setRunning(true);
    }
  };
  const reset = () => {
    if (interval.current) clearInterval(interval.current);
    setRunning(false);
    setElapsed(0);
    setLaps([]);
  };
  const fmt = (ms: number) =>
    `${pad(Math.floor(ms / 60000))}:${pad(Math.floor((ms % 60000) / 1000))}.${Math.floor((ms % 1000) / 10)
      .toString()
      .padStart(2, '0')}`;

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Stopwatch</Text>
      <Text style={styles.bigTime}>{fmt(elapsed)}</Text>
      <View style={[styles.row, { justifyContent: 'center' }]}>
        <Pressable style={styles.primaryBtn} onPress={toggle}>
          <Text style={styles.primaryBtnText}>{running ? 'Pause' : 'Start'}</Text>
        </Pressable>
        <Pressable style={styles.secondaryBtn} onPress={() => elapsed > 0 && setLaps([elapsed, ...laps])}>
          <Text style={styles.secondaryBtnText}>Lap</Text>
        </Pressable>
        <Pressable style={styles.secondaryBtn} onPress={reset}>
          <Text style={styles.secondaryBtnText}>Reset</Text>
        </Pressable>
      </View>
      <FlatList
        data={laps}
        keyExtractor={(_, i) => i.toString()}
        renderItem={({ item, index }) => (
          <View style={styles.card}>
            <Text style={[styles.cardTitle, { flex: 1 }]}>Lap {laps.length - index}</Text>
            <Text style={styles.cardTitle}>{fmt(item)}</Text>
            <Text style={styles.meta}> (+{fmt(item - (laps[index + 1] ?? 0))})</Text>
          </View>
        )}
      />
    </View>
  );
}

/* ---------- Reminders ---------- */

function ReminderEditor({
  reminder,
  isNew,
  settings,
  onSave,
  onDelete,
  onClose,
}: {
  reminder: Reminder;
  isNew: boolean;
  settings: Settings;
  onSave: (r: Reminder) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const p = palette(settings);
  const styles = useMemo(() => makeStyles(p), [p]);
  const [draft, setDraft] = useState<Reminder>(reminder);
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const when = useMemo(() => {
    const d = new Date(draft.dateISO);
    return isNaN(d.getTime()) ? new Date() : d;
  }, [draft.dateISO]);

  const setWhen = (date: Date) => setDraft((prev) => ({ ...prev, dateISO: date.toISOString() }));

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.editor} keyboardShouldPersistTaps="handled">
          <EditorHeader
            title={isNew ? 'New Reminder' : 'Edit Reminder'}
            onClose={onClose}
            onSave={() => onSave(normalizeReminder(draft))}
            styles={styles}
          />

          <Section title="Title" styles={styles} />
          <TextInput
            style={styles.input}
            value={draft.title}
            onChangeText={(title) => setDraft((prev) => ({ ...prev, title }))}
            placeholder="Reminder"
            placeholderTextColor={p.muted}
          />

          <Section title="Icon" styles={styles} />
          <View style={styles.chipRow}>
            {REMINDER_ICONS.map((icon) => (
              <Chip
                key={icon}
                styles={styles}
                label={icon}
                active={draft.icon === icon}
                onPress={() => setDraft((prev) => ({ ...prev, icon }))}
              />
            ))}
          </View>

          <Section title="Date & time" styles={styles} />
          <View style={styles.chipRow}>
            <Pressable style={styles.secondaryBtn} onPress={() => setPicker('date')}>
              <Text style={styles.secondaryBtnText}>
                {when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
              </Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={() => setPicker('time')}>
              <Text style={styles.secondaryBtnText}>{fmtTime(when)}</Text>
            </Pressable>
          </View>
          {picker && (
            <DateTimePicker
              value={when}
              mode={picker}
              is24Hour
              themeVariant={settings.theme}
              display={Platform.OS === 'android' ? (picker === 'date' ? 'calendar' : 'clock') : 'spinner'}
              onChange={(_, date) => {
                setPicker(Platform.OS === 'ios' ? picker : null);
                if (date) setWhen(date);
              }}
            />
          )}
          <Text style={styles.meta}>Next: {fmtDateTime(nextReminderDate(draft))}</Text>

          <Section title="Repeat" styles={styles} />
          <View style={styles.chipRow}>
            {REMINDER_REPEATS.map((r) => (
              <Chip
                key={r.id}
                styles={styles}
                label={r.label}
                active={draft.repeat === r.id}
                onPress={() => setDraft((prev) => ({ ...prev, repeat: r.id }))}
              />
            ))}
          </View>

          <Section title="Ringtone" styles={styles} />
          <View style={styles.chipRow}>
            {BUNDLED_TONES.map((tone) => (
              <Chip
                key={tone.id}
                styles={styles}
                label={tone.name}
                active={draft.ringtone === tone.id}
                onPress={() => setDraft((prev) => ({ ...prev, ringtone: tone.id }))}
              />
            ))}
            <Chip
              styles={styles}
              label="None (vibration only)"
              active={draft.ringtone === 'none'}
              onPress={() => setDraft((prev) => ({ ...prev, ringtone: 'none' }))}
            />
          </View>

          <ToggleRow
            title="Enabled"
            desc="Turn this reminder on or off"
            value={draft.enabled}
            onChange={(v) => setDraft((prev) => ({ ...prev, enabled: v }))}
            styles={styles}
            p={p}
          />

          {!isNew && onDelete && (
            <Pressable style={styles.deleteBtn} onPress={onDelete}>
              <Text style={styles.delete}>Delete reminder</Text>
            </Pressable>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export function RemindersScreen({
  reminders,
  settings,
  onChange,
}: {
  reminders: Reminder[];
  settings: Settings;
  onChange: (next: Reminder[]) => void;
}) {
  const p = palette(settings);
  const styles = useMemo(() => makeStyles(p), [p]);
  const [editing, setEditing] = useState<{ reminder: Reminder; isNew: boolean } | null>(null);
  const [nowMs] = useState(() => Date.now());

  const sorted = useMemo(
    () => [...reminders].sort((a, b) => nextReminderDate(a).getTime() - nextReminderDate(b).getTime()),
    [reminders],
  );

  const newReminder = () => {
    const d = new Date(Date.now() + 60 * 60_000);
    d.setSeconds(0, 0);
    return normalizeReminder({ id: uid(), title: '', dateISO: d.toISOString() });
  };

  return (
    <View style={styles.screen}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Reminders</Text>
        <Pressable style={styles.primaryBtn} onPress={() => setEditing({ reminder: newReminder(), isNew: true })}>
          <Text style={styles.primaryBtnText}>+ Add</Text>
        </Pressable>
      </View>
      <FlatList
        data={sorted}
        keyExtractor={(r) => r.id}
        ListEmptyComponent={<Text style={styles.empty}>No reminders yet. Tap + Add to create one.</Text>}
        renderItem={({ item }) => {
          const next = nextReminderDate(item);
          const past = item.repeat === 'once' && next.getTime() <= nowMs;
          return (
            <Pressable style={styles.card} onPress={() => setEditing({ reminder: item, isNew: false })}>
              <Text style={styles.reminderIcon}>{item.icon}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, !item.enabled && styles.dimmed]}>{item.title}</Text>
                <Text style={styles.alarmMeta}>
                  {past ? `Was ${fmtDateTime(next)}` : `Next: ${fmtDateTime(next)}`} ·{' '}
                  {REMINDER_REPEATS.find((r) => r.id === item.repeat)?.label ?? item.repeat} ·{' '}
                  {RINGTONE_OPTIONS.find((t) => t.id === item.ringtone)?.name ?? item.ringtone}
                </Text>
              </View>
              <Switch
                value={item.enabled}
                trackColor={{ false: p.border, true: p.accent }}
                thumbColor={p.card}
                onValueChange={(v) =>
                  onChange(reminders.map((r) => (r.id === item.id ? { ...r, enabled: v } : r)))
                }
              />
            </Pressable>
          );
        }}
      />
      {editing && (
        <ReminderEditor
          reminder={editing.reminder}
          isNew={editing.isNew}
          settings={settings}
          onClose={() => setEditing(null)}
          onSave={(reminder) => {
            onChange(
              editing.isNew
                ? [...reminders, reminder]
                : reminders.map((r) => (r.id === reminder.id ? reminder : r)),
            );
            setEditing(null);
          }}
          onDelete={
            editing.isNew
              ? undefined
              : () => {
                  onChange(reminders.filter((r) => r.id !== editing.reminder.id));
                  setEditing(null);
                }
          }
        />
      )}
    </View>
  );
}

/* ---------- Settings ---------- */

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
  const rows: [string, string, boolean, (v: boolean) => void][] = [
    ['Vibration', 'Vibrate while alarm rings', settings.vibration, (v) => onChange({ ...settings, vibration: v })],
    [
      'Gradual volume',
      'Alarm starts quiet, gets louder',
      settings.gradualVolume,
      (v) => onChange({ ...settings, gradualVolume: v }),
    ],
    [
      'Math challenge by default',
      'New alarms need math to dismiss',
      settings.mathDefault,
      (v) => onChange({ ...settings, mathDefault: v }),
    ],
    [
      'Upcoming alarm notification',
      'Warn 30 minutes before an alarm rings',
      settings.upcomingNotification,
      (v) => onChange({ ...settings, upcomingNotification: v }),
    ],
  ];
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={styles.title}>Settings</Text>
      {rows.map(([name, desc, value, setter]) => (
        <ToggleRow key={name} title={name} desc={desc} value={value} onChange={setter} styles={styles} p={p} />
      ))}

      <Section title="Theme" styles={styles} />
      <View style={styles.chipRow}>
        <Chip
          styles={styles}
          label="Light"
          active={settings.theme === 'light'}
          onPress={() => onChange({ ...settings, theme: 'light' })}
        />
        <Chip
          styles={styles}
          label="Dark"
          active={settings.theme === 'dark'}
          onPress={() => onChange({ ...settings, theme: 'dark' })}
        />
      </View>

      <Section title="Accent color" styles={styles} />
      <View style={styles.chipRow}>
        {ACCENTS.map((color) => (
          <Pressable
            key={color}
            onPress={() => onChange({ ...settings, accent: color })}
            style={[
              styles.swatch,
              { backgroundColor: color },
              settings.accent === color && { borderColor: p.text, borderWidth: 3 },
            ]}
          />
        ))}
      </View>

      <Section title="Default snooze interval" styles={styles} />
      <View style={styles.chipRow}>
        {SNOOZE_INTERVALS.map((min) => (
          <Chip
            key={min}
            styles={styles}
            label={`${min} min`}
            active={settings.snoozeIntervalMin === min}
            onPress={() => onChange({ ...settings, snoozeIntervalMin: min })}
          />
        ))}
      </View>
      <Section title="Default max snoozes" styles={styles} />
      <View style={styles.chipRow}>
        {MAX_SNOOZE_OPTIONS.map((n) => (
          <Chip
            key={n}
            styles={styles}
            label={n === 0 ? '∞' : String(n)}
            active={settings.maxSnoozes === n}
            onPress={() => onChange({ ...settings, maxSnoozes: n })}
          />
        ))}
      </View>

      <Pressable style={[styles.primaryBtn, { marginTop: 32, alignItems: 'center' }]} onPress={onOpenPermissions}>
        <Text style={styles.primaryBtnText}>Permissions & reliability</Text>
      </Pressable>
      <Text style={styles.meta}>WakeUp Alarm · no account, no server. Weather on My Day uses Open-Meteo.</Text>
    </ScrollView>
  );
}

/* ---------- My Day ---------- */

type WeatherState =
  | { status: 'loading' }
  | { status: 'denied' }
  | { status: 'error'; message: string }
  | { status: 'ready'; temp: number; code: number; hi: number | null; lo: number | null };

function weatherText(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code === 85 || code === 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Unknown conditions';
}

type CalEvent = { id: string; title: string; start: Date; end: Date; allDay: boolean };
type CalendarState =
  | { status: 'loading' }
  | { status: 'denied' }
  | { status: 'error'; message: string }
  | { status: 'ready'; events: CalEvent[] };

const isToday = (d: Date) => {
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};

export function MyDayScreen({
  alarms,
  reminders,
  settings,
}: {
  alarms: Alarm[];
  reminders: Reminder[];
  settings: Settings;
}) {
  const p = palette(settings);
  const styles = useMemo(() => makeStyles(p), [p]);
  const [weather, setWeather] = useState<WeatherState>({ status: 'loading' });
  const [calendar, setCalendar] = useState<CalendarState>({ status: 'loading' });
  const now = new Date();
  const greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 18 ? 'Good afternoon' : 'Good evening';

  const loadWeather = useCallback(async (showLoading = true) => {
    if (showLoading) setWeather({ status: 'loading' });
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setWeather({ status: 'denied' });
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
        `&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Weather service returned ${res.status}`);
      const data = (await res.json()) as {
        current?: { temperature_2m?: number; weather_code?: number };
        daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[] };
      };
      const temp = data.current?.temperature_2m;
      const code = data.current?.weather_code;
      if (typeof temp !== 'number' || typeof code !== 'number') throw new Error('Unexpected weather response');
      setWeather({
        status: 'ready',
        temp,
        code,
        hi: data.daily?.temperature_2m_max?.[0] ?? null,
        lo: data.daily?.temperature_2m_min?.[0] ?? null,
      });
    } catch (e) {
      setWeather({
        status: 'error',
        message: e instanceof Error ? e.message : 'Could not load weather. Check your connection.',
      });
    }
  }, []);

  const loadCalendar = useCallback(async (request: boolean, showLoading = true) => {
    if (showLoading) setCalendar({ status: 'loading' });
    try {
      // Loaded lazily: expo-calendar may be unavailable (e.g. in Expo Go),
      // and in SDK 58 the Async functions live in the legacy entry point.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Calendar = require('expo-calendar/legacy') as typeof import('expo-calendar/legacy');
      const perm = request
        ? await Calendar.requestCalendarPermissionsAsync()
        : await Calendar.getCalendarPermissionsAsync();
      if (!perm.granted) {
        setCalendar({ status: 'denied' });
        return;
      }
      const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const end = new Date(start.getTime() + 24 * 60 * 60_000);
      const events = await Calendar.getEventsAsync(
        calendars.map((c) => c.id),
        start,
        end,
      );
      setCalendar({
        status: 'ready',
        events: events
          .map((e) => ({
            id: e.id,
            title: e.title || '(No title)',
            start: new Date(e.startDate),
            end: new Date(e.endDate),
            allDay: !!e.allDay,
          }))
          .sort((a, b) => a.start.getTime() - b.start.getTime()),
      });
    } catch (e) {
      setCalendar({
        status: 'error',
        message:
          e instanceof Error
            ? e.message
            : 'Calendar is not available here. It may not work in Expo Go — try a development build.',
      });
    }
  }, []);

  useEffect(() => {
    // Initial fetch on mount; both states already start as 'loading'.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadWeather(false);
    void loadCalendar(false, false);
  }, [loadWeather, loadCalendar]);

  const upcomingAlarms = alarms
    .filter((a) => a.enabled)
    .map((a) => ({ alarm: a, fire: nextFireDate(a) }))
    .sort((x, y) => x.fire.getTime() - y.fire.getTime());
  const todayAlarms = upcomingAlarms.filter((x) => isToday(x.fire));
  const shownAlarms = todayAlarms.length ? todayAlarms : upcomingAlarms.slice(0, 1);

  const todayReminders = reminders
    .filter((r) => r.enabled)
    .map((r) => ({ reminder: r, next: nextReminderDate(r) }))
    .filter((x) => isToday(x.next) && x.next.getTime() > now.getTime())
    .sort((x, y) => x.next.getTime() - y.next.getTime());

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={styles.title}>{greeting}</Text>
      <Text style={styles.meta}>
        {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      </Text>

      <Section title="Weather" styles={styles} />
      <View style={styles.panel}>
        {weather.status === 'loading' && <Text style={styles.meta}>Loading weather…</Text>}
        {weather.status === 'denied' && (
          <>
            <Text style={styles.cardTitle}>Location permission is off</Text>
            <Text style={styles.meta}>Weather needs your location. Nothing is sent anywhere except Open-Meteo.</Text>
            <Pressable style={[styles.secondaryBtn, { marginTop: 10, alignSelf: 'flex-start' }]} onPress={() => void loadWeather()}>
              <Text style={styles.secondaryBtnText}>Try again</Text>
            </Pressable>
          </>
        )}
        {weather.status === 'error' && (
          <>
            <Text style={styles.cardTitle}>Weather unavailable</Text>
            <Text style={styles.meta}>{weather.message}</Text>
            <Pressable style={[styles.secondaryBtn, { marginTop: 10, alignSelf: 'flex-start' }]} onPress={() => void loadWeather()}>
              <Text style={styles.secondaryBtnText}>Retry</Text>
            </Pressable>
          </>
        )}
        {weather.status === 'ready' && (
          <>
            <Text style={styles.weatherTemp}>{Math.round(weather.temp)}°C</Text>
            <Text style={styles.cardTitle}>{weatherText(weather.code)}</Text>
            {weather.hi !== null && weather.lo !== null && (
              <Text style={styles.meta}>
                High {Math.round(weather.hi)}° · Low {Math.round(weather.lo)}°
              </Text>
            )}
          </>
        )}
      </View>

      <Section title={todayAlarms.length ? 'Alarms left today' : 'Next alarm'} styles={styles} />
      {shownAlarms.length === 0 ? (
        <Text style={styles.empty}>No enabled alarms.</Text>
      ) : (
        shownAlarms.map(({ alarm, fire }) => (
          <View key={alarm.id} style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.alarmTime}>
                {pad(alarm.hour)}:{pad(alarm.minute)}
              </Text>
              <Text style={styles.alarmMeta}>
                {alarm.label} · {fmtDateTime(fire)}
                {challengeSummary(alarm) ? ` · ${challengeSummary(alarm)}` : ''}
              </Text>
            </View>
          </View>
        ))
      )}

      <Section title="Reminders today" styles={styles} />
      {todayReminders.length === 0 ? (
        <Text style={styles.empty}>No reminders left today.</Text>
      ) : (
        todayReminders.map(({ reminder, next }) => (
          <View key={reminder.id} style={styles.card}>
            <Text style={styles.reminderIcon}>{reminder.icon}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{reminder.title}</Text>
              <Text style={styles.alarmMeta}>{fmtTime(next)}</Text>
            </View>
          </View>
        ))
      )}

      <Section title="Calendar today" styles={styles} />
      {calendar.status === 'loading' && <Text style={styles.meta}>Checking calendar…</Text>}
      {calendar.status === 'denied' && (
        <View style={styles.panel}>
          <Text style={styles.meta}>See events for today here by allowing calendar access.</Text>
          <Pressable
            style={[styles.primaryBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
            onPress={() => void loadCalendar(true)}
          >
            <Text style={styles.primaryBtnText}>Enable calendar</Text>
          </Pressable>
        </View>
      )}
      {calendar.status === 'error' && (
        <View style={styles.panel}>
          <Text style={styles.cardTitle}>Calendar unavailable</Text>
          <Text style={styles.meta}>
            {calendar.message} Calendar access may not work in Expo Go — a development build is needed.
          </Text>
          <Pressable
            style={[styles.secondaryBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
            onPress={() => void loadCalendar(true)}
          >
            <Text style={styles.secondaryBtnText}>Retry</Text>
          </Pressable>
        </View>
      )}
      {calendar.status === 'ready' &&
        (calendar.events.length === 0 ? (
          <Text style={styles.empty}>No events today.</Text>
        ) : (
          calendar.events.map((e) => (
            <View key={e.id} style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{e.title}</Text>
                <Text style={styles.alarmMeta}>
                  {e.allDay ? 'All day' : `${fmtTime(e.start)} – ${fmtTime(e.end)}`}
                </Text>
              </View>
            </View>
          ))
        ))}
    </ScrollView>
  );
}

/* ---------- styles ---------- */

function makeStyles(p: Palette) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: p.bg },
    screen: { flex: 1, padding: 20, backgroundColor: p.bg },
    title: { fontSize: 28, fontWeight: '700', marginBottom: 16, color: p.text },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
    timeInput: {
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 8,
      padding: 10,
      fontSize: 18,
      minWidth: 64,
      textAlign: 'center',
      color: p.text,
      backgroundColor: p.inputBg,
    },
    input: {
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 8,
      padding: 12,
      fontSize: 16,
      color: p.text,
      backgroundColor: p.inputBg,
    },
    primaryBtn: {
      backgroundColor: p.accent,
      borderRadius: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    primaryBtnText: { color: p.onAccent, fontWeight: '600' },
    secondaryBtn: {
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 8,
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: p.card,
    },
    secondaryBtnText: { color: p.text },
    disabledBtn: { opacity: 0.5 },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
      backgroundColor: p.card,
    },
    panel: {
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 12,
      padding: 16,
      backgroundColor: p.card,
    },
    cardTitle: { color: p.text, fontSize: 16 },
    alarmTime: { fontSize: 32, fontWeight: '600', color: p.text },
    dimmed: { color: p.muted, opacity: 0.6 },
    alarmMeta: { color: p.muted },
    reminderIcon: { fontSize: 24 },
    weatherTemp: { fontSize: 48, fontWeight: '700', color: p.text },
    delete: { color: p.danger, fontWeight: '600' },
    error: { color: p.danger, marginTop: 20 },
    empty: { color: p.muted, marginTop: 12 },
    bigTime: { fontSize: 56, fontWeight: '700', textAlign: 'center', marginVertical: 24, color: p.text },
    meta: { color: p.muted, marginTop: 4 },
    editor: { padding: 20, paddingBottom: 40, backgroundColor: p.bg },
    editorHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    editorTitle: { fontSize: 18, fontWeight: '700', color: p.text },
    link: { color: p.accent, fontSize: 16 },
    bold: { fontWeight: '700' },
    timeButton: { alignItems: 'center' },
    section: { fontSize: 16, fontWeight: '600', marginTop: 24, marginBottom: 10, color: p.text },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    dayChip: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: p.border,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: p.card,
    },
    dayText: { color: p.text, fontSize: 13 },
    chip: {
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 8,
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: p.card,
    },
    chipActive: { backgroundColor: p.accent, borderColor: p.accent },
    chipText: { color: p.text },
    chipTextActive: { color: p.onAccent, fontWeight: '700' },
    swatch: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: p.border },
    deleteBtn: { marginTop: 36, alignItems: 'center', paddingVertical: 14 },
  });
}
