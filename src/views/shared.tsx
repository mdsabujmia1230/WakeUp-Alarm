import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Palette } from '../theme';
import { Alarm, ChallengeType, DAY_NAMES, ReminderRepeat, pad } from '../types';
import { MciName, PremiumSwitch, ScalePressable } from '../ui';

export const SNOOZE_INTERVALS = [1, 3, 5, 10, 15];
export const MAX_SNOOZE_OPTIONS = [0, 1, 2, 3, 5, 10];
export const QUICK_MINUTES = [5, 10, 15, 30, 60];
export const NAP_MINUTES = [20, 30, 45, 90];
export const TIMER_PRESETS = [1, 3, 5, 10, 15, 30];
export const SHAKE_OPTIONS = [5, 10, 20, 30];
export const WAKE_CHECK_OPTIONS = [0, 5, 10, 15];

export const REMINDER_REPEATS: { id: ReminderRepeat; label: string }[] = [
  { id: 'once', label: 'Once' },
  { id: 'hourly', label: 'Hourly' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
];

export const CHALLENGES: { id: ChallengeType; label: string; icon: MciName }[] = [
  { id: 'none', label: 'None', icon: 'bell-off-outline' },
  { id: 'math', label: 'Math', icon: 'calculator-variant-outline' },
  { id: 'password', label: 'Password', icon: 'lock-outline' },
  { id: 'qr', label: 'QR code', icon: 'qrcode-scan' },
  { id: 'shake', label: 'Shake', icon: 'vibrate' },
];

export const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export const uid = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

// Alarms fire on whole minutes; round up so "in 5 min" never lands in the past.
export const minutesFromNow = (minutes: number) =>
  new Date(Math.ceil((Date.now() + minutes * 60_000) / 60_000) * 60_000);

/** 12-hour display parts, e.g. { time: '7:05', ampm: 'AM' } */
export function fmt12(hour: number, minute: number): { time: string; ampm: string } {
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return { time: `${h}:${pad(minute)}`, ampm };
}

export const fmtTime = (d: Date) => {
  const { time, ampm } = fmt12(d.getHours(), d.getMinutes());
  return `${time} ${ampm}`;
};

export const fmtDateTime = (d: Date) =>
  `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(d)}`;

/** "in 7h 23m" / "in 23m" / "in 2d 3h" */
export function countdownText(fire: Date, fromMs: number): string {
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

export function repeatSummary(days: number[]): string {
  if (days.length === 0) return 'Once (next occurrence)';
  if (days.length === 7) return 'Every day';
  const key = [...days].sort((a, b) => a - b).join(',');
  if (key === '1,2,3,4,5') return 'Weekdays';
  if (key === '0,6') return 'Weekends';
  return days.map((d) => DAY_NAMES[d]).join(' · ');
}

export function challengeSummary(a: Alarm): string {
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

export function challengeIcon(a: Alarm): MciName {
  return CHALLENGES.find((c) => c.id === a.challengeType)?.icon ?? 'bell-off-outline';
}

/* ---------- Shared UI building blocks ---------- */

export function cardShadow(p: Palette) {
  return {
    shadowColor: '#000000',
    shadowOpacity: p.shadowOpacity,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  } as const;
}

export function IconBadge({
  icon,
  p,
  size = 40,
  iconSize = 20,
  muted = false,
}: {
  icon: MciName;
  p: Palette;
  size?: number;
  iconSize?: number;
  muted?: boolean;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.3),
        backgroundColor: muted ? p.surfaceSunken : p.accentSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <MaterialCommunityIcons
        name={icon}
        size={iconSize}
        color={muted ? p.muted : p.accentText}
      />
    </View>
  );
}

export function SectionLabel({
  title,
  icon,
  right,
  p,
  first = false,
}: {
  title: string;
  icon?: MciName;
  right?: React.ReactNode;
  p: Palette;
  first?: boolean;
}) {
  return (
    <View style={[sharedStyles.sectionHeader, first && { marginTop: 8 }]}>
      <View style={sharedStyles.sectionLeft}>
        {icon ? <MaterialCommunityIcons name={icon} size={15} color={p.accentText} /> : null}
        <Text style={[sharedStyles.sectionText, { color: p.muted }]}>{title}</Text>
      </View>
      {right}
    </View>
  );
}

export function GroupCard({
  title,
  icon,
  right,
  children,
  p,
  noPadding = false,
}: {
  title?: string;
  icon?: MciName;
  right?: React.ReactNode;
  children: React.ReactNode;
  p: Palette;
  noPadding?: boolean;
}) {
  return (
    <View
      style={[
        sharedStyles.groupCard,
        {
          backgroundColor: p.card,
          borderColor: p.border,
          padding: noPadding ? 0 : 20,
        },
        cardShadow(p),
      ]}
    >
      {title ? (
        <View style={sharedStyles.groupHeader}>
          <View style={sharedStyles.groupHeaderLeft}>
            {icon ? <MaterialCommunityIcons name={icon} size={18} color={p.accentText} /> : null}
            <Text style={[sharedStyles.groupTitle, { color: p.text }]}>{title}</Text>
          </View>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function PillChip({
  label,
  icon,
  active,
  onPress,
  p,
  compact = false,
}: {
  label: string;
  icon?: MciName;
  active: boolean;
  onPress: () => void;
  p: Palette;
  compact?: boolean;
}) {
  return (
    <ScalePressable
      onPress={onPress}
      hitSlop={4}
      scaleTo={0.95}
      style={[
        sharedStyles.chip,
        compact && sharedStyles.chipCompact,
        {
          backgroundColor: active ? p.accent : p.surfaceSunken,
          borderColor: active ? p.accent : p.border,
        },
      ]}
    >
      {icon ? (
        <MaterialCommunityIcons
          name={icon}
          size={15}
          color={active ? p.onAccent : p.muted}
        />
      ) : null}
      <Text
        numberOfLines={1}
        style={[
          sharedStyles.chipText,
          compact && sharedStyles.chipTextCompact,
          { color: active ? p.onAccent : p.text },
          active && { fontWeight: '600' },
        ]}
      >
        {label}
      </Text>
    </ScalePressable>
  );
}

/** S M T W T F S circles; active days filled with accent. */
export function DayCircles({
  days,
  onToggle,
  p,
  dimmed,
  spread = false,
}: {
  days: number[];
  onToggle?: (d: number) => void;
  p: Palette;
  dimmed?: boolean;
  /** Stretch across the full card width (display-only rows). */
  spread?: boolean;
}) {
  const interactive = !!onToggle;
  return (
    <View
      style={[
        sharedStyles.dayRow,
        (interactive || spread) && sharedStyles.dayRowSpread,
        dimmed && { opacity: 0.45 },
      ]}
    >
      {DAY_LETTERS.map((letter, d) => {
        const active = days.includes(d);
        const circleStyle = [
          interactive ? sharedStyles.dayCircleLarge : sharedStyles.dayCircleSmall,
          {
            backgroundColor: active ? p.accent : p.surfaceSunken,
            borderColor: active ? p.accent : p.border,
            borderWidth: active ? 0 : StyleSheet.hairlineWidth,
          },
        ];
        const letterStyle = [
          interactive ? sharedStyles.dayLetterLarge : sharedStyles.dayLetterSmall,
          { color: active ? p.onAccent : p.muted },
        ];
        if (interactive) {
          return (
            <ScalePressable
              key={d}
              onPress={() => onToggle(d)}
              hitSlop={4}
              scaleTo={0.92}
              style={circleStyle}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={DAY_NAMES[d]}
            >
              <Text style={letterStyle}>{letter}</Text>
            </ScalePressable>
          );
        }
        return (
          <View key={d} style={circleStyle}>
            <Text style={letterStyle}>{letter}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function ToggleRow({
  icon,
  title,
  desc,
  value,
  onChange,
  p,
  divider,
}: {
  icon?: MciName;
  title: string;
  desc?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  p: Palette;
  divider?: boolean;
}) {
  return (
    <View
      style={[
        sharedStyles.toggleRow,
        divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border, marginTop: 6, paddingTop: 14 },
      ]}
    >
      {icon ? <IconBadge icon={icon} p={p} size={38} iconSize={19} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={[sharedStyles.rowTitle, { color: p.text }]}>{title}</Text>
        {!!desc && <Text style={[sharedStyles.rowDesc, { color: p.muted }]}>{desc}</Text>}
      </View>
      <PremiumSwitch value={value} onValueChange={onChange} p={p} accessibilityLabel={title} />
    </View>
  );
}

export function EditorHeader({
  title,
  onClose,
  p,
}: {
  title: string;
  onClose: () => void;
  p: Palette;
}) {
  return (
    <View style={[sharedStyles.editorHeader, { borderBottomColor: p.border }]}>
      <ScalePressable
        onPress={onClose}
        hitSlop={6}
        style={[
          sharedStyles.closeBtn,
          { backgroundColor: p.surfaceElevated, borderColor: p.border },
        ]}
        accessibilityLabel="Close"
      >
        <MaterialCommunityIcons name="close" size={20} color={p.text} />
      </ScalePressable>
      <Text style={[sharedStyles.editorTitle, { color: p.text }]}>{title}</Text>
      <View style={{ width: 44 }} />
    </View>
  );
}

export function EditorFooter({
  saveLabel,
  onSave,
  onDelete,
  p,
}: {
  saveLabel: string;
  onSave: () => void;
  onDelete?: () => void;
  p: Palette;
}) {
  return (
    <View
      style={[
        sharedStyles.editorFooter,
        { backgroundColor: p.bg, borderTopColor: p.border },
      ]}
    >
      {onDelete ? (
        <ScalePressable
          onPress={onDelete}
          style={[
            sharedStyles.deleteBtn,
            { backgroundColor: p.dangerSoft, borderColor: 'rgba(242,100,100,0.3)' },
          ]}
          accessibilityLabel="Delete"
        >
          <MaterialCommunityIcons name="trash-can-outline" size={21} color={p.danger} />
        </ScalePressable>
      ) : null}
      <ScalePressable
        onPress={onSave}
        style={[
          sharedStyles.saveBtn,
          {
            backgroundColor: p.accent,
          },
        ]}
      >
        <MaterialCommunityIcons name="check" size={20} color={p.onAccent} />
        <Text style={[sharedStyles.saveBtnText, { color: p.onAccent }]}>{saveLabel}</Text>
      </ScalePressable>
    </View>
  );
}

export function Fab({ onPress, p, accessibilityLabel = 'Add' }: { onPress: () => void; p: Palette; accessibilityLabel?: string }) {
  return (
    <View style={sharedStyles.fabWrap} pointerEvents="box-none">
      <ScalePressable
        onPress={onPress}
        scaleTo={0.93}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={[
          sharedStyles.fab,
          {
            backgroundColor: p.accent,
            shadowColor: '#000000',
          },
        ]}
      >
        <MaterialCommunityIcons name="plus" size={28} color={p.onAccent} />
      </ScalePressable>
    </View>
  );
}

export function ActionButton({
  label,
  icon,
  onPress,
  p,
  variant = 'primary',
  disabled = false,
}: {
  label: string;
  icon?: MciName;
  onPress: () => void;
  p: Palette;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
}) {
  const isPrimary = variant === 'primary';
  const isSecondary = variant === 'secondary';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        sharedStyles.actionBtn,
        isPrimary && { backgroundColor: p.accent },
        isSecondary && { backgroundColor: p.surfaceSunken, borderWidth: StyleSheet.hairlineWidth, borderColor: p.borderStrong },
        !isPrimary && !isSecondary && { backgroundColor: 'transparent' },
        disabled && { opacity: 0.45 },
      ]}
    >
      {icon ? (
        <MaterialCommunityIcons
          name={icon}
          size={17}
          color={isPrimary ? p.onAccent : p.text}
        />
      ) : null}
      <Text
        style={[
          sharedStyles.actionBtnText,
          { color: isPrimary ? p.onAccent : p.text },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export const sharedStyles = StyleSheet.create({
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 26,
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  sectionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sectionText: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  groupCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
    marginBottom: 14,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  groupHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flexShrink: 1,
  },
  groupTitle: {
    fontSize: 15.5,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
  },
  chipCompact: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 44,
  },
  chipText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  chipTextCompact: {
    fontSize: 13,
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dayRowSpread: {
    justifyContent: 'space-between',
    gap: 4,
  },
  dayCircleSmall: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleLarge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayLetterSmall: {
    fontSize: 11,
    fontWeight: '700',
  },
  dayLetterLarge: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    minHeight: 56,
  },
  rowTitle: {
    fontSize: 15.5,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  rowDesc: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  editorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  editorTitle: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editorFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  deleteBtn: {
    width: 54,
    height: 54,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    flex: 1,
    minHeight: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  saveBtnText: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  fabWrap: {
    position: 'absolute',
    right: 20,
    bottom: 20,
  },
  fab: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 14,
    paddingHorizontal: 20,
    paddingVertical: 12,
    minHeight: 48,
  },
  actionBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
