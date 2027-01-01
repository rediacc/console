/**
 * Option classification tables for the CLI contract generator: which options
 * bind to resource kinds (console pickers), which carry secrets, which have a
 * rendering format hint, and how prominent each is in a rendered form.
 *
 * Two kinds of table. Name tables key on an option's LONG (without dashes) and
 * apply everywhere that long appears, safe only when the long means the same
 * thing on every command. Override tables key on `<pathKey> --<long>` and win
 * over the name tables, for the cases where the same long means different
 * things (or nothing) per command.
 *
 * Every override key is gated for staleness against the live tree
 * ({@link collectClassificationProblems}), copying the PROXY_EXCLUSIONS
 * pattern in generate-cli-contract.ts: a renamed command or flag must fail
 * generation loudly, because a stale key does not fail on its own: the lookup
 * simply misses and the classification silently stops applying.
 */

import { RESOURCE_KINDS } from '../../../shared/src/cli-contract/discovery.js';
import type {
  ContractOption,
  FormatHint,
  OptionTier,
  ResourceKind,
} from '../../../shared/src/cli-contract/types.js';
import { at } from './table.js';

// ---------- Resource-kind binding (console pick-or-type combobox) ----------

/**
 * Longs that name a resource wherever they appear.
 *
 * GUARD: there is deliberately NO 'strategy' entry in this table. The option
 * long `--strategy` on `repo migrate|pull|push` is the block-delta transfer
 * enum (`.choices(['auto','physical','shared'])`) and must NEVER map to the
 * `strategy` RESOURCE kind (backup strategies, the config's backupStrategies
 * family). The strategy resource is bound by POSITIONALS (the `<strategy>`
 * arguments of `backup strategy *`) via POSITIONAL_KIND_BY_NAME in the
 * generator, never by an option long.
 */
export const OPTION_KINDS_BY_NAME: Readonly<Record<string, readonly ResourceKind[]>> = {
  machine: ['machine'],
  'to-machine': ['machine'],
  'from-machine': ['machine'],
  'control-node': ['machine'],
  container: ['container'],
  datastore: ['datastore'],
  cluster: ['cluster'],
  repo: ['repo'],
  provider: ['provider'],
  template: ['template'],
};

/**
 * A per-command kinds decision: either the kinds the option binds, or an
 * explicit waiver saying why a resource-noun long does NOT bind a resource on
 * this command. A waiver reason must carry its own explanation (≥30 chars),
 * the same bar as a BLOCKER comment.
 */
export type OptionKindOverride = readonly ResourceKind[] | { readonly waived: string };

export const OPTION_KIND_OVERRIDES: Readonly<Record<string, OptionKindOverride>> = {
  // ── Directional flags whose long says nothing about the noun ────────────
  'datastore attach --to': ['machine'],
  'datastore fork --attach-to': ['machine'],
  'repo import-check --to': ['machine'],
  'repo fork --to': ['machine'],
  'repo push --to': ['machine'],
  'repo pull --from': ['machine'],
  'repo migrate --to': ['machine', 'cluster'],
  'backup upload --to': ['machine'],
  'cluster fork --to': ['cluster'],
  'cluster migrate --to': ['cluster'],
  'cluster rehearse --on': ['cluster'],
  'repo checkout --from': ['repo'],
  'repo merge --from': ['repo'],
  'repo diff --base': ['repo'],
  'repo route switch --to': ['repo'],

  // ── Longs outside the noun set that still bind a resource ─────────────── `--provision <provider>` names a configured cloudProviders entry to auto-provision the destination with.
  'repo push --provision': ['provider'],
  'repo migrate --provision': ['provider'],

  // ── Waivers: the long is in the noun set, the option binds no resource ──
  'provider add --provider': {
    waived:
      'names the upstream registry source of a NEW provider being added (e.g. linode/linode), not a configured cloudProviders entry',
  },
  'cluster snapshot create --snapshot': {
    waived: 'labels the NEW snapshot being created; there is no existing snapshot to pick from',
  },
  'datastore snapshot create --snapshot': {
    waived: 'labels the NEW snapshot being created; there is no existing snapshot to pick from',
  },
  'backup strategy set --destination': {
    waived:
      'a destination is a named sub-entry INSIDE the strategy being edited, not one of the contract resource kinds',
  },
  'backup strategy remove --destination': {
    waived:
      'a destination is a named sub-entry INSIDE the strategy being edited, not one of the contract resource kinds',
  },
  'blueprint install --repo': {
    waived:
      'names the NEW repository the app is installed in; there is no existing repository to pick from',
  },
  'backup restore --to': {
    waived:
      'a directory path on the target machine that receives the restored files, not a repository, machine or other contract resource',
  },
  'backup download --to': {
    waived:
      'a local directory or external drive on the operator machine that receives the image, not a repository, machine or other contract resource',
  },
  'backup restore --from': {
    waived:
      'a backup store id registered on the account server (such as eu-west), not a repository, machine or other contract resource',
  },
  'backup browse --from': {
    waived:
      'a backup store id registered on the account server (such as eu-west), not a repository, machine or other contract resource',
  },
  'backup download --from': {
    waived:
      'a backup store id registered on the account server (such as eu-west), not a repository, machine or other contract resource',
  },
  'config import-machine --from': {
    waived:
      'the name of another local config file to copy from, not a machine, repository or other contract resource of the active config',
  },
  'repo merge --base': {
    waived:
      'a common-ancestor commit GUID for the three-way merge, not a repository ref, so FORMAT_OVERRIDES gives it format "guid" instead',
  },
};

