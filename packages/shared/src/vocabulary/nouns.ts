/**
 * @rediacc/shared/vocabulary
 *
 * One vocabulary for the portal and `rdc` (PLAN-cli-vocabulary). Each row names one thing the operator sees:
 * the portal label key and route that show it, and the CLI noun path that acts on it. A row that exists on
 * one side only says so with a reason, so a missing CLI noun or nav item is a decision, never an accident.
 *
 * The portal labels are i18n keys of the account web app (`nav:item.*`, `console:nav*`, `<ns>:navLabel`);
 * the CLI path is the space-separated command path as the contract keys it (`auth`, `vault rotate-key`).
 */

/** How a row binds to the CLI. */
export type CliBinding =
  /** The CLI noun path that acts on the same thing. */
  | { kind: 'cli'; path: string }
  /** Shown in the portal, with no CLI noun on purpose. */
  | { kind: 'portal-only'; reason: string }
  /** A CLI noun with no portal page on purpose. */
  | { kind: 'cli-only'; path: string; reason: string };

export interface VocabularyNoun {
  /** Stable row id: the portal nav item id where one exists, the CLI noun otherwise. */
  id: string;
  /** The account web app's i18n key for the label; absent on a `cli-only` row. */
  portalLabelKey?: string;
  /** The portal route that shows it; absent on a `cli-only` row. */
  portalRoute?: string;
  cli: CliBinding;
  /** Why the portal word and the CLI word differ, where they do on purpose. */
  note?: string;
}

/** A CLI noun path no command may take, and why. */
export interface ReservedNoun {
  path: string;
  reason: string;
}

const A = '/account';
const C = '/account/console';

