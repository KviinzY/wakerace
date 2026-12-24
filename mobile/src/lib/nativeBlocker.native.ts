import { NativeModules, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Haptics from 'expo-haptics';
import { Camera } from 'expo-camera';

export interface NativeAppInfo {
  displayName: string;
  packageId: string;
  category: string;
}

export interface NativePermissionsStatus {
  platform: 'web' | 'ios' | 'android';
  camera: boolean;
  microphone: boolean;
  notifications: boolean;
  exactAlarm: boolean;
  usageStats: boolean;
  overlay: boolean;
  familyControls: boolean;
}

export const PRESET_BLOCKED_APPS: NativeAppInfo[] = [
  { displayName: 'Instagram', packageId: 'com.instagram.android', category: 'Social' },
  { displayName: 'TikTok', packageId: 'com.zhiliaoapp.musically', category: 'Social' },
  { displayName: 'Snapchat', packageId: 'com.snapchat.android', category: 'Social' },
  { displayName: 'Reddit', packageId: 'com.reddit.frontpage', category: 'Social' },
  { displayName: 'X', packageId: 'com.twitter.android', category: 'Social' },
  { displayName: 'WhatsApp', packageId: 'com.whatsapp', category: 'Social' },
  { displayName: 'Viber', packageId: 'com.viber.voip', category: 'Social' },
  { displayName: 'Discord', packageId: 'com.discord', category: 'Social' },
  { displayName: 'Telegram', packageId: 'org.telegram.messenger', category: 'Social' },
  { displayName: 'YouTube', packageId: 'com.google.android.youtube', category: 'Video' },
  { displayName: 'Netflix', packageId: 'com.netflix.mediaclient', category: 'Video' },
  { displayName: 'Twitch', packageId: 'tv.twitch.android.app', category: 'Video' },
  { displayName: 'ChatGPT', packageId: 'com.openai.chatgpt', category: 'AI' },
  { displayName: 'Gemini', packageId: 'com.google.android.apps.bard', category: 'AI' },
  { displayName: 'Claude', packageId: 'com.anthropic.claude', category: 'AI' },
  { displayName: 'Chrome', packageId: 'com.android.chrome', category: 'Browsers' },
  { displayName: 'Brave', packageId: 'com.brave.browser', category: 'Browsers' },
  { displayName: 'Spotify', packageId: 'com.spotify.music', category: 'Video' },
];

const AndroidBlocker = NativeModules.WakeRaceBlocker;

function loadIosDeviceActivity(): any | null {
  if (Platform.OS !== 'ios') return null;
  try {
    // Dynamically required when compiled with ENABLE_IOS_SCREEN_TIME=1 (TestFlight / EAS build)
    return require('react-native-device-activity');
  } catch {
    return null;
  }
}

export interface SystemRingtoneInfo {
  uri: string;
  title: string;
}

export interface ActiveRingingAlarm {
  isRinging: boolean;
  alarmId: string;
  title: string;
  ringtoneUri: string;
  startedAtMs: number;
}

export async function getDefaultAlarmRingtone(): Promise<SystemRingtoneInfo> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.getDefaultAlarmRingtone) {
      const res = await AndroidBlocker.getDefaultAlarmRingtone();
      if (res?.uri) return { uri: String(res.uri), title: String(res.title || 'Phone Default Alarm') };
    }
  } catch {}
  return { uri: 'default', title: 'Phone Default Alarm' };
}

export async function pickSystemRingtone(
  currentUri?: string | null
): Promise<SystemRingtoneInfo | null> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.pickSystemRingtone) {
      const res = await AndroidBlocker.pickSystemRingtone(currentUri ?? null);
      if (res?.uri) return { uri: String(res.uri), title: String(res.title || 'Phone Alarm Sound') };
    }
  } catch {}
  return null;
}

