import Ionicons from '@expo/vector-icons/Ionicons';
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

type IconName = keyof typeof Ionicons.glyphMap;

const SNOOZE_INTERVALS = [1, 3, 5, 10, 15];
const MAX_SNOOZE_OPTIONS = [0, 1, 2, 3, 5, 10];
const QUICK_MINUTES = [5, 10, 15, 30, 60];
const NAP_MINUTES = [20, 30, 45, 90];
const TIMER_PRESETS = [1, 3, 5, 10, 15, 30];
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
const CHALLENGES: { id: ChallengeType; label: string; icon: IconName }[] = [
  { id: 'none', label: 'None', icon: 'notifications-off-outline' },
  { id: 'math', label: 'Math', icon: 'calculator-outline' },
  { id: 'password', label: 'Password', icon: 'lock-closed-outline' },
  { id: 'qr', label: 'QR code', icon: 'qr-code-outline' },
  { id: 'shake', label: 'Shake', icon: 'phone-portrait-outline' },
];
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const uid = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
// Alarms fire on whole minutes; round up so "in 5 min" never lands in the past.
const minutesFromNow = (minutes: number) =>
  new Date(Math.ceil((Date.now() + minutes * 60_000) / 60_000) * 60_000);

/** 12-hour display parts, e.g. { time: '7:05', ampm: 'AM' } */
function fmt12(hour: number, minute: number): { time: string; ampm: string } {
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return { time: `${h}:${pad(minute)}`, ampm };
}
const fmtTime = (d: Date) => {
  const { time, ampm } = fmt12(d.getHours(), d.getMinutes());
  return `${time} ${ampm}`;
};
const fmtDateTime = (d: Date) =>
  `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(d)}`;

