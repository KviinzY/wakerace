const {
  withAndroidManifest,
  withMainApplication,
  withDangerousMod,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const KOTLIN_FILES = [
  'WakeRaceBlockerModule.kt',
  'WakeRaceBlockerPackage.kt',
  'AlarmReceiver.kt',
  'AlarmSoundService.kt',
  'AppBlockerService.kt',
  'DareCheckReceiver.kt',
];

function withWakeRaceAndroidManifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const app = manifest.manifest.application?.[0];
    if (!app) return cfg;

    app.receiver = app.receiver || [];
    if (!app.receiver.some((r) => r.$?.['android:name'] === '.wakerace.AlarmReceiver')) {
      app.receiver.push({
        $: {
          'android:name': '.wakerace.AlarmReceiver',
          'android:enabled': 'true',
          'android:exported': 'false',
        },
      });
    }

    if (!app.receiver.some((r) => r.$?.['android:name'] === '.wakerace.DareCheckReceiver')) {
      app.receiver.push({
        $: {
          'android:name': '.wakerace.DareCheckReceiver',
          'android:enabled': 'true',
          'android:exported': 'false',
        },
      });
    }

    app.service = app.service || [];
    if (!app.service.some((s) => s.$?.['android:name'] === '.wakerace.AlarmSoundService')) {
      app.service.push({
        $: {
          'android:name': '.wakerace.AlarmSoundService',
          'android:enabled': 'true',
          'android:exported': 'false',
          'android:foregroundServiceType': 'mediaPlayback',
        },
      });
    }

    if (!app.service.some((s) => s.$?.['android:name'] === '.wakerace.AppBlockerService')) {
      app.service.push({
        $: {
          'android:name': '.wakerace.AppBlockerService',
          'android:enabled': 'true',
          'android:exported': 'false',
          'android:foregroundServiceType': 'specialUse',
        },
        property: [
          {
            $: {
              'android:name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
              'android:value': 'WakeRace punishment app-blocker enforcement',
            },
          },
        ],
      });
    }

    app.provider = app.provider || [];
    if (!app.provider.some((p) => p.$?.['android:authorities'] === 'app.wakerace.mobile.fileprovider')) {
      app.provider.push({
        $: {
          'android:name': 'androidx.core.content.FileProvider',
          'android:authorities': 'app.wakerace.mobile.fileprovider',
          'android:exported': 'false',
          'android:grantUriPermissions': 'true',
        },
        'meta-data': [
          {
            $: {
              'android:name': 'android.support.FILE_PROVIDER_PATHS',
              'android:resource': '@xml/wakerace_file_paths',
            },
          },
        ],
      });
    }

    return cfg;
  });
}

function withWakeRaceMainApplication(config) {
  return withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('WakeRaceBlockerPackage')) {
      const pkgImport = 'import app.wakerace.mobile.wakerace.WakeRaceBlockerPackage';
      if (contents.includes('import com.facebook.react.ReactPackage')) {
        contents = contents.replace(
          'import com.facebook.react.ReactPackage',
          `import com.facebook.react.ReactPackage\n${pkgImport}`
        );
      } else if (contents.includes('import com.facebook.react.PackageList')) {
        contents = contents.replace(
          'import com.facebook.react.PackageList',
          `import com.facebook.react.PackageList\n${pkgImport}`
        );
      } else {
        contents = contents.replace(
          /^(package\s+[^\r\n]+)/m,
          `$1\n\n${pkgImport}`
        );
      }

      if (contents.includes('PackageList(this).packages.apply {')) {
        contents = contents.replace(
          'PackageList(this).packages.apply {',
          'PackageList(this).packages.apply {\n              add(WakeRaceBlockerPackage())'
        );
      }
      cfg.modResults.contents = contents;
    }
    return cfg;
  });
}

function withWakeRaceKotlinSources(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const srcDir = path.join(cfg.modRequest.projectRoot, 'plugins', 'android-src');
      const targetDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        'app',
        'wakerace',
        'mobile',
        'wakerace'
      );
      fs.mkdirSync(targetDir, { recursive: true });
      for (const file of KOTLIN_FILES) {
        const src = path.join(srcDir, file);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(targetDir, file));
        }
      }
      const resXmlDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml'
      );
      fs.mkdirSync(resXmlDir, { recursive: true });
      fs.writeFileSync(
        path.join(resXmlDir, 'wakerace_file_paths.xml'),
        `<?xml version="1.0" encoding="utf-8"?>\n<paths>\n  <external-files-path name="updates" path="Download/" />\n  <cache-path name="cache_updates" path="." />\n</paths>\n`
      );
      return cfg;
    },
  ]);
}

module.exports = function withAndroidAppBlocker(config) {
  config = withWakeRaceAndroidManifest(config);
  config = withWakeRaceMainApplication(config);
  config = withWakeRaceKotlinSources(config);
  return config;
};