export async function scheduleAlarm(
  alarmId: string,
  title: string,
  hour: number,
  minute: number,
  ringtoneUri?: string | null,
  repeatDays?: number[] | null
): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.scheduleAlarm) {
      await AndroidBlocker.scheduleAlarm(
        alarmId,
        title,
        hour,
        minute,
        ringtoneUri ?? null,
        repeatDays ?? null
      );
      return true;
    }
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body: 'Dismiss to start your morning WakeRace!',
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelAlarm(alarmId: string): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.cancelAlarm) {
      await AndroidBlocker.cancelAlarm(alarmId);
    }
    return true;
  } catch {
    return false;
  }
}

export async function scheduleOneShotAlarm(
  alarmId: string,
  title: string,
  triggerAtMs: number,
  ringtoneUri?: string | null
): Promise<boolean> {
  try {
    if (triggerAtMs <= Date.now()) return false;
    if (Platform.OS === 'android' && AndroidBlocker?.scheduleOneShotAlarm) {
      return Boolean(
        await AndroidBlocker.scheduleOneShotAlarm(
          alarmId,
          title,
          triggerAtMs,
          ringtoneUri ?? null
        )
      );
    }
    const seconds = Math.max(1, Math.round((triggerAtMs - Date.now()) / 1000));
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body: 'Random Daily Challenge is live — complete it before the deadline!',
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds,
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function consumePendingAlarmId(): Promise<string | null> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.consumePendingAlarmId) {
      const id = await AndroidBlocker.consumePendingAlarmId();
      return typeof id === 'string' && id.trim().length > 0 ? id : null;
    }
  } catch {}
  return null;
}

export async function getActiveRingingAlarm(): Promise<ActiveRingingAlarm | null> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.getActiveRingingAlarm) {
      const res = await AndroidBlocker.getActiveRingingAlarm();
      if (res?.isRinging) {
        return {
          isRinging: true,
          alarmId: String(res.alarmId || ''),
          title: String(res.title || 'WakeRace Alarm'),
          ringtoneUri: String(res.ringtoneUri || 'default'),
          startedAtMs: Number(res.startedAtMs || 0),
        };
      }
    }
  } catch {}
  return null;
}

export async function pruneScheduledAlarms(validIds: string[]): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.pruneScheduledAlarms) {
      return Boolean(await AndroidBlocker.pruneScheduledAlarms(validIds));
    }
    return true;
  } catch {
    return false;
  }
}

export async function cancelAllAlarms(): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.cancelAllAlarms) {
      return Boolean(await AndroidBlocker.cancelAllAlarms());
    }
    return true;
  } catch {
    return false;
  }
}

export async function startAlarmRinging(
  alarmId: string | null,
  title: string,
  ringtoneUri?: string | null
): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.startAlarmRinging) {
      await AndroidBlocker.startAlarmRinging(alarmId ?? null, title, ringtoneUri ?? null);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function stopAlarmRinging(): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.stopAlarmRinging) {
      await AndroidBlocker.stopAlarmRinging();
    } else {
      await Notifications.dismissAllNotificationsAsync();
    }
    return true;
  } catch {
    return false;
  }
}

export async function startAppBlock(
  punishmentId: string,
  packages: string[],
  untilEpochMs: number,
  redemptionLabel: string
): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.startAppBlock) {
      await AndroidBlocker.startAppBlock(punishmentId, packages, untilEpochMs, redemptionLabel);
      return true;
    }
    if (Platform.OS === 'ios') {
      const da = loadIosDeviceActivity();
      if (da?.blockSelection) {
        await da.blockSelection({ activitySelectionId: 'wakerace_punishment' });
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export async function stopAppBlock(punishmentId: string): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.stopAppBlock) {
      await AndroidBlocker.stopAppBlock(punishmentId);
      return true;
    }
    if (Platform.OS === 'ios') {
      const da = loadIosDeviceActivity();
      if (da?.unblockSelection) {
        await da.unblockSelection({ activitySelectionId: 'wakerace_punishment' });
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export async function getInstalledApps(): Promise<NativeAppInfo[]> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.getInstalledApps) {
      const list = await AndroidBlocker.getInstalledApps();
      if (Array.isArray(list) && list.length > 0) {
        return list.map((a: any) => ({
          displayName: a.displayName,
          packageId: a.packageId,
          category: 'Installed',
        }));
      }
    }
  } catch {}
  return PRESET_BLOCKED_APPS;
}