/** "in 7h 23m" / "in 23m" / "in 2d 3h" */
function countdownText(fire: Date, fromMs: number): string {
  const diffMin = Math.max(0, Math.round((fire.getTime() - fromMs) / 60_000));
  if (diffMin < 1) return 'in under a minute';
  if (diffMin < 60) return `in ${diffMin}m`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours < 24) return mins ? `in ${hours}h ${mins}m` : `in ${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours ? `in ${days}d ${remHours}h` : `in ${days}d`;
}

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

function challengeIcon(a: Alarm): IconName {
  return CHALLENGES.find((c) => c.id === a.challengeType)?.icon ?? 'notifications-off-outline';
}

/* ---------- shared bits ---------- */

type Styles = ReturnType<typeof makeStyles>;

function IconBadge({ icon, p, size = 40, iconSize = 20 }: { icon: IconName; p: Palette; size?: number; iconSize?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        backgroundColor: p.accentSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={icon} size={iconSize} color={p.accent} />
    </View>
  );
}

function SectionHeader({ title, icon, styles, p }: { title: string; icon?: IconName; styles: Styles; p: Palette }) {
  return (
    <View style={styles.sectionHeader}>
      {icon ? <Ionicons name={icon} size={16} color={p.accent} /> : null}
      <Text style={styles.section}>{title}</Text>
    </View>
  );
}

function Chip({
  label,
  icon,
  active,
  onPress,
  styles,
  p,
}: {
  label: string;
  icon?: IconName;
  active: boolean;
  onPress: () => void;
  styles: Styles;
  p: Palette;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      {icon ? <Ionicons name={icon} size={15} color={active ? p.onAccent : p.muted} /> : null}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

/** S M T W T F S circles; selected days filled with the accent. */
function DayCircles({
  days,
  onToggle,
  styles,
  dimmed,
}: {
  days: number[];
  onToggle?: (d: number) => void;
  styles: Styles;
  dimmed?: boolean;
}) {
  return (
    <View style={[styles.dayRow, dimmed && { opacity: 0.45 }]}>
      {DAY_LETTERS.map((letter, d) => {
        const active = days.includes(d);
        const circle = (
          <View style={[styles.dayCircle, active && styles.dayCircleActive, !!onToggle && styles.dayCircleLarge]}>
            <Text style={[styles.dayLetter, active && styles.dayLetterActive]}>{letter}</Text>
          </View>
        );
        return onToggle ? (
          <Pressable key={d} onPress={() => onToggle(d)} hitSlop={4}>
            {circle}
          </Pressable>
        ) : (
          <View key={d}>{circle}</View>
        );
      })}
    </View>
  );
}

function MetaItem({ icon, text, styles, p }: { icon: IconName; text: string; styles: Styles; p: Palette }) {
  return (
    <View style={styles.metaItem}>
      <Ionicons name={icon} size={13} color={p.faint} />
      <Text style={styles.metaItemText}>{text}</Text>
    </View>
  );
}

function EmptyState({
  icon,
  title,
  sub,
  styles,
  p,
}: {
  icon: IconName;
  title: string;
  sub: string;
  styles: Styles;
  p: Palette;
}) {
  return (
    <View style={styles.emptyWrap}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={30} color={p.faint} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptySub}>{sub}</Text>
    </View>
  );
}

function GroupCard({
  title,
  icon,
  children,
  styles,
  p,
}: {
  title: string;
  icon: IconName;
  children: React.ReactNode;
  styles: Styles;
  p: Palette;
}) {
  return (
    <View style={styles.groupCard}>
      <View style={styles.groupHeader}>
        <Ionicons name={icon} size={17} color={p.accent} />
        <Text style={styles.groupTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function ToggleRow({
  icon,
  title,
  desc,
  value,
  onChange,
  styles,
  p,
  divider,
}: {
  icon?: IconName;
  title: string;
  desc?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  styles: Styles;
  p: Palette;
  divider?: boolean;
}) {
  return (
    <View style={[styles.toggleRow, divider && styles.rowDivider]}>
      {icon ? <IconBadge icon={icon} p={p} size={38} iconSize={19} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={styles.cardTitle}>{title}</Text>
        {!!desc && <Text style={styles.meta}>{desc}</Text>}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: p.switchOff, true: p.accent }}
        thumbColor="#ffffff"
        ios_backgroundColor={p.switchOff}
      />
    </View>
  );
}

function EditorHeader({
  title,
  onClose,
  styles,
  p,
}: {
  title: string;
  onClose: () => void;
  styles: Styles;
  p: Palette;
}) {
  return (
    <View style={styles.editorHeader}>
      <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={8}>
        <Ionicons name="close" size={20} color={p.text} />
      </Pressable>
      <Text style={styles.editorTitle}>{title}</Text>
      <View style={{ width: 38 }} />
    </View>
  );
}

function EditorFooter({
  saveLabel,
  onSave,
  onDelete,
  styles,
  p,
}: {
  saveLabel: string;
  onSave: () => void;
  onDelete?: () => void;
  styles: Styles;
  p: Palette;
}) {
  return (
    <View style={styles.editorFooter}>
      {onDelete ? (
        <Pressable style={styles.deleteOutlineBtn} onPress={onDelete}>
          <Ionicons name="trash-outline" size={20} color={p.danger} />
        </Pressable>
      ) : null}
      <Pressable style={[styles.saveBtn, { flex: 1 }]} onPress={onSave}>
        <Ionicons name="checkmark" size={20} color={p.onAccent} />
        <Text style={styles.saveBtnText}>{saveLabel}</Text>
      </Pressable>
    </View>
  );
}

function Fab({ onPress, styles, p }: { onPress: () => void; styles: Styles; p: Palette }) {
  return (
    <Pressable style={styles.fab} onPress={onPress}>
      <Ionicons name="add" size={30} color={p.onAccent} />
    </Pressable>
  );
}

/** Premium progress ring built from dots — no SVG/native deps needed. */
function DotRing({
  size,
  progress,
  p,
  children,
}: {
  size: number;
  progress: number; // 0..1 remaining
  p: Palette;
  children?: React.ReactNode;
}) {
  const dots = 48;
  const radius = size / 2 - 5;
  const activeCount = Math.round(Math.min(1, Math.max(0, progress)) * dots);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {Array.from({ length: dots }, (_, i) => {
        const angle = (i / dots) * Math.PI * 2 - Math.PI / 2;
        const active = i < activeCount;
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              width: active ? 5 : 4,
              height: active ? 5 : 4,
              borderRadius: 3,
              backgroundColor: active ? p.accent : p.border,
              left: size / 2 + radius * Math.cos(angle) - 2.5,
              top: size / 2 + radius * Math.sin(angle) - 2.5,
            }}
          />
        );
      })}
      {children}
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

  const { time, ampm } = fmt12(draft.hour, draft.minute);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.editor} keyboardShouldPersistTaps="handled">
          <EditorHeader title={isNew ? 'New Alarm' : 'Edit Alarm'} onClose={onClose} styles={styles} p={p} />

          <Pressable style={styles.timeHero} onPress={() => setShowPicker(true)}>
            <View style={styles.timeHeroRow}>
              <Text style={styles.bigTime}>{time}</Text>
              <Text style={styles.bigAmpm}>{ampm}</Text>
            </View>
            <View style={styles.tapPill}>
              <Ionicons name="pencil-outline" size={13} color={p.accent} />
              <Text style={styles.tapPillText}>Tap to change time</Text>
            </View>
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

          <GroupCard title="Label" icon="document-text-outline" styles={styles} p={p}>
            <TextInput
              style={styles.input}
              value={draft.label}
              onChangeText={(label) => setDraft((prev) => ({ ...prev, label }))}
              placeholder="Alarm"
              placeholderTextColor={p.faint}
            />
          </GroupCard>

          <GroupCard title="Repeat" icon="repeat-outline" styles={styles} p={p}>
            <DayCircles days={draft.days} onToggle={toggleDay} styles={styles} />
            <Text style={styles.meta}>
              {draft.days.length === 0
                ? 'Once (next occurrence)'
                : draft.days.length === 7
                  ? 'Every day'
                  : draft.days.map((d) => DAY_NAMES[d]).join(' · ')}
            </Text>
          </GroupCard>

          <GroupCard title="Dismiss challenge" icon="shield-checkmark-outline" styles={styles} p={p}>
            <View style={styles.chipRow}>
              {CHALLENGES.map((c) => (
                <Chip
                  key={c.id}
                  label={c.label}
                  icon={c.icon}
                  styles={styles}
                  p={p}
                  active={draft.challengeType === c.id}
                  onPress={() => setDraft((prev) => ({ ...prev, challengeType: c.id }))}
                />
              ))}
            </View>

            {draft.challengeType === 'math' && (
              <>
                <Text style={styles.subLabel}>Math difficulty</Text>
                <View style={styles.chipRow}>
                  {([1, 2, 3] as const).map((lvl) => (
                    <Chip
                      key={lvl}
                      styles={styles}
                      p={p}
                      label={lvl === 1 ? 'Easy' : lvl === 2 ? 'Medium' : 'Hard'}
                      active={draft.mathDifficulty === lvl}
                      onPress={() => setDraft((prev) => ({ ...prev, mathDifficulty: lvl }))}
                    />
                  ))}
                </View>
                <Text style={styles.subLabel}>Problems to solve</Text>
                <View style={styles.chipRow}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Chip
                      key={n}
                      styles={styles}
                      p={p}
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
                <Text style={styles.subLabel}>Password</Text>
                <TextInput
                  style={styles.input}
                  value={draft.password}
                  onChangeText={(password) => setDraft((prev) => ({ ...prev, password: password.slice(0, 10) }))}
                  placeholder="2–10 characters"
                  placeholderTextColor={p.faint}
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
                <Text style={styles.meta}>
                  {draft.qrCode
                    ? '✓ A code is saved. Scan that same code (e.g. on a book in another room) to dismiss.'
                    : 'No code saved yet. Scan a QR/barcode now — you will have to scan the same one to dismiss.'}
                </Text>
                <View style={[styles.chipRow, { marginTop: 12 }]}>
                  <Pressable style={styles.primaryBtn} onPress={() => setShowQr(true)}>
                    <Ionicons name="qr-code-outline" size={16} color={p.onAccent} />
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
                <Text style={styles.subLabel}>Shakes needed</Text>
                <View style={styles.chipRow}>
                  {SHAKE_OPTIONS.map((n) => (
                    <Chip
                      key={n}
                      styles={styles}
                      p={p}
                      label={`${n} shakes`}
                      active={draft.shakeCount === n}
                      onPress={() => setDraft((prev) => ({ ...prev, shakeCount: n }))}
                    />
                  ))}
                </View>
              </>
            )}
          </GroupCard>

          <GroupCard title="Ringtone" icon="musical-notes-outline" styles={styles} p={p}>
            <View style={styles.chipRow}>
              {RINGTONE_OPTIONS.map((opt) => (
                <Chip
                  key={opt.id}
                  styles={styles}
                  p={p}
                  label={opt.name}
                  active={draft.ringtone === opt.id}
                  onPress={() => chooseRingtone(opt.id)}
                />
              ))}
            </View>
            {draft.ringtone === 'custom' && (
              <View style={[styles.chipRow, { marginTop: 12, alignItems: 'center' }]}>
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
                <Ionicons
                  name={previewing ? 'stop-circle-outline' : 'play-circle-outline'}
                  size={17}
                  color={p.text}
                />
                <Text style={styles.secondaryBtnText}>
                  {draft.ringtone === 'none' ? 'No sound to preview' : previewing ? 'Stop preview' : 'Preview tone'}
                </Text>
              </Pressable>
            </View>
          </GroupCard>

          <GroupCard title="Wake-up check" icon="eye-outline" styles={styles} p={p}>
            <View style={styles.chipRow}>
              {WAKE_CHECK_OPTIONS.map((min) => (
                <Chip
                  key={min}
                  styles={styles}
                  p={p}
                  label={min === 0 ? 'Off' : `${min} min`}
                  active={draft.wakeUpCheckMin === min}
                  onPress={() => setDraft((prev) => ({ ...prev, wakeUpCheckMin: min }))}
                />
              ))}
            </View>
            <Text style={styles.meta}>
              After you dismiss, we check you are really awake. No reply and the alarm rings again.
            </Text>
          </GroupCard>

          <GroupCard title="Snooze" icon="moon-outline" styles={styles} p={p}>
            <Text style={styles.subLabel}>Snooze interval</Text>
            <View style={styles.chipRow}>
              {SNOOZE_INTERVALS.map((min) => (
                <Chip
                  key={min}
                  styles={styles}
                  p={p}
                  label={`${min} min`}
                  active={draft.snoozeIntervalMin === min}
                  onPress={() => setDraft((prev) => ({ ...prev, snoozeIntervalMin: min }))}
                />
              ))}
            </View>
            <Text style={styles.subLabel}>Max snoozes</Text>
            <View style={styles.chipRow}>
              {MAX_SNOOZE_OPTIONS.map((n) => (
                <Chip
                  key={n}
                  styles={styles}
                  p={p}
                  label={n === 0 ? '∞' : String(n)}
                  active={draft.maxSnoozes === n}
                  onPress={() => setDraft((prev) => ({ ...prev, maxSnoozes: n }))}
                />
              ))}
            </View>
            <View style={{ marginTop: 8 }}>
              <ToggleRow
                title="Decreasing snooze"
                desc="Each snooze gets shorter"
                value={draft.decreasingSnooze}
                onChange={(v) => setDraft((prev) => ({ ...prev, decreasingSnooze: v }))}
                styles={styles}
                p={p}
              />
            </View>
          </GroupCard>

          {!!error && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={17} color={p.danger} />
              <Text style={styles.error}>{error}</Text>
            </View>
          )}
        </ScrollView>
        <EditorFooter
          saveLabel={isNew ? 'Create alarm' : 'Save alarm'}
          onSave={save}
          onDelete={!isNew ? onDelete : undefined}
          styles={styles}
          p={p}
        />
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
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const i = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(i);
  }, []);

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

  const nextAlarm = useMemo(() => {
    const enabled = alarms.filter((a) => a.enabled);
    if (!enabled.length) return null;
    return enabled
      .map((a) => ({ alarm: a, fire: nextFireDate(a, new Date(nowMs)) }))
      .sort((x, y) => x.fire.getTime() - y.fire.getTime())[0];
  }, [alarms, nowMs]);

  const enabledCount = alarms.filter((a) => a.enabled).length;

  const header = (
    <View>
      {nextAlarm ? (
        <View style={styles.nextBanner}>
          <View style={styles.nextBannerIcon}>
            <Ionicons name="alarm" size={24} color={p.onAccent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.nextBannerTitle}>Alarm {countdownText(nextAlarm.fire, nowMs)}</Text>
            <Text style={styles.nextBannerSub}>
              {nextAlarm.alarm.label} · {fmtDateTime(nextAlarm.fire)}
            </Text>
          </View>
        </View>
      ) : (
        <View style={[styles.nextBanner, styles.nextBannerOff]}>
          <View style={[styles.nextBannerIcon, { backgroundColor: p.surfaceSunken }]}>
            <Ionicons name="notifications-off-outline" size={22} color={p.faint} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.nextBannerTitle, { color: p.muted }]}>No alarms on</Text>
            <Text style={styles.nextBannerSub}>Turn one on, or tap + to create a new alarm.</Text>
          </View>
        </View>
      )}

      <View style={styles.quickCard}>
        <View style={styles.quickRow}>
          <View style={styles.quickLabel}>
            <Ionicons name="flash-outline" size={15} color={p.accent} />
            <Text style={styles.quickLabelText}>Quick</Text>
          </View>
          <View style={[styles.chipRow, { flex: 1 }]}>
            {QUICK_MINUTES.map((min) => (
              <Chip
                key={min}
                styles={styles}
                p={p}
                label={min === 60 ? '1 hour' : `${min}m`}
                active={false}
                onPress={() => addInMinutes(min, 'Quick alarm')}
              />
            ))}
          </View>
        </View>
        <View style={[styles.quickRow, { marginTop: 12 }]}>
          <View style={styles.quickLabel}>
            <Ionicons name="bed-outline" size={15} color={p.accent} />
            <Text style={styles.quickLabelText}>Nap</Text>
          </View>
          <View style={[styles.chipRow, { flex: 1 }]}>
            {NAP_MINUTES.map((min) => (
              <Chip
                key={min}
                styles={styles}
                p={p}
                label={`${min}m`}
                active={false}
                onPress={() => addInMinutes(min, 'Nap')}
              />
            ))}
          </View>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Alarms</Text>
          <Text style={styles.subtitle}>
            {alarms.length === 0
              ? 'No alarms yet'
              : `${enabledCount} of ${alarms.length} on`}
          </Text>
        </View>
      </View>
      <FlatList
        data={alarms}
        keyExtractor={(a) => a.id}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingBottom: 110 }}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <EmptyState
            icon="alarm-outline"
            title="No alarms yet"
            sub="Tap the + button to create your first alarm, or use a quick alarm above."
            styles={styles}
            p={p}
          />
        }
        renderItem={({ item }) => {
          const challenge = challengeSummary(item);
          const { time, ampm } = fmt12(item.hour, item.minute);
          return (
            <Pressable
              style={[styles.alarmCard, !item.enabled && styles.alarmCardOff]}
              onPress={() => setEditing({ alarm: item, isNew: false })}
            >
              <View style={styles.alarmCardTop}>
                <Text style={[styles.alarmLabel, !item.enabled && styles.dimmed]} numberOfLines={1}>
                  {item.label}
                </Text>
                <Switch
                  value={item.enabled}
                  trackColor={{ false: p.switchOff, true: p.accent }}
                  thumbColor="#ffffff"
                  ios_backgroundColor={p.switchOff}
                  onValueChange={(v) => onChange(alarms.map((a) => (a.id === item.id ? { ...a, enabled: v } : a)))}
                />
              </View>
              <View style={styles.alarmTimeRow}>
                <Text style={[styles.alarmTime, !item.enabled && styles.dimmed]}>{time}</Text>
                <Text style={[styles.alarmAmpm, !item.enabled && styles.dimmed]}>{ampm}</Text>
                {item.enabled ? (
                  <View style={styles.countdownPill}>
                    <Ionicons name="time-outline" size={12} color={p.accent} />
                    <Text style={styles.countdownPillText}>{countdownText(nextFireDate(item, new Date(nowMs)), nowMs)}</Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.alarmCardBottom}>
                {item.days.length ? (
                  <DayCircles days={item.days} styles={styles} dimmed={!item.enabled} />
                ) : (
                  <View style={styles.metaItem}>
                    <Ionicons name="calendar-outline" size={13} color={p.faint} />
                    <Text style={styles.metaItemText}>Once</Text>
                  </View>
                )}
              </View>
              <View style={styles.metaRow}>
                {challenge ? <MetaItem icon={challengeIcon(item)} text={challenge} styles={styles} p={p} /> : null}
                <MetaItem icon="musical-notes-outline" text={toneNameFor(item)} styles={styles} p={p} />
                <MetaItem
                  icon="moon-outline"
                  text={`Snooze ${item.snoozeIntervalMin}m${item.maxSnoozes > 0 ? ` ×${item.maxSnoozes}` : ''}`}
                  styles={styles}
                  p={p}
                />
                {item.wakeUpCheckMin ? (
                  <MetaItem icon="eye-outline" text={`Wake check ${item.wakeUpCheckMin}m`} styles={styles} p={p} />
                ) : null}
              </View>
            </Pressable>
          );
        }}
      />
      <Fab onPress={() => setEditing({ alarm: newAlarm(), isNew: true })} styles={styles} p={p} />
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
    setTimers((prev) => [item, ...prev]);
    scheduleTimerNotification(item.id, item.label, total).catch(() => {});
  };

  const add = () => {
    const total = (parseInt(minutes, 10) || 0) * 60 + (parseInt(seconds, 10) || 0);
    startTimer(total, label);
    setLabel('');
  };

  const remainingOf = (t: TimerItem) =>
    t.endsAt ? Math.max(0, Math.ceil((t.endsAt - nowMs) / 1000)) : t.remainingSec;
  const fmt = (s: number) => `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Timers</Text>
      <Text style={styles.subtitle}>Run as many as you like, side by side</Text>

      <View style={styles.timerSetupCard}>
        <View style={styles.timerInputRow}>
          <View style={styles.timerInputWrap}>
            <TextInput
              style={styles.timeInput}
              value={minutes}
              onChangeText={setMinutes}
              keyboardType="number-pad"
              placeholderTextColor={p.faint}
            />
            <Text style={styles.timerInputUnit}>min</Text>
          </View>
          <Text style={styles.timerColon}>:</Text>
          <View style={styles.timerInputWrap}>
            <TextInput
              style={styles.timeInput}
              value={seconds}
              onChangeText={setSeconds}
              keyboardType="number-pad"
              placeholderTextColor={p.faint}
            />
            <Text style={styles.timerInputUnit}>sec</Text>
          </View>
        </View>
        <View style={styles.row}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={label}
            onChangeText={setLabel}
            placeholder="Label (e.g. Tea)"
            placeholderTextColor={p.faint}
          />
          <Pressable style={styles.primaryBtn} onPress={add}>
            <Ionicons name="play" size={16} color={p.onAccent} />
            <Text style={styles.primaryBtnText}>Start</Text>
          </Pressable>
        </View>
        <View style={styles.chipRow}>
          {TIMER_PRESETS.map((min) => (
            <Chip
              key={min}
              styles={styles}
              p={p}
              icon="timer-outline"
              label={`${min} min`}
              active={false}
              onPress={() => startTimer(min * 60, label)}
            />
          ))}
        </View>
      </View>

      <FlatList
        data={timers}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <EmptyState
            icon="hourglass-outline"
            title="No timers running"
            sub="Set a time above or tap a preset — you can run many at once."
            styles={styles}
            p={p}
          />
        }
        renderItem={({ item }) => {
          const remaining = remainingOf(item);
          const progress = item.totalSec > 0 ? remaining / item.totalSec : 0;
          return (
            <View style={styles.timerCard}>
              <DotRing size={118} progress={item.done ? 0 : progress} p={p}>
                <Text style={[styles.timerDigits, item.done && { color: p.success }]}>{fmt(remaining)}</Text>
                <Text style={styles.timerState}>
                  {item.done ? 'Done!' : item.endsAt ? 'running' : 'paused'}
                </Text>
              </DotRing>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.label}
                </Text>
                <Text style={styles.meta}>of {fmt(item.totalSec)}</Text>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.round((item.done ? 0 : progress) * 100)}%` },
                    ]}
                  />
                </View>
                <View style={[styles.row, { marginBottom: 0, marginTop: 14 }]}>
                  {!item.done &&
                    (item.endsAt ? (
                      <Pressable
                        style={styles.circleBtnAccent}
                        onPress={() => {
                          cancelTimerNotification(item.id).catch(() => {});
                          setTimers((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, endsAt: null, remainingSec: remainingOf(x) } : x)),
                          );
                        }}
                      >
                        <Ionicons name="pause" size={20} color={p.onAccent} />
                      </Pressable>
                    ) : (
                      <Pressable
                        style={styles.circleBtnAccent}
                        onPress={() => {
                          scheduleTimerNotification(item.id, item.label, item.remainingSec).catch(() => {});
                          setTimers((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, endsAt: Date.now() + x.remainingSec * 1000 } : x)),
                          );
                        }}
                      >
                        <Ionicons name="play" size={20} color={p.onAccent} />
                      </Pressable>
                    ))}
                  <Pressable
                    style={styles.circleBtn}
                    onPress={() => {
                      cancelTimerNotification(item.id).catch(() => {});
                      setTimers((prev) => prev.filter((x) => x.id !== item.id));
                    }}
                  >
                    <Ionicons name="close" size={20} color={p.danger} />
                  </Pressable>
                </View>
              </View>
            </View>
          );
        }}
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

      <View style={styles.stopwatchHero}>
        <DotRing size={272} progress={running || elapsed > 0 ? 1 : 0} p={p}>
          <Text style={styles.stopwatchDigits}>{fmt(elapsed)}</Text>
          <Text style={styles.timerState}>{running ? 'running' : elapsed > 0 ? 'paused' : 'ready'}</Text>
        </DotRing>
      </View>

      <View style={styles.stopwatchControls}>
        <View style={styles.controlWrap}>
          <Pressable style={styles.controlBtn} onPress={() => elapsed > 0 && setLaps([elapsed, ...laps])}>
            <Ionicons name="flag-outline" size={22} color={p.text} />
          </Pressable>
          <Text style={styles.controlLabel}>Lap</Text>
        </View>
        <View style={styles.controlWrap}>
          <Pressable style={styles.controlBtnMain} onPress={toggle}>
            <Ionicons name={running ? 'pause' : 'play'} size={34} color={p.onAccent} />
          </Pressable>
          <Text style={styles.controlLabel}>{running ? 'Pause' : 'Start'}</Text>
        </View>
        <View style={styles.controlWrap}>
          <Pressable style={styles.controlBtn} onPress={reset}>
            <Ionicons name="refresh-outline" size={22} color={p.text} />
          </Pressable>
          <Text style={styles.controlLabel}>Reset</Text>
        </View>
      </View>

      <FlatList
        data={laps}
        keyExtractor={(_, i) => i.toString()}
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          elapsed === 0 ? undefined : (
            <Text style={styles.emptySub}>Tap Lap to record a split time.</Text>
          )
        }
        renderItem={({ item, index }) => (
          <View style={styles.lapRow}>
            <View style={styles.lapBadge}>
              <Text style={styles.lapBadgeText}>{laps.length - index}</Text>
            </View>
            <Text style={[styles.cardTitle, { flex: 1 }]}>Lap {laps.length - index}</Text>
            <Text style={styles.lapSplit}>+{fmt(item - (laps[index + 1] ?? 0))}</Text>
            <Text style={styles.lapTime}>{fmt(item)}</Text>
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
  const { time, ampm } = fmt12(when.getHours(), when.getMinutes());

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.editor} keyboardShouldPersistTaps="handled">
          <EditorHeader title={isNew ? 'New Reminder' : 'Edit Reminder'} onClose={onClose} styles={styles} p={p} />

          <GroupCard title="Title" icon="document-text-outline" styles={styles} p={p}>
            <TextInput
              style={styles.input}
              value={draft.title}
              onChangeText={(title) => setDraft((prev) => ({ ...prev, title }))}
              placeholder="Reminder"
              placeholderTextColor={p.faint}
            />
          </GroupCard>

          <GroupCard title="Icon" icon="happy-outline" styles={styles} p={p}>
            <View style={styles.chipRow}>
              {REMINDER_ICONS.map((icon) => (
                <Pressable
                  key={icon}
                  onPress={() => setDraft((prev) => ({ ...prev, icon }))}
                  style={[styles.reminderIconPick, draft.icon === icon && styles.reminderIconPickActive]}
                >
                  <Text style={styles.reminderIconPickText}>{icon}</Text>
                </Pressable>
              ))}
            </View>
          </GroupCard>

          <GroupCard title="Date & time" icon="calendar-outline" styles={styles} p={p}>
            <View style={styles.dateTimeRow}>
              <Pressable style={styles.dateTimeBtn} onPress={() => setPicker('date')}>
                <Ionicons name="calendar-outline" size={18} color={p.accent} />
                <Text style={styles.dateTimeBtnText}>
                  {when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                </Text>
              </Pressable>
              <Pressable style={styles.dateTimeBtn} onPress={() => setPicker('time')}>
                <Ionicons name="time-outline" size={18} color={p.accent} />
                <Text style={styles.dateTimeBtnText}>
                  {time} {ampm}
                </Text>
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
          </GroupCard>

          <GroupCard title="Repeat" icon="repeat-outline" styles={styles} p={p}>
            <View style={styles.chipRow}>
              {REMINDER_REPEATS.map((r) => (
                <Chip
                  key={r.id}
                  styles={styles}
                  p={p}
                  label={r.label}
                  active={draft.repeat === r.id}
                  onPress={() => setDraft((prev) => ({ ...prev, repeat: r.id }))}
                />
              ))}
            </View>
          </GroupCard>

          <GroupCard title="Ringtone" icon="musical-notes-outline" styles={styles} p={p}>
            <View style={styles.chipRow}>
              {BUNDLED_TONES.map((tone) => (
                <Chip
                  key={tone.id}
                  styles={styles}
                  p={p}
                  label={tone.name}
                  active={draft.ringtone === tone.id}
                  onPress={() => setDraft((prev) => ({ ...prev, ringtone: tone.id }))}
                />
              ))}
              <Chip
                styles={styles}
                p={p}
                label="None (vibration only)"
                active={draft.ringtone === 'none'}
                onPress={() => setDraft((prev) => ({ ...prev, ringtone: 'none' }))}
              />
            </View>
          </GroupCard>

          <View style={styles.groupCard}>
            <ToggleRow
              icon="notifications-outline"
              title="Enabled"
              desc="Turn this reminder on or off"
              value={draft.enabled}
              onChange={(v) => setDraft((prev) => ({ ...prev, enabled: v }))}
              styles={styles}
              p={p}
            />
          </View>
        </ScrollView>
        <EditorFooter
          saveLabel={isNew ? 'Create reminder' : 'Save reminder'}
          onSave={() => onSave(normalizeReminder(draft))}
          onDelete={!isNew ? onDelete : undefined}
          styles={styles}
          p={p}
        />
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

  const enabledCount = reminders.filter((r) => r.enabled).length;

  return (
    <View style={styles.screen}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Reminders</Text>
          <Text style={styles.subtitle}>
            {reminders.length === 0 ? 'Nothing scheduled' : `${enabledCount} of ${reminders.length} on`}
          </Text>
        </View>
      </View>
      <FlatList
        data={sorted}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ paddingBottom: 110 }}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <EmptyState
            icon="notifications-outline"
            title="No reminders yet"
            sub="Tap the + button to create your first reminder."
            styles={styles}
            p={p}
          />
        }
        renderItem={({ item }) => {
          const next = nextReminderDate(item);
          const past = item.repeat === 'once' && next.getTime() <= nowMs;
          return (
            <Pressable
              style={[styles.reminderCard, !item.enabled && styles.alarmCardOff]}
              onPress={() => setEditing({ reminder: item, isNew: false })}
            >
              <View style={styles.reminderIconBadge}>
                <Text style={styles.reminderIcon}>{item.icon}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, !item.enabled && styles.dimmed]} numberOfLines={1}>
                  {item.title}
                </Text>
                <View style={[styles.metaRow, { marginTop: 5 }]}>
                  <MetaItem
                    icon="time-outline"
                    text={past ? `Was ${fmtDateTime(next)}` : fmtDateTime(next)}
                    styles={styles}
                    p={p}
                  />
                  <MetaItem
                    icon="repeat-outline"
                    text={REMINDER_REPEATS.find((r) => r.id === item.repeat)?.label ?? item.repeat}
                    styles={styles}
                    p={p}
                  />
                  <MetaItem
                    icon="musical-notes-outline"
                    text={RINGTONE_OPTIONS.find((t) => t.id === item.ringtone)?.name ?? item.ringtone}
                    styles={styles}
                    p={p}
                  />
                </View>
              </View>
              <Switch
                value={item.enabled}
                trackColor={{ false: p.switchOff, true: p.accent }}
                thumbColor="#ffffff"
                ios_backgroundColor={p.switchOff}
                onValueChange={(v) =>
                  onChange(reminders.map((r) => (r.id === item.id ? { ...r, enabled: v } : r)))
                }
              />
            </Pressable>
          );
        }}
      />
      <Fab onPress={() => setEditing({ reminder: newReminder(), isNew: true })} styles={styles} p={p} />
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
  const rows: [IconName, string, string, boolean, (v: boolean) => void][] = [
    ['phone-portrait-outline', 'Vibration', 'Vibrate while alarm rings', settings.vibration, (v) => onChange({ ...settings, vibration: v })],
    [
      'trending-up-outline',
      'Gradual volume',
      'Alarm starts quiet, gets louder',
      settings.gradualVolume,
      (v) => onChange({ ...settings, gradualVolume: v }),
    ],
    [
      'calculator-outline',
      'Math challenge by default',
      'New alarms need math to dismiss',
      settings.mathDefault,
      (v) => onChange({ ...settings, mathDefault: v }),
    ],
    [
      'notifications-outline',
      'Upcoming alarm notification',
      'Warn 30 minutes before an alarm rings',
      settings.upcomingNotification,
      (v) => onChange({ ...settings, upcomingNotification: v }),
    ],
  ];
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <Text style={styles.title}>Settings</Text>
      <Text style={styles.subtitle}>Make WakeUp Alarm yours</Text>

      <SectionHeader title="Alarm behaviour" icon="alarm-outline" styles={styles} p={p} />
      <View style={styles.groupCard}>
        {rows.map(([icon, name, desc, value, setter], i) => (
          <ToggleRow
            key={name}
            icon={icon}
            title={name}
            desc={desc}
            value={value}
            onChange={setter}
            styles={styles}
            p={p}
            divider={i > 0}
          />
        ))}
      </View>

      <SectionHeader title="Appearance" icon="color-palette-outline" styles={styles} p={p} />
      <View style={styles.groupCard}>
        <Text style={styles.subLabel}>Theme</Text>
        <View style={styles.segmented}>
          {(
            [
              { id: 'light', label: 'Light', icon: 'sunny-outline' },
              { id: 'dark', label: 'Dark', icon: 'moon-outline' },
            ] as const
          ).map((opt) => {
            const active = settings.theme === opt.id;
            return (
              <Pressable
                key={opt.id}
                style={[styles.segment, active && styles.segmentActive]}
                onPress={() => onChange({ ...settings, theme: opt.id })}
              >
                <Ionicons name={opt.icon} size={16} color={active ? p.onAccent : p.muted} />
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.subLabel}>Accent color</Text>
        <View style={styles.chipRow}>
          {ACCENTS.map((color) => (
            <Pressable
              key={color}
              onPress={() => onChange({ ...settings, accent: color })}
              style={[styles.swatch, { backgroundColor: color }]}
            >
              {settings.accent === color ? <Ionicons name="checkmark" size={20} color="#ffffff" /> : null}
            </Pressable>
          ))}
        </View>
      </View>

      <SectionHeader title="Snooze defaults" icon="moon-outline" styles={styles} p={p} />
      <View style={styles.groupCard}>
        <Text style={styles.subLabel}>Default snooze interval</Text>
        <View style={styles.chipRow}>
          {SNOOZE_INTERVALS.map((min) => (
            <Chip
              key={min}
              styles={styles}
              p={p}
              label={`${min} min`}
              active={settings.snoozeIntervalMin === min}
              onPress={() => onChange({ ...settings, snoozeIntervalMin: min })}
            />
          ))}
        </View>
        <Text style={styles.subLabel}>Default max snoozes</Text>
        <View style={styles.chipRow}>
          {MAX_SNOOZE_OPTIONS.map((n) => (
            <Chip
              key={n}
              styles={styles}
              p={p}
              label={n === 0 ? '∞' : String(n)}
              active={settings.maxSnoozes === n}
              onPress={() => onChange({ ...settings, maxSnoozes: n })}
            />
          ))}
        </View>
      </View>

      <SectionHeader title="Reliability" icon="shield-checkmark-outline" styles={styles} p={p} />
      <Pressable style={styles.groupCard} onPress={onOpenPermissions}>
        <View style={styles.toggleRow}>
          <IconBadge icon="shield-checkmark-outline" p={p} size={38} iconSize={19} />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Permissions & reliability</Text>
            <Text style={styles.meta}>Notifications, exact alarms, battery</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={p.faint} />
        </View>
      </Pressable>

      <Text style={styles.footerNote}>WakeUp Alarm · no account, no server. Weather on My Day uses Open-Meteo.</Text>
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

function weatherIcon(code: number): IconName {
  if (code === 0 || code === 1) return 'sunny-outline';
  if (code === 2) return 'partly-sunny-outline';
  if (code === 3 || code === 45 || code === 48) return 'cloudy-outline';
  if (code >= 71 && code <= 77) return 'snow-outline';
  if (code === 85 || code === 86) return 'snow-outline';
  if (code >= 95) return 'thunderstorm-outline';
  return 'rainy-outline';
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
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const i = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);

  const now = new Date(nowMs);
  const greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 18 ? 'Good afternoon' : 'Good evening';
  const clock = fmt12(now.getHours(), now.getMinutes());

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
    .map((a) => ({ alarm: a, fire: nextFireDate(a, now) }))
    .sort((x, y) => x.fire.getTime() - y.fire.getTime());
  const todayAlarms = upcomingAlarms.filter((x) => isToday(x.fire));
  const shownAlarms = todayAlarms.length ? todayAlarms : upcomingAlarms.slice(0, 1);

  const todayReminders = reminders
    .filter((r) => r.enabled)
    .map((r) => ({ reminder: r, next: nextReminderDate(r, now) }))
    .filter((x) => isToday(x.next) && x.next.getTime() > now.getTime())
    .sort((x, y) => x.next.getTime() - y.next.getTime());

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <View style={styles.greetingRow}>
          <Ionicons
            name={now.getHours() < 12 ? 'sunny-outline' : now.getHours() < 18 ? 'partly-sunny-outline' : 'moon-outline'}
            size={16}
            color={p.accent}
          />
          <Text style={styles.greeting}>{greeting}</Text>
        </View>
        <View style={styles.heroClockRow}>
          <Text style={styles.heroClock}>{clock.time}</Text>
          <View>
            <Text style={styles.heroAmpm}>{clock.ampm}</Text>
            <Text style={styles.heroSeconds}>:{pad(now.getSeconds())}</Text>
          </View>
        </View>
        <Text style={styles.heroDate}>
          {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </Text>
      </View>

      <View style={styles.weatherCard}>
        {weather.status === 'loading' && (
          <View style={styles.weatherRow}>
            <IconBadge icon="cloudy-outline" p={p} size={52} iconSize={26} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Loading weather…</Text>
              <Text style={styles.meta}>Checking conditions near you</Text>
            </View>
          </View>
        )}
        {weather.status === 'denied' && (
          <View style={styles.weatherRow}>
            <IconBadge icon="location-outline" p={p} size={52} iconSize={26} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Location permission is off</Text>
              <Text style={styles.meta}>Weather needs your location. Nothing is sent anywhere except Open-Meteo.</Text>
              <Pressable style={[styles.secondaryBtn, { marginTop: 10, alignSelf: 'flex-start' }]} onPress={() => void loadWeather()}>
                <Ionicons name="refresh-outline" size={15} color={p.text} />
                <Text style={styles.secondaryBtnText}>Try again</Text>
              </Pressable>
            </View>
          </View>
        )}
        {weather.status === 'error' && (
          <View style={styles.weatherRow}>
            <IconBadge icon="cloud-offline-outline" p={p} size={52} iconSize={26} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Weather unavailable</Text>
              <Text style={styles.meta}>{weather.message}</Text>
              <Pressable style={[styles.secondaryBtn, { marginTop: 10, alignSelf: 'flex-start' }]} onPress={() => void loadWeather()}>
                <Ionicons name="refresh-outline" size={15} color={p.text} />
                <Text style={styles.secondaryBtnText}>Retry</Text>
              </Pressable>
            </View>
          </View>
        )}
        {weather.status === 'ready' && (
          <View style={styles.weatherRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.weatherTemp}>{Math.round(weather.temp)}°</Text>
              <Text style={styles.cardTitle}>{weatherText(weather.code)}</Text>
              {weather.hi !== null && weather.lo !== null && (
                <View style={[styles.metaRow, { marginTop: 6 }]}>
                  <MetaItem icon="arrow-up" text={`High ${Math.round(weather.hi)}°`} styles={styles} p={p} />
                  <MetaItem icon="arrow-down" text={`Low ${Math.round(weather.lo)}°`} styles={styles} p={p} />
                </View>
              )}
            </View>
            <View style={styles.weatherIconWrap}>
              <Ionicons name={weatherIcon(weather.code)} size={56} color={p.accent} />
            </View>
          </View>
        )}
      </View>

      <SectionHeader
        title={todayAlarms.length ? 'Alarms left today' : 'Next alarm'}
        icon="alarm-outline"
        styles={styles}
        p={p}
      />
      {shownAlarms.length === 0 ? (
        <EmptyState
          icon="notifications-off-outline"
          title="No alarms on"
          sub="Enable an alarm and it will show up here."
          styles={styles}
          p={p}
        />
      ) : (
        shownAlarms.map(({ alarm, fire }) => {
          const t = fmt12(alarm.hour, alarm.minute);
          return (
            <View key={alarm.id} style={styles.listCard}>
              <IconBadge icon="alarm-outline" p={p} size={46} iconSize={23} />
              <View style={{ flex: 1 }}>
                <View style={styles.alarmTimeRow}>
                  <Text style={styles.listCardTime}>{t.time}</Text>
                  <Text style={styles.listCardAmpm}>{t.ampm}</Text>
                </View>
                <Text style={styles.meta}>
                  {alarm.label} · {fmtDateTime(fire)}
                  {challengeSummary(alarm) ? ` · ${challengeSummary(alarm)}` : ''}
                </Text>
              </View>
              <View style={styles.countdownPill}>
                <Text style={styles.countdownPillText}>{countdownText(fire, nowMs)}</Text>
              </View>
            </View>
          );
        })
      )}

      <SectionHeader title="Reminders today" icon="notifications-outline" styles={styles} p={p} />
      {todayReminders.length === 0 ? (
        <EmptyState
          icon="checkmark-circle-outline"
          title="All clear"
          sub="No reminders left today. Enjoy the calm."
          styles={styles}
          p={p}
        />
      ) : (
        todayReminders.map(({ reminder, next }) => (
          <View key={reminder.id} style={styles.listCard}>
            <View style={styles.reminderIconBadge}>
              <Text style={styles.reminderIcon}>{reminder.icon}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{reminder.title}</Text>
              <Text style={styles.meta}>{fmtTime(next)} · {countdownText(next, nowMs)}</Text>
            </View>
          </View>
        ))
      )}

      <SectionHeader title="Calendar today" icon="calendar-outline" styles={styles} p={p} />
      {calendar.status === 'loading' && (
        <View style={styles.listCard}>
          <IconBadge icon="calendar-outline" p={p} size={46} iconSize={23} />
          <Text style={[styles.meta, { marginTop: 0 }]}>Checking calendar…</Text>
        </View>
      )}
      {calendar.status === 'denied' && (
        <View style={styles.panel}>
          <View style={styles.weatherRow}>
            <IconBadge icon="calendar-outline" p={p} size={46} iconSize={23} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Calendar is off</Text>
              <Text style={styles.meta}>See events for today here by allowing calendar access.</Text>
              <Pressable
                style={[styles.primaryBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
                onPress={() => void loadCalendar(true)}
              >
                <Text style={styles.primaryBtnText}>Enable calendar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
      {calendar.status === 'error' && (
        <View style={styles.panel}>
          <View style={styles.weatherRow}>
            <IconBadge icon="cloud-offline-outline" p={p} size={46} iconSize={23} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Calendar unavailable</Text>
              <Text style={styles.meta}>
                {calendar.message} Calendar access may not work in Expo Go — a development build is needed.
              </Text>
              <Pressable
                style={[styles.secondaryBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
                onPress={() => void loadCalendar(true)}
              >
                <Ionicons name="refresh-outline" size={15} color={p.text} />
                <Text style={styles.secondaryBtnText}>Retry</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
      {calendar.status === 'ready' &&
        (calendar.events.length === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title="No events today"
            sub="Your calendar is clear for the rest of the day."
            styles={styles}
            p={p}
          />
        ) : (
          calendar.events.map((e) => (
            <View key={e.id} style={styles.listCard}>
              <View style={styles.eventBar} />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{e.title}</Text>
                <Text style={styles.meta}>{e.allDay ? 'All day' : `${fmtTime(e.start)} – ${fmtTime(e.end)}`}</Text>
              </View>
            </View>
          ))
        ))}
    </ScrollView>
  );
}

/* ---------- styles ---------- */

function makeStyles(p: Palette) {
  const cardShadow = {
    shadowColor: '#000000',
    shadowOpacity: p.shadowOpacity,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  } as const;
  const tabular = { fontVariant: ['tabular-nums'] as const };

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: p.bg },
    screen: { flex: 1, paddingHorizontal: 20, paddingTop: 14, backgroundColor: p.bg },
    title: { fontSize: 32, fontWeight: '800', letterSpacing: -0.5, color: p.text },
    subtitle: { fontSize: 14, color: p.muted, marginTop: 2, marginBottom: 16 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },

    /* sections & groups */
    sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 26, marginBottom: 12 },
    section: {
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: 1.1,
      textTransform: 'uppercase',
      color: p.muted,
    },
    subLabel: { fontSize: 13, fontWeight: '600', color: p.muted, marginTop: 16, marginBottom: 9 },
    groupCard: {
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 20,
      padding: 18,
      marginBottom: 14,
      ...cardShadow,
    },
    groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
    groupTitle: { fontSize: 16, fontWeight: '700', color: p.text },
    panel: {
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 20,
      padding: 18,
      ...cardShadow,
    },

    /* inputs & buttons */
    input: {
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 13,
      fontSize: 16,
      color: p.text,
      backgroundColor: p.inputBg,
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      backgroundColor: p.accent,
      borderRadius: 14,
      paddingHorizontal: 18,
      paddingVertical: 13,
    },
    primaryBtnText: { color: p.onAccent, fontWeight: '700', fontSize: 15 },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 14,
      paddingHorizontal: 15,
      paddingVertical: 11,
      backgroundColor: p.surfaceSunken,
    },
    secondaryBtnText: { color: p.text, fontWeight: '600', fontSize: 14 },
    disabledBtn: { opacity: 0.45 },
    fab: {
      position: 'absolute',
      right: 20,
      bottom: 22,
      width: 62,
      height: 62,
      borderRadius: 31,
      backgroundColor: p.accent,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: p.accent,
      shadowOpacity: 0.45,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      elevation: 8,
    },

    /* chips */
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 9,
      backgroundColor: p.surfaceSunken,
    },
    chipActive: { backgroundColor: p.accent, borderColor: p.accent },
    chipText: { color: p.text, fontSize: 14, fontWeight: '500' },
    chipTextActive: { color: p.onAccent, fontWeight: '700' },

    /* day circles */
    dayRow: { flexDirection: 'row', gap: 6 },
    dayCircle: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: p.surfaceSunken,
    },
    dayCircleLarge: { width: 40, height: 40, borderRadius: 20 },
    dayCircleActive: { backgroundColor: p.accent },
    dayLetter: { color: p.faint, fontSize: 12, fontWeight: '700' },
    dayLetterActive: { color: p.onAccent },

    /* meta */
    meta: { color: p.muted, fontSize: 13.5, lineHeight: 19, marginTop: 4 },
    metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
    metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    metaItemText: { color: p.muted, fontSize: 12.5, fontWeight: '500' },
    cardTitle: { color: p.text, fontSize: 16.5, fontWeight: '600' },
    dimmed: { color: p.faint },
    countdownPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: p.accentSoft,
      borderRadius: 999,
      paddingHorizontal: 9,
      paddingVertical: 4,
      marginLeft: 10,
      alignSelf: 'center',
    },
    countdownPillText: { color: p.accent, fontSize: 12, fontWeight: '700', ...tabular },

    /* empty states */
    emptyWrap: { alignItems: 'center', paddingVertical: 34, paddingHorizontal: 24 },
    emptyIcon: {
      width: 68,
      height: 68,
      borderRadius: 34,
      backgroundColor: p.surfaceSunken,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    emptyTitle: { color: p.text, fontSize: 17, fontWeight: '700', textAlign: 'center' },
    emptySub: { color: p.muted, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 5 },

    /* toggle rows */
    toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 7 },
    rowDivider: { borderTopWidth: 1, borderTopColor: p.border, marginTop: 7, paddingTop: 14 },

    /* editor */
    editor: { padding: 20, paddingBottom: 28, backgroundColor: p.bg },
    editorHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 10,
    },
    editorTitle: { fontSize: 19, fontWeight: '800', color: p.text },
    closeBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: p.surfaceSunken,
      borderWidth: 1,
      borderColor: p.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    editorFooter: {
      flexDirection: 'row',
      gap: 12,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 14,
      backgroundColor: p.bg,
      borderTopWidth: 1,
      borderTopColor: p.border,
    },
    saveBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: p.accent,
      borderRadius: 16,
      paddingVertical: 17,
      shadowColor: p.accent,
      shadowOpacity: 0.4,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
    saveBtnText: { color: p.onAccent, fontSize: 16.5, fontWeight: '800' },
    deleteOutlineBtn: {
      width: 56,
      borderRadius: 16,
      borderWidth: 1.5,
      borderColor: p.danger,
      backgroundColor: p.dangerSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    timeHero: { alignItems: 'center', paddingVertical: 22 },
    timeHeroRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
    bigTime: { fontSize: 76, fontWeight: '800', letterSpacing: -1.5, color: p.text, ...tabular },
    bigAmpm: { fontSize: 24, fontWeight: '700', color: p.accent, marginBottom: 14 },
    tapPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: p.accentSoft,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
      marginTop: 10,
    },
    tapPillText: { color: p.accent, fontSize: 12.5, fontWeight: '700' },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      backgroundColor: p.dangerSoft,
      borderRadius: 14,
      padding: 14,
      marginTop: 4,
    },
    error: { color: p.danger, fontSize: 14, fontWeight: '600', flex: 1, lineHeight: 19 },

    /* alarm list */
    nextBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      backgroundColor: p.accentSoft,
      borderWidth: 1,
      borderColor: p.accentBorder,
      borderRadius: 20,
      padding: 18,
      marginBottom: 14,
    },
    nextBannerOff: { backgroundColor: p.card, borderColor: p.border },
    nextBannerIcon: {
      width: 50,
      height: 50,
      borderRadius: 16,
      backgroundColor: p.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    nextBannerTitle: { color: p.text, fontSize: 19, fontWeight: '800' },
    nextBannerSub: { color: p.muted, fontSize: 13.5, marginTop: 2 },
    quickCard: {
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 20,
      padding: 16,
      marginBottom: 18,
      ...cardShadow,
    },
    quickRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    quickLabel: { flexDirection: 'row', alignItems: 'center', gap: 5, width: 62 },
    quickLabelText: { color: p.text, fontSize: 13.5, fontWeight: '700' },
    alarmCard: {
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 22,
      paddingHorizontal: 20,
      paddingVertical: 17,
      marginBottom: 13,
      ...cardShadow,
    },
    alarmCardOff: { opacity: 0.62 },
    alarmCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    alarmLabel: { color: p.muted, fontSize: 14.5, fontWeight: '600', flex: 1 },
    alarmTimeRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 1 },
    alarmTime: { fontSize: 52, fontWeight: '800', letterSpacing: -1, color: p.text, ...tabular },
    alarmAmpm: { fontSize: 17, fontWeight: '700', color: p.accent, marginLeft: 7, marginBottom: 10 },
    alarmCardBottom: { marginTop: 11, marginBottom: 11 },

    /* timers */
    timerSetupCard: {
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 22,
      padding: 18,
      marginBottom: 18,
      ...cardShadow,
    },
    timerInputRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 16 },
    timerInputWrap: { alignItems: 'center' },
    timeInput: {
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 16,
      paddingVertical: 10,
      fontSize: 34,
      fontWeight: '800',
      minWidth: 92,
      textAlign: 'center',
      color: p.text,
      backgroundColor: p.inputBg,
      ...tabular,
    },
    timerInputUnit: { color: p.faint, fontSize: 12, fontWeight: '700', letterSpacing: 1, marginTop: 6, textTransform: 'uppercase' },
    timerColon: { color: p.faint, fontSize: 34, fontWeight: '800', marginBottom: 22 },
    timerCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 22,
      padding: 16,
      marginBottom: 13,
      ...cardShadow,
    },
    timerDigits: { color: p.text, fontSize: 19, fontWeight: '800', ...tabular },
    timerState: { color: p.faint, fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginTop: 2 },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: p.surfaceSunken,
      marginTop: 12,
      overflow: 'hidden',
    },
    progressFill: { height: 6, borderRadius: 3, backgroundColor: p.accent },
    circleBtnAccent: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: p.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    circleBtn: {
      width: 48,
      height: 48,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: p.border,
      backgroundColor: p.surfaceSunken,
      alignItems: 'center',
      justifyContent: 'center',
    },

    /* stopwatch */
    stopwatchHero: { alignItems: 'center', paddingVertical: 22 },
    stopwatchDigits: { color: p.text, fontSize: 52, fontWeight: '800', letterSpacing: -1, ...tabular },
    stopwatchControls: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'center',
      gap: 34,
      marginBottom: 24,
    },
    controlWrap: { alignItems: 'center', gap: 8 },
    controlBtn: {
      width: 68,
      height: 68,
      borderRadius: 34,
      borderWidth: 1,
      borderColor: p.border,
      backgroundColor: p.card,
      alignItems: 'center',
      justifyContent: 'center',
      ...cardShadow,
    },
    controlBtnMain: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: p.accent,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: p.accent,
      shadowOpacity: 0.45,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
      elevation: 8,
    },
    controlLabel: { color: p.muted, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
    lapRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 13,
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 18,
      paddingHorizontal: 16,
      paddingVertical: 14,
      marginBottom: 10,
    },
    lapBadge: {
      width: 34,
      height: 34,
      borderRadius: 12,
      backgroundColor: p.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    lapBadgeText: { color: p.accent, fontWeight: '800', fontSize: 14 },
    lapSplit: { color: p.muted, fontSize: 14.5, ...tabular },
    lapTime: { color: p.text, fontSize: 16.5, fontWeight: '700', ...tabular },

    /* reminders */
    reminderCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 20,
      padding: 17,
      marginBottom: 12,
      ...cardShadow,
    },
    reminderIconBadge: {
      width: 50,
      height: 50,
      borderRadius: 16,
      backgroundColor: p.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    reminderIcon: { fontSize: 24 },
    reminderIconPick: {
      width: 52,
      height: 52,
      borderRadius: 16,
      borderWidth: 1.5,
      borderColor: p.border,
      backgroundColor: p.surfaceSunken,
      alignItems: 'center',
      justifyContent: 'center',
    },
    reminderIconPickActive: { borderColor: p.accent, backgroundColor: p.accentSoft },
    reminderIconPickText: { fontSize: 24 },
    dateTimeRow: { flexDirection: 'row', gap: 10 },
    dateTimeBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 14,
      paddingVertical: 14,
      paddingHorizontal: 8,
      backgroundColor: p.inputBg,
    },
    dateTimeBtnText: { color: p.text, fontSize: 14.5, fontWeight: '700' },

    /* settings */
    segmented: {
      flexDirection: 'row',
      backgroundColor: p.surfaceSunken,
      borderRadius: 14,
      padding: 4,
      gap: 4,
    },
    segment: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderRadius: 11,
      paddingVertical: 11,
    },
    segmentActive: { backgroundColor: p.accent },
    segmentText: { color: p.muted, fontSize: 14.5, fontWeight: '700' },
    segmentTextActive: { color: p.onAccent },
    swatch: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    footerNote: { color: p.faint, fontSize: 12.5, lineHeight: 18, textAlign: 'center', marginTop: 26 },

    /* my day */
    hero: { paddingTop: 16, paddingBottom: 6 },
    greetingRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    greeting: {
      color: p.accent,
      fontSize: 13,
      fontWeight: '800',
      letterSpacing: 1.4,
      textTransform: 'uppercase',
    },
    heroClockRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 4 },
    heroClock: { color: p.text, fontSize: 78, fontWeight: '800', letterSpacing: -2, ...tabular },
    heroAmpm: { color: p.accent, fontSize: 22, fontWeight: '800', marginBottom: 2 },
    heroSeconds: { color: p.faint, fontSize: 20, fontWeight: '600', marginBottom: 16, ...tabular },
    heroDate: { color: p.muted, fontSize: 15.5, fontWeight: '500', marginTop: 2 },
    weatherCard: {
      backgroundColor: p.accentSoft,
      borderWidth: 1,
      borderColor: p.accentBorder,
      borderRadius: 24,
      padding: 20,
      marginTop: 20,
    },
    weatherRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    weatherTemp: { color: p.text, fontSize: 56, fontWeight: '800', letterSpacing: -1.5, ...tabular },
    weatherIconWrap: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: p.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    listCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 20,
      padding: 16,
      marginBottom: 11,
      ...cardShadow,
    },
    listCardTime: { color: p.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.5, ...tabular },
    listCardAmpm: { color: p.accent, fontSize: 13, fontWeight: '800', marginLeft: 5, marginBottom: 6 },
    eventBar: { width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: p.accent },
  });
}
