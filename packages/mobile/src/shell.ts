/**
 * The native half of the server picker, as the bundled pages see it.
 *
 * `ServerShell` is the app's own plugin (android/app/src/main/java/com/rediacc/app/ServerShellPlugin.kt and
 * ios/App/App/ServerShellPlugin.swift). The selected origin lives natively because the bridge is built from it: the
 * activity (or view controller) restarts on a change, loads `<origin>/account/`, and exposes the plugin bridge to that
 * origin and the bundled pages only.
 */

import { CapacitorHttp, registerPlugin } from '@capacitor/core';
import type { HttpGet } from './servers.js';

export interface ShellState {
  /** The selected origin, or null while the picker is shown. */
  selected: string | null;
  /** The saved custom servers as stored JSON (see servers.ts parseSaved). */
  saved: string | null;
}

export interface ServerShellPlugin {
  getState(): Promise<ShellState>;
  /** Stores the list of saved custom servers. */
  saveList(options: { json: string }): Promise<void>;
  /** Selects an origin and reloads the shell onto `<origin>/account/`. */
  select(options: { origin: string }): Promise<void>;
  /** Clears the selection and returns to the picker. */
  openPicker(): Promise<void>;
  /** Reloads the selected server (the offline page's retry). */
  retry(): Promise<void>;
}

export const ServerShell = registerPlugin<ServerShellPlugin>('ServerShell');

/** server-info through the native HTTP stack: the picker's origin is the app, so a browser fetch would hit CORS. */
export const nativeGet: HttpGet = async (url) => {
  const res = await CapacitorHttp.get({
    url,
    headers: { Accept: 'application/json' },
    connectTimeout: 10_000,
    readTimeout: 10_000,
  });
  return { status: res.status, data: res.data as unknown };
};
