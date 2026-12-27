import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { describe, expect, it } from 'vitest';
import {
  type ReconcileDeps,
  reconcileState,
  verifyRoutingHint,
} from '../config/config-reconcile.js';
import type { DeletedEntry } from '../repo/deleted-contract.js';

const GRAND = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FORK = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function baseConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-000000000000',
    version: 4,
    resources: {
      machines: {
        'web-1': { ip: '10.0.0.1', user: 'deploy' },
        'web-2': { ip: '10.0.0.2', user: 'deploy' },
      },
      repositories: {
        shop: {
          grand: 'main',
          tags: {
            main: { repositoryGuid: GRAND },
            test: { repositoryGuid: FORK, grandGuid: GRAND },
          },
        },
      },
    },
  };
}

function listWithRepo(guid: string, mounted = true): ListResult {
  return {
    repositories: [
      { name: guid, repo_name: 'shop:main', mounted, mount_path: `${WK_DATASTORE_PATH}/mounts/x` },
    ],
  } as unknown as ListResult;
}

function emptyList(): ListResult {
  return { repositories: [] } as unknown as ListResult;
}

function makeDeps(
  config: RdcConfig,
  statuses: Record<string, ListResult | Error | undefined>,
  opts: { dryRunResources?: boolean; deleted?: Record<string, DeletedEntry[] | Error> } = {}
): {
  deps: ReconcileDeps;
  written: () => RdcConfig;
  calls: { writeState: number; writeResources: number };
} {
  let current = config;
  const calls = { writeState: 0, writeResources: 0 };
  const deps: ReconcileDeps = {
    loadConfig: () => Promise.resolve(current),
    fetchStatus: (m) => {
      const s = statuses[m];
      if (s instanceof Error) return Promise.reject(s);
      return Promise.resolve(s ?? emptyList());
    },
    fetchDeleted: (m) => {
      const kept = opts.deleted?.[m] ?? [];
      return kept instanceof Error
        ? Promise.reject(kept)
        : Promise.resolve({ deleted: kept, error: null });
    },
    writeState: (updater) => {
      calls.writeState++;
      current = updater(current);
      return Promise.resolve();
    },
    writeResources: (updater) => {
      calls.writeResources++;
      // dryRunResources models the command's --dry-run wiring: the call is made but nothing is persisted.
      if (!opts.dryRunResources) current = updater(current);
      return Promise.resolve();
    },
  };
  return { deps, written: () => current, calls };
}

