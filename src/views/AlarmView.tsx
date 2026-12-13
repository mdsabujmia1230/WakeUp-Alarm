import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QrScanner from '../QrScanner';
import { Palette, palette } from '../theme';
import { RINGTONE_OPTIONS, toneNameFor, toneSourceFor } from '../tones';
import { Alarm, RingtoneId, Settings, nextFireDate, normalizeAlarm } from '../types';
import {
  EmptyStateCard,
  PremiumSwitch,
  ScalePressable,
  ScreenFadeIn,
  SegmentedControl,
} from '../ui';
import {
  ActionButton,
  CHALLENGES,
  DayCircles,
  EditorFooter,
  EditorHeader,
  Fab,
  GroupCard,
  MAX_SNOOZE_OPTIONS,
  NAP_MINUTES,
  PillChip,
  QUICK_MINUTES,
  SHAKE_OPTIONS,
  SNOOZE_INTERVALS,
  ToggleRow,
  WAKE_CHECK_OPTIONS,
  cardShadow,
  challengeIcon,
  challengeSummary,
  countdownText,
  fmt12,
  fmtDateTime,
  minutesFromNow,
  repeatSummary,
  uid,
} from './shared';

/* ---------- Alarm Editor ---------- */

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
      // The picker hands back a cache file the OS may delete; copy it into
      // the documents directory so the saved tone keeps working.
      let uri = asset.uri;
      try {
        if (FileSystem.documentDirectory) {
          const safeName = (asset.name || 'tone').replace(/[^a-zA-Z0-9._-]/g, '_');
          const dest = `${FileSystem.documentDirectory}tone-${uid()}-${safeName}`;
          await FileSystem.copyAsync({ from: asset.uri, to: dest });
          uri = dest;
        }
      } catch {
        // fall back to the cache URI
      }
      setDraft((prev) => ({
        ...prev,
        ringtone: 'custom',
        customToneUri: uri,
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
    onSave(normalizeAlarm({ ...draft, enabled: isNew ? true : draft.enabled }));
  };

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(i);
  }, []);
  const { time, ampm } = fmt12(draft.hour, draft.minute);
  const nextRing = countdownText(nextFireDate(draft, new Date(nowMs)), nowMs);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.modalRoot}>
        <EditorHeader title={isNew ? 'New Alarm' : 'Edit Alarm'} onClose={onClose} p={p} />
        <ScrollView
          contentContainerStyle={styles.editorScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Time Hero */}
          <ScalePressable
            onPress={() => setShowPicker(true)}
            style={styles.timeHeroCard}
            accessibilityLabel="Change alarm time"
          >
            <Text style={styles.heroEyebrow}>RINGS {nextRing.toUpperCase()}</Text>
            <View style={styles.timeHeroRow}>
              <Text style={styles.bigTime}>{time}</Text>
              <Text style={styles.bigAmpm}>{ampm}</Text>
            </View>
            <View style={styles.tapCue}>
              <MaterialCommunityIcons name="clock-edit-outline" size={14} color={p.accentText} />
              <Text style={styles.tapCueText}>Tap to adjust time</Text>
            </View>
          </ScalePressable>

          {showPicker && (
            <View style={styles.pickerWrap}>
              <DateTimePicker
                value={pickerDate}
                mode="time"
                is24Hour={false}
                themeVariant={settings.theme}
                display={Platform.OS === 'android' ? 'clock' : 'spinner'}
                onChange={(_, date) => {
                  setShowPicker(Platform.OS === 'ios');
                  if (date) setDraft((prev) => ({ ...prev, hour: date.getHours(), minute: date.getMinutes() }));
                }}
              />
              {Platform.OS === 'ios' && (
                <ScalePressable style={styles.pickerDone} onPress={() => setShowPicker(false)}>
                  <Text style={styles.pickerDoneText}>Done</Text>
                </ScalePressable>
              )}
            </View>
          )}

          {/* Repeat */}
          <GroupCard
            title="Repeat"
            icon="repeat"
            right={<Text style={styles.groupRightMeta}>{repeatSummary(draft.days)}</Text>}
            p={p}
          >
            <DayCircles days={draft.days} onToggle={toggleDay} p={p} />
          </GroupCard>

          {/* Label */}
          <GroupCard title="Label" icon="tag-text-outline" p={p}>
            <TextInput
              style={styles.input}
              value={draft.label}
              onChangeText={(label) => setDraft((prev) => ({ ...prev, label }))}
              placeholder="Morning alarm"
              placeholderTextColor={p.faint}
            />
          </GroupCard>

          {/* Dismiss Challenge */}
          <GroupCard title="Dismiss Challenge" icon="shield-check-outline" p={p}>
            <View style={styles.chipRow}>
              {CHALLENGES.map((c) => (
                <PillChip
                  key={c.id}
                  label={c.label}
                  icon={c.icon}
                  p={p}
                  active={draft.challengeType === c.id}
                  onPress={() => setDraft((prev) => ({ ...prev, challengeType: c.id }))}
                />
              ))}
            </View>

            {draft.challengeType === 'math' && (
              <View style={styles.subSection}>
                <Text style={styles.subLabel}>DIFFICULTY</Text>
                <SegmentedControl
                  value={draft.mathDifficulty}
                  onChange={(lvl) => setDraft((prev) => ({ ...prev, mathDifficulty: lvl }))}
                  p={p}
                  options={[
                    { id: 1 as const, label: 'Easy' },
                    { id: 2 as const, label: 'Medium' },
                    { id: 3 as const, label: 'Hard' },
                  ]}
                />
                <Text style={styles.subLabel}>PROBLEMS TO SOLVE</Text>
                <SegmentedControl
                  value={draft.mathCount}
                  onChange={(n) => setDraft((prev) => ({ ...prev, mathCount: n }))}
                  p={p}
                  options={[1, 2, 3, 4, 5].map((n) => ({ id: n, label: String(n) }))}
                />
              </View>
            )}

            {draft.challengeType === 'password' && (
              <View style={styles.subSection}>
                <Text style={styles.subLabel}>CUSTOM PASSWORD</Text>
                <TextInput
                  style={styles.input}
                  value={draft.password}
                  onChangeText={(password) => setDraft((prev) => ({ ...prev, password: password.slice(0, 10) }))}
                  placeholder="2–10 characters (optional)"
                  placeholderTextColor={p.faint}
                  maxLength={10}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Text style={styles.helperText}>
                  Leave empty to generate a random code when the alarm rings.
                </Text>
              </View>
            )}

            {draft.challengeType === 'qr' && (
              <View style={styles.subSection}>
                <View style={styles.statusRow}>
                  <MaterialCommunityIcons
                    name={draft.qrCode ? 'check-circle-outline' : 'qrcode-scan'}
                    size={18}
                    color={draft.qrCode ? p.success : p.muted}
                  />
                  <Text style={[styles.helperText, { flex: 1, marginTop: 0 }]}>
                    {draft.qrCode
                      ? 'Code saved. Scan the same code to dismiss this alarm.'
                      : 'Scan any QR or barcode now — you will scan it again to dismiss.'}
                  </Text>
                </View>
                <View style={styles.btnRow}>
                  <ActionButton
                    label={draft.qrCode ? 'Replace code' : 'Scan code'}
                    icon="qrcode-scan"
                    onPress={() => setShowQr(true)}
                    p={p}
                    variant="primary"
                  />
                  {!!draft.qrCode && (
                    <ActionButton
                      label="Clear"
                      onPress={() => setDraft((prev) => ({ ...prev, qrCode: '' }))}
                      p={p}
                      variant="secondary"
                    />
                  )}
                </View>
              </View>
            )}

            {draft.challengeType === 'shake' && (
              <View style={styles.subSection}>
                <Text style={styles.subLabel}>SHAKES NEEDED</Text>
                <SegmentedControl
                  value={draft.shakeCount}
                  onChange={(n) => setDraft((prev) => ({ ...prev, shakeCount: n }))}
                  p={p}
                  options={SHAKE_OPTIONS.map((n) => ({ id: n, label: `${n}×` }))}
                />
              </View>
            )}
          </GroupCard>

          {/* Ringtone */}
          <GroupCard title="Ringtone" icon="music-note-outline" p={p}>
            <View style={styles.chipRow}>
              {RINGTONE_OPTIONS.map((opt) => (
                <PillChip
                  key={opt.id}
                  p={p}
                  label={opt.name}
                  active={draft.ringtone === opt.id}
                  onPress={() => chooseRingtone(opt.id)}
                />
              ))}
            </View>

            {draft.ringtone === 'custom' && (
              <View style={styles.customToneRow}>
                <MaterialCommunityIcons name="file-music-outline" size={18} color={p.accentText} />
                <Text style={styles.customToneName} numberOfLines={1}>
                  {draft.customToneName || 'No file selected'}
                </Text>
                <ActionButton
                  label={draft.customToneUri ? 'Change' : 'Browse'}
                  onPress={() => void pickCustomTone()}
                  p={p}
                  variant="secondary"
                />
              </View>
            )}

            <View style={styles.previewWrap}>
              <ActionButton
                label={
                  draft.ringtone === 'none'
                    ? 'Vibration only'
                    : previewing
                      ? 'Stop preview'
                      : 'Preview tone'
                }
                icon={
                  draft.ringtone === 'none'
                    ? 'music-note-off-outline'
                    : previewing
                      ? 'stop-circle-outline'
                      : 'play-circle-outline'
                }
                disabled={draft.ringtone === 'none'}
                onPress={() => void preview()}
                p={p}
                variant={previewing ? 'primary' : 'secondary'}
              />
            </View>
          </GroupCard>

          {/* Snooze */}
          <GroupCard title="Snooze" icon="alarm-snooze" p={p}>
            <Text style={[styles.subLabel, { marginTop: 0 }]}>INTERVAL</Text>
            <SegmentedControl
              value={draft.snoozeIntervalMin}
              onChange={(min) => setDraft((prev) => ({ ...prev, snoozeIntervalMin: min }))}
              p={p}
              options={SNOOZE_INTERVALS.map((min) => ({ id: min, label: `${min}m` }))}
            />

            <Text style={styles.subLabel}>MAX SNOOZES</Text>
            <SegmentedControl
              value={draft.maxSnoozes}
              onChange={(n) => setDraft((prev) => ({ ...prev, maxSnoozes: n }))}
              p={p}
              options={MAX_SNOOZE_OPTIONS.map((n) => ({ id: n, label: n === 0 ? '∞' : String(n) }))}
            />

            <View style={styles.dividerSpace}>
              <ToggleRow
                title="Decreasing snooze"
                desc="Shortens each consecutive snooze"
                value={draft.decreasingSnooze}
                onChange={(v) => setDraft((prev) => ({ ...prev, decreasingSnooze: v }))}
                p={p}
                divider
              />
            </View>
          </GroupCard>

          {/* Wake-up check */}
          <GroupCard title="Wake-up Check" icon="eye-check-outline" p={p}>
            <SegmentedControl
              value={draft.wakeUpCheckMin}
              onChange={(min) => setDraft((prev) => ({ ...prev, wakeUpCheckMin: min }))}
              p={p}
              options={WAKE_CHECK_OPTIONS.map((min) => ({
                id: min,
                label: min === 0 ? 'Off' : `${min} min`,
              }))}
            />
            <Text style={styles.helperText}>
              Checks in after dismissal. No response triggers the alarm again.
            </Text>
          </GroupCard>

          {!!error && (
            <View style={styles.errorBox}>
              <MaterialCommunityIcons name="alert-circle-outline" size={18} color={p.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}
        </ScrollView>

        <EditorFooter
          saveLabel={isNew ? 'Create alarm' : 'Save changes'}
          onSave={save}
          onDelete={!isNew ? onDelete : undefined}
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

/* ---------- Alarm List Screen ---------- */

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

  const listHeader = (
    <View>
      {/* Next-alarm countdown hero */}
      <View style={[styles.nextCard, nextAlarm && styles.nextCardActive]}>
        <View style={styles.nextCardLeft}>
          <View style={styles.nextEyebrowRow}>
            <MaterialCommunityIcons
              name={nextAlarm ? 'alarm-check' : 'alarm-off'}
              size={14}
              color={nextAlarm ? p.accentText : p.faint}
            />
            <Text style={[styles.nextEyebrow, { color: nextAlarm ? p.accentText : p.faint }]}>
              {nextAlarm ? 'NEXT ALARM' : 'ALL ALARMS OFF'}
            </Text>
          </View>
          <Text style={[styles.nextCountdown, !nextAlarm && { color: p.muted }]}>
            {nextAlarm ? `Alarm ${countdownText(nextAlarm.fire, nowMs)}` : 'No upcoming alarm'}
          </Text>
          <Text style={styles.nextSub} numberOfLines={1}>
            {nextAlarm
              ? `${nextAlarm.alarm.label} · ${fmtDateTime(nextAlarm.fire)}`
              : 'Enable an alarm below or create one'}
          </Text>
        </View>
        {nextAlarm ? (
          <View style={styles.nextTimeBadge}>
            <Text style={styles.nextTimeBadgeText}>
              {fmt12(nextAlarm.alarm.hour, nextAlarm.alarm.minute).time}
            </Text>
            <Text style={styles.nextTimeBadgeAmpm}>
              {fmt12(nextAlarm.alarm.hour, nextAlarm.alarm.minute).ampm}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Quick / Nap elegant chips */}
      <View style={styles.quickCard}>
        <View style={styles.quickRow}>
          <View style={styles.quickTag}>
            <MaterialCommunityIcons name="lightning-bolt-outline" size={15} color={p.accentText} />
            <Text style={styles.quickTagText}>Quick</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickScrollContent}
          >
            {QUICK_MINUTES.map((min) => (
              <PillChip
                key={min}
                p={p}
                compact
                label={min === 60 ? '+1h' : `+${min}m`}
                active={false}
                onPress={() => addInMinutes(min, 'Quick alarm')}
              />
            ))}
          </ScrollView>
        </View>

        <View style={[styles.quickRow, styles.quickRowDivider]}>
          <View style={styles.quickTag}>
            <MaterialCommunityIcons name="power-sleep" size={15} color={p.accentText} />
            <Text style={styles.quickTagText}>Nap</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickScrollContent}
          >
            {NAP_MINUTES.map((min) => (
              <PillChip
                key={min}
                p={p}
                compact
                label={`${min}m`}
                active={false}
                onPress={() => addInMinutes(min, 'Nap')}
              />
            ))}
          </ScrollView>
        </View>
      </View>
    </View>
  );

  return (
    <ScreenFadeIn style={styles.screen}>
      <View style={styles.topBar}>
        <Text style={styles.title}>Alarms</Text>
        {alarms.length > 0 ? (
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>
              {enabledCount} of {alarms.length} on
            </Text>
          </View>
        ) : null}
      </View>

      <FlatList
        data={alarms}
        keyExtractor={(a) => a.id}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <EmptyStateCard
            icon="alarm-plus"
            message="No alarms scheduled yet"
            actionLabel="Create alarm"
            onAction={() => setEditing({ alarm: newAlarm(), isNew: true })}
            p={p}
          />
        }
        renderItem={({ item }) => {
          const challenge = challengeSummary(item);
          const { time, ampm } = fmt12(item.hour, item.minute);
          const enabled = item.enabled;

          return (
            <ScalePressable
              scaleTo={0.985}
              style={[styles.alarmCard, !enabled && styles.alarmCardOff]}
              onPress={() => setEditing({ alarm: item, isNew: false })}
            >
              {/* Top: Label + Switch */}
              <View style={styles.alarmHeader}>
                <View style={styles.alarmLabelWrap}>
                  <Text
                    style={[styles.alarmLabel, !enabled && styles.textDimmed]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                  {enabled ? (
                    <Text style={styles.inlineCountdown} numberOfLines={1}>
                      {countdownText(nextFireDate(item, new Date(nowMs)), nowMs)}
                    </Text>
                  ) : null}
                </View>
                <PremiumSwitch
                  value={enabled}
                  p={p}
                  accessibilityLabel={`Toggle ${item.label}`}
                  onValueChange={(v) =>
                    onChange(alarms.map((a) => (a.id === item.id ? { ...a, enabled: v } : a)))
                  }
                />
              </View>

              {/* Hero Time + meta pills filling the right side */}
              <View style={styles.alarmTimeRow}>
                <View style={styles.alarmTimeTextRow}>
                  <Text style={[styles.alarmTime, !enabled && styles.textDimmed]}>{time}</Text>
                  <Text style={[styles.alarmAmpm, !enabled && styles.textDimmed]}>{ampm}</Text>
                </View>
                <View style={styles.metaPillStack}>
                  {challenge ? (
                    <View style={styles.metaPill}>
                      <MaterialCommunityIcons
                        name={challengeIcon(item)}
                        size={13}
                        color={enabled ? p.accentText : p.faint}
                      />
                      <Text style={[styles.iconChipText, !enabled && styles.textDimmed]}>
                        {challenge}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.metaPill}>
                    <MaterialCommunityIcons
                      name={item.ringtone === 'none' ? 'vibrate' : 'music-note-outline'}
                      size={13}
                      color={p.muted}
                    />
                    <Text
                      style={[styles.iconChipText, !enabled && styles.textDimmed]}
                      numberOfLines={1}
                    >
                      {toneNameFor(item)}
                    </Text>
                  </View>
                  {item.wakeUpCheckMin > 0 ? (
                    <View style={styles.metaPill}>
                      <MaterialCommunityIcons name="eye-check-outline" size={13} color={p.muted} />
                      <Text style={[styles.iconChipText, !enabled && styles.textDimmed]}>
                        Wake check {item.wakeUpCheckMin}m
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>

              {/* Days spread across the full card width */}
              <View style={styles.alarmFooter}>
                {item.days.length > 0 ? (
                  <DayCircles days={item.days} p={p} dimmed={!enabled} spread />
                ) : (
                  <View style={styles.onceRow}>
                    <View style={styles.oncePill}>
                      <MaterialCommunityIcons name="calendar-outline" size={13} color={p.muted} />
                      <Text style={styles.oncePillText}>Once</Text>
                    </View>
                    <Text style={[styles.onceHint, !enabled && styles.textDimmed]}>
                      {repeatSummary(item.days)}
                    </Text>
                  </View>
                )}
              </View>
            </ScalePressable>
          );
        }}
      />

      <Fab
        onPress={() => setEditing({ alarm: newAlarm(), isNew: true })}
        p={p}
        accessibilityLabel="Create new alarm"
      />

      {editing && (
        <AlarmEditor
          alarm={editing.alarm}
          isNew={editing.isNew}
          settings={settings}
          onClose={() => setEditing(null)}
          onSave={(alarm) => {
            onChange(
              editing.isNew
                ? [...alarms, alarm]
                : alarms.map((a) => (a.id === alarm.id ? alarm : a)),
            );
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
      marginBottom: 16,
    },
    title: {
      fontSize: 28,
      fontWeight: '600',
      letterSpacing: -0.6,
      color: p.textHero,
    },
    countPill: {
      backgroundColor: p.surfaceElevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    countPillText: {
      fontSize: 12,
      fontWeight: '600',
      color: p.muted,
      ...tabular,
    },
    listContent: {
      paddingBottom: 108,
    },

    /* Next alarm hero */
    nextCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 14,
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 24,
      padding: 20,
      marginBottom: 12,
      ...cardShadow(p),
    },
    nextCardActive: {
      borderColor: p.accentBorder,
    },
    nextCardLeft: {
      flex: 1,
    },
    nextEyebrowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 6,
    },
    nextEyebrow: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1.4,
      textTransform: 'uppercase',
    },
    nextCountdown: {
      fontSize: 22,
      fontWeight: '600',
      letterSpacing: -0.4,
      color: p.textHero,
      ...tabular,
    },
    nextSub: {
      fontSize: 13.5,
      color: p.muted,
      marginTop: 4,
    },
    nextTimeBadge: {
      backgroundColor: p.accentSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.accentBorder,
      borderRadius: 16,
      paddingHorizontal: 16,
      paddingVertical: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    nextTimeBadgeText: {
      fontSize: 20,
      fontWeight: '500',
      letterSpacing: -0.5,
      color: p.accentText,
      ...tabular,
    },
    nextTimeBadgeAmpm: {
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 0.8,
      color: p.accentText,
      marginTop: 1,
    },

    /* Quick / Nap strip */
    quickCard: {
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 22,
      paddingVertical: 12,
      paddingLeft: 16,
      marginBottom: 18,
      ...cardShadow(p),
    },
    quickRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    quickRowDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: p.border,
      marginTop: 10,
      paddingTop: 10,
    },
    quickTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      width: 64,
    },
    quickTagText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: p.muted,
    },
    quickScrollContent: {
      flexDirection: 'row',
      gap: 8,
      paddingRight: 16,
    },

    /* Alarm Card */
    alarmCard: {
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 22,
      paddingHorizontal: 20,
      paddingTop: 14,
      paddingBottom: 18,
      marginBottom: 12,
      ...cardShadow(p),
    },
    alarmCardOff: {
      backgroundColor: p.isDark ? '#0F131C' : '#F8FAFD',
    },
    alarmHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    alarmLabelWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    alarmLabel: {
      fontSize: 14.5,
      fontWeight: '600',
      color: p.text,
      flexShrink: 1,
    },
    inlineCountdown: {
      fontSize: 12,
      fontWeight: '600',
      color: p.accentText,
      ...tabular,
    },
    alarmTimeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 14,
      marginTop: 4,
      marginBottom: 14,
    },
    alarmTimeTextRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      flexShrink: 1,
    },
    metaPillStack: {
      alignItems: 'flex-end',
      gap: 6,
      flexShrink: 1,
    },
    metaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: p.surfaceSunken,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 5,
      maxWidth: 168,
    },
    alarmTime: {
      fontSize: 52,
      fontWeight: '300',
      letterSpacing: -2,
      color: p.textHero,
      ...tabular,
    },
    alarmAmpm: {
      fontSize: 16,
      fontWeight: '600',
      color: p.accentText,
      marginLeft: 6,
      letterSpacing: 0.4,
    },
    textDimmed: {
      color: p.muted,
      opacity: 0.7,
    },
    alarmFooter: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: p.border,
      paddingTop: 14,
    },
    onceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      minHeight: 30,
    },
    onceHint: {
      fontSize: 12.5,
      fontWeight: '500',
      color: p.muted,
    },
    oncePill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 5,
      backgroundColor: p.surfaceSunken,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    oncePillText: {
      fontSize: 12,
      fontWeight: '600',
      color: p.muted,
    },
    iconChipText: {
      fontSize: 12.5,
      fontWeight: '500',
      color: p.muted,
    },

    /* Editor */
    modalRoot: {
      flex: 1,
      backgroundColor: p.bg,
    },
    editorScroll: {
      paddingHorizontal: 20,
      paddingTop: 20,
      paddingBottom: 36,
    },
    timeHeroCard: {
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 24,
      paddingVertical: 28,
      paddingHorizontal: 20,
      alignItems: 'center',
      marginBottom: 18,
      ...cardShadow(p),
    },
    heroEyebrow: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1.5,
      color: p.accentText,
      marginBottom: 6,
      ...tabular,
    },
    timeHeroRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 8,
    },
    bigTime: {
      fontSize: 74,
      fontWeight: '300',
      letterSpacing: -3,
      color: p.textHero,
      ...tabular,
    },
    bigAmpm: {
      fontSize: 22,
      fontWeight: '600',
      color: p.accentText,
      letterSpacing: 0.4,
    },
    tapCue: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: p.accentSoft,
      borderRadius: 999,
      paddingHorizontal: 16,
      paddingVertical: 8,
      marginTop: 12,
    },
    tapCueText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: p.accentText,
    },
    pickerWrap: {
      backgroundColor: p.card,
      borderRadius: 20,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      marginBottom: 16,
      overflow: 'hidden',
      alignItems: 'center',
    },
    groupRightMeta: {
      fontSize: 12.5,
      fontWeight: '500',
      color: p.muted,
      flexShrink: 1,
      textAlign: 'right',
      marginLeft: 12,
    },
    pickerDone: {
      alignSelf: 'stretch',
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: p.border,
      paddingHorizontal: 20,
      paddingVertical: 12,
    },
    pickerDoneText: {
      fontSize: 15,
      fontWeight: '600',
      color: p.accentText,
    },
    input: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.borderStrong,
      borderRadius: 14,
      paddingHorizontal: 16,
      paddingVertical: 14,
      minHeight: 52,
      fontSize: 15.5,
      color: p.text,
      backgroundColor: p.inputBg,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    subSection: {
      marginTop: 18,
      paddingTop: 16,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: p.border,
    },
    subLabel: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1.3,
      color: p.muted,
      marginTop: 18,
      marginBottom: 10,
    },
    helperText: {
      fontSize: 13,
      lineHeight: 19,
      color: p.muted,
      marginTop: 10,
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    btnRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
      marginTop: 14,
    },
    customToneRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: p.surfaceSunken,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 14,
      paddingLeft: 16,
      paddingRight: 8,
      paddingVertical: 8,
      marginTop: 14,
    },
    customToneName: {
      flex: 1,
      fontSize: 13.5,
      fontWeight: '500',
      color: p.text,
    },
    previewWrap: {
      marginTop: 16,
      alignItems: 'flex-start',
    },
    dividerSpace: {
      marginTop: 14,
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: p.dangerSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(242,100,100,0.3)',
      borderRadius: 16,
      paddingHorizontal: 16,
      paddingVertical: 14,
      marginTop: 4,
    },
    errorText: {
      flex: 1,
      color: p.danger,
      fontSize: 13.5,
      fontWeight: '600',
      lineHeight: 19,
    },
  });
}
