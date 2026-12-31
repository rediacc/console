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

/** The leaves every machine-plane command reads: who it acts as, its defaults, how it reaches a host and what it has left there. */
export const BASE_MACHINE = [
  '/account',
  '/defaults',
  '/ssh',
  '/infra',
  '/state',
  '/leftCopies',
] as const;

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
  | {
      kind: 'whole';
      reason: string;
      /** Sections the command judges by what they do NOT hold, as `required` below. The slice has them anyway. */
      required?: readonly string[];
    }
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
       * Positionals and options that name the entry the command creates, by name, with the family
       * the entry lands in. They carry no resource kind (the name is new, so nothing resolves it),
       * yet the entry is written: the slice carries it like a named resource, present or not, so a
       * later cut of the same run (a poll that rolls a failed create back) still reaches it, and a
       * new tag of a family the document holds may be added. Without `resources` the slice is `leaves` and these entries, and no other.
       */
      creates?: Readonly<Record<string, string>>;
      /**
       * Sections the run judges by what they do NOT hold. A slice carries their leaves or names the
       * section absent, so one that leaves them out is refused before the run (`missingSlicePointers`)
       * instead of reading as an empty section.
       */
      required?: readonly string[];
      /**
       * Sections that one option needs, by its long name: a call that sets it carries them and requires them (`requiredSectionsOf`),
       * and every other call of the command keeps its small slice.
       */
      requiredWith?: Readonly<Record<string, readonly string[]>>;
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
  'blueprint list': {
    kind: 'leaves',
    leaves: [],
    resources: false,
    reason: 'Prints the app packages bundled with the CLI; reads nothing of the config.',
  },
  'blueprint show': {
    kind: 'leaves',
    leaves: [],
    resources: false,
    reason: 'Prints one app package bundled with the CLI; reads nothing of the config.',
  },
  'config field list': {
    kind: 'leaves',
    leaves: [],
    resources: false,
    reason: 'Prints the sensitivity registry bundled with the CLI; reads nothing of the config.',
  },
  'machine list': {
    kind: 'leaves',
    leaves: sections('machines'),
    resources: false,
    reason: 'Prints name, address, user, port and datastore path of the machine entries only.',
  },
  'backup store key set': {
    kind: 'leaves',
    leaves: [],
    resources: false,
    creates: { store: 'backupStores' },
    reason:
      'Writes the delete key of the one store it names; the list of the stores comes from the account server.',
  },
  'backup store key remove': {
    kind: 'leaves',
    leaves: [],
    resources: false,
    creates: { store: 'backupStores' },
    reason: 'Removes the delete key of the one store it names.',
  },
  'backup strategy list': {
    kind: 'leaves',
    leaves: sections('backupStrategies', 'machines'),
    resources: false,
    reason: 'Lists the backup strategies and the machines that bind each one.',
  },
  'backup strategy show': {
    kind: 'leaves',
    leaves: sections('defaults', 'machines'),
    resources: true,
    reason: 'Shows one strategy, the resources it names and the machines that bind it.',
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
  'blueprint install': {
    kind: 'leaves',
    leaves: BASE_MACHINE,
    resources: true,
    creates: { repo: 'repositories' },
    reason:
      'Registers /repositories/<name> of --repo and a copy of it for the test; a failure removes both again.',
  },
  'backup restore': {
    kind: 'leaves',
    leaves: BASE_MACHINE,
    resources: true,
    creates: { as: 'repositories' },
    reason: 'Registers the restored repository under --as, which may be a new tag of a family.',
  },
  'machine prune': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, ...sections('repositories', 'deletedRepositories')],
    resources: true,
    required: sections('repositories', 'deletedRepositories'),
    reason:
      'Tells the images of this config from the others by its repositories and its archive, and expires archive records.',
  },
  'repo up': {
    kind: 'leaves',
    leaves: BASE_MACHINE,
    resources: true,
    requiredWith: { all: sections('repositories') },
    reason: 'Starts one repository, or with --all every one of the machine, each with its own key.',
  },
  'repo down': {
    kind: 'leaves',
    leaves: BASE_MACHINE,
    resources: true,
    requiredWith: { all: sections('repositories') },
    reason: 'Stops one repository, or with --all every one of the machine, and names the forks.',
  },
  'repo delete': {
    kind: 'leaves',
    leaves: BASE_MACHINE,
    resources: true,
    requiredWith: { 'purge-backups': sections('deletedRepositories') },
    reason:
      'Deletes one repository. The end of its backups waits for every disk that the archive names.',
  },
  'config prune': {
    kind: 'whole',
    required: sections('repositories', 'deletedRepositories', 'backupStrategies'),
    reason: 'Removes what no entry of the config names any more, so it has to see every entry.',
  },
  'machine converge': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, ...sections('repositories')],
    resources: true,
    required: sections('repositories'),
    reason:
      'Moves every app of the machine to the uploaded renet, by the list of the repositories.',
  },
  'repo gc': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, ...sections('repositories')],
    resources: true,
    required: sections('repositories'),
    reason: 'Collects the commits of the machine that no repository of the config reaches.',
  },
  'repo admin fsck': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, ...sections('repositories')],
    resources: true,
    required: sections('repositories'),
    reason: 'Compares the references of every repository with what the machine holds.',
  },
  'repo undelete': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, ...sections('repositories', 'deletedRepositories')],
    resources: true,
    required: sections('repositories', 'deletedRepositories'),
    reason:
      'Takes the record of the deleted repository out of the archive and makes it live again.',
  },
  'repo deleted list': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, ...sections('repositories', 'deletedRepositories')],
    resources: true,
    required: sections('repositories', 'deletedRepositories'),
    reason: 'Tells the deleted repositories of this config from the others by its two lists.',
  },
  'machine deprovision': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, ...sections('repositories')],
    resources: true,
    required: sections('repositories'),
    reason: 'Names, or archives, every repository placed on the machine it destroys.',
  },
  'datastore delete': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, ...sections('repositories', 'datastores')],
    resources: true,
    required: sections('repositories'),
    reason:
      'Refuses while a repository or a fork of the datastore exists, which it must see to refuse.',
  },
  'config reconcile': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, ...sections('repositories', 'datastores')],
    resources: true,
    required: sections('repositories'),
    reason: 'Compares, and corrects, the entry of every repository on the machines it reads.',
  },
  'cluster destroy': {
    kind: 'leaves',
    leaves: [
      ...BASE_MACHINE,
      ...sections('machines', 'datastores', 'repositories'),
      '/cfDnsApiToken',
    ],
    resources: true,
    required: sections('repositories'),
    reason:
      'Removes the member machines, whose names derive from the pools, the DNS records, and the observed state of the datastores and repositories of the cluster.',
  },
  'cluster scale': {
    kind: 'leaves',
    leaves: [...BASE_MACHINE, ...sections('machines')],
    resources: true,
    reason: 'Adds and removes member machines, whose names derive from the pool.',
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
    leaves: [...BASE_MACHINE, ...sections('machines'), '/cfDnsApiToken'],
    resources: true,
    reason:
      'Provisions the cluster nodes, DNS included, with the Cloudflare token, and rewrites the members a first attempt registered.',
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
