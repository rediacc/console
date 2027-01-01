/**
 * Slice coverage over the whole contract (PLAN-config-unlock-security Design E4): every
 * machine-plane and config-plane command's slice carries the entries it reads, and a slice missing a
 * named resource fails closed with that pointer.
 *
 * The expected sets are computed here, from the fixture's hand-declared references (REFS), never by
 * calling the resolver's closure, so the resolver is checked against an independent oracle.
 */

import { describe, expect, it } from 'vitest';
import { CLI_CONTRACT } from '../../cli-contract/index.js';
import type { ContractCommand } from '../../cli-contract/types.js';
import type { RdcConfig } from '../../config-schema/schemas.js';
import {
  leafPointersOf,
  missingSlicePointers,
  RESOURCE_SECTIONS,
  resolveRule,
  resolveSlice,
  type SliceRequest,
  sliceRuleFor,
  wireSections,
} from '../index.js';

const doc: RdcConfig = {
  schemaVersion: 3,
  id: '00000000-0000-0000-0000-0000000005c2',
  version: 7,
  account: { accountServer: 'https://eu.example', userEmail: 'ops@example.com', team: 'core' },
  defaults: { machine: 'm-default', language: 'en' },
  credentials: {
    ssh: { privateKey: 'PRIVATE', publicKey: 'ssh-ed25519 AAA' },
    cfDnsApiToken: 'CF-TOKEN',
  },
  infra: { certEmail: 'certs@example.com', cfDnsZoneId: 'zone-1' },
  access: { keys: {} },
  resources: {
    machines: {
      'm-default': { ip: '10.0.0.1', user: 'rediacc', backupStrategies: ['bs-nightly'] },
      'm-app': { ip: '10.0.0.2', user: 'rediacc' },
      'm-anchor': { ip: '10.0.0.3', user: 'rediacc' },
      'm-ctl': { ip: '10.0.0.4', user: 'rediacc', cluster: { cluster: 'cl-main', pool: 'pool-a' } },
      'm-free': { ip: '10.0.0.5', user: 'rediacc' },
    },
    datastores: {
      'ds-local': { backend: { kind: 'local', machine: 'm-anchor', path: '/mnt/ds' } },
      'ds-rbd': {
        backend: { kind: 'rbd', pool: 'rbd-pool', image: 'img-1' },
        cluster: 'cl-main',
        parent: { datastore: 'ds-local' },
      },
    },
    repositories: {
      'r-shop': {
        placement: { machine: 'm-app' },
        grand: 'main',
        tags: { main: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
      },
      'r-blog': {
        placement: { datastore: 'ds-rbd' },
        grand: 'main',
        tags: { main: { repositoryGuid: '22222222-2222-4222-8222-222222222222' } },
      },
    },
    clusters: {
      'cl-main': {
        provider: 'cp-hetzner',
        pools: [{ name: 'pool-a', role: 'k8s-server', count: 1 }],
        controlNode: 'm-ctl',
      },
    },
    cloudProviders: {
      'cp-hetzner': { apiToken: 'HCLOUD-TOKEN', region: 'fsn1' },
    },
    backupStrategies: {
      'bs-nightly': {
        destinations: [{ kind: 'hosted-service', name: 'dst-1', target: 'store-1' }],
        schedule: '0 3 * * *',
      },
      'bs-weekly': {
        destinations: [{ kind: 'hosted-service', name: 'dst-2', target: 'store-2' }],
        schedule: '0 4 * * 0',
      },
    },
  },
  state: { repos: { 'r-shop': { main: { networkId: 2816 } } } },
  leftCopies: {
    temporaryForks: {
      '33333333-3333-4333-8333-333333333333': { machine: 'm-app', since: '2026-12-31T00:00:00Z' },
    },
  },
} as unknown as RdcConfig;

const sections = wireSections(doc);
const ALL = leafPointersOf(sections);

/** Every reference the fixture declares, by the source leaf (checked against the fixture below). */
const REFS: Readonly<Record<string, readonly string[]>> = {
  '/machines/m-default': ['/backupStrategies/bs-nightly'],
  '/machines/m-ctl': ['/clusters/cl-main'],
  '/datastores/ds-local': ['/machines/m-anchor'],
  '/datastores/ds-rbd': ['/clusters/cl-main', '/datastores/ds-local'],
  '/repositories/r-shop': ['/machines/m-app'],
  '/repositories/r-blog': ['/datastores/ds-rbd'],
  '/clusters/cl-main': ['/cloudProviders/cp-hetzner', '/machines/m-ctl'],
};
/** The entries the defaults section names. */
const DEFAULTS_REFS = ['/machines/m-default'] as const;

/**
 * What each config-naming kind addresses, stated here independently of the resolver: a family, a
 * repository ref (`name[:tag][@place]`, the place a machine or a cluster), or a target (a machine
 * or cluster name, or a repository ref).
 */
const KIND_MODEL: Readonly<Record<string, string>> = {
  machine: 'machines',
  datastore: 'datastores',
  'datastore-ref': 'datastores',
  cluster: 'clusters',
  provider: 'cloudProviders',
  strategy: 'backupStrategies',
  repo: 'ref',
  'repo-ref': 'ref',
  'artifact-ref': 'ref',
  target: 'target',
};

/** The fixture entry each family is named by in a request. */
const NAMED_ENTRY: Readonly<Record<string, string>> = {
  machines: 'm-ctl',
  datastores: 'ds-rbd',
  clusters: 'cl-main',
  cloudProviders: 'cp-hetzner',
  backupStrategies: 'bs-weekly',
  ref: 'r-blog',
  target: 'm-ctl',
};

/** Kinds that name nothing in the config document (free text, or resolved by discovery commands). */
const NON_CONFIG_KINDS: ReadonlySet<string> = new Set([
  'plain',
  'file',
  'job-id',
  'container',
  'template',
  'snapshot',
  'job',
  'artifact',
]);

function closure(start: Iterable<string>): Set<string> {
  const reached = new Set<string>();
  const queue = [...start];
  while (queue.length > 0) {
    const pointer = queue.pop() as string;
    if (reached.has(pointer)) continue;
    reached.add(pointer);
    queue.push(...(REFS[pointer] ?? []));
  }
  return reached;
}

function under(pointer: string): string[] {
  return ALL.filter((leaf) => leaf === pointer || leaf.startsWith(`${pointer}/`));
}

function sorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort((a, b) => {
    if (a === b) return 0;
    return a < b ? -1 : 1;
  });
}

