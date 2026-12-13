import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import DateTimePicker from '@react-native-community/datetimepicker';
import React, { useMemo, useState } from 'react';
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
import { Palette, palette } from '../theme';
import { BUNDLED_TONES, RINGTONE_OPTIONS } from '../tones';
import { Reminder, Settings, nextReminderDate, normalizeReminder } from '../types';
import {
  EmptyStateCard,
  PremiumSwitch,
  REMINDER_ICON_CHOICES,
  ScalePressable,
  ScreenFadeIn,
  reminderIconName,
} from '../ui';
import {
  EditorFooter,
  EditorHeader,
  Fab,
  GroupCard,
  IconBadge,
  PillChip,
  REMINDER_REPEATS,
  ToggleRow,
  cardShadow,
  fmt12,
  fmtDateTime,
  uid,
} from './shared';

/* ---------- Reminder Editor ---------- */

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
  const [error, setError] = useState('');

  const when = useMemo(() => {
    const d = new Date(draft.dateISO);
    return isNaN(d.getTime()) ? new Date() : d;
  }, [draft.dateISO]);

  const setWhen = (date: Date) => setDraft((prev) => ({ ...prev, dateISO: date.toISOString() }));
  const { time, ampm } = fmt12(when.getHours(), when.getMinutes());

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.modalRoot}>
        <EditorHeader
          title={isNew ? 'New Reminder' : 'Edit Reminder'}
          onClose={onClose}
          p={p}
        />

        <ScrollView
          contentContainerStyle={styles.editorScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <GroupCard title="Title" icon="tag-text-outline" p={p}>
            <TextInput
              style={styles.input}
              value={draft.title}
              onChangeText={(title) => setDraft((prev) => ({ ...prev, title }))}
              placeholder="Take medication, call Alex…"
              placeholderTextColor={p.faint}
            />
          </GroupCard>

          <GroupCard title="Category Icon" icon="palette-outline" p={p}>
            <View style={styles.iconGridRows}>
              {[REMINDER_ICON_CHOICES.slice(0, 4), REMINDER_ICON_CHOICES.slice(4, 8)].map(
                (row, rowIdx) => (
                  <View key={rowIdx} style={styles.iconGridRow}>
                    {row.map((choice) => {
                      const active = draft.icon === choice.key;
                      return (
                        <ScalePressable
                          key={choice.key}
                          scaleTo={0.94}
                          onPress={() => setDraft((prev) => ({ ...prev, icon: choice.key }))}
                          style={[
                            styles.iconChoice,
                            active && {
                              borderColor: p.accent,
                              backgroundColor: p.accentSoft,
                            },
                          ]}
                          accessibilityLabel={choice.label}
                        >
                          <MaterialCommunityIcons
                            name={choice.icon}
                            size={22}
                            color={active ? p.accentText : p.muted}
                          />
                          <Text
                            style={[
                              styles.iconChoiceLabel,
                              active && { color: p.accentText, fontWeight: '600' },
                            ]}
                            numberOfLines={1}
                          >
                            {choice.label}
                          </Text>
                        </ScalePressable>
                      );
                    })}
                  </View>
                ),
              )}
            </View>
          </GroupCard>

          <GroupCard title="Date & Time" icon="calendar-outline" p={p}>
            <View style={styles.dateTimeRow}>
              <ScalePressable
                style={styles.dateTimeBtn}
                onPress={() => setPicker('date')}
                accessibilityLabel="Pick date"
              >
                <MaterialCommunityIcons name="calendar-outline" size={18} color={p.accentText} />
                <Text style={styles.dateTimeBtnText} numberOfLines={1}>
                  {when.toLocaleDateString(undefined, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })}
                </Text>
              </ScalePressable>

              <ScalePressable
                style={styles.dateTimeBtn}
                onPress={() => setPicker('time')}
                accessibilityLabel="Pick time"
              >
                <MaterialCommunityIcons name="clock-outline" size={18} color={p.accentText} />
                <Text style={styles.dateTimeBtnText}>
                  {time} {ampm}
                </Text>
              </ScalePressable>
            </View>

            {picker && (
              <View style={styles.pickerWrap}>
                <DateTimePicker
                  value={when}
                  mode={picker}
                  is24Hour={false}
                  themeVariant={settings.theme}
                  display={
                    Platform.OS === 'android'
                      ? picker === 'date'
                        ? 'calendar'
                        : 'clock'
                      : 'spinner'
                  }
                  onChange={(_, date) => {
                    setPicker(Platform.OS === 'ios' ? picker : null);
                    if (date) setWhen(date);
                  }}
                />
                {Platform.OS === 'ios' && (
                  <ScalePressable style={styles.pickerDone} onPress={() => setPicker(null)}>
                    <Text style={styles.pickerDoneText}>Done</Text>
                  </ScalePressable>
                )}
              </View>
            )}

            <Text style={styles.helperText}>Next: {fmtDateTime(nextReminderDate(draft))}</Text>
          </GroupCard>

          <GroupCard title="Repeat" icon="repeat" p={p}>
            <View style={styles.chipRow}>
              {REMINDER_REPEATS.map((r) => (
                <PillChip
                  key={r.id}
                  p={p}
                  label={r.label}
                  active={draft.repeat === r.id}
                  onPress={() => setDraft((prev) => ({ ...prev, repeat: r.id }))}
                />
              ))}
            </View>
          </GroupCard>

          <GroupCard title="Ringtone" icon="music-note-outline" p={p}>
            <View style={styles.chipRow}>
              {BUNDLED_TONES.map((tone) => (
                <PillChip
                  key={tone.id}
                  p={p}
                  label={tone.name}
                  active={draft.ringtone === tone.id}
                  onPress={() => setDraft((prev) => ({ ...prev, ringtone: tone.id }))}
                />
              ))}
              <PillChip
                p={p}
                label="Vibration only"
                active={draft.ringtone === 'none'}
                onPress={() => setDraft((prev) => ({ ...prev, ringtone: 'none' }))}
              />
            </View>
          </GroupCard>

          <GroupCard p={p}>
            <ToggleRow
              icon="bell-outline"
              title="Enabled"
              desc="Schedule notification for this reminder"
              value={draft.enabled}
              onChange={(v) => setDraft((prev) => ({ ...prev, enabled: v }))}
              p={p}
            />
          </GroupCard>
        </ScrollView>

        {!!error && (
          <View style={styles.errorBox}>
            <MaterialCommunityIcons name="alert-circle-outline" size={18} color={p.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <EditorFooter
          saveLabel={isNew ? 'Create reminder' : 'Save changes'}
          onSave={() => {
            if (draft.repeat === 'once' && when.getTime() <= Date.now()) {
              setError('That time is in the past — pick a future date and time, or choose a repeat.');
              return;
            }
            onSave(normalizeReminder(draft));
          }}
          onDelete={!isNew ? onDelete : undefined}
          p={p}
        />
      </SafeAreaView>
    </Modal>
  );
}

/* ---------- Reminders List Screen ---------- */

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
    <ScreenFadeIn style={styles.screen}>
      <View style={styles.topBar}>
        <Text style={styles.title}>Reminders</Text>
        {reminders.length > 0 ? (
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>
              {enabledCount} of {reminders.length} on
            </Text>
          </View>
        ) : null}
      </View>

      <FlatList
        data={sorted}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <EmptyStateCard
            icon="bell-ring-outline"
            message="No reminders scheduled yet"
            actionLabel="Create reminder"
            onAction={() => setEditing({ reminder: newReminder(), isNew: true })}
            p={p}
          />
        }
        renderItem={({ item }) => {
          const next = nextReminderDate(item);
          const past = item.repeat === 'once' && next.getTime() <= nowMs;
          const repeatLabel = REMINDER_REPEATS.find((r) => r.id === item.repeat)?.label ?? item.repeat;
          const toneLabel = RINGTONE_OPTIONS.find((t) => t.id === item.ringtone)?.name ?? item.ringtone;

          return (
            <ScalePressable
              scaleTo={0.985}
              style={[styles.reminderCard, !item.enabled && styles.cardOff]}
              onPress={() => setEditing({ reminder: item, isNew: false })}
            >
              <IconBadge
                icon={reminderIconName(item.icon)}
                p={p}
                size={46}
                iconSize={22}
                muted={!item.enabled}
              />

              <View style={{ flex: 1 }}>
                <Text
                  style={[styles.cardTitle, !item.enabled && styles.dimmed]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>

                <View style={styles.metaLine}>
                  <MaterialCommunityIcons
                    name="clock-outline"
                    size={13}
                    color={past ? p.faint : p.accentText}
                  />
                  <Text
                    style={[
                      styles.metaTime,
                      past && { color: p.faint },
                      !item.enabled && styles.dimmed,
                    ]}
                    numberOfLines={1}
                  >
                    {past ? `Past · ${fmtDateTime(next)}` : fmtDateTime(next)}
                  </Text>
                </View>

                <View style={styles.metaTags}>
                  <View style={styles.metaTagItem}>
                    <MaterialCommunityIcons name="repeat" size={12.5} color={p.faint} />
                    <Text style={styles.metaTagText}>{repeatLabel}</Text>
                  </View>
                  <View style={styles.metaTagItem}>
                    <MaterialCommunityIcons
                      name={item.ringtone === 'none' ? 'vibrate' : 'music-note-outline'}
                      size={12.5}
                      color={p.faint}
                    />
                    <Text style={styles.metaTagText} numberOfLines={1}>
                      {toneLabel}
                    </Text>
                  </View>
                </View>
              </View>

              <PremiumSwitch
                value={item.enabled}
                p={p}
                accessibilityLabel={`Toggle ${item.title}`}
                onValueChange={(v) =>
                  onChange(reminders.map((r) => (r.id === item.id ? { ...r, enabled: v } : r)))
                }
              />
            </ScalePressable>
          );
        }}
      />

      <Fab
        onPress={() => setEditing({ reminder: newReminder(), isNew: true })}
        p={p}
        accessibilityLabel="Create new reminder"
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
    reminderCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 16,
      marginBottom: 12,
      ...cardShadow(p),
    },
    cardOff: {
      backgroundColor: p.isDark ? '#0F131C' : '#F8FAFD',
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: '600',
      color: p.textHero,
    },
    dimmed: {
      color: p.faint,
    },
    metaLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: 4,
    },
    metaTime: {
      fontSize: 13,
      fontWeight: '500',
      color: p.text,
      ...tabular,
    },
    metaTags: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 6,
    },
    metaTagItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    metaTagText: {
      fontSize: 12,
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
    iconGridRows: {
      gap: 8,
    },
    iconGridRow: {
      flexDirection: 'row',
      gap: 8,
    },
    iconChoice: {
      flex: 1,
      minHeight: 64,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      backgroundColor: p.surfaceSunken,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingVertical: 10,
      paddingHorizontal: 8,
    },
    iconChoiceLabel: {
      fontSize: 11,
      fontWeight: '500',
      color: p.muted,
    },
    dateTimeRow: {
      flexDirection: 'row',
      gap: 10,
    },
    dateTimeBtn: {
      flex: 1,
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.borderStrong,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 12,
      backgroundColor: p.inputBg,
    },
    dateTimeBtnText: {
      fontSize: 14,
      fontWeight: '600',
      color: p.text,
      ...tabular,
    },
    pickerWrap: {
      marginTop: 12,
      alignItems: 'center',
    },
    helperText: {
      fontSize: 13,
      color: p.muted,
      marginTop: 12,
      ...tabular,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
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
      marginTop: 8,
    },
    pickerDoneText: {
      fontSize: 15,
      fontWeight: '600',
      color: p.accentText,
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
      marginHorizontal: 20,
      marginBottom: 12,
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
