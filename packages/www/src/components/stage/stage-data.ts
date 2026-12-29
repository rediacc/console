/**
 * Invented data for the static stand-in a product stage shows without a live
 * island, and the sidebar's recents. Names (`fra-1`, `orders`, `accounting`, `files`) are
 * made up. Every command parses with
 * packages/www/scripts/lib/cli-reference-catalog.js `parseRdcCommand`.
 */

export const statusCommand = 'rdc machine status fra-1 --repositories';

export const statusColumns = ['Repo', 'State', 'Used'];

export const statusRows = [
  ['● orders', 'Running · 4 containers', '5.9 / 12 GB'],
  ['● accounting', 'Running · 3 containers', '3.8 / 8 GB'],
  ['● files', 'Running · 2 containers', '4.2 / 6 GB'],
  ['● website', 'Running · 2 containers', '0.9 / 2 GB'],
  ['○ files:test', 'Fork · not mounted', '1.8 / 6 GB'],
];

/**
 * The portal shell's sidebar recents (ProductStage.astro): each one a sample chat a visitor can pick. The /ai
 * hero's player plays AI_RECENTS' chats in turn, the home hero's player HOME_RECENTS' (in src/data/sample-chats
 * AI_CHAT_IDS and HOME_CHAT_IDS order; a test keeps them equal). Keys `visual.shell.recents.<key>`;
 * `{targetCity}` follows the move chat's drawn pair (live/regions.ts).
 */
/** One recent: its key under `visual.shell.recents`, the English fallback and the sample chat it plays. */
export interface StageRecent {
  readonly key: string;
  readonly en: string;
  readonly chat: string;
}

export const AI_RECENTS = [
  { key: 'cve', en: 'Known exploited vulnerabilities on Frankfurt', chat: 'fix-a-cve' },
  { key: 'backups', en: "Are last night's backups OK?", chat: 'check-backups' },
  { key: 'fork', en: 'Copy orders for an upgrade test', chat: 'fork-a-repo' },
] as const;

export const HOME_RECENTS = [
  { key: 'fork', en: 'Copy orders for an upgrade test', chat: 'fork-a-repo' },
  { key: 'backupNow', en: 'Back up orders now', chat: 'back-up-now' },
  { key: 'moveShop', en: 'Move orders to {targetCity}', chat: 'move-shop' },
  { key: 'cve', en: 'Known exploited vulnerabilities on Frankfurt', chat: 'fix-a-cve' },
] as const;

/**
 * The home hero's job chips (ProductStage.astro `jobs`, operator decision 2026-12-17): what a visitor wants done, one
 * chip per home chat in HOME_CHAT_IDS order (a test keeps them equal). The chip plays its chat and fills as it plays;
 * the sidebar keeps the chats' own titles (HOME_RECENTS). Keys `home.hero.jobs.<key>`; English at most 24 characters.
 */
export const HOME_JOBS = [
  { key: 'fork', en: 'Test an upgrade safely', chat: 'fork-a-repo' },
  { key: 'backupNow', en: 'Back up before a change', chat: 'back-up-now' },
  { key: 'moveShop', en: 'Move to another region', chat: 'move-shop' },
  { key: 'cve', en: 'Patch an exploited CVE', chat: 'fix-a-cve' },
] as const;