describe('reconcileState', () => {
  it('fills missing placement by matching the grand GUID on one machine', async () => {
    const { deps, written } = makeDeps(baseConfig(), {
      'web-1': listWithRepo(GRAND),
      'web-2': emptyList(),
    });
    const report = await reconcileState(deps);

    expect(report.placementsFilled).toEqual([
      { repository: 'shop', placement: { machine: 'web-1' } },
    ]);
    expect(report.conflicts).toHaveLength(0);
    expect(written().resources?.repositories?.shop.placement).toEqual({ machine: 'web-1' });
    expect(written().state?.machines?.['web-1']?.lastSeenAt).toBeDefined();
    expect(written().state?.reconciledAt).toBe(report.reconciledAt);
  });

  it('never overwrites a declared placement; reports a spec-vs-observed conflict', async () => {
    const config = baseConfig();
    config.resources!.repositories!.shop.placement = { machine: 'web-1' };
    const { deps, written } = makeDeps(config, {
      'web-1': emptyList(),
      'web-2': listWithRepo(GRAND), // observed on the WRONG machine
    });
    const report = await reconcileState(deps);

    expect(report.placementsFilled).toHaveLength(0);
    expect(report.conflicts).toHaveLength(1);
    expect(report.conflicts[0].kind).toBe('placement');
    expect(report.conflicts[0].message).toContain('web-2');
    // Declaration is untouched.
    expect(written().resources?.repositories?.shop.placement).toEqual({ machine: 'web-1' });
  });

  it('reports a duplicate conflict when a GUID is observed on two machines', async () => {
    const { deps } = makeDeps(baseConfig(), {
      'web-1': listWithRepo(GRAND),
      'web-2': listWithRepo(GRAND),
    });
    const report = await reconcileState(deps);

    expect(report.placementsFilled).toHaveLength(0);
    expect(report.conflicts).toHaveLength(1);
    expect(report.conflicts[0].kind).toBe('duplicate');
  });

  it('flags a duplicate when the declared machine holds a copy but strays exist elsewhere (R4)', async () => {
    const config = baseConfig();
    config.resources!.repositories!.shop.placement = { machine: 'web-1' };
    const { deps } = makeDeps(config, {
      'web-1': listWithRepo(GRAND), // the declared home DOES hold it…
      'web-2': listWithRepo(GRAND), // …and a stray copy is ALSO here.
    });
    const report = await reconcileState(deps);

    expect(report.placementsFilled).toHaveLength(0);
    expect(report.conflicts).toHaveLength(1);
    expect(report.conflicts[0].kind).toBe('duplicate');
    expect(report.conflicts[0].message).toContain('web-2');
    expect(report.conflicts[0].message).toContain('web-1');
  });

  it('records unreachable machines without failing the whole reconcile', async () => {
    const { deps } = makeDeps(baseConfig(), {
      'web-1': listWithRepo(GRAND),
      'web-2': new Error('ssh timeout'),
    });
    const report = await reconcileState(deps);

    expect(report.machinesSeen).toEqual(['web-1']);
    expect(report.machinesUnreachable).toEqual([{ machine: 'web-2', error: 'ssh timeout' }]);
    expect(report.placementsFilled).toHaveLength(1);
  });
});

const FORK_GUID = '44444444-4444-4444-8444-444444444444';

describe('reconcileState — --accept-observed (R5)', () => {
  it('rewrites unambiguous machine-arm drift via writeResources, never writeState', async () => {
    const config = baseConfig();
    config.resources!.repositories!.shop.placement = { machine: 'web-1' };
    const { deps, written, calls } = makeDeps(config, {
      'web-1': emptyList(),
      'web-2': listWithRepo(GRAND), // observed on exactly ONE machine, not the declared one
    });
    const report = await reconcileState(deps, { acceptObserved: true });

    expect(report.placementsAccepted).toEqual([{ repository: 'shop', from: 'web-1', to: 'web-2' }]);
    expect(report.conflicts).toHaveLength(0);
    // The declaration was rewritten…
    expect(written().resources?.repositories?.shop.placement).toEqual({ machine: 'web-2' });
    // …through the spec-half writer, exactly once.
    expect(calls.writeResources).toBe(1);
  });

  it('leaves duplicates as conflicts even under the flag (ambiguity never guesses)', async () => {
    const config = baseConfig();
    config.resources!.repositories!.shop.placement = { machine: 'web-1' };
    const { deps, calls } = makeDeps(config, {
      'web-1': listWithRepo(GRAND),
      'web-2': listWithRepo(GRAND), // declared-plus-stray duplicate
    });
    const report = await reconcileState(deps, { acceptObserved: true });

    expect(report.placementsAccepted).toHaveLength(0);
    expect(report.conflicts).toHaveLength(1);
    expect(report.conflicts[0].kind).toBe('duplicate');
    expect(calls.writeResources).toBe(0);
  });

  it.each([
    ['lives on the machine that the config names', { 'web-1': FORK_GUID }, 'web-1'],
    ['can be on a machine that does not answer', {}, 'not every machine answered'],
  ])('a fork that %s holds the whole family back, and is named', async (_what, on, words) => {
    const config = baseConfig();
    const shop = config.resources!.repositories!.shop;
    shop.placement = { machine: 'web-1' };
    shop.tags.apart = { repositoryGuid: FORK_GUID, grandGuid: GRAND, parentGuid: GRAND };
    const { deps, calls } = makeDeps(config, {
      'web-1': 'web-1' in on ? listWithRepo(FORK_GUID) : new Error('no route to host'),
      'web-2': listWithRepo(GRAND),
    });
    const report = await reconcileState(deps, { acceptObserved: true });
    expect(report.placementsAccepted).toEqual([]);
    expect(calls.writeResources).toBe(0);
    expect(report.conflicts).toHaveLength(1);
    expect(report.conflicts[0].message).toContain(`shop:apart (${words})`);
  });

  it('dry-run reports placementsAccepted but writes nothing', async () => {
    const config = baseConfig();
    config.resources!.repositories!.shop.placement = { machine: 'web-1' };
    const { deps, written, calls } = makeDeps(
      config,
      { 'web-1': emptyList(), 'web-2': listWithRepo(GRAND) },
      { dryRunResources: true }
    );
    const report = await reconcileState(deps, { acceptObserved: true });

    expect(report.placementsAccepted).toEqual([{ repository: 'shop', from: 'web-1', to: 'web-2' }]);
    // The writer was invoked but persisted nothing (command wires it to a no-op).
    expect(calls.writeResources).toBe(1);
    expect(written().resources?.repositories?.shop.placement).toEqual({ machine: 'web-1' });
  });

  it('does NOT rewrite drift without the flag; reports the conflict', async () => {
    const config = baseConfig();
    config.resources!.repositories!.shop.placement = { machine: 'web-1' };
    const { deps, written, calls } = makeDeps(config, {
      'web-1': emptyList(),
      'web-2': listWithRepo(GRAND),
    });
    const report = await reconcileState(deps);

    expect(report.placementsAccepted).toHaveLength(0);
    expect(report.conflicts).toHaveLength(1);
    expect(report.conflicts[0].kind).toBe('placement');
    expect(calls.writeResources).toBe(0);
    expect(written().resources?.repositories?.shop.placement).toEqual({ machine: 'web-1' });
  });
});

