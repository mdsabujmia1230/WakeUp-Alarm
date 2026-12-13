import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Palette } from './theme';

export type MciName = keyof typeof MaterialCommunityIcons.glyphMap;

/**
 * Maps stored Reminder.icon values (legacy emoji strings kept for storage
 * & notification compatibility) to crisp MaterialCommunityIcons glyphs.
 */
export const REMINDER_ICON_CHOICES: { key: string; icon: MciName; label: string }[] = [
  { key: '🔔', icon: 'bell-ring-outline', label: 'General' },
  { key: '💊', icon: 'pill', label: 'Health' },
  { key: '🎂', icon: 'cake-variant-outline', label: 'Birthday' },
  { key: '💼', icon: 'briefcase-outline', label: 'Work' },
  { key: '🏃', icon: 'run', label: 'Fitness' },
  { key: '📞', icon: 'phone-outline', label: 'Call' },
  { key: '🛒', icon: 'cart-outline', label: 'Errands' },
  { key: '✈️', icon: 'airplane', label: 'Travel' },
];

export function reminderIconName(key: string): MciName {
  return REMINDER_ICON_CHOICES.find((c) => c.key === key)?.icon ?? 'bell-outline';
}

/** Subtle fade + settle on screen entry (no bounce). */
export function ScreenFadeIn({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(8));

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, translateY]);

  return (
    <Animated.View style={[{ flex: 1 }, style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

/** Pressable with subtle, refined scale feedback. */
export function ScalePressable({
  children,
  style,
  scaleTo = 0.97,
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: PressableProps & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
}) {
  const [scale] = useState(() => new Animated.Value(1));

  const animate = (to: number) => {
    Animated.timing(scale, {
      toValue: to,
      duration: 100,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  // Layout props (flex/margins) must live on the Pressable itself, otherwise
  // flex:1 buttons (editor Save, date/time pickers, icon choices) shrink to
  // content width inside a row instead of filling their slot.
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const {
    flex,
    flexGrow,
    flexShrink,
    flexBasis,
    alignSelf,
    margin,
    marginHorizontal,
    marginVertical,
    marginTop,
    marginBottom,
    marginLeft,
    marginRight,
    marginStart,
    marginEnd,
  } = flat;
  const containerStyle: ViewStyle = {
    flex,
    flexGrow,
    flexShrink,
    flexBasis,
    alignSelf,
    margin,
    marginHorizontal,
    marginVertical,
    marginTop,
    marginBottom,
    marginLeft,
    marginRight,
    marginStart,
    marginEnd,
  };
  const innerReset: ViewStyle = {
    flex: undefined,
    flexGrow: undefined,
    flexShrink: undefined,
    flexBasis: undefined,
    alignSelf: undefined,
    margin: undefined,
    marginHorizontal: undefined,
    marginVertical: undefined,
    marginTop: undefined,
    marginBottom: undefined,
    marginLeft: undefined,
    marginRight: undefined,
    marginStart: undefined,
    marginEnd: undefined,
  };

  return (
    <Pressable
      {...rest}
      disabled={disabled}
      style={containerStyle}
      onPressIn={(e) => {
        if (!disabled) animate(scaleTo);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animate(1);
        onPressOut?.(e);
      }}
    >
      <Animated.View style={[style, innerReset, { transform: [{ scale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

/** Smooth custom toggle switch with >=44px touch target and consistent cross-platform feel. */
export function PremiumSwitch({
  value,
  onValueChange,
  p,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  p: Palette;
  accessibilityLabel?: string;
}) {
  const [anim] = useState(() => new Animated.Value(value ? 1 : 0));

  useEffect(() => {
    Animated.timing(anim, {
      toValue: value ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [value, anim]);

  const trackBg = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [p.switchOff, p.accent],
  });

  const thumbTranslateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [3, 25],
  });

  const thumbColor = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [p.isDark ? '#9BA7BC' : '#FFFFFF', p.onAccent],
  });

  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      hitSlop={6}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={accessibilityLabel}
      style={uiStyles.switchTouch}
    >
      <Animated.View style={[uiStyles.switchTrack, { backgroundColor: trackBg }]}>
        <Animated.View
          style={[
            uiStyles.switchThumb,
            {
              backgroundColor: thumbColor,
              transform: [{ translateX: thumbTranslateX }],
            },
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

/**
 * Pure-RN smooth circular progress ring using clipped semi-circle masks
 * and optional precision watch dial ticks. Zero native SVG dependencies.
 */
export function CircularProgressRing({
  size,
  strokeWidth = 6,
  progress,
  trackColor,
  activeColor,
  showTicks = false,
  tickColor,
  children,
}: {
  size: number;
  strokeWidth?: number;
  progress: number;
  trackColor: string;
  activeColor: string;
  showTicks?: boolean;
  tickColor?: string;
  children?: React.ReactNode;
}) {
  const clamped = Math.min(1, Math.max(0, progress));
  const half = size / 2;
  const isFull = clamped >= 0.998;
  const isVisible = clamped > 0.002;
  const rightDeg = clamped <= 0.5 ? clamped * 360 : 180;
  const leftDeg = clamped <= 0.5 ? 0 : (clamped - 0.5) * 360;

  const capRadius = half - strokeWidth / 2;
  const tipAngle = clamped * Math.PI * 2 - Math.PI / 2;
  const tipLeft = half + capRadius * Math.cos(tipAngle) - strokeWidth / 2;
  const tipTop = half + capRadius * Math.sin(tipAngle) - strokeWidth / 2;

  const tickRadius = half - strokeWidth - 11;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {/* Base Track */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: half,
          borderWidth: strokeWidth,
          borderColor: trackColor,
        }}
      />

      {/* Precision watch ticks inside the track */}
      {showTicks &&
        Array.from({ length: 60 }, (_, i) => {
          const major = i % 5 === 0;
          const angle = (i / 60) * Math.PI * 2 - Math.PI / 2;
          const tickLen = major ? 7 : 3.5;
          const tickW = major ? 1.5 : 1;
          const x = half + tickRadius * Math.cos(angle);
          const y = half + tickRadius * Math.sin(angle);
          return (
            <View
              key={i}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: x - tickW / 2,
                top: y - tickLen / 2,
                width: tickW,
                height: tickLen,
                borderRadius: 1,
                backgroundColor: tickColor ?? trackColor,
                opacity: major ? 0.85 : 0.4,
                transform: [{ rotate: `${(i / 60) * 360}deg` }],
              }}
            />
          );
        })}

      {/* Active Progress Arc */}
      {isFull ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: size,
            height: size,
            borderRadius: half,
            borderWidth: strokeWidth,
            borderColor: activeColor,
          }}
        />
      ) : isVisible ? (
        <>
          {/* Right semicircle (0 -> 0.5) */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: half,
              top: 0,
              width: half,
              height: size,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                position: 'absolute',
                left: -half,
                top: 0,
                width: size,
                height: size,
                transform: [{ rotate: `${rightDeg}deg` }],
              }}
            >
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: half,
                  height: size,
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    width: size,
                    height: size,
                    borderRadius: half,
                    borderWidth: strokeWidth,
                    borderColor: activeColor,
                  }}
                />
              </View>
            </View>
          </View>

          {/* Left semicircle (0.5 -> 1.0) */}
          {clamped > 0.5 && (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: half,
                height: size,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: size,
                  height: size,
                  transform: [{ rotate: `${leftDeg}deg` }],
                }}
              >
                <View
                  style={{
                    position: 'absolute',
                    left: half,
                    top: 0,
                    width: half,
                    height: size,
                    overflow: 'hidden',
                  }}
                >
                  <View
                    style={{
                      position: 'absolute',
                      left: -half,
                      top: 0,
                      width: size,
                      height: size,
                      borderRadius: half,
                      borderWidth: strokeWidth,
                      borderColor: activeColor,
                    }}
                  />
                </View>
              </View>
            </View>
          )}

          {/* Rounded Start Cap (12 o'clock) */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: half - strokeWidth / 2,
              top: 0,
              width: strokeWidth,
              height: strokeWidth,
              borderRadius: strokeWidth / 2,
              backgroundColor: activeColor,
            }}
          />

          {/* Rounded Moving Tip Cap */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: tipLeft,
              top: tipTop,
              width: strokeWidth,
              height: strokeWidth,
              borderRadius: strokeWidth / 2,
              backgroundColor: activeColor,
            }}
          />
        </>
      ) : null}

      {/* Centered Content */}
      <View style={uiStyles.ringContent}>{children}</View>
    </View>
  );
}

