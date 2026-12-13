import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Palette, palette } from '../theme';
import { Settings, pad } from '../types';
import { CircularProgressRing, EmptyStateCard, ScalePressable, ScreenFadeIn } from '../ui';
import { cardShadow } from './shared';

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

  const fmtParts = (ms: number) => {
    const mins = pad(Math.floor(ms / 60000));
    const secs = pad(Math.floor((ms % 60000) / 1000));
    const cs = Math.floor((ms % 1000) / 10)
      .toString()
      .padStart(2, '0');
    return { main: `${mins}:${secs}`, cs };
  };

  const fmt = (ms: number) => {
    const { main, cs } = fmtParts(ms);
    return `${main}.${cs}`;
  };

  // Compute splits & identify fastest / slowest when >= 2 laps exist
  const lapMetrics = useMemo(() => {
    const splits = laps.map((item, idx) => item - (laps[idx + 1] ?? 0));
    if (splits.length < 2) return { splits, min: -1, max: -1 };
    const min = Math.min(...splits);
    const max = Math.max(...splits);
    return { splits, min: min === max ? -1 : min, max: min === max ? -1 : max };
  }, [laps]);

  const currentParts = fmtParts(elapsed);
  const minuteProgress = elapsed === 0 ? 0 : ((elapsed % 60000) / 60000) || 1;
  const currentSplit = laps.length > 0 ? elapsed - laps[0] : 0;

  return (
    <ScreenFadeIn style={styles.screen}>
      <View style={styles.topBar}>
        <Text style={styles.title}>Stopwatch</Text>
        {laps.length > 0 ? (
          <View style={styles.lapCountPill}>
            <Text style={styles.lapCountText}>
              {laps.length} {laps.length === 1 ? 'lap' : 'laps'}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Hero Dial */}
      <View style={styles.heroWrap}>
        <CircularProgressRing
          size={252}
          strokeWidth={6}
          progress={minuteProgress}
          trackColor={p.surfaceSunken}
          activeColor={p.accent}
          showTicks
          tickColor={p.borderStrong}
        >
          <View style={styles.digitsRow}>
            <Text style={styles.digitsMain}>{currentParts.main}</Text>
            <Text style={styles.digitsCs}>.{currentParts.cs}</Text>
          </View>
          {laps.length > 0 ? (
            <Text style={styles.currentLapText}>Lap {laps.length + 1} · {fmt(currentSplit)}</Text>
          ) : (
            <View style={styles.stateBadge}>
              <Text style={[styles.stateText, running && { color: p.accentText }]}>
                {running ? 'RUNNING' : elapsed > 0 ? 'PAUSED' : 'READY'}
              </Text>
            </View>
          )}
        </CircularProgressRing>
      </View>

      {/* Circular Controls */}
      <View style={styles.controlsRow}>
        <View style={styles.controlSlot}>
          <ScalePressable
            disabled={elapsed === 0}
            onPress={() => elapsed > 0 && setLaps([elapsed, ...laps])}
            style={[styles.secondaryCircle, elapsed === 0 && styles.btnDisabled]}
            accessibilityLabel="Record lap"
          >
            <MaterialCommunityIcons
              name="flag-outline"
              size={22}
              color={elapsed > 0 ? p.text : p.faint}
            />
          </ScalePressable>
          <Text style={styles.controlCaption}>Lap</Text>
        </View>

        <View style={styles.controlSlot}>
          <ScalePressable
            onPress={toggle}
            style={styles.primaryCircle}
            accessibilityLabel={running ? 'Pause stopwatch' : 'Start stopwatch'}
          >
            <MaterialCommunityIcons
              name={running ? 'pause' : 'play'}
              size={34}
              color={p.onAccent}
            />
          </ScalePressable>
          <Text style={[styles.controlCaption, { color: p.text }]}>
            {running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start'}
          </Text>
        </View>

        <View style={styles.controlSlot}>
          <ScalePressable
            disabled={elapsed === 0}
            onPress={reset}
            style={[styles.secondaryCircle, elapsed === 0 && styles.btnDisabled]}
            accessibilityLabel="Reset stopwatch"
          >
            <MaterialCommunityIcons
              name="restart"
              size={22}
              color={elapsed > 0 ? p.text : p.faint}
            />
          </ScalePressable>
          <Text style={styles.controlCaption}>Reset</Text>
        </View>
      </View>

      {/* Lap List */}
      {laps.length > 0 ? (
        <View style={styles.lapTableHeader}>
          <Text style={[styles.tableCol, { flex: 1 }]}>LAP</Text>
          <Text style={[styles.tableCol, { width: 92, textAlign: 'right' }]}>SPLIT</Text>
          <Text style={[styles.tableCol, { width: 92, textAlign: 'right' }]}>TOTAL</Text>
        </View>
      ) : null}

      <FlatList
        data={laps}
        keyExtractor={(_, i) => i.toString()}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          elapsed > 0 ? (
            <EmptyStateCard
              icon="flag-outline"
              message="Tap Lap to record split times"
              p={p}
              compact
            />
          ) : undefined
        }
        renderItem={({ item, index }) => {
          const split = lapMetrics.splits[index] ?? 0;
          const isFastest = lapMetrics.min !== -1 && split === lapMetrics.min;
          const isSlowest = lapMetrics.max !== -1 && split === lapMetrics.max;
          const lapNumber = laps.length - index;

          return (
            <View
              style={[
                styles.lapRow,
                isFastest && { borderColor: 'rgba(52, 211, 153, 0.35)' },
                isSlowest && { borderColor: 'rgba(242, 100, 100, 0.35)' },
              ]}
            >
              <View
                style={[
                  styles.lapIndexBadge,
                  isFastest && { backgroundColor: p.successSoft },
                  isSlowest && { backgroundColor: p.dangerSoft },
                ]}
              >
                <Text
                  style={[
                    styles.lapIndexText,
                    isFastest && { color: p.success },
                    isSlowest && { color: p.danger },
                  ]}
                >
                  {pad(lapNumber)}
                </Text>
              </View>

              <View style={styles.lapTitleWrap}>
                <Text style={styles.lapLabel}>Lap {lapNumber}</Text>
                {isFastest ? (
                  <View style={[styles.rankTag, { backgroundColor: p.successSoft }]}>
                    <Text style={[styles.rankTagText, { color: p.success }]}>FASTEST</Text>
                  </View>
                ) : isSlowest ? (
                  <View style={[styles.rankTag, { backgroundColor: p.dangerSoft }]}>
                    <Text style={[styles.rankTagText, { color: p.danger }]}>SLOWEST</Text>
                  </View>
                ) : null}
              </View>

              <Text
                style={[
                  styles.lapSplit,
                  isFastest && { color: p.success, fontWeight: '600' },
                  isSlowest && { color: p.danger, fontWeight: '600' },
                ]}
              >
                +{fmt(split)}
              </Text>
              <Text style={styles.lapTotal}>{fmt(item)}</Text>
            </View>
          );
        }}
      />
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
      marginBottom: 8,
    },
    title: {
      fontSize: 28,
      fontWeight: '600',
      letterSpacing: -0.6,
      color: p.textHero,
    },
    lapCountPill: {
      backgroundColor: p.surfaceElevated,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 5,
    },
    lapCountText: {
      fontSize: 12,
      fontWeight: '600',
      color: p.muted,
      ...tabular,
    },

    /* Dial */
    heroWrap: {
      alignItems: 'center',
      paddingVertical: 16,
    },
    digitsRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
    },
    digitsMain: {
      fontSize: 52,
      fontWeight: '300',
      letterSpacing: -2,
      color: p.textHero,
      ...tabular,
    },
    digitsCs: {
      fontSize: 28,
      fontWeight: '300',
      letterSpacing: -0.5,
      color: p.accentText,
      ...tabular,
    },
    stateBadge: {
      marginTop: 8,
      backgroundColor: p.surfaceSunken,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 4,
    },
    stateText: {
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 1.4,
      color: p.faint,
    },
    currentLapText: {
      fontSize: 13,
      fontWeight: '500',
      color: p.muted,
      marginTop: 8,
      ...tabular,
    },

    /* Controls */
    controlsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 28,
      marginTop: 4,
      marginBottom: 20,
    },
    controlSlot: {
      alignItems: 'center',
      gap: 8,
    },
    secondaryCircle: {
      width: 62,
      height: 62,
      borderRadius: 31,
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      ...cardShadow(p),
    },
    primaryCircle: {
      width: 78,
      height: 78,
      borderRadius: 39,
      backgroundColor: p.accent,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: p.accent,
      shadowOpacity: 0.42,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
      elevation: 8,
    },
    btnDisabled: {
      opacity: 0.45,
    },
    controlCaption: {
      fontSize: 11.5,
      fontWeight: '600',
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      color: p.muted,
    },

    /* Lap List */
    lapTableHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      marginBottom: 8,
    },
    tableCol: {
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 1.3,
      color: p.faint,
    },
    listContent: {
      paddingBottom: 28,
    },
    lapRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: p.card,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 18,
      paddingHorizontal: 14,
      paddingVertical: 13,
      marginBottom: 8,
    },
    lapIndexBadge: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: p.surfaceSunken,
      alignItems: 'center',
      justifyContent: 'center',
    },
    lapIndexText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: p.muted,
      ...tabular,
    },
    lapTitleWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexWrap: 'wrap',
    },
    lapLabel: {
      fontSize: 14.5,
      fontWeight: '600',
      color: p.text,
    },
    rankTag: {
      borderRadius: 999,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    rankTagText: {
      fontSize: 9.5,
      fontWeight: '700',
      letterSpacing: 0.8,
    },
    lapSplit: {
      width: 82,
      textAlign: 'right',
      fontSize: 13.5,
      color: p.muted,
      ...tabular,
    },
    lapTotal: {
      width: 82,
      textAlign: 'right',
      fontSize: 14.5,
      fontWeight: '600',
      color: p.textHero,
      ...tabular,
    },
  });
}
