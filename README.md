# WakeUp Alarm

Android alarm clock + timer app with the full Alarm Clock Xtreme-style feature set.
React Native + Expo (SDK 58) + TypeScript. Offline-first — no server, no account.
The only network call is optional weather on the My Day screen (Open-Meteo, no API key).

## Features
- **Alarms**: repeat days, labels, on/off, next-fire display, exact-alarm scheduling
  (`setAlarmClock` delivery, survives Doze), boot rescheduling, full-screen ringing
  screen over the lock screen, Snooze/Dismiss notification actions
- **Dismiss challenges** (per alarm): None, Math (Easy/Medium/Hard, 1–5 problems),
  Password (your own 2–10 chars, or a random code shown at ring time),
  QR/barcode (scan a code to save it, scan the same code to dismiss),
  Shake (shake the phone N times)
- **Snooze**: interval, max count, decreasing interval
- **Ringtones**: 4 bundled tones, random tone, your own music file, or vibration only;
  gradual volume + vibration while ringing; preview in the editor
- **Quick alarm & Nap**: one-tap alarm in 5/10/15/30/60 min, nap presets 20/30/45/90
- **Wake-up check**: after dismiss, "Are you awake?" in 5/10/15 min — no reply, it rings again
- **Upcoming alarm notification**: 30 min before, with "Dismiss this alarm" action
- **Timers**: multiple, labels, pause/resume, finish sound + notification
- **Stopwatch**: laps with split times
- **Reminders**: icon, repeat once/hourly/daily/weekly/monthly/yearly, ringtone
- **My Day**: today's weather (Open-Meteo + location), today's alarms/reminders,
  today's calendar events (with permission)
- **Themes**: light/dark + accent colours, persisted
- Permissions onboarding: notifications, exact alarms, battery optimisation guidance

## Known limits
- Volume/power-button snooze/dismiss is not possible in Expo without a custom
  native module — use the on-screen buttons or notification actions.
- Binary assets (icon, tones in `assets/`) are not in the GitHub snapshot push;
  copy them from the workspace `assets/` folder if a clone build complains.

## Run locally (Mac + Android phone)
Prerequisites: Node 20+, Android Studio, USB debugging on the phone (or emulator).

```bash
git clone https://github.com/mdsabujmia1230/WakeUp-Alarm.git
cd WakeUp-Alarm
npm install
npx expo run:android
```

A development build is required (native modules: camera, sensors, notifications,
audio, location, calendar). After the first build, JS changes only need
`npx expo start --dev-client`. Rebuild when native config/plugins change.

Expo Go previews UI only — exact alarms, full-screen intent, lock-screen ringing,
QR scanning reliability and boot rescheduling must be tested in the dev build on
a real phone: lock screen, app killed, reboot, battery saver, OEM battery settings.

## Project layout
- `App.tsx` — root: state, notification listeners/actions, ringing modal, tabs
- `src/screens.tsx` — My Day, Alarms/editor, Timers, Stopwatch, Reminders, Settings
- `src/RingingScreen.tsx` — ringing UI + all dismiss challenges
- `src/QrScanner.tsx` — QR/barcode scanner (expo-camera)
- `src/Onboarding.tsx` — permissions & reliability onboarding
- `src/scheduling.ts` — channels, alarm/reminder/upcoming/wake-up-check scheduling
- `src/types.ts` — Alarm/Reminder/Settings types + migration
- `src/theme.ts`, `src/tones.ts` — palettes/accents, bundled tones
- `plugins/withAlarmAndroid.js` — Android permissions + lock-screen flags

## Future
- iOS App Store from the same codebase (AlarmKit check needed), Bangla UI
