# WakeUp Alarm — QA Checklist (stable release 1.0.1, 2026-12-21)

Ideal alarm app must-haves, checked in code. ✅ code-verified · 🔧 fixed this release · 📱 needs real-phone verdict

## Ringing reliability
- ✅ Exact scheduling via `AlarmManager.setAlarmClock` (Doze/OEM exempt)
- 🔧 Notification posted directly by receiver, not only via foreground service
- 🔧 Dismiss + Snooze actions always on the notification itself
- ✅ Full-screen intent + `showWhenLocked`/`turnScreenOn` over lock screen
- 🔧 Pending-ring race: cold start no longer clears ringing record before alarms load
- 🔧 Snooze uses its own native id; app-open resync cannot overwrite a pending snooze
- 🔧 Ring service recovers spec after process death (START_STICKY null intent)
- 🔧 Exact-alarm permission revoked → falls back instead of crashing silently
- ✅ Boot receiver re-arms alarms after reboot/timezone change
- ✅ Repeat alarms re-arm next occurrence at fire time
- 📱 Locked / unlocked / app-killed / reboot ringing on Sabuj's phone
- 📱 Full-screen intent grant on Android 14+ (Settings step in onboarding)

## Sound & dismiss
- ✅ Looping alarm-stream sound, gradual ramp audible fast (~8s to full)
- ✅ Alarm stream volume raised if too low; vibration pattern; wake lock with timeout
- ✅ Challenges: math / password / QR / shake; dismiss always reachable
- 🔧 Ringing screen shows even if onboarding/permissions screen was open
- 📱 Custom tone file, QR scan, shake on real device

## Permissions onboarding
- ✅ Notifications, exact alarms, full-screen intent, battery optimisation steps
- 📱 OEM autostart/battery settings (Xiaomi/Samsung/etc.) — manual step

## Other features (must not break alarm)
- ✅ Multiple timers + finish notification; stopwatch laps survive tab switch
- ✅ Reminders with repeat; upcoming-alarm notification with dismiss
- ✅ Wake-up check re-ring; themes, default dark
- ✅ TypeScript typecheck + lint pass; Kotlin native module compile-verified
  (Gradle daemon cannot run in the build VM — socket failure; compiled with
  kotlinc against android.jar + API stubs, full APK build on Sabuj's Mac)

## 5-minute phone test
1. Install, grant: notifications, exact alarms, full-screen, battery unrestricted.
2. Alarm +2 min → lock phone → must ring full-screen on time, sound rising.
3. Snooze from notification → rings again after snooze minutes.
4. Alarm +2 min → swipe-kill app → lock → must still ring; Dismiss from notification stops it.
5. Open app while ringing → ringing screen with working dismiss.

## v1.0.2 (2026-12-21) — realme C55, Android 15, realme UI 6.0
Sabuj: alarm rang on time, NO notification, nothing in app, uninstall to stop.
- [x] Onboarding hard gate: cannot finish until Notifications + Exact alarm +
      Full-screen granted (Android 14/15: USE_FULL_SCREEN_INTENT only auto-granted
      to calling/alarm-category apps; others grant via
      ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT — onboarding Step 3 opens it and
      re-checks canUseFullScreenIntent on return).
- [x] Receiver logs fire event: notifEnabled, posted (activeNotifications check),
      canUseFullScreenIntent — visible in Settings → Diagnostics → Last ring log.
- [x] If notification disabled/not posted: direct activity launch attempt +
      ring auto-stops in 2 min (10 min cap otherwise). Never ring unstoppable.
- [x] JS ringing screen shows even if alarm record missing (synthetic, no challenge).
- [x] Settings → Diagnostics: version 1.0.2, device, permission statuses,
      channel importance, next alarm, pending ring, ring log. Screenshot-able.
- [x] Channel v4 (fresh importance), notification title shows v1.0.2.
- [ ] realme UI 6 manual steps (user): Notifications Allow + Lock screen ON,
      Battery → Allow background activity / Don't optimize, Auto-launch ON.
- [ ] Real-device verdict pending Sabuj test.

## v1.0.3 (2026-12-21) — final review before APK handover
Review found one remaining hole: users upgrading from a pre-hard-gate build
(onboarded=true) never saw the permission gate, and Start was enabled while
permission checks were still loading (null state).
- [x] Permission recheck on every launch: notifications/full-screen missing
      → permissions screen, even if already onboarded.
- [x] Onboarding Start blocked until all three checks return true.
- [x] Ring channel v5 at IMPORTANCE_MAX; direct activity launch also when
      full-screen intent not granted (not only when notification failed).
- [x] Version 1.0.3 / versionCode 4 shown in diagnostics + notification.
- [x] APK built + verified (aapt2 badging/permissions) before handover.
- [ ] Real-device verdict on realme C55 Android 15 pending Sabuj install.
