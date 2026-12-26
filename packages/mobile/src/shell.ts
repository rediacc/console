/**
 * The native half of the server picker, as the bundled pages see it.
 *
 * `ServerShell` is the app's own plugin (android/app/src/main/java/com/rediacc/app/ServerShellPlugin.kt and
 * ios/App/App/ServerShellPlugin.swift). The selected origin lives natively because the bridge is built from it: the
 * activity (or view controller) restarts on a change, loads `<origin>/account/`, and exposes the plugin bridge to that
 * origin and the bundled pages only.
 *
 * The app also answers its own scheme, `rediacc://open?url=<portal page>` (PLAN-machine-access-approvals MA10): the
 * approve page's "Open in the Rediacc app" link. Universal links are compiled in for the cloud regions alone, and the
 * scheme covers an on-premise server too. A link never switches the server by itself: a page on the selected server
 * loads, and one on another server opens the picker with that server's address filled in, for a person to connect to.
 */

import { CapacitorHttp, registerPlugin } from '@capacitor/core';
import { type HttpGet, normalizeServerUrl, PORTAL_PATH } from './servers.js';

/** The app's own scheme, as the manifests declare it. */
const APP_SCHEME = 'rediacc:';

export interface ShellState {
  /** The selected origin, or null while the picker is shown. */
  selected: string | null;
  /** The saved custom servers as stored JSON (see servers.ts parseSaved). */
  saved: string | null;
  /** The app link that opened the picker, when its page is on another server than the selected one. */
  link?: string | null;
}

/** The portal page an app link names, and its server. */
export interface LinkedPage {
  origin: string;
  url: string;
}

/**
 * The portal page of `rediacc://open?url=...`, or null for anything else: only an https page under `/account/`, with
 * no dot segment and no credentials. The native twins are Origins.kt and RediaccShell.swift `appLink`.
 */
export function linkedPage(link: string | null | undefined): LinkedPage | null {
  if (!link) return null;
  let page: string | null;
  try {
    const url = new URL(link);
    if (url.protocol !== APP_SCHEME || url.hostname !== 'open') return null;
    page = url.searchParams.get('url');
  } catch {
    return null;
  }
  if (!page?.startsWith('https://')) return null;
  const server = normalizeServerUrl(page);
  if (!server.ok) return null;
  // The parser resolves `..` and `%2e%2e`, so the path judged is the one that loads.
  const { pathname, href } = new URL(page);
  return pathname.startsWith(PORTAL_PATH) ? { origin: server.origin, url: href } : null;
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
