import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';

export type AlarmDiagnostics = {
  versionName: string; versionCode: number; sdkInt: number; device: string;
  notificationsEnabled: boolean; postNotificationsGranted: boolean;
  channelImportance: number; canFullScreen: boolean; exactAlarm: boolean;
  batteryUnrestricted: boolean; pendingRingId: string; nextAlarmMs: number;
  ringLog: string;
};

export type PendingRing = {
  alarmId: string;
  snoozeCount: number;
  wakeUpReRing: boolean;
  label: string;
};

type NativeModule = {
  schedule: (spec: {
    id: string; triggerAtMs: number; label: string; tone: string; customUri: string;
    vibrate: boolean; gradual: boolean; snoozeCount: number; maxSnoozes: number;
    snoozeMinutes: number; wakeUpReRing: boolean; repeatDaysCsv: string;
    hour: number; minute: number;
  }) => Promise<void>;
  cancel: (id: string) => Promise<void>;
  stopRinging: () => Promise<void>;
  getPendingRing: () => Promise<PendingRing | null>;
  clearPendingRing: () => Promise<void>;
  canUseFullScreenIntent: () => Promise<boolean>;
  openFullScreenIntentSettings: () => Promise<void>;
  isIgnoringBatteryOptimizations: () => Promise<boolean>;
  requestIgnoreBatteryOptimizations: () => Promise<void>;
  hasExactAlarmPermission: () => Promise<boolean>;
  getDiagnostics: () => Promise<AlarmDiagnostics | null>;
  openNotificationSettings: () => Promise<void>;
};

let native: NativeModule | null = null;
if (Platform.OS === 'android') {
  try {
    native = requireNativeModule<NativeModule>('WakeUpAlarmNative');
  } catch {
    native = null; // Expo Go / old build: caller falls back to notifications
  }
}

export const nativeAlarm = native;
