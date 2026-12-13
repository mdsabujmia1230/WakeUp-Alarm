import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker from '@react-native-community/datetimepicker';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

type Alarm = {
  id: string;
  hour: number;
  minute: number;
  label: string;
  days: number[]; // 0=Sun..6=Sat, empty=once
  enabled: boolean;
  mathChallenge: boolean;
  snoozeIntervalMin: number; // minutes between snoozes
  maxSnoozes: number; // 0 = unlimited
};

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const STORAGE_KEY = 'alarms-v1';
const SNOOZE_INTERVALS = [1, 3, 5, 10, 15];
const MAX_SNOOZE_OPTIONS = [0, 1, 2, 3, 5, 10];
const pad = (n: number) => n.toString().padStart(2, '0');

function normalizeAlarm(raw: Partial<Alarm> & { id: string }): Alarm {
  return {
    id: raw.id,
    hour: Math.min(23, Math.max(0, raw.hour ?? 7)),
    minute: Math.min(59, Math.max(0, raw.minute ?? 0)),
    label: raw.label?.trim() || 'Alarm',
    days: Array.isArray(raw.days) ? raw.days.filter((d) => d >= 0 && d <= 6) : [1, 2, 3, 4, 5],
    enabled: raw.enabled ?? true,
    mathChallenge: raw.mathChallenge ?? true,
    snoozeIntervalMin: raw.snoozeIntervalMin ?? 5,
    maxSnoozes: raw.maxSnoozes ?? 3,
  };
}

function newAlarm(): Alarm {
  return normalizeAlarm({ id: Date.now().toString(), hour: 7, minute: 0, label: '', days: [1, 2, 3, 4, 5] });
}

function AlarmEditor({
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
    setDraft((prev) => ({
      ...prev,
      days: prev.days.includes(d) ? prev.days.filter((x) => x !== d) : [...prev.days, d].sort(),
    }));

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
          <TextInput
            style={styles.input}
            value={draft.label}
            onChangeText={(label) => setDraft((p) => ({ ...p, label }))}
            placeholder="Alarm"
          />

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
              <Text style={styles.meta}>Solve a problem before the alarm stops</Text>
            </View>
            <Switch value={draft.mathChallenge} onValueChange={(v) => setDraft((p) => ({ ...p, mathChallenge: v }))} />
          </View>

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

          {!isNew && onDelete && (
            <Pressable style={styles.deleteBtn} onPress={onDelete}>
              <Text style={styles.delete}>Delete alarm</Text>
            </Pressable>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function AlarmScreen() {
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [editing, setEditing] = useState<{ alarm: Alarm; isNew: boolean } | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setAlarms(parsed.map((a) => normalizeAlarm(a)));
      } catch {
        // corrupted storage: start empty rather than crash
      }
    });
  }, []);

  const saveAll = (next: Alarm[]) => {
    const sorted = [...next].sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
    setAlarms(sorted);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
  };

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
                {item.mathChallenge ? ' · Math' : ''} · Snooze {item.snoozeIntervalMin}m
                {item.maxSnoozes > 0 ? ` ×${item.maxSnoozes}` : ''}
              </Text>
            </View>
            <Switch
              value={item.enabled}
              onValueChange={(v) => saveAll(alarms.map((a) => (a.id === item.id ? { ...a, enabled: v } : a)))}
            />
          </Pressable>
        )}
      />
      {editing && (
        <AlarmEditor
          alarm={editing.alarm}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onSave={(alarm) => {
            saveAll(editing.isNew ? [...alarms, alarm] : alarms.map((a) => (a.id === alarm.id ? alarm : a)));
            setEditing(null);
          }}
          onDelete={
            editing.isNew
              ? undefined
              : () => {
                  saveAll(alarms.filter((a) => a.id !== editing.alarm.id));
                  setEditing(null);
                }
          }
        />
      )}
    </View>
  );
}

