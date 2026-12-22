import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Permanent once published on Google Play: confirm before the first upload
  appId: 'com.prismrift.game',
  appName: 'PRISM RIFT',
  webDir: 'dist',
  backgroundColor: '#05040d',
  loggingBehavior: 'debug',
  android: { webContentsDebuggingEnabled: false },
};
export default config;