/**
 * Longs that MUST resolve to a kinds decision: via {@link OPTION_KINDS_BY_NAME},
 * via {@link OPTION_KIND_OVERRIDES}, or via an explicit waiver. This is the
 * coverage gate's input: a new command reusing one of these resource-noun
 * longs cannot ship unclassified (a silent "no picker" degradation).
 */
export const RESOURCE_NOUN_GATE: ReadonlySet<string> = new Set([
  ...Object.keys(OPTION_KINDS_BY_NAME),
  'to',
  'from',
  'on',
  'base',
  'attach-to',
  'snapshot',
  'destination',
]);

// ---------- Sensitive values (console masks input, redacts run history) ----

/**
 * Longs whose value is a secret wherever they appear. Deliberately NOT here:
 * `--ssh-key` / `--key` (paths to key FILES, or public secret NAMES like
 * `repo secret --key`, where the name is not the secret, the value is).
 */
export const SENSITIVE_BY_NAME: ReadonlySet<string> = new Set([
  'token',
  'master-password',
  'cf-dns-token',
  'current',
  'new',
  'current-secrets',
]);

export const SENSITIVE_OVERRIDES: Readonly<Record<string, boolean>> = {
  // The secret plaintext itself; `--key` beside it is just the secret's name.
  'repo secret set --value': true,
  'machine add --password': true,
  'backup store key set --key-id': true,
  'backup store key set --secret': true,
  'backup store key set --api-token': true,
};

/** Options that work only in the caller's own terminal, on a command an executor serves (ContractOption.proxyCapable). */
export const TERMINAL_ONLY_OPTIONS: ReadonlySet<string> = new Set([
  'machine add --ask-password',
  'machine add --password-env',
  'backup store key set --stdin',
]);

// ---------- Format hints (console picks a control, validates client-side) --

