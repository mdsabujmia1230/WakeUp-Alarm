import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Location from 'expo-location';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Palette, palette } from '../theme';
import { Alarm, Reminder, Settings, nextFireDate, nextReminderDate, pad } from '../types';
import { EmptyStateCard, MciName, ScreenFadeIn, reminderIconName } from '../ui';
import {
  ActionButton,
  IconBadge,
  SectionLabel,
  cardShadow,
  challengeSummary,
  countdownText,
  fmt12,
  fmtDateTime,
  fmtTime,
} from './shared';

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

function weatherIcon(code: number): MciName {
  if (code === 0 || code === 1) return 'weather-sunny';
  if (code === 2) return 'weather-partly-cloudy';
  if (code === 3) return 'weather-cloudy';
  if (code === 45 || code === 48) return 'weather-fog';
  if (code >= 51 && code <= 57) return 'weather-rainy';
  if (code >= 71 && code <= 77) return 'weather-snowy';
  if (code === 85 || code === 86) return 'weather-snowy';
  if (code >= 95) return 'weather-lightning-rainy';
  return 'weather-pouring';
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
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const greetingIcon: MciName =
    hour < 12 ? 'white-balance-sunny' : hour < 18 ? 'weather-partly-cloudy' : 'weather-night';
  const clock = fmt12(hour, now.getMinutes());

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
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      let res: Response;
      try {
        res = await fetch(url, { signal: controller.signal });
      } finally {
        clearTimeout(timeout);
      }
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
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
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

  const dateLine = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <ScreenFadeIn style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Clock Dashboard Block */}
        <View style={styles.heroBlock}>
          <View style={styles.greetingPill}>
            <MaterialCommunityIcons name={greetingIcon} size={14} color={p.accentText} />
            <Text style={styles.greetingText}>{greeting.toUpperCase()}</Text>
          </View>

          <View style={styles.clockRow}>
            <Text style={styles.heroClock} adjustsFontSizeToFit numberOfLines={1}>
              {clock.time}
            </Text>
            <View style={styles.clockSuffix}>
              <Text style={styles.heroAmpm}>{clock.ampm}</Text>
              <Text style={styles.heroSeconds}>:{pad(now.getSeconds())}</Text>
            </View>
          </View>

          <Text style={styles.heroDate}>{dateLine}</Text>
        </View>

        {/* Weather Dashboard Card */}
        <View style={styles.weatherCard}>
          {weather.status === 'loading' && (
            <View style={styles.weatherStateRow}>
              <IconBadge icon="weather-partly-cloudy" p={p} size={48} iconSize={24} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Checking weather…</Text>
                <Text style={styles.rowSub}>Fetching local forecast</Text>
              </View>
            </View>
          )}

          {weather.status === 'denied' && (
            <View style={styles.weatherStateCol}>
              <View style={styles.weatherStateRow}>
                <IconBadge icon="map-marker-off-outline" p={p} size={46} iconSize={22} muted />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Location permission off</Text>
                  <Text style={styles.rowSub}>Allow location to show local weather via Open-Meteo.</Text>
                </View>
              </View>
              <View style={styles.inlineAction}>
                <ActionButton
                  label="Try again"
                  icon="refresh"
                  onPress={() => void loadWeather()}
                  p={p}
                  variant="secondary"
                />
              </View>
            </View>
          )}

          {weather.status === 'error' && (
            <View style={styles.weatherStateCol}>
              <View style={styles.weatherStateRow}>
                <IconBadge icon="cloud-off-outline" p={p} size={46} iconSize={22} muted />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Weather unavailable</Text>
                  <Text style={styles.rowSub} numberOfLines={2}>
                    {weather.message}
                  </Text>
                </View>
              </View>
              <View style={styles.inlineAction}>
                <ActionButton
                  label="Retry"
                  icon="refresh"
                  onPress={() => void loadWeather()}
                  p={p}
                  variant="secondary"
                />
              </View>
            </View>
          )}

          {weather.status === 'ready' && (
            <View style={styles.weatherReadyRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.weatherEyebrow}>LOCAL WEATHER</Text>
                <View style={styles.weatherTempRow}>
                  <Text style={styles.weatherTemp}>{Math.round(weather.temp)}°</Text>
                </View>
                <Text style={styles.weatherCondition}>{weatherText(weather.code)}</Text>
                {weather.hi !== null && weather.lo !== null ? (
                  <View style={styles.hiLoRow}>
                    <View style={styles.hiLoItem}>
                      <MaterialCommunityIcons name="arrow-up" size={13} color={p.accentText} />
                      <Text style={styles.hiLoText}>{Math.round(weather.hi)}°</Text>
                    </View>
                    <View style={styles.hiLoDot} />
                    <View style={styles.hiLoItem}>
                      <MaterialCommunityIcons name="arrow-down" size={13} color={p.muted} />
                      <Text style={styles.hiLoText}>{Math.round(weather.lo)}°</Text>
                    </View>
                  </View>
                ) : null}
              </View>
              <View style={styles.weatherIconCircle}>
                <MaterialCommunityIcons
                  name={weatherIcon(weather.code)}
                  size={48}
                  color={p.accentText}
                />
              </View>
            </View>
          )}
        </View>

        {/* Alarms Dashboard Card */}
        <SectionLabel
          title={todayAlarms.length ? "Today's Alarms" : 'Next Alarm'}
          icon="alarm"
          right={
            shownAlarms.length > 0 ? (
              <Text style={styles.sectionCount}>{shownAlarms.length}</Text>
            ) : undefined
          }
          p={p}
        />
        <View style={styles.dashCard}>
          {shownAlarms.length === 0 ? (
            <EmptyStateCard
              icon="alarm-off"
              message="No active alarms scheduled"
              p={p}
              compact
            />
          ) : (
            shownAlarms.map(({ alarm, fire }, idx) => {
              const t = fmt12(alarm.hour, alarm.minute);
              const ch = challengeSummary(alarm);
              return (
                <View
                  key={alarm.id}
                  style={[styles.dashRow, idx > 0 && styles.dashRowDivider]}
                >
                  <IconBadge icon="alarm" p={p} size={42} iconSize={20} />
                  <View style={{ flex: 1 }}>
                    <View style={styles.alarmTimeInline}>
                      <Text style={styles.dashTime}>{t.time}</Text>
                      <Text style={styles.dashAmpm}>{t.ampm}</Text>
                    </View>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {alarm.label} · {fmtDateTime(fire)}
                      {ch ? ` · ${ch}` : ''}
                    </Text>
                  </View>
                  <View style={styles.countdownBadge}>
                    <Text style={styles.countdownText}>{countdownText(fire, nowMs)}</Text>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* Reminders Today Card */}
        <SectionLabel
          title="Reminders Today"
          icon="bell-outline"
          right={
            todayReminders.length > 0 ? (
              <Text style={styles.sectionCount}>{todayReminders.length}</Text>
            ) : undefined
          }
          p={p}
        />
        <View style={styles.dashCard}>
          {todayReminders.length === 0 ? (
            <EmptyStateCard
              icon="check-circle-outline"
              message="No reminders left today"
              p={p}
              compact
            />
          ) : (
            todayReminders.map(({ reminder, next }, idx) => (
              <View
                key={reminder.id}
                style={[styles.dashRow, idx > 0 && styles.dashRowDivider]}
              >
                <IconBadge icon={reminderIconName(reminder.icon)} p={p} size={42} iconSize={20} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {reminder.title}
                  </Text>
                  <Text style={styles.rowSub}>{fmtTime(next)}</Text>
                </View>
                <View style={styles.countdownBadge}>
                  <Text style={styles.countdownText}>{countdownText(next, nowMs)}</Text>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Calendar Section */}
        <SectionLabel
          title="Calendar Today"
          icon="calendar-today"
          right={
            calendar.status === 'ready' && calendar.events.length > 0 ? (
              <Text style={styles.sectionCount}>{calendar.events.length}</Text>
            ) : undefined
          }
          p={p}
        />
        <View style={styles.dashCard}>
          {calendar.status === 'loading' && (
            <View style={styles.dashRow}>
              <IconBadge icon="calendar-outline" p={p} size={42} iconSize={20} muted />
              <Text style={styles.rowSub}>Checking calendar…</Text>
            </View>
          )}

          {calendar.status === 'denied' && (
            <View style={styles.calPrompt}>
              <View style={styles.weatherStateRow}>
                <IconBadge icon="calendar-blank-outline" p={p} size={42} iconSize={20} muted />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Calendar access off</Text>
                  <Text style={styles.rowSub}>Connect your calendar to see today&apos;s schedule here.</Text>
                </View>
              </View>
              <View style={styles.inlineAction}>
                <ActionButton
                  label="Enable calendar"
                  icon="calendar-check-outline"
                  onPress={() => void loadCalendar(true)}
                  p={p}
                  variant="primary"
                />
              </View>
            </View>
          )}

          {calendar.status === 'error' && (
            <View style={styles.calPrompt}>
              <View style={styles.weatherStateRow}>
                <IconBadge icon="cloud-off-outline" p={p} size={42} iconSize={20} muted />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Calendar unavailable</Text>
                  <Text style={styles.rowSub} numberOfLines={3}>
                    {calendar.message}
                  </Text>
                </View>
              </View>
              <View style={styles.inlineAction}>
                <ActionButton
                  label="Retry"
                  icon="refresh"
                  onPress={() => void loadCalendar(true)}
                  p={p}
                  variant="secondary"
                />
              </View>
            </View>
          )}

          {calendar.status === 'ready' &&
            (calendar.events.length === 0 ? (
              <EmptyStateCard
                icon="calendar-check-outline"
                message="Your schedule is clear today"
                p={p}
                compact
              />
            ) : (
              calendar.events.map((e, idx) => (
                <View
                  key={e.id}
                  style={[styles.dashRow, idx > 0 && styles.dashRowDivider]}
                >
                  <View style={styles.eventAccentBar} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {e.title}
                    </Text>
                    <Text style={styles.rowSub}>
                      {e.allDay ? 'All day' : `${fmtTime(e.start)} – ${fmtTime(e.end)}`}
                    </Text>
                  </View>
                </View>
              ))
            ))}
        </View>
      </ScrollView>
    </ScreenFadeIn>
  );
}

function makeStyles(p: Palette) {
  const tabular = { fontVariant: ['tabular-nums'] as const };
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: p.bg,
    },
    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 14,
      paddingBottom: 40,
    },

    /* Hero Clock */
    heroBlock: {
      paddingTop: 8,
      paddingBottom: 20,
    },
    greetingPill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
      backgroundColor: p.accentSoft,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
      marginBottom: 10,
    },
    greetingText: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1.4,
      color: p.accentText,
    },
    clockRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 10,
    },
    heroClock: {
      fontSize: 76,
      fontWeight: '300',
      letterSpacing: -3,
      lineHeight: 82,
      color: p.textHero,
      ...tabular,
    },
    clockSuffix: {
      paddingBottom: 12,
      gap: 2,
    },
    heroAmpm: {
      fontSize: 18,
      fontWeight: '600',
      color: p.accentText,
      letterSpacing: 0.5,
    },
    heroSeconds: {
      fontSize: 17,
      fontWeight: '400',
      color: p.faint,
      ...tabular,
    },
    heroDate: {
      fontSize: 15,
      fontWeight: '500',
      color: p.muted,
      marginTop: 4,
    },

    /* Weather Card */
    weatherCard: {
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.accentBorder,
      borderRadius: 24,
      padding: 20,
      ...cardShadow(p),
    },
    weatherStateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    weatherStateCol: {
      gap: 14,
    },
    inlineAction: {
      alignItems: 'flex-start',
    },
    weatherReadyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
    },
    weatherEyebrow: {
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 1.4,
      color: p.muted,
      marginBottom: 2,
    },
    weatherTempRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
    },
    weatherTemp: {
      fontSize: 54,
      fontWeight: '300',
      letterSpacing: -2,
      lineHeight: 60,
      color: p.textHero,
      ...tabular,
    },
    weatherCondition: {
      fontSize: 15.5,
      fontWeight: '600',
      color: p.text,
      marginTop: 2,
    },
    hiLoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 8,
    },
    hiLoItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    hiLoText: {
      fontSize: 13,
      fontWeight: '600',
      color: p.muted,
      ...tabular,
    },
    hiLoDot: {
      width: 3,
      height: 3,
      borderRadius: 1.5,
      backgroundColor: p.faint,
    },
    weatherIconCircle: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: p.accentSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.accentBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },

    /* Dashboard Cards */
    sectionCount: {
      fontSize: 12,
      fontWeight: '600',
      color: p.faint,
      ...tabular,
    },
    dashCard: {
      backgroundColor: p.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.border,
      borderRadius: 22,
      overflow: 'hidden',
      ...cardShadow(p),
    },
    dashRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 18,
      paddingVertical: 15,
    },
    dashRowDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: p.border,
    },
    alarmTimeInline: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 5,
    },
    dashTime: {
      fontSize: 26,
      fontWeight: '400',
      letterSpacing: -0.8,
      color: p.textHero,
      ...tabular,
    },
    dashAmpm: {
      fontSize: 12.5,
      fontWeight: '600',
      color: p.accentText,
    },
    rowTitle: {
      fontSize: 15.5,
      fontWeight: '600',
      color: p.text,
    },
    rowSub: {
      fontSize: 13,
      color: p.muted,
      marginTop: 2,
      lineHeight: 18,
    },
    countdownBadge: {
      backgroundColor: p.accentSoft,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    countdownText: {
      fontSize: 12,
      fontWeight: '600',
      color: p.accentText,
      ...tabular,
    },
    calPrompt: {
      padding: 18,
      gap: 14,
    },
    eventAccentBar: {
      width: 3.5,
      alignSelf: 'stretch',
      minHeight: 34,
      borderRadius: 2,
      backgroundColor: p.accent,
    },
  });
}
