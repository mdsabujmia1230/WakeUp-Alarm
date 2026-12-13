# WakeUp Alarm

Android alarm clock + timer app, inspired by Alarm Clock Xtreme.
React Native + Expo (SDK 58) + TypeScript. Fully offline — no server, no account.

## Features (MVP)
- Alarms: repeat days, labels, on/off, next-fire display
- Reliable scheduling: exact alarms (`setAlarmClock` delivery), boot rescheduling
  via expo-notifications, full-screen ringing screen over the lock screen
- Math challenge to dismiss (Easy/Medium/Hard, 1–5 problems, wrong answer = new problem)
- Snooze: interval, max count, decreasing interval; Snooze/Dismiss notification actions
- Gradual volume + vibration while ringing
- Multiple timers with labels, pause/resume, finish sound + notification
- Stopwatch with laps and lap splits
- Permissions onboarding: notifications, exact alarms, battery optimisation guidance
- Settings persisted on device

## Run locally (Mac + Android phone)

Prerequisites: Node 20+, Android Studio (SDK + platform tools), USB debugging
enabled on the phone (or an Android emulator).

```bash
git clone https://github.com/mdsabujmia1230/WakeUp-Alarm.git
cd WakeUp-Alarm
npm install
npx expo run:android
```

`expo run:android` builds a development build and installs it on the connected
phone/emulator. This is required: the app uses native modules
(datetime picker, notifications, audio) and Android config plugins
(exact-alarm + full-screen-intent permissions, lock-screen activity flags).

After the first build, day-to-day JS changes only need:

```bash
npx expo start --dev-client
```

Rebuild (`npx expo run:android`) only when native config/plugins change.

### Expo Go limitations
Expo Go can preview the UI, but do **not** trust alarm behaviour there:
exact-alarm permission, full-screen intent, lock-screen ringing, custom
notification sound/channel and boot rescheduling only work in a development
or release build. Always test alarms in the dev build on a real phone:
lock screen, app killed, phone rebooted, battery saver on.

## Project layout
- `App.tsx` — root: state, notification listeners, ringing modal, tabs
- `src/screens.tsx` — Alarm list/editor, Timers, Stopwatch, Settings
- `src/RingingScreen.tsx` — full-screen ringing UI + math challenge
- `src/Onboarding.tsx` — permissions & reliability onboarding
- `src/scheduling.ts` — notification channels, alarm/timer scheduling
- `src/types.ts` — Alarm/Settings types, next-fire calculation
- `plugins/withAlarmAndroid.js` — Android permissions + lock-screen flags
- `assets/alarm.wav` — bundled alarm tone; `assets/icon.png` — app icon

## Future
- iOS App Store from the same codebase (AlarmKit check needed)
- QR/password/shake dismiss, reminders, custom music, Bangla UI