/** Longs whose value has the same shape on every command that declares them. */
export const FORMAT_BY_NAME: Readonly<Record<string, FormatHint>> = {
  // sizes ("100G")
  size: 'size',
  'cow-size': 'size',
  'control-ds-size': 'size',
  'max-quota': 'size',
  // schedules and rates
  cron: 'cron',
  bwlimit: 'bandwidth',
  refresh: 'duration',
  // identifiers and addresses
  'delta-base': 'guid',
  server: 'url',
  'api-url': 'url',
  'base-domain': 'domain',
  'network-cidr': 'cidr',
  'public-ipv4': 'ipv4',
  'public-ipv6': 'ipv6',
  port: 'port',
  // percentages
  weight: 'percent',
  'grow-threshold': 'percent',
  // bare numbers, verified against the live labels: `--older-than` is "in hours", `--timeout` is milliseconds, `--health-*` are seconds, `--trim-interval` is hours, so none of them parse a duration string.
  concurrency: 'integer',
  replicas: 'integer',
  count: 'integer',
  lines: 'integer',
  uid: 'integer',
  'since-line': 'integer',
  'max-bytes': 'integer',
  offset: 'integer',
  head: 'integer',
  tail: 'integer',
  'older-than': 'integer',
  timeout: 'integer',
  'health-window': 'integer',
  'health-timeout': 'integer',
  'trim-interval': 'integer',
  'grace-days': 'integer',
  'net-offset': 'integer',
  'control-id': 'integer',
  'vm-id': 'integer',
  // filesystem-ish paths
  path: 'path',
  remote: 'path',
  'remote-file': 'path',
  file: 'path',
  folder: 'path',
  'ssh-key': 'path',
  'renet-path': 'path',
  'password-file': 'path',
  'master-password-file': 'path',
  'datastore-path': 'path',
  apply: 'path',
  'server-archive': 'path',
};

/** Per-command exceptions; `null` suppresses a wrong name-table hint. */
export const FORMAT_OVERRIDES: Readonly<Record<string, FormatHint | null>> = {
  // Commit GUID (see the kinds waiver on the same key).
  'repo merge --base': 'guid',
  // `--key` is ambiguous by name (secret name vs key file); only this one is a path.
  'config ssh set --key': 'path',
  // `--local` is a directory on the sync commands but a PORT on the tunnels.
  'repo sync upload --local': 'path',
  'repo sync download --local': 'path',
  'repo sync status --local': 'path',
  'repo tunnel --local': 'port',
  'vscode connect --local': 'port',
  // A JSON Pointer glob (/credentials/*), not a filesystem path.
  'config audit log --path': null,
  // An address, or `none` to take it away.
  'machine infra set --public-ipv4': null,
  'machine infra set --public-ipv6': null,
};

// ---------- Tier (progressive disclosure in rendered forms) ----------------

/**
 * Overrides promoting everyday options that the derivation (mandatory, kinds,
 * or choices ⇒ common) would otherwise fold behind the "advanced" disclosure.
 * Entries on already-mandatory options (`repo fork --tag`, …) are deliberate:
 * they pin the promotion even if the flag ever stops being requiredOption().
 *
 * An override can NEVER demote a mandatory option to 'advanced', which is gated in
 * {@link collectClassificationProblems}.
 */
export const TIER_OVERRIDES: Readonly<Record<string, OptionTier>> = {
  'backup store key set --key-id': 'common',
  'backup store key set --secret': 'common',
  'backup store key set --api-token': 'common',
  'machine add --password': 'common',
  'machine add --host-key': 'common',
  'repo fork --tag': 'common',
  'repo checkout --tag': 'common',
  'datastore fork --tag': 'common',
  'cluster fork --tag': 'common',
  'cluster rehearse --tag': 'common',
  'datastore create --size': 'common',
  'repo create --size': 'common',
  'repo sync upload --local': 'common',
  'repo sync download --local': 'common',
  'repo logs --lines': 'common',
  'job logs --follow': 'common',
  'repo up --all': 'common',
  'repo down --all': 'common',
};

// ---------- Resolvers (what the generator applies per option) ---------------

function overrideKey(pathKey: string, long: string): string {
  return `${pathKey} --${long}`;
}

/** The kinds an option binds, or undefined (no binding, or waived). */
export function resolveOptionKinds(
  pathKey: string,
  long: string,
  valueTaking: boolean
): readonly ResourceKind[] | undefined {
  const override = at(OPTION_KIND_OVERRIDES, overrideKey(pathKey, long));
  if (override !== undefined) {
    return 'waived' in override ? undefined : override;
  }
  if (!valueTaking) return undefined;
  return at(OPTION_KINDS_BY_NAME, long);
}

/** The rendering hint for an option's value, or undefined (plain text box). */
export function resolveOptionFormat(pathKey: string, long: string): FormatHint | undefined {
  const key = overrideKey(pathKey, long);
  if (key in FORMAT_OVERRIDES) return FORMAT_OVERRIDES[key] ?? undefined;
  return FORMAT_BY_NAME[long];
}

