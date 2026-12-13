// Local config plugin: Android alarm permissions + lock-screen activity flags.
// WakeUp Alarm is an alarm-clock app, so USE_EXACT_ALARM is the Play-policy
// category for it; SCHEDULE_EXACT_ALARM is declared too so the exact-alarm
// settings flow (requestExactAlarmPermissionsAsync) also works.
const { withAndroidManifest, AndroidConfig } = require('@expo/config-plugins');

const PERMISSIONS = [
  'android.permission.USE_EXACT_ALARM',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_FULL_SCREEN_INTENT',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.VIBRATE',
  'android.permission.WAKE_LOCK',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
];

function withAlarmAndroid(config) {
  config = AndroidConfig.Permissions.withPermissions(config, PERMISSIONS);
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    const activity = app?.activity?.find(
      (a) => a.$?.['android:name'] === '.MainActivity'
    );
    if (activity) {
      // Show the ringing screen over the lock screen and wake the display.
      activity.$['android:showWhenLocked'] = 'true';
      activity.$['android:turnScreenOn'] = 'true';
    }
    return cfg;
  });
}

module.exports = withAlarmAndroid;
