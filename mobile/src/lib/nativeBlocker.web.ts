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
  { displayName: 'WhatsApp', packageId: 'com.whatsapp', category: 'Messaging' },
  { displayName: 'Instagram', packageId: 'com.instagram.android', category: 'Social' },
  { displayName: 'TikTok', packageId: 'com.zhiliaoapp.musically', category: 'Social' },
  { displayName: 'YouTube', packageId: 'com.google.android.youtube', category: 'Video' },
  { displayName: 'Viber', packageId: 'com.viber.voip', category: 'Messaging' },
  { displayName: 'Snapchat', packageId: 'com.snapchat.android', category: 'Social' },
  { displayName: 'Discord', packageId: 'com.discord', category: 'Messaging' },
  { displayName: 'Spotify', packageId: 'com.spotify.music', category: 'Music' },
  { displayName: 'Netflix', packageId: 'com.netflix.mediaclient', category: 'Video' },
  { displayName: 'Brawl Stars', packageId: 'com.supercell.brawlstars', category: 'Games' },
];

export async function scheduleAlarm(
  _alarmId: string,
  _title: string,
  _hour: number,
  _minute: number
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

export async function triggerHaptic(_kind: 'light' | 'heavy' | 'success'): Promise<void> {}
