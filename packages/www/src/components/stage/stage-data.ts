/**
 * Invented data for the static stand-in a product stage shows without a live
 * island, and the sidebar's recents. Names (`fra-1`, `billing-api`, `mail`, `acme-web`) are
 * made up. Every command parses with
 * packages/www/scripts/lib/cli-reference-catalog.js `parseRdcCommand`.
 */

export const statusCommand = 'rdc machine status fra-1 --repositories';

export const statusColumns = ['Repo', 'State', 'Used'];

export const statusRows = [
  ['● billing-api', 'Running · 4 containers', '5.9 / 12 GB'],
  ['● mail', 'Running · 2 containers', '4.2 / 6 GB'],
  ['● acme-web', 'Running · 7 containers', '7.5 / 16 GB'],
  ['○ ops', 'Mounted · idle', '0.1 / 1 GB'],
  ['○ mail:test', 'Fork · not mounted', '1.8 / 6 GB'],
];

/**
 * The portal shell's sidebar recents (ProductStage.astro): each one a sample chat a visitor can pick. The /ai
 * hero plays HERO_RECENTS' chats in turn; the home hero's one player plays HOME_RECENTS' (in
 * src/data/sample-chats HOME_CHAT_IDS order, a test keeps them equal). Keys `visual.shell.recents.<key>`;
 * `{targetCity}` follows the move chat's drawn pair (live/regions.ts).
 */
/** One recent: its key under `visual.shell.recents`, the English fallback and the sample chat it plays. */
export interface StageRecent {
  readonly key: string;
  readonly en: string;
  readonly chat: string;
}

export const HERO_RECENTS = [
  { key: 'fork', en: 'Copy billing-api for an upgrade test', chat: 'fork-a-repo' },
  { key: 'backups', en: "Are last night's backups OK?", chat: 'check-backups' },
  { key: 'move', en: 'Move mail to {targetCity}', chat: 'move-a-repo' },
  { key: 'cve', en: 'Known exploited vulnerabilities on Frankfurt', chat: 'fix-a-cve' },
] as const;

export const HOME_RECENTS = [
  { key: 'fork', en: 'Copy billing-api for an upgrade test', chat: 'fork-a-repo' },
  { key: 'backupNow', en: 'Back up billing-api now', chat: 'back-up-now' },
  { key: 'moveBillingApi', en: 'Move billing-api to {targetCity}', chat: 'move-billing-api' },
  { key: 'cve', en: 'Known exploited vulnerabilities on Frankfurt', chat: 'fix-a-cve' },
] as const;