describe('reconcileState while a move is not complete', () => {
  type Place = 'here' | 'between' | 'there';
  /** The notes on web-1 of a move to web-2, for each member that lies aside there. */
  const notes = (step: string, app: Place, fork: Place): DeletedEntry[] => {
    const family = [
      { guid: GRAND, name: 'shop:main', place: app, command: null },
      { guid: FORK, name: 'shop:test', place: fork, command: null },
    ];
    const move = { to: 'web-2', step, keepSource: false, family, needs: [] };
    return family
      .filter(({ place }) => place !== 'here')
      .map(({ guid }) => ({ guid, move, movedTo: 'web-2' }) as unknown as DeletedEntry);
  };
  const having = (...guids: string[]): ListResult =>
    ({ repositories: guids.map((name) => ({ name, mounted: true })) }) as unknown as ListResult;
  const placed = (machine: string) => {
    const config = baseConfig();
    config.resources!.repositories!.shop.placement = { machine };
    return config;
  };
  const GO_ON = 'rdc repo migrate shop --to web-2';

  it.each([
    ['aside here, waits there', 'web-1', notes('decided', 'between', 'here'), [FORK], [], GO_ON],
    [
      'aside here, lives there',
      'web-1',
      notes('released', 'there', 'here'),
      [FORK],
      [GRAND],
      GO_ON,
    ],
    [
      'the config has the new place',
      'web-2',
      notes('started', 'there', 'here'),
      [FORK],
      [GRAND],
      GO_ON,
    ],
    ['the fork waits there', 'web-2', notes('decided', 'there', 'between'), [], [GRAND], GO_ON],
    [
      'the app was brought back alone',
      'web-1',
      notes('started', 'here', 'there'),
      [GRAND],
      [FORK],
      'rdc repo delete shop:test@web-2',
    ],
  ])(
    '%s: names the command, and changes no place',
    async (_what, place, kept, old, now, command) => {
      for (const acceptObserved of [false, true]) {
        const { deps, written, calls } = makeDeps(
          placed(place),
          { 'web-1': having(...old), 'web-2': having(...now) },
          { deleted: { 'web-1': kept } }
        );
        const report = await reconcileState(deps, { acceptObserved });
        expect(report.conflicts).toHaveLength(1);
        expect(report.conflicts[0]).toMatchObject({ kind: 'move', repository: 'shop' });
        expect(report.conflicts[0].message).toContain(command);
        expect(report.placementsAccepted).toEqual([]);
        expect(calls.writeResources).toBe(0);
        const { placement, tags } = written().resources!.repositories!.shop;
        expect(placement).toEqual({ machine: place });
        expect(Object.keys(tags)).toEqual(['main', 'test']);
        expect(written().resources).not.toHaveProperty('deletedRepositories');
      }
    }
  );

  it('a list that cannot be read changes nothing of what was said before', async () => {
    const { deps } = makeDeps(
      placed('web-1'),
      { 'web-1': emptyList(), 'web-2': listWithRepo(GRAND) },
      { deleted: { 'web-1': new Error('no route') } }
    );
    expect((await reconcileState(deps)).conflicts).toMatchObject([{ kind: 'placement' }]);
  });

  it('control: with everything in its place no machine is asked for what it keeps', async () => {
    const { deps } = makeDeps(placed('web-1'), {
      'web-1': having(GRAND, FORK),
      'web-2': emptyList(),
    });
    let asked = 0;
    deps.fetchDeleted = () => {
      asked += 1;
      return Promise.resolve({ deleted: [], error: null });
    };
    expect((await reconcileState(deps)).conflicts).toEqual([]);
    expect(asked).toBe(0);
  });
});

