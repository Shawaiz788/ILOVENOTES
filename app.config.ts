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
      UISupportsDocumentBrowser: true,
      LSSupportsOpeningDocumentsInPlace: true,
    },
  },
  android: {
    package: 'com.ilovenotes.app',
    adaptiveIcon: {
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
      backgroundColor: '#F7F5F0',
    },
  },
  web: {
    bundler: 'metro',
    favicon: './assets/favicon.png',
  },
  plugins: ['expo-router', 'expo-sqlite', 'expo-font', 'expo-sharing'],
  experiments: {
    typedRoutes: true,
  },
});