export const VOCABULARY: readonly VocabularyNoun[] = [
  // ── Home ────────────────────────────────────────────────────────────
  {
    id: 'dashboard',
    portalLabelKey: 'nav:item.dashboard',
    portalRoute: `${A}/dashboard`,
    cli: {
      kind: 'portal-only',
      reason: 'The account landing page; `rdc` opens on the command list.',
    },
  },
  {
    id: 'gettingStarted',
    portalLabelKey: 'nav:item.gettingStarted',
    portalRoute: `${A}/`,
    cli: {
      kind: 'portal-only',
      reason: 'The onboarding walkthrough page; the CLI install is its subject.',
    },
  },

  // ── Infrastructure and console resources ────────────────────────────
  {
    id: 'machines',
    portalLabelKey: 'nav:item.machines',
    portalRoute: `${A}/machines`,
    cli: { kind: 'cli', path: 'machine' },
  },
  {
    id: 'consoleMachines',
    portalLabelKey: 'nav:item.consoleMachines',
    portalRoute: `${C}/machines`,
    cli: {
      kind: 'portal-only',
      reason: 'The console hub tile for machines; the `machine` noun binds to the Machines page.',
    },
  },
  {
    id: 'repositories',
    portalLabelKey: 'console:navRepos',
    portalRoute: C,
    cli: { kind: 'cli', path: 'repo' },
    note: 'Kept: `repo` is the established CLI noun for a repository.',
  },
  {
    id: 'datastores',
    portalLabelKey: 'console:navDatastores',
    portalRoute: `${C}/datastores`,
    cli: { kind: 'cli', path: 'datastore' },
  },
  {
    id: 'clusters',
    portalLabelKey: 'console:navClusters',
    portalRoute: `${C}/clusters`,
    cli: { kind: 'cli', path: 'cluster' },
  },
  {
    id: 'providers',
    portalLabelKey: 'console:navProviders',
    portalRoute: `${C}/providers`,
    cli: { kind: 'cli', path: 'provider' },
    note: 'Cloud providers; `ai provider` is reserved for AI providers.',
  },
  {
    id: 'strategies',
    portalLabelKey: 'console:navStrategies',
    portalRoute: `${C}/strategies`,
    cli: { kind: 'cli', path: 'backup strategy' },
  },
  {
    id: 'console',
    portalLabelKey: 'console:navConsole',
    portalRoute: C,
    cli: {
      kind: 'portal-only',
      reason: 'The console runs `rdc` commands in the browser; the CLI is itself.',
    },
  },
  {
    id: 'consoleCommands',
    portalLabelKey: 'console:navCommands',
    portalRoute: `${C}/commands`,
    cli: {
      kind: 'portal-only',
      reason: 'The browsable command list; `rdc --help` is its CLI form.',
    },
  },
  {
    id: 'consoleJobs',
    portalLabelKey: 'console:navJobs',
    portalRoute: `${C}/jobs`,
    cli: { kind: 'cli', path: 'job' },
  },
  {
    id: 'consoleConfig',
    portalLabelKey: 'console:navConfig',
    portalRoute: `${C}/config`,
    cli: { kind: 'cli', path: 'config' },
    note: '`config` is the local settings file and its profiles; the synced store is `vault`.',
  },
  {
    id: 'consolePermissions',
    portalLabelKey: 'console:navPermissions',
    portalRoute: `${C}/permissions`,
    cli: {
      kind: 'portal-only',
      reason:
        'Console command rights per member; `repo privilege` is the unrelated Rediaccfile grant.',
    },
  },
  {
    id: 'consoleAiProviders',
    portalLabelKey: 'aiProviders:navLabel',
    portalRoute: `${C}/ai-providers`,
    cli: {
      kind: 'portal-only',
      reason: 'AI provider keys are set in the portal; `ai provider` stays reserved.',
    },
  },
  {
    id: 'consoleRuns',
    portalLabelKey: 'console:navRuns',
    portalRoute: `${C}/runs`,
    cli: {
      kind: 'portal-only',
      reason:
        'The account index of every command the org executor ran; `job` lists the detached jobs of one machine, a different record.',
    },
  },
  {
    id: 'consoleAudit',
    portalLabelKey: 'nav:item.consoleAudit',
    portalRoute: `${C}/audit`,
    cli: {
      kind: 'portal-only',
      reason: 'The org-wide audit log; `config audit` is the local hash chain and keeps its name.',
    },
  },
  {
    id: 'consoleInvestigate',
    portalLabelKey: 'forensics:navLabel',
    portalRoute: `${C}/forensics`,
    cli: { kind: 'cli', path: 'forensics' },
    note: 'Kept: `incident` and `forensics` are the precise CLI words for the Investigate page.',
  },
  {
    id: 'assistant',
    portalLabelKey: 'nav:item.assistant',
    portalRoute: `${C}/ai`,
    cli: {
      kind: 'portal-only',
      reason:
        'The AI chat runs in the browser; a local agent reaches the same tools through `rdc mcp`.',
    },
  },

  // ── Usage ───────────────────────────────────────────────────────────
  {
    id: 'usageOverview',
    portalLabelKey: 'nav:item.overview',
    portalRoute: `${A}/usage`,
    cli: {
      kind: 'portal-only',
      reason: 'A summary of the Usage tabs; each tab has its own CLI form.',
    },
  },
  {
    id: 'machineSlots',
    portalLabelKey: 'nav:item.machineSlots',
    portalRoute: `${A}/machine-slots`,
    cli: { kind: 'cli', path: 'plan status' },
    note: 'The Slots tab lists the machines holding a licence slot; `plan status` prints the same slot count and machine table.',
  },
  {
    id: 'backupStorage',
    portalLabelKey: 'nav:item.backupStorage',
    portalRoute: `${A}/backup-storage`,
    cli: { kind: 'cli', path: 'backup usage' },
    note: 'Kept: `backup usage` names the hosted backup storage the Storage tab shows.',
  },
  {
    id: 'aiCredits',
    portalLabelKey: 'nav:item.aiCredits',
    portalRoute: `${A}/ai-credits`,
    cli: { kind: 'portal-only', reason: 'AI credit balance and top-ups are a billing page.' },
  },
  {
    id: 'subscription',
    portalLabelKey: 'nav:item.subscription',
    portalRoute: `${A}/subscription`,
    cli: { kind: 'cli', path: 'plan' },
  },
  {
    id: 'invoices',
    portalLabelKey: 'nav:item.invoices',
    portalRoute: `${A}/invoices`,
    cli: { kind: 'portal-only', reason: 'Billing documents; nothing on a machine acts on them.' },
  },
  {
    id: 'evalLicenses',
    portalLabelKey: 'nav:item.evalLicenses',
    portalRoute: `${A}/eval-licenses`,
    cli: { kind: 'portal-only', reason: 'Trial requests are a sales flow in the portal.' },
  },

  // ── Security ────────────────────────────────────────────────────────
  {
    id: 'apiTokens',
    portalLabelKey: 'nav:item.apiTokens',
    portalRoute: `${A}/api-tokens`,
    cli: {
      kind: 'portal-only',
      reason:
        'API tokens are created and revoked in the portal; `auth token` mints a short-lived proxy token from the login.',
    },
  },
  {
    id: 'delegationCerts',
    portalLabelKey: 'nav:item.delegationCerts',
    portalRoute: `${A}/delegation-certs`,
    cli: { kind: 'cli', path: 'server cert' },
  },
  {
    id: 'configStorage',
    portalLabelKey: 'nav:item.configStorage',
    portalRoute: `${A}/config-storage`,
    cli: { kind: 'cli', path: 'vault' },
  },
  {
    id: 'configMembers',
    portalLabelKey: 'nav:item.configMembers',
    portalRoute: `${A}/config-storage/members`,
    cli: { kind: 'portal-only', reason: 'Vault membership is managed in the portal.' },
  },
  {
    id: 'configKeys',
    portalLabelKey: 'nav:item.configKeys',
    portalRoute: `${A}/config-storage/keys`,
    cli: { kind: 'portal-only', reason: 'Key slots are enrolled with a passkey in the browser.' },
  },
  {
    id: 'configMachineSecrets',
    portalLabelKey: 'nav:item.configMachineSecrets',
    portalRoute: `${A}/config-storage/machine-secrets`,
    cli: {
      kind: 'portal-only',
      reason:
        'Machine secrets are issued in the portal; `vault enable --machine-secret` consumes one.',
    },
  },
  {
    id: 'configRotateKey',
    portalLabelKey: 'nav:item.configRotateKey',
    portalRoute: `${A}/config-storage/rotate-key`,
    cli: { kind: 'cli', path: 'vault rotate-key' },
  },
  {
    id: 'agentGrants',
    portalLabelKey: 'nav:item.agentGrants',
    portalRoute: `${A}/agent-grants`,
    cli: { kind: 'portal-only', reason: 'Agent grants are approved by a person in the browser.' },
  },

  // ── Organization and palette pages ──────────────────────────────────
  {
    id: 'team',
    portalLabelKey: 'nav:item.team',
    portalRoute: `${A}/team`,
    cli: { kind: 'portal-only', reason: 'Members and invitations are managed in the portal.' },
  },
  {
    id: 'activity',
    portalLabelKey: 'nav:item.activity',
    portalRoute: `${A}/activity`,
    cli: { kind: 'portal-only', reason: 'The account activity feed is a portal page.' },
  },
  {
    id: 'notices',
    portalLabelKey: 'nav:item.notices',
    portalRoute: `${A}/notices`,
    cli: { kind: 'cli', path: 'notices' },
  },
  {
    id: 'orgIdentity',
    portalLabelKey: 'nav:item.orgIdentity',
    portalRoute: `${A}/org-identity`,
    cli: {
      kind: 'portal-only',
      reason:
        'The org single sign-on connection and verified domains, set by owners and admins; `rdc auth login` signs one device in and sets nothing org-wide.',
    },
  },
  {
    id: 'orgSecurity',
    portalLabelKey: 'nav:item.orgSecurity',
    portalRoute: `${A}/org-security`,
    cli: {
      kind: 'portal-only',
      reason:
        'The org-wide two-factor requirement and session policy, changed behind an elevated portal session; no command sets them.',
    },
  },
  {
    id: 'support',
    portalLabelKey: 'nav:item.support',
    portalRoute: `${A}/support`,
    cli: {
      kind: 'portal-only',
      reason:
        'Support conversations with the Rediacc team; `rdc feedback` sends a report from the CLI instead.',
    },
  },

  // ── Personal settings (the settings dialog) ─────────────────────────
  {
    id: 'account',
    portalLabelKey: 'nav:item.account',
    portalRoute: `${A}/settings`,
    cli: {
      kind: 'portal-only',
      reason: 'The profile and sign-in settings of a person; a device signs in with `rdc auth`.',
    },
  },
  {
    id: 'language',
    portalLabelKey: 'nav:user.language',
    portalRoute: `${A}/settings/language`,
    cli: {
      kind: 'portal-only',
      reason:
        'The portal display language; `rdc` takes its own from `--lang`, REDIACC_LANG or the system locale.',
    },
  },
  {
    id: 'notifications',
    portalLabelKey: 'nav:item.notifications',
    portalRoute: `${A}/notifications`,
    cli: {
      kind: 'portal-only',
      reason:
        'Email and in-app notification preferences of a person; nothing on a machine reads them.',
    },
  },
  {
    id: 'organization',
    portalLabelKey: 'nav:group.organization',
    portalRoute: `${A}/settings/organization`,
    cli: {
      kind: 'portal-only',
      reason:
        'The organization default of the security advisories, the team check interval and the permanent machine key, for owners and admins; `rdc advisory` reads the feed and sets none of them.',
    },
  },

  // ── CLI nouns with no portal page ───────────────────────────────────
  {
    id: 'auth',
    cli: {
      kind: 'cli-only',
      path: 'auth',
      reason: 'Sign-in of this device; the portal signs in through its own login page.',
    },
  },
  {
    id: 'ops',
    cli: {
      kind: 'cli-only',
      path: 'ops',
      reason: 'The local KVM test fleet on the operator workstation.',
    },
  },
  {
    id: 'run',
    cli: {
      kind: 'cli-only',
      path: 'run',
      reason: 'Runs a renet function on a machine; the console calls it per command.',
    },
  },
  {
    id: 'executor-daemon',
    cli: {
      kind: 'cli-only',
      path: 'executor-daemon',
      reason: 'The hidden control surface of the local executor daemon.',
    },
  },
  {
    id: 'term',
    cli: {
      kind: 'cli-only',
      path: 'term',
      reason: 'An interactive SSH terminal from the local shell.',
    },
  },
  {
    id: 'advisory',
    cli: {
      kind: 'cli-only',
      path: 'advisory',
      reason:
        'Reads the signed advisory feed and runs its probe over a repository; the advisory board of the portal works on cases, a different surface.',
    },
  },
  {
    id: 'stack',
    cli: {
      kind: 'cli-only',
      path: 'stack',
      reason:
        'Proposes stack labels from the evidence of running containers; the portal sets the labels on the repository page.',
    },
  },
  {
    id: 'doctor',
    cli: {
      kind: 'cli-only',
      path: 'doctor',
      reason: 'Checks the local CLI install and its dependencies.',
    },
  },
  {
    id: 'tools',
    cli: { kind: 'cli-only', path: 'tools', reason: 'Local helper tools bundled with the CLI.' },
  },
  {
    id: 'update',
    cli: { kind: 'cli-only', path: 'update', reason: 'Updates the local CLI binary.' },
  },
  {
    id: 'preview',
    cli: {
      kind: 'cli-only',
      path: 'preview',
      reason: 'Preview environments of the local CLI build.',
    },
  },
  {
    id: 'vscode',
    cli: {
      kind: 'cli-only',
      path: 'vscode',
      reason: 'Opens a local VS Code session on a repository.',
    },
  },
  {
    id: 'mcp',
    cli: { kind: 'cli-only', path: 'mcp', reason: 'The MCP server a local AI agent talks to.' },
  },
  {
    id: 'version',
    cli: { kind: 'cli-only', path: 'version', reason: 'Prints the local CLI version.' },
  },
  {
    id: 'completion',
    cli: {
      kind: 'cli-only',
      path: 'completion',
      reason: 'Shell completion scripts for the local shell.',
    },
  },
  {
    id: 'legal',
    cli: {
      kind: 'cli-only',
      path: 'legal',
      reason:
        'The bundled terms and third-party credits; the portal links the same documents in its footer.',
    },
  },
  {
    id: 'feedback',
    cli: {
      kind: 'cli-only',
      path: 'feedback',
      reason: 'Sends a report from the CLI with its local context.',
    },
  },
  {
    id: 'incident',
    cli: {
      kind: 'cli-only',
      path: 'incident',
      reason:
        'Declares and reads incidents; the portal Investigate page reads them as `forensics`.',
    },
  },
  {
    id: 'serve',
    cli: { kind: 'cli-only', path: 'serve', reason: 'The enterprise proxy executor daemon.' },
  },
  {
    id: 'server',
    cli: {
      kind: 'cli-only',
      path: 'server',
      reason: 'Installs and runs the self-hosted account server on a machine.',
    },
  },
  {
    id: 'backup',
    cli: {
      kind: 'cli-only',
      path: 'backup',
      reason: 'The backup verbs; the portal shows their storage and strategies.',
    },
  },
];