export async function getPermissionsStatus(): Promise<NativePermissionsStatus> {
  const cam = await Camera.getCameraPermissionsAsync();
  const mic = await Camera.getMicrophonePermissionsAsync();
  const notif = await Notifications.getPermissionsAsync();

  let exactAlarm = true;
  let usageStats = false;
  let overlay = false;
  let familyControls = false;

  if (Platform.OS === 'android' && AndroidBlocker?.getPermissionsStatus) {
    try {
      const res = await AndroidBlocker.getPermissionsStatus();
      exactAlarm = !!res.exactAlarm;
      usageStats = !!res.usageStats;
      overlay = !!res.overlay;
    } catch {}
  } else if (Platform.OS === 'ios') {
    const da = loadIosDeviceActivity();
    if (da?.getAuthorizationStatus) {
      try {
        familyControls = (await da.getAuthorizationStatus()) === 2;
      } catch {}
    }
  }

  return {
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    camera: cam.granted,
    microphone: mic.granted,
    notifications: notif.granted,
    exactAlarm,
    usageStats,
    overlay,
    familyControls,
  };
}

export async function requestPermission(kind: string): Promise<boolean> {
  try {
    if (kind === 'camera') {
      const r = await Camera.requestCameraPermissionsAsync();
      return r.granted;
    }
    if (kind === 'microphone') {
      const r = await Camera.requestMicrophonePermissionsAsync();
      return r.granted;
    }
    if (kind === 'notifications') {
      const r = await Notifications.requestPermissionsAsync();
      return r.granted;
    }
    if (Platform.OS === 'android' && AndroidBlocker?.requestPermission) {
      await AndroidBlocker.requestPermission(kind);
      return true;
    }
    if (Platform.OS === 'ios' && kind === 'family_controls') {
      const da = loadIosDeviceActivity();
      if (da?.requestAuthorization) {
        await da.requestAuthorization('individual');
        return true;
      }
    }
  } catch {}
  return false;
}

export async function downloadAndInstallUpdate(apkUrl: string): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.downloadAndInstallUpdate) {
      return Boolean(await AndroidBlocker.downloadAndInstallUpdate(apkUrl));
    }
  } catch {}
  return false;
}

export async function syncBackgroundSession(
  serverUrl: string,
  token: string,
  userId: string
): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.syncBackgroundSession) {
      return Boolean(await AndroidBlocker.syncBackgroundSession(serverUrl, token, userId));
    }
  } catch {}
  return false;
}

export async function clearBackgroundSession(): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.clearBackgroundSession) {
      return Boolean(await AndroidBlocker.clearBackgroundSession());
    }
  } catch {}
  return false;
}

export async function showDareNotification(
  idKey: string,
  title: string,
  body: string,
  openTab: 'dares' | 'friends' | 'penalties' = 'dares'
): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.showDareNotification) {
      return Boolean(await AndroidBlocker.showDareNotification(idKey, title, body, openTab));
    }
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: true, data: { openTab } },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}

export async function consumePendingOpenTab(): Promise<string | null> {
  try {
    if (Platform.OS === 'android' && AndroidBlocker?.consumePendingOpenTab) {
      const tab = await AndroidBlocker.consumePendingOpenTab();
      return typeof tab === 'string' && tab.trim().length > 0 ? tab : null;
    }
  } catch {}
  return null;
}

export async function triggerHaptic(kind: 'light' | 'heavy' | 'success'): Promise<void> {
  try {
    if (kind === 'success') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (kind === 'heavy') {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    } else {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {}
}
