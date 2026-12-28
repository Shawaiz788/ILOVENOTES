import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'I Love Notes',
  slug: 'i-love-notes',
  version: '0.1.0',
  scheme: 'ilovenotes',
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  ios: {
    supportsTablet: true,
    requireFullScreen: false,
    bundleIdentifier: 'com.ilovenotes.app',
    infoPlist: {
      UIApplicationSupportsMultipleScenes: true,
      NSMicrophoneUsageDescription: 'Use your microphone when you unmute in a live class.',
      CFBundleDocumentTypes: [
        {
          CFBundleTypeName: 'PDF Document',
          CFBundleTypeRole: 'Viewer',
          LSHandlerRank: 'Alternate',
          LSItemContentTypes: ['com.adobe.pdf'],
        },
      ],
      LSSupportsOpeningDocumentsInPlace: true,
      NSPhotoLibraryUsageDescription:
        'I Love Notes accesses your photos so you can insert images directly onto your notebook pages.',
      NSCameraUsageDescription:
        'I Love Notes uses the camera so you can capture photos and notes directly onto your pages.',
    },
  },
  android: {
    permissions: [
      'android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      'android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS',
      'android.permission.ACCESS_NETWORK_STATE', 'android.permission.INTERNET',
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
    'expo-router',
    'expo-sqlite',
    'expo-font',
    'expo-sharing',
    'expo-document-picker',
    [
      'expo-image-picker',
      {
        photosPermission: 'Allow I Love Notes to insert photos onto your notebook pages.',
        cameraPermission: 'Allow I Love Notes to take photos for your notebook pages.',
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
});
