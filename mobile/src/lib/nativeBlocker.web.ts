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
  return { uri: 'default', title: 'Phone Default Alarm' };
}

export async function pickSystemRingtone(
  _currentUri?: string | null
): Promise<SystemRingtoneInfo | null> {
  return null;
}

export async function scheduleAlarm(
  _alarmId: string,
  _title: string,
  _hour: number,
  _minute: number,
  _ringtoneUri?: string | null,
  _repeatDays?: number[] | null
): Promise<boolean> {
  return true;
}

export async function cancelAlarm(_alarmId: string): Promise<boolean> {
  return true;
}

export async function scheduleOneShotAlarm(
  _alarmId: string,
  _title: string,
  _triggerAtMs: number,
  _ringtoneUri?: string | null
): Promise<boolean> {
  return true;
}

export async function consumePendingAlarmId(): Promise<string | null> {
  return null;
}

export async function getActiveRingingAlarm(): Promise<ActiveRingingAlarm | null> {
  return null;
}

export async function pruneScheduledAlarms(_validIds: string[]): Promise<boolean> {
  return true;
}

export async function cancelAllAlarms(): Promise<boolean> {
  return true;
}

export async function startAlarmRinging(
  _alarmId: string | null,
  _title: string,
  _ringtoneUri?: string | null
): Promise<boolean> {
  return true;
}

export async function stopAlarmRinging(): Promise<boolean> {
  return true;
}

export async function startAppBlock(
  _punishmentId: string,
  _packages: string[],
  _untilEpochMs: number,
  _redemptionLabel: string
): Promise<boolean> {
  return true;
}

export async function stopAppBlock(_punishmentId: string): Promise<boolean> {
  return true;
}

export async function getInstalledApps(): Promise<NativeAppInfo[]> {
  return PRESET_BLOCKED_APPS;
}

export async function getPermissionsStatus(): Promise<NativePermissionsStatus> {
  return {
    platform: 'web',
    camera: true,
    microphone: true,
    notifications: true,
    exactAlarm: true,
    usageStats: true,
    overlay: true,
    familyControls: false,
  };
}

export async function requestPermission(_kind: string): Promise<boolean> {
  return true;
}

export async function downloadAndInstallUpdate(_apkUrl: string): Promise<boolean> {
  return false;
}

export async function syncBackgroundSession(
  _serverUrl: string,
  _token: string,
  _userId: string
): Promise<boolean> {
  return true;
}

export async function clearBackgroundSession(): Promise<boolean> {
  return true;
}

export async function showDareNotification(
  _idKey: string,
  title: string,
  body: string,
  _openTab: 'dares' | 'friends' | 'penalties' = 'dares'
): Promise<boolean> {
  try {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(title, { body });
        return true;
      }
      if (Notification.permission === 'default') {
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          new Notification(title, { body });
          return true;
        }
      }
    }
  } catch {}
  return false;
}

export async function consumePendingOpenTab(): Promise<string | null> {
  return null;
}

export async function triggerHaptic(_kind: 'light' | 'heavy' | 'success'): Promise<void> {}
