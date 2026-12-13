/**
 * Which scenario a sample chat's run plays and the invented names it reports (`run_data`), by chat id, so the
 * picture names what the chat's text names. Pure and shared: the server resolves the hero chats' runs with it
 * (chat-stage-data.ts) and the constellation's lazy loader resolves the solution chats' runs in the browser
 * (solution-chat-loader.ts). The names are invented (sample regions, sample apps); the fixtures are synthetic.
 */
import type { RunData } from './family-replay-data';

const GIB_2 = 2_147_483_648;

/** Invented names for what a chat's fixture reports, matching the chat's own text. */
export const RUN_DATA: Readonly<Record<string, RunData>> = {
  'fork-a-repo': { parent: 'billing-api', fork: 'billing-api:upgrade' },
  'move-a-repo': { repo: 'mail', source: '{source}', target: '{target}', bytes: GIB_2 },
  'fix-a-cve': { machine: 'fra-1' },
  // The solution chats (src/data/sample-chats/solutions).
  'ai-pentesting': { parent: 'shop', fork: 'shop:pentest' },
  'production-parity': { parent: 'billing-api', fork: 'billing-api:debug' },
  'safe-os-testing': { parent: 'mail', fork: 'mail:patch-test' },
  'backup-verification': { machine: 'fra-1' },
  'continuous-security-testing': { machine: 'par-1' },
  'migration-safety': { repo: 'billing-api', source: 'fra-1', target: 'hel-1', bytes: GIB_2 },
  'kubernetes-cluster-mobility': { repo: 'prod', source: 'fra-cluster', target: 'ams-cluster' },
};

/**
 * Numbers a chat's fixture reports that its chat must not show: the cluster move has no measured size or
 * downtime (the fixture's 2 GiB and 20.5 s are a repo's, tutorial-live-migration.cast).
 */
export const RUN_DATA_OMIT: Readonly<Record<string, readonly string[]>> = {
  'kubernetes-cluster-mobility': ['bytes', 'downtimeMs'],
};

/** The scenario a chat's run plays when not the one that succeeded. */
export const SCENARIO: Readonly<Record<string, string>> = {
  // The backup question is a status check (the verification variant).
  'check-backups': 'status',
  // The check succeeds (exit 0) and finds an exposure: the picture finishes with warnings for the finding.
  'fix-a-cve': 'warnings',
  'continuous-security-testing': 'warnings',
};
