# WakeUp Alarm

Android alarm clock + timer app, inspired by Alarm Clock Xtreme. React Native + Expo + TypeScript. Fully offline, no server.

## Features (MVP in progress)
- Alarms with repeat days, labels, snooze control
- Math challenge to dismiss
- Full-screen ringing screen over lock screen (in progress)
- Multiple timers, stopwatch with laps

## Run
```bash
npm install
npx expo start
```
Native modules (datetime picker, alarm scheduling) need a development build:
`npx expo run:android` or EAS development profile.

Future: iOS App Store from the same codebase.