describe('verifyRoutingHint', () => {
  it('passes when the datastore is mounted on the hinted machine', () => {
    expect(
      verifyRoutingHint({
        datastore: 'ds-alpha',
        hintedMachine: 'prod-2',
        observedMountedOn: 'prod-2',
      })
    ).toEqual({ ok: true });
  });

  it('fails closed naming both sides and the fix', () => {
    const v = verifyRoutingHint({
      datastore: 'ds-alpha',
      hintedMachine: 'prod-2',
      observedMountedOn: null,
    });
    expect(v.ok).toBe(false);
    expect(v.error).toContain('ds-alpha');
    expect(v.error).toContain('prod-2');
    expect(v.error).toContain('rdc config reconcile');
  });
});

// PLAN-config-networkid-discovery T5: state.repos[*][*].networkId is rebuilt by GUID from `renet list all --json`, and on divergence the machine wins (D4(a)).
describe('reconcileState network IDs', () => {
  function listWithIds(entries: { guid: string; networkId?: number }[]): ListResult {
    return {
      repositories: entries.map((e) => ({
        name: e.guid,
        mounted: false,
        ...(e.networkId !== undefined && { network_id: e.networkId }),
      })),
    } as unknown as ListResult;
  }

  function withPlacement(cfg: RdcConfig, machine: string): RdcConfig {
    const shop = cfg.resources?.repositories?.shop;
    if (!shop) throw new Error('fixture lost shop');
    return {
      ...cfg,
      resources: {
        ...cfg.resources,
        repositories: { shop: { ...shop, placement: { machine } } },
      },
    };
  }

  it('rebuilds a missing network ID by GUID, per tag', async () => {
    const { deps, written } = makeDeps(withPlacement(baseConfig(), 'web-1'), {
      'web-1': listWithIds([
        { guid: GRAND, networkId: 2880 },
        { guid: FORK, networkId: 2944 },
      ]),
    });
    const report = await reconcileState(deps);
    expect(report.networkIdsRebuilt).toEqual([
      { repository: 'shop:main', networkId: 2880, machine: 'web-1' },
      { repository: 'shop:test', networkId: 2944, machine: 'web-1' },
    ]);
    expect(report.networkIdsDiverged).toEqual([]);
    expect(written().state?.repos?.shop?.main?.networkId).toBe(2880);
    expect(written().state?.repos?.shop?.test?.networkId).toBe(2944);
  });

  it('on divergence the machine wins, sibling runtime keys survive, and the old ID is reported', async () => {
    const cfg = withPlacement(baseConfig(), 'web-1');
    cfg.state = { repos: { shop: { main: { networkId: 2816, registryPort: 5001 } } } };
    const { deps, written } = makeDeps(cfg, {
      'web-1': listWithIds([{ guid: GRAND, networkId: 2880 }]),
    });
    const report = await reconcileState(deps);
    expect(report.networkIdsDiverged).toEqual([
      { repository: 'shop:main', networkId: 2880, machine: 'web-1', previous: 2816 },
    ]);
    expect(written().state?.repos?.shop?.main).toEqual({ networkId: 2880, registryPort: 5001 });
  });

  it('leaves a matching ID untouched and reports nothing', async () => {
    const cfg = withPlacement(baseConfig(), 'web-1');
    cfg.state = { repos: { shop: { main: { networkId: 2880 } } } };
    const { deps } = makeDeps(cfg, { 'web-1': listWithIds([{ guid: GRAND, networkId: 2880 }]) });
    const report = await reconcileState(deps);
    expect(report.networkIdsRebuilt).toEqual([]);
    expect(report.networkIdsDiverged).toEqual([]);
  });

  it('prefers the declared machine copy when the GUID carries different IDs on two machines', async () => {
    const { deps, written } = makeDeps(withPlacement(baseConfig(), 'web-2'), {
      'web-1': listWithIds([{ guid: GRAND, networkId: 2816 }]),
      'web-2': listWithIds([{ guid: GRAND, networkId: 3008 }]),
    });
    await reconcileState(deps);
    expect(written().state?.repos?.shop?.main?.networkId).toBe(3008);
  });

  it('reports a conflict and writes nothing when no declared copy settles differing IDs', async () => {
    const { deps, written } = makeDeps(baseConfig(), {
      'web-1': listWithIds([{ guid: GRAND, networkId: 2816 }]),
      'web-2': listWithIds([{ guid: GRAND, networkId: 3008 }]),
    });
    const report = await reconcileState(deps);
    expect(
      report.conflicts.some((c) => c.kind === 'network-id' && c.repository === 'shop:main')
    ).toBe(true);
    expect(written().state?.repos?.shop?.main?.networkId).toBeUndefined();
  });

  it('rebuilds a fork tag by its own GUID while a never-up sibling stays unresolved', async () => {
    const { deps, written } = makeDeps(withPlacement(baseConfig(), 'web-1'), {
      'web-1': listWithIds([{ guid: GRAND }, { guid: FORK, networkId: 2944 }]),
    });
    const report = await reconcileState(deps);
    expect(report.networkIdsRebuilt).toEqual([
      { repository: 'shop:test', networkId: 2944, machine: 'web-1' },
    ]);
    expect(written().state?.repos?.shop?.main?.networkId).toBeUndefined();
  });

  it('leaves a tag whose GUID is absent from every machine unresolved', async () => {
    const { deps } = makeDeps(withPlacement(baseConfig(), 'web-1'), {
      'web-1': listWithIds([{ guid: GRAND, networkId: 2880 }]),
    });
    const report = await reconcileState(deps);
    expect(report.networkIdsRebuilt.map((r) => r.repository)).toEqual(['shop:main']);
  });

  it('skips a repo whose mirror records no ID', async () => {
    const { deps, written } = makeDeps(withPlacement(baseConfig(), 'web-1'), {
      'web-1': listWithIds([{ guid: GRAND }]),
    });
    const report = await reconcileState(deps);
    expect(report.networkIdsRebuilt).toEqual([]);
    expect(written().state?.repos).toBeUndefined();
  });
});