/** Noun paths no command may take: retired words and words held for another meaning. */
export const RESERVED_NOUNS: readonly ReservedNoun[] = [
  { path: 'subscription', reason: 'Retired: sign-in is `auth`, the plan and licences are `plan`.' },
  { path: 'login', reason: 'Sign-in lives under `auth`.' },
  { path: 'logout', reason: 'Sign-out lives under `auth`.' },
  { path: 'credits', reason: 'Retired: the third-party credits are `legal credits`.' },
  {
    path: 'cert',
    reason: 'No bare `cert` without a parent noun (`server cert`, `machine infra tls`).',
  },
  { path: 'licence', reason: 'Retired: `server cert apply` and `server cert mint`.' },
  { path: 'config remote', reason: 'Retired: the synced store is `vault`.' },
  { path: 'config rotate-cek', reason: 'Retired: `vault rotate-key`.' },
  { path: 'machine provider', reason: 'Retired: cloud providers are `provider`.' },
  { path: 'machine infra cert', reason: 'Retired: `machine infra tls`.' },
  {
    path: 'repo permission',
    reason: 'Retired: `repo privilege`; portal Permissions means console command rights.',
  },
  { path: 'ai provider', reason: 'Held for AI providers; cloud providers are `provider`.' },
];

/** The CLI noun path a row binds to, or undefined for a `portal-only` row. */
export function cliPathOf(noun: VocabularyNoun): string | undefined {
  return noun.cli.kind === 'portal-only' ? undefined : noun.cli.path;
}

/** True when `path` is a reserved noun path or sits under one (`subscription status` under `subscription`). */
export function isReservedPath(path: string): boolean {
  return RESERVED_NOUNS.some((r) => path === r.path || path.startsWith(`${r.path} `));
}

/** The row whose CLI binding is exactly `path`. */
export function nounForCliPath(path: string): VocabularyNoun | undefined {
  return VOCABULARY.find((noun) => cliPathOf(noun) === path);
}

/** The top-level CLI nouns the table binds (`backup strategy` contributes `backup`). */
export function topLevelCliNouns(): Set<string> {
  const nouns = new Set<string>();
  for (const noun of VOCABULARY) {
    const path = cliPathOf(noun);
    if (path) nouns.add(path.split(' ')[0]);
  }
  return nouns;
}