const COMMANDS: ContractCommand[] = CLI_CONTRACT.commands.filter(
  (command) => command.plane === 'machine' || command.plane === 'config'
);

/** What a kind addresses (see KIND_MODEL), when it names config entries. */
function modelOf(kind: string): string | undefined {
  return KIND_MODEL[kind];
}

type Naming = (model: string) => string;

/** The pointers a ref names: its family, and its place as a machine and as a cluster. */
function refPointers(value: string): string[] {
  const [nameTag, place] = value.split('@');
  const name = nameTag.split(':')[0];
  const out = [`/repositories/${name}`];
  if (place) out.push(`/machines/${place}`, `/clusters/${place}`);
  return out;
}

/** The pointers one value of a kind's model names. */
function pointersNamed(model: string, value: string): string[] {
  if (model === 'ref') return refPointers(value);
  if (model === 'target')
    return [`/machines/${value}`, `/clusters/${value}`, ...refPointers(value)];
  return [`/${model}/${value}`];
}

/** A request naming one entry per resource-kind param, and the pointers it names (computed here). */
function buildRequest(
  command: ContractCommand,
  name: Naming
): { request: SliceRequest; named: string[] } {
  const named: string[] = [];
  const positionals: Record<string, unknown> = {};
  const params: Record<string, unknown> = {};
  for (const positional of command.positionals) {
    const model = modelOf(positional.kind);
    if (!model) continue;
    const value = name(model);
    positionals[positional.name] = value;
    named.push(...pointersNamed(model, value));
  }
  for (const option of command.options) {
    const models = (option.kinds ?? []).map((kind) => modelOf(kind)).filter((m) => m !== undefined);
    if (models.length === 0) continue;
    const value = name(models[0]);
    params[option.long] = value;
    // A multi-kind option's value may name an entry of each family it binds.
    for (const model of models) named.push(...pointersNamed(model, value));
  }
  return { request: { pathKey: command.pathKey, params, positionals }, named: sorted(named) };
}

const plainNames: Naming = (model) => NAMED_ENTRY[model];
/** Refs placed on a machine, a target that is a placed ref. */
const machinePlaced: Naming = (model) => {
  if (model === 'ref') return 'r-shop@m-free';
  if (model === 'target') return 'r-shop:main@m-free';
  return NAMED_ENTRY[model];
};
/** Refs placed on a cluster, a target that is a cluster. */
const clusterPlaced: Naming = (model) => {
  if (model === 'ref') return 'r-blog:main@cl-main';
  if (model === 'target') return 'cl-main';
  return NAMED_ENTRY[model];
};
const absentNames: Naming = (model) =>
  model === 'ref' || model === 'target' ? 'ghost-repo@ghost-place' : `ghost-${model}`;

