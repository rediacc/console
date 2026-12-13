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
 * Step keys under `home.stage.migrate.steps.*`. The timings are invented for
 * the picture, not a recorded run.
 */
export const migrateSteps = [
  { key: 'bulk', ms: 41200 },
  { key: 'checkpoint', ms: 2300 },
  { key: 'delta', ms: 4200 },
  { key: 'restore', ms: 9100 },
  { key: 'dns', ms: 600 },
] as const;