function TimerScreen() {
  const [minutes, setMinutes] = useState('5');
  const [remaining, setRemaining] = useState<number | null>(null);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const start = () => {
    const total = (parseInt(minutes, 10) || 0) * 60;
    if (total <= 0) return;
    setRemaining(total);
    if (interval.current) clearInterval(interval.current);
    interval.current = setInterval(() => setRemaining((r) => {
      if (r === null || r <= 1) { if (interval.current) clearInterval(interval.current); return 0; }
      return r - 1;
    }), 1000);
  };
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Timer</Text>
      <Text style={styles.bigTime}>{remaining === null ? '--:--' : `${pad(Math.floor(remaining / 60))}:${pad(remaining % 60)}`}</Text>
      <View style={styles.row}>
        <TextInput style={styles.timeInput} value={minutes} onChangeText={setMinutes} keyboardType="number-pad" />
        <Text style={styles.meta}>minutes</Text>
        <Pressable style={styles.addBtn} onPress={start}><Text style={styles.addBtnText}>Start</Text></Pressable>
      </View>
      {remaining === 0 && <Text style={styles.done}>Time up!</Text>}
    </View>
  );
}

function StopwatchScreen() {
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
        <Pressable style={styles.secondaryBtn} onPress={() => setLaps([elapsed, ...laps])}><Text>Lap</Text></Pressable>
        <Pressable style={styles.secondaryBtn} onPress={() => { setElapsed(0); setLaps([]); }}><Text>Reset</Text></Pressable>
      </View>
      <FlatList data={laps} keyExtractor={(_, i) => i.toString()} renderItem={({ item, index }) => <Text style={styles.meta}>Lap {laps.length - index}: {fmt(item)}</Text>} />
    </View>
  );
}

function SettingsScreen() {
  const [vibration, setVibration] = useState(true);
  const [gradual, setGradual] = useState(true);
  const [math, setMath] = useState(true);
  const rows: [string, boolean, (v: boolean) => void][] = [['Vibration', vibration, setVibration], ['Gradual volume', gradual, setGradual], ['Math challenge to dismiss', math, setMath]];
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Settings</Text>
      {rows.map(([name, value, setter]) => (
        <View key={name} style={styles.card}><Text style={{ flex: 1 }}>{name}</Text><Switch value={value} onValueChange={setter} /></View>
      ))}
      <Text style={styles.meta}>Next: exact-alarm permission, full-screen ringing screen, boot rescheduling.</Text>
    </View>
  );
}

const TABS = ['Alarm', 'Timer', 'Stopwatch', 'Settings'] as const;
export default function App() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Alarm');
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        {tab === 'Alarm' && <AlarmScreen />}
        {tab === 'Timer' && <TimerScreen />}
        {tab === 'Stopwatch' && <StopwatchScreen />}
        {tab === 'Settings' && <SettingsScreen />}
        <View style={styles.tabBar}>
          {TABS.map((t) => (
            <Pressable key={t} style={styles.tab} onPress={() => setTab(t)}>
              <Text style={[styles.tabText, tab === t && styles.tabActive]}>{t}</Text>
            </Pressable>
          ))}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  screen: { flex: 1, padding: 20 },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  timeInput: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, fontSize: 18, minWidth: 56, textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, fontSize: 16 },
  addBtn: { backgroundColor: '#2563eb', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 16 },
  addBtnText: { color: '#fff', fontWeight: '600' },
  secondaryBtn: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 12 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#eee' },
  alarmTime: { fontSize: 32, fontWeight: '600' },
  dimmed: { color: '#bbb' },
  alarmMeta: { color: '#666' },
  delete: { color: '#dc2626', fontWeight: '600' },
  empty: { color: '#888', marginTop: 24 },
  bigTime: { fontSize: 56, fontWeight: '700', textAlign: 'center', marginVertical: 24 },
  meta: { color: '#666', marginTop: 8 },
  done: { fontSize: 20, fontWeight: '700', color: '#16a34a', textAlign: 'center' },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#eee' },
  tab: { flex: 1, paddingVertical: 14, alignItems: 'center' },
  tabText: { color: '#888' },
  tabActive: { color: '#2563eb', fontWeight: '700' },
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