/** The slice a command must get for a request naming `named`, computed from REFS. */
function expectedSlice(command: ContractCommand, named: readonly string[]): string[] {
  const rule = sliceRuleFor(command);
  if (rule.kind === 'whole') return ALL;
  const undeclared = (rule.required ?? []).filter((section) => under(section).length === 0);
  const fixed = [...rule.leaves.flatMap(under), ...undeclared];
  if (!rule.resources) return sorted(fixed);
  if (named.length === 0) {
    return sorted([...fixed, ...RESOURCE_SECTIONS.flatMap((section) => under(`/${section}`))]);
  }
  const scansDefaults = fixed.some((leaf) => leaf.startsWith('/defaults'));
  const reached = closure([...named, ...(scansDefaults ? DEFAULTS_REFS : [])]);
  const present = new Set(ALL);
  return sorted([...fixed, ...named, ...[...reached].filter((leaf) => present.has(leaf))]);
}

describe('the fixture', () => {
  it('holds every resource family and the base sections', () => {
    for (const section of RESOURCE_SECTIONS) expect(under(`/${section}`).length).toBeGreaterThan(0);
    for (const section of ['/account', '/defaults', '/ssh', '/infra', '/state', '/cfDnsApiToken']) {
      expect(under(section).length).toBeGreaterThan(0);
    }
  });

  it('every declared reference is a name the source entry really carries', () => {
    const valueOf = (pointer: string) => {
      const [, section, child] = pointer.split('/');
      return (sections[section] as Record<string, unknown>)[child];
    };
    for (const [source, targets] of Object.entries(REFS)) {
      expect(ALL).toContain(source);
      const text = JSON.stringify(valueOf(source));
      for (const target of targets) {
        expect(ALL).toContain(target);
        expect(text).toContain(JSON.stringify(target.split('/')[2]));
      }
    }
    // Control: the closure of a repository is deep enough to exercise transitive references.
    expect(sorted(closure(['/repositories/r-blog']))).toEqual([
      '/cloudProviders/cp-hetzner',
      '/clusters/cl-main',
      '/datastores/ds-local',
      '/datastores/ds-rbd',
      '/machines/m-anchor',
      '/machines/m-ctl',
      '/repositories/r-blog',
    ]);
  });
});

describe('the contract', () => {
  it('has machine-plane and config-plane commands', () => {
    expect(COMMANDS.filter((command) => command.plane === 'machine').length).toBeGreaterThan(0);
    expect(COMMANDS.filter((command) => command.plane === 'config').length).toBeGreaterThan(0);
  });

  it('every kind a machine or config command declares is classified', () => {
    const unclassified = new Set<string>();
    for (const command of COMMANDS) {
      const kinds = [
        ...command.positionals.map((positional) => positional.kind as string),
        ...command.options.flatMap((option) => (option.kinds ?? []) as string[]),
      ];
      for (const kind of kinds) {
        if (!modelOf(kind) && !NON_CONFIG_KINDS.has(kind)) {
          unclassified.add(`${command.pathKey}: ${kind}`);
        }
      }
    }
    expect([...unclassified]).toEqual([]);
  });

  it('a command whose rule reads no resources declares no resource param', () => {
    const offenders = COMMANDS.filter((command) => {
      const rule = sliceRuleFor(command);
      return (
        rule.kind === 'leaves' &&
        !rule.resources &&
        buildRequest(command, plainNames).named.length > 0
      );
    }).map((command) => command.pathKey);
    expect(offenders).toEqual([]);
  });
});

describe.each(COMMANDS.map((command) => [command.pathKey, command] as const))(
  'slice coverage: %s',
  (_pathKey, command) => {
    for (const [label, naming] of [
      ['named entries', plainNames],
      ['refs placed on a machine', machinePlaced],
      ['refs placed on a cluster', clusterPlaced],
    ] as const) {
      it(`covers ${label} and their references`, () => {
        const { request, named } = buildRequest(command, naming);
        const slice = resolveSlice(command, request, sections);
        const rule = sliceRuleFor(command);
        expect(slice.whole).toBe(rule.kind === 'whole');
        expect(slice.pointers).toEqual(expectedSlice(command, named));
        if (rule.kind === 'leaves' && rule.resources) {
          for (const pointer of named) expect(slice.pointers).toContain(pointer);
        }
        expect(missingSlicePointers(command, request, slice.pointers)).toEqual([]);
      });
    }

    it('carries a named resource absent from the document', () => {
      const { request, named } = buildRequest(command, absentNames);
      const slice = resolveSlice(command, request, sections);
      const rule = sliceRuleFor(command);
      if (rule.kind === 'leaves' && rule.resources) {
        for (const pointer of named) {
          expect(ALL).not.toContain(pointer);
          expect(slice.pointers).toContain(pointer);
        }
      }
      expect(slice.pointers).toEqual(expectedSlice(command, named));
      expect(missingSlicePointers(command, request, slice.pointers)).toEqual([]);
    });
  }
);