/** Segmented control with recessed track and tactile pills. */
export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  p,
}: {
  options: { id: T; label: string; icon?: MciName }[];
  value: T;
  onChange: (next: T) => void;
  p: Palette;
}) {
  return (
    <View
      style={[
        uiStyles.segmentedTrack,
        { backgroundColor: p.surfaceSunken, borderColor: p.border },
      ]}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <Pressable
            key={String(opt.id)}
            onPress={() => onChange(opt.id)}
            style={[
              uiStyles.segmentItem,
              active && { backgroundColor: p.accent },
            ]}
          >
            {opt.icon ? (
              <MaterialCommunityIcons
                name={opt.icon}
                size={16}
                color={active ? p.onAccent : p.muted}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={[
                uiStyles.segmentLabel,
                { color: active ? p.onAccent : p.muted },
                active && { fontWeight: '600' },
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Clean, compact empty state: icon + one line + optional action. */
export function EmptyStateCard({
  icon,
  message,
  actionLabel,
  onAction,
  p,
  compact = false,
}: {
  icon: MciName;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  p: Palette;
  compact?: boolean;
}) {
  return (
    <View style={[uiStyles.emptyWrap, compact && uiStyles.emptyWrapCompact]}>
      <View
        style={[
          uiStyles.emptyIconCircle,
          compact && uiStyles.emptyIconCircleCompact,
          { backgroundColor: p.surfaceElevated, borderColor: p.border },
        ]}
      >
        <MaterialCommunityIcons name={icon} size={compact ? 22 : 26} color={p.muted} />
      </View>
      <Text style={[uiStyles.emptyMessage, { color: p.muted }]}>{message}</Text>
      {actionLabel && onAction ? (
        <ScalePressable
          onPress={onAction}
          style={[
            uiStyles.emptyAction,
            { backgroundColor: p.accentSoft, borderColor: p.accentBorder },
          ]}
        >
          <Text style={[uiStyles.emptyActionText, { color: p.accentText }]}>{actionLabel}</Text>
        </ScalePressable>
      ) : null}
    </View>
  );
}

const uiStyles = StyleSheet.create({
  switchTouch: {
    minWidth: 52,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchTrack: {
    width: 52,
    height: 30,
    borderRadius: 15,
    justifyContent: 'center',
  },
  switchThumb: {
    width: 24,
    height: 24,
    borderRadius: 12,
    shadowColor: '#000000',
    shadowOpacity: 0.15,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  ringContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedTrack: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  segmentLabel: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
    gap: 12,
  },
  emptyWrapCompact: {
    paddingVertical: 20,
    gap: 8,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconCircleCompact: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  emptyMessage: {
    fontSize: 14.5,
    fontWeight: '500',
    textAlign: 'center',
  },
  emptyAction: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 12,
    minHeight: 48,
    justifyContent: 'center',
    marginTop: 4,
  },
  emptyActionText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
