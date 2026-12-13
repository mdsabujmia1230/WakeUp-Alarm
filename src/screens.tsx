import DateTimePicker from '@react-native-community/datetimepicker';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import React, { useEffect, useRef, useState } from 'react';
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
import { cancelTimerNotification, scheduleTimerNotification } from './scheduling';
import { Alarm, DAY_NAMES, Settings, nextFireDate, normalizeAlarm, pad } from './types';

const alarmSound = require('../assets/alarm.wav');

const SNOOZE_INTERVALS = [1, 3, 5, 10, 15];
const MAX_SNOOZE_OPTIONS = [0, 1, 2, 3, 5, 10];

export function AlarmEditor({
  alarm,
  isNew,
  onSave,
  onDelete,
  onClose,
}: {
  alarm: Alarm;
  isNew: boolean;
  onSave: (a: Alarm) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Alarm>(alarm);
  const [showPicker, setShowPicker] = useState(false);
  const pickerDate = new Date();
  pickerDate.setHours(draft.hour, draft.minute, 0, 0);
  const toggleDay = (d: number) =>
    setDraft((p) => ({ ...p, days: p.days.includes(d) ? p.days.filter((x) => x !== d) : [...p.days, d].sort() }));

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.editor}>
          <View style={styles.editorHeader}>
            <Pressable onPress={onClose}><Text style={styles.link}>Cancel</Text></Pressable>
            <Text style={styles.editorTitle}>{isNew ? 'New Alarm' : 'Edit Alarm'}</Text>
            <Pressable onPress={() => onSave(normalizeAlarm({ ...draft, enabled: true }))}>
              <Text style={[styles.link, styles.bold]}>Save</Text>
            </Pressable>
          </View>

          <Pressable style={styles.timeButton} onPress={() => setShowPicker(true)}>
            <Text style={styles.bigTime}>{pad(draft.hour)}:{pad(draft.minute)}</Text>
            <Text style={styles.meta}>Tap to change time</Text>
          </Pressable>
          {showPicker && (
            <DateTimePicker
              value={pickerDate}
              mode="time"
              is24Hour
              display={Platform.OS === 'android' ? 'clock' : 'spinner'}
              onChange={(_, date) => {
                setShowPicker(Platform.OS === 'ios');
                if (date) setDraft((p) => ({ ...p, hour: date.getHours(), minute: date.getMinutes() }));
              }}
            />
          )}

          <Text style={styles.section}>Label</Text>
          <TextInput style={styles.input} value={draft.label} onChangeText={(label) => setDraft((p) => ({ ...p, label }))} placeholder="Alarm" />

          <Text style={styles.section}>Repeat</Text>
          <View style={styles.dayRow}>
            {DAY_NAMES.map((name, d) => {
              const active = draft.days.includes(d);
              return (
                <Pressable key={name} onPress={() => toggleDay(d)} style={[styles.dayChip, active && styles.dayChipActive]}>
                  <Text style={[styles.dayText, active && styles.dayTextActive]}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.meta}>{draft.days.length === 0 ? 'Once (next occurrence)' : draft.days.map((d) => DAY_NAMES[d]).join(' ')}</Text>

          <View style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text>Math challenge to dismiss</Text>
              <Text style={styles.meta}>Solve problems before the alarm stops</Text>
            </View>
            <Switch value={draft.mathChallenge} onValueChange={(v) => setDraft((p) => ({ ...p, mathChallenge: v }))} />
          </View>
          {draft.mathChallenge && (
            <>
              <Text style={styles.section}>Math difficulty</Text>
              <View style={styles.dayRow}>
                {([1, 2, 3] as const).map((lvl) => (
                  <Pressable key={lvl} onPress={() => setDraft((p) => ({ ...p, mathDifficulty: lvl }))}
                    style={[styles.chip, draft.mathDifficulty === lvl && styles.dayChipActive]}>
                    <Text style={draft.mathDifficulty === lvl ? styles.dayTextActive : undefined}>
                      {lvl === 1 ? 'Easy' : lvl === 2 ? 'Medium' : 'Hard'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.section}>Problems to solve</Text>
              <View style={styles.dayRow}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Pressable key={n} onPress={() => setDraft((p) => ({ ...p, mathCount: n }))}
                    style={[styles.chip, draft.mathCount === n && styles.dayChipActive]}>
                    <Text style={draft.mathCount === n ? styles.dayTextActive : undefined}>{n}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          <Text style={styles.section}>Snooze interval</Text>
          <View style={styles.dayRow}>
            {SNOOZE_INTERVALS.map((min) => (
              <Pressable key={min} onPress={() => setDraft((p) => ({ ...p, snoozeIntervalMin: min }))}
                style={[styles.chip, draft.snoozeIntervalMin === min && styles.dayChipActive]}>
                <Text style={draft.snoozeIntervalMin === min ? styles.dayTextActive : undefined}>{min} min</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.section}>Max snoozes</Text>
          <View style={styles.dayRow}>
            {MAX_SNOOZE_OPTIONS.map((n) => (
              <Pressable key={n} onPress={() => setDraft((p) => ({ ...p, maxSnoozes: n }))}
                style={[styles.chip, draft.maxSnoozes === n && styles.dayChipActive]}>
                <Text style={draft.maxSnoozes === n ? styles.dayTextActive : undefined}>{n === 0 ? '∞' : n}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text>Decreasing snooze</Text>
              <Text style={styles.meta}>Each snooze gets shorter</Text>
            </View>
            <Switch value={draft.decreasingSnooze} onValueChange={(v) => setDraft((p) => ({ ...p, decreasingSnooze: v }))} />
          </View>

          {!isNew && onDelete && (
            <Pressable style={styles.deleteBtn} onPress={onDelete}><Text style={styles.delete}>Delete alarm</Text></Pressable>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export function AlarmScreen({
  alarms,
  settings,
  onChange,
}: {
  alarms: Alarm[];
  settings: Settings;
  onChange: (next: Alarm[]) => void;
}) {
  const [editing, setEditing] = useState<{ alarm: Alarm; isNew: boolean } | null>(null);
  const newAlarm = () =>
    normalizeAlarm({
      id: Date.now().toString(),
      hour: 7,
      minute: 0,
      label: '',
      days: [1, 2, 3, 4, 5],
      mathChallenge: settings.mathDefault,
      snoozeIntervalMin: settings.snoozeIntervalMin,
      maxSnoozes: settings.maxSnoozes,
    });
  return (
    <View style={styles.screen}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Alarms</Text>
        <Pressable style={styles.addBtn} onPress={() => setEditing({ alarm: newAlarm(), isNew: true })}>
          <Text style={styles.addBtnText}>+ Add</Text>
        </Pressable>
      </View>
      <FlatList
        data={alarms}
        keyExtractor={(a) => a.id}
        ListEmptyComponent={<Text style={styles.empty}>No alarms yet. Tap + Add to create one.</Text>}
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => setEditing({ alarm: item, isNew: false })}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.alarmTime, !item.enabled && styles.dimmed]}>{pad(item.hour)}:{pad(item.minute)}</Text>
              <Text style={styles.alarmMeta}>
                {item.label} · {item.days.length ? item.days.map((d) => DAY_NAMES[d]).join(' ') : 'Once'}
                {item.mathChallenge ? ` · Math ×${item.mathCount}` : ''} · Snooze {item.snoozeIntervalMin}m
                {item.maxSnoozes > 0 ? ` ×${item.maxSnoozes}` : ''}
              </Text>
              {item.enabled && (
                <Text style={styles.alarmMeta}>
                  Next: {nextFireDate(item).toLocaleDateString(undefined, { weekday: 'short' })}{' '}
                  {pad(nextFireDate(item).getHours())}:{pad(nextFireDate(item).getMinutes())}
                </Text>
              )}
            </View>
            <Switch value={item.enabled} onValueChange={(v) => onChange(alarms.map((a) => (a.id === item.id ? { ...a, enabled: v } : a)))} />
          </Pressable>
        )}
      />
      {editing && (
        <AlarmEditor
          alarm={editing.alarm}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onSave={(alarm) => {
            onChange(editing.isNew ? [...alarms, alarm] : alarms.map((a) => (a.id === alarm.id ? alarm : a)));
            setEditing(null);
          }}
          onDelete={editing.isNew ? undefined : () => { onChange(alarms.filter((a) => a.id !== editing.alarm.id)); setEditing(null); }}
        />
      )}
    </View>
  );
}

type TimerItem = {
  id: string;
  label: string;
  totalSec: number;
  endsAt: number | null; // epoch ms when running
  remainingSec: number; // when paused
  done: boolean;
};

export function TimerScreen({ settings }: { settings: Settings }) {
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
        if (settings.vibration) Vibration.vibrate([0, 400, 200, 400]);
        setTimers((prev) => prev.map((x) => (x.id === t.id ? { ...x, endsAt: null, remainingSec: 0, done: true } : x)));
      }
    }
  }, [timers, settings.vibration]);

  const add = () => {
    const total = (parseInt(minutes, 10) || 0) * 60 + (parseInt(seconds, 10) || 0);
    if (total <= 0) return;
    const item: TimerItem = {
      id: Date.now().toString(),
      label: label.trim() || 'Timer',
      totalSec: total,
      endsAt: Date.now() + total * 1000,
      remainingSec: total,
      done: false,
    };
    setTimers((p) => [item, ...p]);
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
        <TextInput style={styles.timeInput} value={minutes} onChangeText={setMinutes} keyboardType="number-pad" />
        <Text style={styles.meta}>min</Text>
        <TextInput style={styles.timeInput} value={seconds} onChangeText={setSeconds} keyboardType="number-pad" />
        <Text style={styles.meta}>sec</Text>
      </View>
      <View style={styles.row}>
        <TextInput style={[styles.input, { flex: 1 }]} value={label} onChangeText={setLabel} placeholder="Label (e.g. Tea)" />
        <Pressable style={styles.addBtn} onPress={add}><Text style={styles.addBtnText}>Start</Text></Pressable>
      </View>
      <FlatList
        data={timers}
        keyExtractor={(t) => t.id}
        ListEmptyComponent={<Text style={styles.empty}>No timers. Start one above — you can run many at once.</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.alarmTime}>{fmt(remainingOf(item))}</Text>
              <Text style={styles.alarmMeta}>{item.label}{item.done ? ' · Done!' : item.endsAt ? ' · running' : ' · paused'}</Text>
            </View>
            {!item.done &&
              (item.endsAt ? (
                <Pressable style={styles.secondaryBtn} onPress={() => {
                  cancelTimerNotification(item.id).catch(() => {});
                  setTimers((p) => p.map((x) => (x.id === item.id ? { ...x, endsAt: null, remainingSec: remainingOf(x) } : x)));
                }}><Text>Pause</Text></Pressable>
              ) : (
                <Pressable style={styles.secondaryBtn} onPress={() => {
                  scheduleTimerNotification(item.id, item.label, item.remainingSec).catch(() => {});
                  setTimers((p) => p.map((x) => (x.id === item.id ? { ...x, endsAt: Date.now() + x.remainingSec * 1000 } : x)));
                }}><Text>Resume</Text></Pressable>
              ))}
            <Pressable onPress={() => { cancelTimerNotification(item.id).catch(() => {}); setTimers((p) => p.filter((x) => x.id !== item.id)); }}>
              <Text style={styles.delete}>Delete</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

export function StopwatchScreen() {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);
  const startRef = useRef(0);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const toggle = () => {
    if (running) { if (interval.current) clearInterval(interval.current); setRunning(false); }
    else { startRef.current = Date.now() - elapsed; interval.current = setInterval(() => setElapsed(Date.now() - startRef.current), 50); setRunning(true); }
  };
  const fmt = (ms: number) => `${pad(Math.floor(ms / 60000))}:${pad(Math.floor((ms % 60000) / 1000))}.${Math.floor((ms % 1000) / 10).toString().padStart(2, '0')}`;
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Stopwatch</Text>
      <Text style={styles.bigTime}>{fmt(elapsed)}</Text>
      <View style={styles.row}>
        <Pressable style={styles.addBtn} onPress={toggle}><Text style={styles.addBtnText}>{running ? 'Pause' : 'Start'}</Text></Pressable>
        <Pressable style={styles.secondaryBtn} onPress={() => elapsed > 0 && setLaps([elapsed, ...laps])}><Text>Lap</Text></Pressable>
        <Pressable style={styles.secondaryBtn} onPress={() => { setElapsed(0); setLaps([]); }}><Text>Reset</Text></Pressable>
      </View>
      <FlatList data={laps} keyExtractor={(_, i) => i.toString()}
        renderItem={({ item, index }) => (
          <View style={styles.card}>
            <Text style={{ flex: 1 }}>Lap {laps.length - index}</Text>
            <Text>{fmt(item)}</Text>
            <Text style={styles.meta}>  (+{fmt(item - (laps[index + 1] ?? 0))})</Text>
          </View>
        )} />
    </View>
  );
}

export function SettingsScreen({
  settings,
  onChange,
  onOpenPermissions,
}: {
  settings: Settings;
  onChange: (s: Settings) => void;
  onOpenPermissions: () => void;
}) {
  const rows: [string, string, boolean, (v: boolean) => void][] = [
    ['Vibration', 'Vibrate while alarm rings', settings.vibration, (v) => onChange({ ...settings, vibration: v })],
    ['Gradual volume', 'Alarm starts quiet, gets louder', settings.gradualVolume, (v) => onChange({ ...settings, gradualVolume: v })],
    ['Math challenge by default', 'New alarms need math to dismiss', settings.mathDefault, (v) => onChange({ ...settings, mathDefault: v })],
  ];
  return (
    <ScrollView style={styles.screen}>
      <Text style={styles.title}>Settings</Text>
      {rows.map(([name, desc, value, setter]) => (
        <View key={name} style={styles.card}>
          <View style={{ flex: 1 }}><Text>{name}</Text><Text style={styles.meta}>{desc}</Text></View>
          <Switch value={value} onValueChange={setter} />
        </View>
      ))}
      <Text style={styles.section}>Default snooze interval</Text>
      <View style={styles.dayRow}>
        {SNOOZE_INTERVALS.map((min) => (
          <Pressable key={min} onPress={() => onChange({ ...settings, snoozeIntervalMin: min })}
            style={[styles.chip, settings.snoozeIntervalMin === min && styles.dayChipActive]}>
            <Text style={settings.snoozeIntervalMin === min ? styles.dayTextActive : undefined}>{min} min</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.section}>Default max snoozes</Text>
      <View style={styles.dayRow}>
        {MAX_SNOOZE_OPTIONS.map((n) => (
          <Pressable key={n} onPress={() => onChange({ ...settings, maxSnoozes: n })}
            style={[styles.chip, settings.maxSnoozes === n && styles.dayChipActive]}>
            <Text style={settings.maxSnoozes === n ? styles.dayTextActive : undefined}>{n === 0 ? '∞' : n}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable style={[styles.addBtn, { marginTop: 32, alignItems: 'center' }]} onPress={onOpenPermissions}>
        <Text style={styles.addBtnText}>Permissions & reliability</Text>
      </Pressable>
      <Text style={styles.meta}>WakeUp Alarm v1.0 · fully offline, no account, no server.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  screen: { flex: 1, padding: 20 },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  timeInput: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, fontSize: 18, minWidth: 64, textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, fontSize: 16 },
  addBtn: { backgroundColor: '#2563eb', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 16 },
  addBtnText: { color: '#fff', fontWeight: '600' },
  secondaryBtn: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#eee' },
  alarmTime: { fontSize: 32, fontWeight: '600' },
  dimmed: { color: '#bbb' },
  alarmMeta: { color: '#666' },
  delete: { color: '#dc2626', fontWeight: '600' },
  empty: { color: '#888', marginTop: 24 },
  bigTime: { fontSize: 56, fontWeight: '700', textAlign: 'center', marginVertical: 24 },
  meta: { color: '#666', marginTop: 4 },
  editor: { padding: 20, paddingBottom: 40 },
  editorHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  editorTitle: { fontSize: 18, fontWeight: '700' },
  link: { color: '#2563eb', fontSize: 16 },
  bold: { fontWeight: '700' },
  timeButton: { alignItems: 'center' },
  section: { fontSize: 16, fontWeight: '600', marginTop: 24, marginBottom: 10 },
  dayRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dayChip: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#ccc', alignItems: 'center', justifyContent: 'center' },
  dayChipActive: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  dayText: { color: '#333', fontSize: 13 },
  dayTextActive: { color: '#fff', fontWeight: '700' },
  chip: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10 },
  deleteBtn: { marginTop: 36, alignItems: 'center', paddingVertical: 14 },
});