describe('fail closed', () => {
  const seeded = COMMANDS.filter((command) => {
    const rule = sliceRuleFor(command);
    return (
      rule.kind === 'leaves' && rule.resources && buildRequest(command, plainNames).named.length > 0
    );
  });

  it('every resource family is named by at least one seeded machine-plane command', () => {
    const families = new Set<string>();
    for (const command of seeded.filter((entry) => entry.plane === 'machine')) {
      for (const pointer of buildRequest(command, plainNames).named) {
        families.add(pointer.split('/')[1]);
      }
    }
    expect(sorted(families)).toEqual(sorted(RESOURCE_SECTIONS));
  });

  it.each(seeded.map((command) => [command.pathKey, command] as const))(
    '%s refuses a slice missing any one named pointer',
    (_pathKey, command) => {
      for (const naming of [plainNames, machinePlaced, clusterPlaced, absentNames]) {
        const { request, named } = buildRequest(command, naming);
        const slice = resolveSlice(command, request, sections);
        for (const pointer of named) {
          const cut = slice.pointers.filter((leaf) => leaf !== pointer);
          expect(missingSlicePointers(command, request, cut)).toEqual([pointer]);
        }
      }
    }
  );

  it('control: a resolver that dropped absent seeds would be caught', () => {
    const command = COMMANDS.find((entry) => entry.pathKey === 'machine infra push');
    if (!command) throw new Error('no contract command machine infra push');
    const request: SliceRequest = {
      pathKey: command.pathKey,
      params: {},
      positionals: { machine: 'ghost-machine' },
    };
    const slice = resolveRule(sliceRuleFor(command), command, request, sections);
    expect(ALL).not.toContain('/machines/ghost-machine');
    expect(slice.pointers).toContain('/machines/ghost-machine');
    // The same slice with only the leaves present in the document, as a resolver dropping
    // absent seeds would cut it, is refused naming the pointer.
    const present = new Set(ALL);
    const presentOnly = slice.pointers.filter((pointer) => present.has(pointer));
    expect(missingSlicePointers(command, request, presentOnly)).toEqual([
      '/machines/ghost-machine',
    ]);
    // And the coverage oracle rejects it: the expected slice carries the absent pointer.
    expect(presentOnly).not.toEqual(expectedSlice(command, ['/machines/ghost-machine']));
  });
});

/** The seeding of refs, places and targets, named explicitly beside the sweep above. */
describe('ref, place and target seeding', () => {
  const commandOf = (pathKey: string) => {
    const entry = COMMANDS.find((command) => command.pathKey === pathKey);
    if (!entry) throw new Error(`no contract command ${pathKey}`);
    return entry;
  };

  it('the artifact-ref and target kinds are declared by these commands', () => {
    const declaring = COMMANDS.filter((command) =>
      command.positionals.some((p) => p.kind === 'artifact-ref' || p.kind === 'target')
    ).map((command) => command.pathKey);
    expect(sorted(declaring)).toEqual([
      'backup list',
      'backup restore',
      'term connect',
      'vscode connect',
      'vscode serve status',
      'vscode serve stop',
    ]);
  });

  it('repo up with a cluster place carries the cluster and what it references', () => {
    const command = commandOf('repo up');
    const slice = resolveSlice(
      command,
      { pathKey: command.pathKey, params: {}, positionals: { ref: 'r-shop@cl-main' } },
      sections
    );
    expect(slice.pointers).toEqual(
      expect.arrayContaining([
        '/clusters/cl-main',
        '/cloudProviders/cp-hetzner',
        '/machines/m-ctl',
        '/machines/cl-main',
        '/repositories/r-shop',
        '/machines/m-app',
      ])
    );
  });

  it('backup restore with --machine still carries the repository its artifact ref names', () => {
    const command = commandOf('backup restore');
    const request: SliceRequest = {
      pathKey: command.pathKey,
      params: { machine: 'm-app' },
      positionals: { 'artifact-ref': 'r-blog@m-free' },
    };
    const slice = resolveSlice(command, request, sections);
    expect(slice.pointers).toEqual(
      expect.arrayContaining(['/repositories/r-blog', '/datastores/ds-rbd', '/machines/m-free'])
    );
    const cut = slice.pointers.filter((leaf) => leaf !== '/repositories/r-blog');
    expect(missingSlicePointers(command, request, cut)).toEqual(['/repositories/r-blog']);
  });

  it('a term connect target is refused when its slice lacks the entry it names', () => {
    const command = commandOf('term connect');
    for (const target of ['m-ctl', 'cl-main', 'r-blog']) {
      const request: SliceRequest = {
        pathKey: command.pathKey,
        params: {},
        positionals: { target },
      };
      const slice = resolveSlice(command, request, sections);
      const present = pointersNamed('target', target).find((p) => ALL.includes(p)) as string;
      const cut = slice.pointers.filter((leaf) => leaf !== present);
      expect(missingSlicePointers(command, request, cut)).toEqual([present]);
    }
  });
});
