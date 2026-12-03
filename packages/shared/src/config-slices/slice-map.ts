/**
 * The slice map: which config leaves a command reads, keyed by contract path key
 * (PLAN-config-unlock-security Design E4).
 *
 * A hosted executor sees only what one command needs. The browser cuts that from the unlocked
 * config with this map and seals it to the session for the one run; the executor opens those leaves
 * and nothing else. Leaves are the wire-encoded blob sections split one level
 * (config-crypto/leaf-keys.ts): `/machines/<name>`, `/repositories/<family>`, `/ssh/privateKey`,
 * `/state/repos`.
 *
 * A command's rule is its override below, else the default of its plane:
 *
 *   machine  BASE_MACHINE, plus the resources the request names (its resource-kind positionals and
 *            options, by kind), plus every resource those reference (a repository's placement
 *            machine or datastore, a datastore's anchor machine, a cluster's control node). A
 *            machine command that names no resource reads every resource family (`repo list`
 *            over every machine), still without the config's other secrets.
 *   config   the whole document: the config plane's subject is the document itself
 *            (`config show`, `config set`), unless an override narrows it.
 *   other    BASE_ACCOUNT: an account-server call reads the account section only.
 *
 * Over-inclusion costs exposure, never correctness; under-inclusion fails the command with a
 * resource it cannot find. So an override only ever narrows a default with a reason, or adds the
 * leaves a command is known to read beyond its resources.
 */

import type { CommandPlane } from '../cli-contract/types.js';

/** The leaves every machine-plane command reads: who it acts as, its defaults and how it reaches a host. */
export const BASE_MACHINE = ['/account', '/defaults', '/ssh', '/infra', '/state'] as const;

/** The leaves an account-server call reads. */
export const BASE_ACCOUNT = ['/account'] as const;

/**
 * The resource families of the wire encoding, keyed by the contract's resource kinds and positional
 * kinds that name them.
 */
export const KIND_SECTIONS: Readonly<Record<string, string>> = {
  machine: 'machines',
  repo: 'repositories',
  'repo-ref': 'repositories',
  datastore: 'datastores',
  'datastore-ref': 'datastores',
  cluster: 'clusters',
  provider: 'cloudProviders',
  strategy: 'backupStrategies',
};

/** The families a seedless machine command reads whole. */
export const RESOURCE_SECTIONS = [
  'machines',
  'repositories',
  'datastores',
  'clusters',
  'backupStrategies',
  'cloudProviders',
] as const;

/** A command's slice rule. */
export type SliceRule =
  /** Every leaf of the document. */
  | { kind: 'whole'; reason: string }
  /**
   * Fixed leaves (a section pointer covers each of its children), plus the request's resources and
   * their references when `resources` is set.
   */
  | {
      kind: 'leaves';
      leaves: readonly string[];
      resources: boolean;
      reason?: string;
      /**
       * Positionals that name the entry the command creates, by positional name, with the family
       * the entry lands in. Their kind is `plain` (the name is new, so nothing resolves it), yet the
       * entry is written: the slice carries it like a named resource, present or not, so a later cut
       * of the same run (a poll that rolls a failed create back) still reaches it.
       */
      creates?: Readonly<Record<string, string>>;
    };

/** Section pointers, as the `leaves` of a rule name them. */
function sections(...names: string[]): string[] {
  return names.map((name) => `/${name}`);
}

/**
 * Per-path-key overrides of the plane default, each with the reason it differs.
 *
 * Config-plane commands the executor serves on one section only are narrowed to it; the machine
 * commands that provision DNS read the Cloudflare token beside their resources.
 */
export const SLICE_OVERRIDES: Readonly<Record<string, SliceRule>> = {
  'config access list': {
    kind: 'leaves',
    leaves: sections('access'),
    resources: false,
    reason: 'Lists the access keys and their machine bindings only.',
  },
  'config field list': {
    kind: 'leaves',
    leaves: [],
    resources: false,
    reason: 'Prints the sensitivity registry bundled with the CLI; reads nothing of the config.',
  },
  'backup strategy list': {
    kind: 'leaves',
    leaves: sections('backupStrategies'),
    resources: false,
    reason: 'Lists the backup strategies only.',
  },
  'backup strategy show': {
    kind: 'leaves',
    leaves: sections('defaults'),
    resources: true,
    reason: 'Shows one strategy and the resources it names.',
  },
  'cluster status': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, ...sections('clusters', 'machines')],
    resources: true,
    reason: 'Reads every cluster and the machines its pools name.',
  },
  'machine infra push': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, '/cfDnsApiToken'],
    resources: true,
    reason: 'Provisions DNS for the machine with the Cloudflare token.',
  },
  'repo create': {
    kind: 'leaves',
    leaves: BASE_MACHINE,
    resources: true,
    creates: { name: 'repositories' },
    reason: 'Registers /repositories/<name>, and a failed create removes it again.',
  },
  'machine provision': {
    kind: 'leaves',
    leaves: BASE_MACHINE,
    resources: true,
    creates: { name: 'machines' },
    reason: 'Registers /machines/<name> for the machine it provisions, and writes to it again.',
  },
  'cluster create': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, '/cfDnsApiToken'],
    resources: true,
    reason: 'Provisions the cluster nodes, DNS included, with the Cloudflare token.',
  },
};

/** The default rule of a plane (see the header). */
export function planeDefault(plane: CommandPlane): SliceRule {
  if (plane === 'machine') return { kind: 'leaves', leaves: BASE_MACHINE, resources: true };
  if (plane === 'config') {
    return { kind: 'whole', reason: 'A config-plane command reads and writes the document.' };
  }
  return { kind: 'leaves', leaves: BASE_ACCOUNT, resources: false };
}

/** The rule of one command: its override, else its plane's default. */
export function sliceRuleFor(entry: { pathKey: string; plane: CommandPlane }): SliceRule {
  return SLICE_OVERRIDES[entry.pathKey] ?? planeDefault(entry.plane);
}
