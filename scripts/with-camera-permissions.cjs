const { withAndroidManifest } = require('expo/config-plugins');

// Expo ImagePicker requires WRITE_EXTERNAL_STORAGE for camera capture only before Android 10.
module.exports = (config) =>
  withAndroidManifest(config, ({ modResults, ...rest }) => {
    const manifest = modResults.manifest;
    const write = manifest['uses-permission']?.find(
      (p) => p.$['android:name'] === 'android.permission.WRITE_EXTERNAL_STORAGE',
    );
    if (write) write.$['android:maxSdkVersion'] = '28';
    const features = (manifest['uses-feature'] ??= []);
    for (const name of ['camera', 'camera.autofocus', 'microphone']) {
      const key = 'android.hardware.' + name;
      if (!features.some((f) => f.$['android:name'] === key))
        features.push({ $: { 'android:name': key, 'android:required': 'false' } });
    }
    return { ...rest, modResults };
  });
