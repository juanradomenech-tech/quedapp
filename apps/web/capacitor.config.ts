import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.juanradomenech.quedapp',
  appName: 'QuedApp',
  webDir: 'dist',
  backgroundColor: '#FFF8F1',
  ios: {
    contentInset: 'never',
    backgroundColor: '#FFF8F1',
    scheme: 'QuedApp',
    limitsNavigationsToAppBoundDomains: false,
  },
  plugins: {
    SplashScreen: { launchShowDuration: 600, backgroundColor: '#FFF8F1', showSpinner: false, launchAutoHide: true },
    PushNotifications: { presentationOptions: ['badge', 'sound', 'alert'] },
  },
};

export default config;
