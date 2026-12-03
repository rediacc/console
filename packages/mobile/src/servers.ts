/**
 * The servers the store app can open (PLAN-ai-security-fixes-mobile Design J4).
 *
 * The app is a thin shell: it opens `<server>/account/` in the WebView, so the portal always matches the server it
 * came from and cookies stay first-party. This module holds the pure part of that: the Rediacc cloud presets, the
 * normalisation of a typed URL to an origin, the probe of `/.well-known/server-info`, and the list of saved servers.
 * Nothing here touches the DOM or the native layer, so every rule is unit-tested.
 */

import { WK_PRODUCT_DOMAIN } from '../../shared/src/config/well-known.generated.js';

/** The account API version this app speaks; a server reporting another one is refused. */
export const SUPPORTED_API_VERSION = 1;

/** The path the shell loads on the picked server. */
export const PORTAL_PATH = '/account/';

/** The server-info endpoint, relative to the server origin. */
export const SERVER_INFO_PATH = '/account/api/v1/.well-known/server-info';

/** At most this many servers are kept in the saved list. */
export const MAX_SAVED_SERVERS = 10;

export interface ServerEntry {
  /** `https://host[:port]`, no path, no trailing slash. */
  origin: string;
  /** What the picker shows. */
  label: string;
  /** A Rediacc cloud region rather than a custom install. */
  preset: boolean;
}

const PRESET_REGIONS: ReadonlyArray<{ region: string; label: string }> = [
  { region: 'eu', label: 'Rediacc cloud (EU)' },
  { region: 'us', label: 'Rediacc cloud (US)' },
  { region: 'asia', label: 'Rediacc cloud (Asia)' },
];

export const PRESET_SERVERS: readonly ServerEntry[] = PRESET_REGIONS.map(({ region, label }) => ({
  origin: `https://${region}.${WK_PRODUCT_DOMAIN}`,
  label,
  preset: true,
}));

export type NormalizeResult =
  | { ok: true; origin: string }
  | { ok: false; reason: 'empty' | 'invalid' | 'insecure' };

/**
 * Turns what a person typed into a server origin. A missing scheme means https; `http:` is refused because the
 * portal's passkeys and cookies need a secure context. Any path, query or fragment is dropped, since the shell
 * always opens `/account/` on the origin.
 */
export function normalizeServerUrl(input: string): NormalizeResult {
  const trimmed = input.trim();
  if (trimmed === '') return { ok: false, reason: 'empty' };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (url.protocol === 'http:') return { ok: false, reason: 'insecure' };
  if (
    url.protocol !== 'https:' ||
    url.hostname === '' ||
    url.username !== '' ||
    url.password !== ''
  ) {
    return { ok: false, reason: 'invalid' };
  }
  return { ok: true, origin: url.origin };
}

/** The URL the WebView loads for a server origin. */
export function portalUrl(origin: string): string {
  return `${origin}${PORTAL_PATH}`;
}

export type HttpGet = (url: string) => Promise<{ status: number; data: unknown }>;

export type ProbeResult =
  | { ok: true; origin: string; environment: string | null }
  | {
      ok: false;
      origin: string;
      reason: 'unreachable' | 'not-rediacc' | 'api-version';
      detail?: string;
    };

/**
 * Checks that an origin is a Rediacc account server this app can drive: `server-info` answers 200 with a JSON body
 * whose `apiVersion` equals {@link SUPPORTED_API_VERSION}.
 */
export async function probeServer(origin: string, get: HttpGet): Promise<ProbeResult> {
  let res: { status: number; data: unknown };
  try {
    res = await get(`${origin}${SERVER_INFO_PATH}`);
  } catch (err) {
    return {
      ok: false,
      origin,
      reason: 'unreachable',
      detail: err instanceof Error ? err.message : String(err),
    };
  }
  if (res.status !== 200)
    return { ok: false, origin, reason: 'not-rediacc', detail: `HTTP ${res.status}` };
  const body = typeof res.data === 'string' ? safeJson(res.data) : res.data;
  if (body === null || typeof body !== 'object' || !('apiVersion' in body)) {
    return { ok: false, origin, reason: 'not-rediacc' };
  }
  const { apiVersion, environment } = body as { apiVersion: unknown; environment?: unknown };
  if (apiVersion !== SUPPORTED_API_VERSION) {
    return { ok: false, origin, reason: 'api-version', detail: String(apiVersion) };
  }
  return { ok: true, origin, environment: typeof environment === 'string' ? environment : null };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** The label a custom server gets: its host. */
export function labelFor(origin: string): string {
  const preset = PRESET_SERVERS.find((s) => s.origin === origin);
  return preset ? preset.label : new URL(origin).host;
}

/**
 * The saved list after picking `origin`: the picked server moves to the front, duplicates collapse, presets are never
 * stored (they are always offered), and the list is capped at {@link MAX_SAVED_SERVERS}.
 */
export function rememberServer(saved: readonly ServerEntry[], origin: string): ServerEntry[] {
  if (PRESET_SERVERS.some((s) => s.origin === origin)) {
    return saved.filter((s) => s.origin !== origin);
  }
  const entry: ServerEntry = { origin, label: labelFor(origin), preset: false };
  return [entry, ...saved.filter((s) => s.origin !== origin)].slice(0, MAX_SAVED_SERVERS);
}

export function forgetServer(saved: readonly ServerEntry[], origin: string): ServerEntry[] {
  return saved.filter((s) => s.origin !== origin);
}

/** Parses the stored list, dropping anything that is not a valid https origin. */
/** The stored item's origin when it is a clean https origin that is not a preset, else null. */
function savedOrigin(item: unknown): string | null {
  if (item === null || typeof item !== 'object') return null;
  const origin = (item as { origin?: unknown }).origin;
  if (typeof origin !== 'string') return null;
  const norm = normalizeServerUrl(origin);
  if (!norm.ok || norm.origin !== origin) return null;
  return PRESET_SERVERS.some((s) => s.origin === origin) ? null : origin;
}

export function parseSaved(raw: string | null): ServerEntry[] {
  if (!raw) return [];
  const parsed = safeJson(raw);
  if (!Array.isArray(parsed)) return [];
  const origins = new Set<string>();
  for (const item of parsed) {
    const origin = savedOrigin(item);
    if (origin) origins.add(origin);
  }
  return [...origins]
    .slice(0, MAX_SAVED_SERVERS)
    .map((origin) => ({ origin, label: labelFor(origin), preset: false }));
}

/** Presets first, then the saved custom servers. */
export function pickerEntries(saved: readonly ServerEntry[]): ServerEntry[] {
  return [...PRESET_SERVERS, ...saved];
}
