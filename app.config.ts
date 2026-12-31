import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'I Love Notes',
  slug: 'i-love-notes',
  version: require('./package.json').version,
  scheme: 'ilovenotes',
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  ios: {
    supportsTablet: true,
    requireFullScreen: false,
    bundleIdentifier: 'com.ilovenotes.app',
    infoPlist: {
      CFBundleDocumentTypes: [
        {
          CFBundleTypeName: 'PDF Document',
          CFBundleTypeRole: 'Viewer',
          LSHandlerRank: 'Alternate',
          LSItemContentTypes: ['com.adobe.pdf'],
        },
      ],
      LSSupportsOpeningDocumentsInPlace: true,
    },
  },
  android: {
    permissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.MODIFY_AUDIO_SETTINGS',
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.INTERNET',
    ],
    blockedPermissions: [
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
    package: 'com.ilovenotes.app',
    adaptiveIcon: {
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
      backgroundColor: '#E2556E',
    },
  },
  web: {
    bundler: 'metro',
    output: 'single',
    favicon: './assets/favicon.png',
  },
  plugins: [
    './scripts/with-camera-permissions.cjs',
    'expo-router',
    'expo-sqlite',
    'expo-font',
    'expo-sharing',
    'expo-document-picker',
    [
      'expo-image-picker',
      {
        microphonePermission: 'Share your voice with participants when you unmute in a live class.',
        photosPermission: 'Show recent photos you allow so you can insert one into a notebook.',
        cameraPermission: 'Allow I Love Notes to take photos for your notebook pages.',
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
});