/** Whether an option's value is a secret. */
export function resolveOptionSensitive(pathKey: string, long: string): boolean {
  return SENSITIVE_OVERRIDES[overrideKey(pathKey, long)] ?? SENSITIVE_BY_NAME.has(long);
}

/**
 * Slots an approval shows in plain (ContractOption.display, ContractPositional.display): the approver of a
 * first login reads the machine, address, port, user and fingerprint the tap is for, and the approver of a resize, a
 * cleanup or a limit reads the number. What belongs here is short and read at a glance: a name, an address, a public
 * fingerprint, a number, or the few named numbers of `--io-max rbps=200M,wbps=100M`. No secret and no free text, since the
 * account server can read it too.
 */
const READABLE_SLOTS: ReadonlySet<string> = new Set([
  'machine add <name>',
  'machine add --ip',
  'machine add --port',
  'machine add --user',
  'machine add --host-key',
  'backup store key set <store>',
  'backup store key remove <store>',
  'repo resize --size',
  'repo expand --size',
  'repo create <name>',
  'repo create --size',
  'datastore resize <datastore>',
  'datastore resize --size',
  'machine prune --grace-days',
  'repo policy set --max-quota',
  'repo policy set --grow-threshold',
  'repo policy set --grow-step',
  'repo policy set --grow-when-free-bytes',
  'repo policy set --trim-interval',
  'repo policy set --memory-max',
  'repo policy set --memory-high',
  'repo policy set --cpu-max',
  'repo policy set --io-max',
  'repo policy set --pids-max',
  'repo policy set --ram-volume',
]);

/** Whether an approval shows the value of a slot in plain; `slot` is `--<long>` or `<name>`. */
export function resolveSlotReadable(pathKey: string, slot: string): boolean {
  return READABLE_SLOTS.has(`${pathKey} ${slot}`);
}

/** Whether an option works only in the caller's own terminal. */
export function resolveOptionTerminalOnly(pathKey: string, long: string): boolean {
  return TERMINAL_ONLY_OPTIONS.has(overrideKey(pathKey, long));
}

/**
 * How prominent an option is in a rendered form: mandatory, resource-bound and
 * enum options are common by derivation; everything else folds behind the
 * disclosure unless {@link TIER_OVERRIDES} promotes it.
 */
export function resolveOptionTier(
  pathKey: string,
  long: string,
  facts: { mandatory: boolean; hasKinds: boolean; hasChoices: boolean }
): OptionTier {
  const derived: OptionTier =
    facts.mandatory || facts.hasKinds || facts.hasChoices ? 'common' : 'advanced';
  return TIER_OVERRIDES[overrideKey(pathKey, long)] ?? derived;
}

// ---------- Gates -----------------------------------------------------------

type GateCommand = {
  readonly pathKey: string;
  readonly options: readonly Pick<ContractOption, 'long' | 'valueTaking' | 'mandatory'>[];
};

/**
 * Everything that must hold for the tables to be trustworthy, as a list of
 * human-readable problems (empty = clean). The generator prints these red and
 * exits 1: a wrong or stale entry must never survive a regen silently.
 *
 *   1. Staleness: every override key names a live command AND a flag that
 *      command declares (kinds/sensitive/format additionally require the flag
 *      to take a value, because a boolean names no resource, carries no secret value,
 *      renders no value control).
 *   2. Waiver quality: a kinds waiver must explain itself in ≥30 characters.
 *   3. Kind hygiene: every kinds array is nonempty and every member is a real
 *      ResourceKind (guards a hand-edited table under tsx, which never
 *      typechecks).
 *   4. Coverage: every value-taking option whose long is in
 *      {@link RESOURCE_NOUN_GATE} resolves via name table, override, or waiver.
 *   5. Tier floor: an override can never demote a mandatory option to
 *      'advanced': the CLI refuses to run without it, so a form can never be
 *      allowed to fold it out of sight.
 */
