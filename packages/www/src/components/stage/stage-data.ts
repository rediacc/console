/**
 * Invented data for the static stand-ins the product stages show until the
 * live islands arrive. Names (`eu-1`, `billing-api`, `mail`, `acme-web`) are
 * made up. Every command parses with
 * packages/www/scripts/lib/cli-reference-catalog.js `parseRdcCommand`.
 */

export const statusCommand = 'rdc machine status eu-1 --repositories';

export const statusColumns = ['Repo', 'State', 'Used'];

export const statusRows = [
  ['● billing-api', 'Running · 4 containers', '5.9 / 12 GB'],
  ['● mail', 'Running · 2 containers', '4.2 / 6 GB'],
  ['● acme-web', 'Running · 7 containers', '7.5 / 16 GB'],
  ['○ ops', 'Mounted · idle', '0.1 / 1 GB'],
  ['○ mail:test', 'Fork · not mounted', '1.8 / 6 GB'],
];

export const migrateCommand = 'rdc repo migrate billing-api --to eu-2 --checkpoint';

/**
 * Step keys under `home.stage.migrate.steps.*`. Every duration is a line of
 * packages/www/public/assets/tutorials/tutorial-live-migration.cast (a
 * recorded 2 GB migration): "Transfer complete (40.0s)", "Checkpoint created
 * (2.8s)", "Transfer complete (4.2s)" for the 23.1 MB final delta, "Services
 * stopped (11.6s)", "Services started (8.6s)". The recording ends with
 * "Total: 88.0s" and "Downtime: 20.5s"; the steps shown are a selection, so
 * the card shows the recorded total instead of their sum.
 */
export const migrateSteps = [
  { key: 'bulk', ms: 40000 },
  { key: 'checkpoint', ms: 2800 },
  { key: 'delta', ms: 4200 },
  { key: 'stop', ms: 11600 },
  { key: 'start', ms: 8600 },
] as const;

/** "Total: 88.0s" in the same recording. */
export const migrateTotalMs = 88000;

/**
 * The commands the home SystemTabs replays stand for (src/components/live/FamilyReplayStage.astro). The replays
 * play the shared package's SYNTHETIC fixtures; these lines and the `replayData` names are invented to match.
 */
export const replayCommands = {
  fork: 'rdc repo fork billing-api@eu-1 --tag upgrade-test',
  backup: 'rdc backup run billing-api -m eu-1',
  migrate: 'rdc repo migrate billing-api@eu-1 --to eu-2',
} as const;

/** Invented `run_data` values for those replays (the fixtures' own names never reach the page). */
export const replayData = {
  fork: { parent: 'billing-api', fork: 'billing-api:upgrade-test' },
  migrate: { repo: 'billing-api', source: 'eu-1', target: 'eu-2', bytes: 2_147_483_648 },
} as const;
