import { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const plugins: NonNullable<ExpoConfig['plugins']> = [
    './plugins/withAndroidAppBlocker',
    [
      'expo-camera',
      {
        cameraPermission:
          'WakeRace uses the live camera to count push-ups/squats and verify morning photo proofs.',
      },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'WakeRace uses GPS location only during outdoor wake-up distance missions.',
      },
    ],
    [
      'expo-notifications',
      {
        color: '#F05A37',
      },
    ],
  ];

  return {
    ...config,
    name: 'WakeRace',
    slug: 'wakerace',
    version: '2.2.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    scheme: 'wakerace',
    ios: {
      bundleIdentifier: 'app.wakerace.mobile',
      supportsTablet: false,
      infoPlist: {
        NSCameraUsageDescription:
          'WakeRace needs camera access to verify exercises and morning photo missions.',
        NSMicrophoneUsageDescription:
          'WakeRace needs microphone access for audio challenges (hairdryer/clap/voice).',
        NSLocationWhenInUseUsageDescription:
          'WakeRace uses GPS during outdoor distance wake-up challenges.',
        UIBackgroundModes: ['audio', 'remote-notification'],
      },
    },
    android: {
      package: 'app.wakerace.mobile',
      adaptiveIcon: {
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        backgroundColor: '#F05A37',
      },
      permissions: [
        'CAMERA',
        'RECORD_AUDIO',
        'ACCESS_FINE_LOCATION',
        'POST_NOTIFICATIONS',
        'SCHEDULE_EXACT_ALARM',
        'USE_EXACT_ALARM',
        'USE_FULL_SCREEN_INTENT',
        'FOREGROUND_SERVICE',
        'FOREGROUND_SERVICE_SPECIAL_USE',
        'FOREGROUND_SERVICE_MEDIA_PLAYBACK',
        'SYSTEM_ALERT_WINDOW',
        'PACKAGE_USAGE_STATS',
        'REQUEST_INSTALL_PACKAGES',
        'WAKE_LOCK',
        'VIBRATE',
      ],
    },
    web: {
      bundler: 'metro',
      output: 'single',
      favicon: './assets/favicon.png',
    },
    ...(process.env.EXPO_WEB_BASE_URL
      ? { experiments: { baseUrl: process.env.EXPO_WEB_BASE_URL } }
      : {}),
    plugins,
  };
};