export function collectClassificationProblems(commands: readonly GateCommand[]): string[] {
  const problems: string[] = [];
  const byPath = new Map(commands.map((c) => [c.pathKey, c]));

  const checkOverrideKey = (
    key: string,
    table: string,
    opts?: { requireValueTaking?: boolean }
  ): GateCommand['options'][number] | undefined => {
    const idx = key.lastIndexOf(' --');
    if (idx === -1) {
      problems.push(`${table}["${key}"]: key must be "<pathKey> --<long>"`);
      return undefined;
    }
    const pathKey = key.slice(0, idx);
    const long = key.slice(idx + 3);
    const cmd = byPath.get(pathKey);
    if (!cmd) {
      problems.push(
        `${table}["${key}"]: no command "${pathKey}". Stale key: re-key it to the command's current name or delete it deliberately`
      );
      return undefined;
    }
    const opt = cmd.options.find((o) => o.long === long);
    if (!opt) {
      problems.push(
        `${table}["${key}"]: "${pathKey}" declares no --${long}. Stale key: re-key it to the flag's current long or delete it deliberately`
      );
      return undefined;
    }
    if (opts?.requireValueTaking && !opt.valueTaking) {
      problems.push(`${table}["${key}"]: --${long} takes no value`);
    }
    return opt;
  };

  const validKinds = new Set<string>(RESOURCE_KINDS);
  const checkKindsArray = (owner: string, kinds: readonly ResourceKind[]): void => {
    if (kinds.length === 0) problems.push(`${owner}: kinds array is empty`);
    for (const kind of kinds) {
      if (!validKinds.has(kind)) problems.push(`${owner}: "${kind}" is not a ResourceKind`);
    }
  };

  for (const [name, kinds] of Object.entries(OPTION_KINDS_BY_NAME)) {
    checkKindsArray(`OPTION_KINDS_BY_NAME["${name}"]`, kinds);
  }
  for (const [key, entry] of Object.entries(OPTION_KIND_OVERRIDES)) {
    checkOverrideKey(key, 'OPTION_KIND_OVERRIDES', { requireValueTaking: true });
    if ('waived' in entry) {
      if (entry.waived.trim().length < 30) {
        problems.push(
          `OPTION_KIND_OVERRIDES["${key}"]: waiver reason must explain itself in ≥30 characters`
        );
      }
    } else {
      checkKindsArray(`OPTION_KIND_OVERRIDES["${key}"]`, entry);
    }
  }
  for (const key of TERMINAL_ONLY_OPTIONS) {
    checkOverrideKey(key, 'TERMINAL_ONLY_OPTIONS');
  }
  for (const key of READABLE_SLOTS) {
    if (key.includes(' --')) checkOverrideKey(key, 'READABLE_SLOTS');
  }
  for (const key of Object.keys(SENSITIVE_OVERRIDES)) {
    checkOverrideKey(key, 'SENSITIVE_OVERRIDES', { requireValueTaking: true });
  }
  for (const key of Object.keys(FORMAT_OVERRIDES)) {
    checkOverrideKey(key, 'FORMAT_OVERRIDES', { requireValueTaking: true });
  }
  for (const [key, tier] of Object.entries(TIER_OVERRIDES)) {
    const opt = checkOverrideKey(key, 'TIER_OVERRIDES');
    if (opt && tier === 'advanced' && opt.mandatory) {
      problems.push(
        `TIER_OVERRIDES["${key}"]: may not demote a mandatory option to "advanced". The CLI refuses to run without it, so it can never fold out of sight`
      );
    }
  }

  for (const cmd of commands) {
    for (const opt of cmd.options) {
      if (!opt.valueTaking) continue;
      if (!RESOURCE_NOUN_GATE.has(opt.long)) continue;
      const key = overrideKey(cmd.pathKey, opt.long);
      if (at(OPTION_KIND_OVERRIDES, key) !== undefined) continue;
      if (at(OPTION_KINDS_BY_NAME, opt.long) !== undefined) continue;
      problems.push(
        `${cmd.pathKey} --${opt.long}: resource-noun option is unclassified. Add kinds via OPTION_KINDS_BY_NAME or OPTION_KIND_OVERRIDES, or waive it with { waived: '<why this long binds no resource here>' }`
      );
    }
  }

  return problems;
}
