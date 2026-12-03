import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The static part of the shell's configuration. The server half is decided at run time: the native layer
 * (MainActivity.kt, the iOS bridge view controller) reads the selected origin and sets `server.url` to
 * `<origin>/account/`, so the plugin bridge is exposed to that origin and the bundled pages only.
 */
const config: CapacitorConfig = {
  appId: 'com.rediacc.app',
  appName: 'Rediacc',
  webDir: 'www',
  server: {
    androidScheme: 'https',
    hostname: 'localhost',
    errorPath: 'offline.html',
  },
  plugins: {
    CapacitorHttp: { enabled: false },
  },
};

export default config;
