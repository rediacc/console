import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// PLAN-config-networkid-discovery T3: a synced ID beats discovery, a discovered ID beats allocation, a definite absence is allocated by renet in the job (network_id auto, PLAN-detached-jobs section 14), an unreachable machine fails closed, and a mismatch adopts the persisted ID.

const GUID = '11111111-1111-1111-1111-111111111111';

const h = vi.hoisted(() => ({
  /** Per-function canned results; a missing entry means the call fails. */
  responses: {} as Record<string, { success: boolean; stdout?: string }>,
  calls: [] as { functionName: string; machineName: string; datastore?: string }[],
  requestNetworkIdAuto: vi.fn(),
}));

vi.mock('../../executor/executor-factory.js', () => ({
  requestNetworkIdAuto: h.requestNetworkIdAuto,
  getExecutor: () => ({
    execute: vi.fn((opts: { functionName: string; machineName: string; datastore?: string }) => {
      h.calls.push({
        functionName: opts.functionName,
        machineName: opts.machineName,
        datastore: opts.datastore,
      });
      const r = h.responses[opts.functionName] ?? { success: false };
      return Promise.resolve({ exitCode: r.success ? 0 : 1, durationMs: 1, ...r });
    }),
  }),
}));

function listing(entries: { name: string; network_id?: number }[]): string {
  return JSON.stringify(entries);
}

function used(ids: number[]): string {
  return JSON.stringify(ids.map((network_id) => ({ kind: 'repo', name: 'x', network_id })));
}

beforeEach(() => {
  h.responses = {};
  h.calls = [];
  h.requestNetworkIdAuto.mockClear();
});

describe('resolveMissingNetworkId', () => {
  it('returns the machine persisted ID without allocating (N1b)', async () => {
    h.responses.repository_list = {
      success: true,
      stdout: listing([
        { name: 'other', network_id: 2816 },
        { name: GUID, network_id: 2880 },
      ]),
    };
    const { resolveMissingNetworkId } = await import('../network-id-discovery.js');
    const id = await resolveMissingNetworkId({
      repository: 'y',
      repoGuid: GUID,
      target: { machine: 'm' },
    });
    expect(id).toBe(2880);
    expect(h.calls.map((c) => c.functionName)).toEqual(['repository_list']);
  });

  it('hands a definite absence to renet as network_id auto, with no network_used probe', async () => {
    h.responses.repository_list = {
      success: true,
      stdout: listing([{ name: 'other', network_id: 2816 }]),
    };
    h.responses.network_used = { success: true, stdout: used([2816, 2880, 4032]) };
    const { resolveMissingNetworkId, NETWORK_ID_AUTO } = await import('../network-id-discovery.js');
    const id = await resolveMissingNetworkId({
      repository: 'z',
      repoGuid: GUID,
      target: { machine: 'm' },
    });
    expect(id).toBe(NETWORK_ID_AUTO);
    expect(h.calls.map((c) => c.functionName)).toEqual(['repository_list']);
  });

  it('hands a kubernetes-placed repo to renet without any machine call', async () => {
    const { resolveMissingNetworkId, NETWORK_ID_AUTO } = await import('../network-id-discovery.js');
    const id = await resolveMissingNetworkId({
      repository: 'k',
      repoGuid: GUID,
      target: { machine: 'cp', kubeCluster: 'c1' },
    });
    expect(id).toBe(NETWORK_ID_AUTO);
    expect(h.calls).toEqual([]);
  });

  it('fails closed on an unreachable machine and never allocates (N6, D6(a))', async () => {
    const { resolveMissingNetworkId, NetworkIdUndiscoverableError } = await import(
      '../network-id-discovery.js'
    );
    await expect(
      resolveMissingNetworkId({
        repository: 'y',
        repoGuid: GUID,
        target: { machine: 'm' },
      })
    ).rejects.toBeInstanceOf(NetworkIdUndiscoverableError);
  });

  it('hands a present never-up fork with no recorded ID to renet as network_id auto', async () => {
    h.responses.repository_list = {
      success: true,
      stdout: JSON.stringify([{ name: GUID, is_fork: true, grand_guid: 'g' }]),
    };
    const { resolveMissingNetworkId, NETWORK_ID_AUTO } = await import('../network-id-discovery.js');
    const id = await resolveMissingNetworkId({
      repository: 'mail:pre',
      repoGuid: GUID,
      target: { machine: 'm' },
    });
    expect(id).toBe(NETWORK_ID_AUTO);
  });

  it('fails closed with a not-recorded message when a present non-fork records no ID', async () => {
    h.responses.repository_list = { success: true, stdout: listing([{ name: GUID }]) };
    const { resolveMissingNetworkId, NetworkIdNotRecordedError } = await import(
      '../network-id-discovery.js'
    );
    await expect(
      resolveMissingNetworkId({
        repository: 'y',
        repoGuid: GUID,
        target: { machine: 'm' },
      })
    ).rejects.toBeInstanceOf(NetworkIdNotRecordedError);
  });

  it('probes the named datastore the repo lives on', async () => {
    h.responses.repository_list = {
      success: true,
      stdout: listing([{ name: GUID, network_id: 2944 }]),
    };
    const { resolveMissingNetworkId } = await import('../network-id-discovery.js');
    await resolveMissingNetworkId({
      repository: 'y',
      repoGuid: GUID,
      target: { machine: 'm', datastore: `${WK_DATASTORE_PATH}/datastores/fast` },
    });
    expect(h.calls[0].datastore).toBe(`${WK_DATASTORE_PATH}/datastores/fast`);
  });
});

describe('ensureRepositoryNetworkId', () => {
  it('a synced local ID wins and makes no machine call (N1a)', async () => {
    const { configService } = await import('../config-resources.js');
    const keySpy = vi.spyOn(configService, 'getRepositoryKey').mockResolvedValue('y');
    const stateSpy = vi.spyOn(configService, 'getResourceState').mockResolvedValue({
      getRepositories: () => ({ y: { repositoryGuid: GUID, networkId: 2880 } }),
    } as never);
    const { ensureRepositoryNetworkId } = await import('../network-id-discovery.js');
    expect(await ensureRepositoryNetworkId('y', { machine: 'm' })).toBe(2880);
    expect(h.calls).toEqual([]);
    keySpy.mockRestore();
    stateSpy.mockRestore();
  });

  it('a definite absence asks the next job for network_id auto, returns 0 and records nothing', async () => {
    h.responses.repository_list = { success: true, stdout: listing([{ name: 'other' }]) };
    const setRepositories = vi.fn();
    const { configService } = await import('../config-resources.js');
    const keySpy = vi.spyOn(configService, 'getRepositoryKey').mockResolvedValue('y:dev');
    const stateSpy = vi.spyOn(configService, 'getResourceState').mockResolvedValue({
      getRepositories: () => ({ 'y:dev': { repositoryGuid: GUID } }),
      setRepositories,
    } as never);
    const { ensureRepositoryNetworkId } = await import('../network-id-discovery.js');
    expect(await ensureRepositoryNetworkId('y:dev', { machine: 'm' })).toBe(0);
    expect(h.requestNetworkIdAuto).toHaveBeenCalledWith({
      machine: 'm',
      aliases: ['y:dev', 'y:dev', GUID],
      repoGuid: GUID,
      repoName: 'y',
      recordAs: 'y:dev',
    });
    expect(h.calls.map((c) => c.functionName)).toEqual(['repository_list']);
    expect(setRepositories).not.toHaveBeenCalled();
    keySpy.mockRestore();
    stateSpy.mockRestore();
  });
});

describe('network-ID conflicts', () => {
  const inUse = JSON.stringify({
    holder: { kind: 'repo', name: 'x-guid', datastore: WK_DATASTORE_PATH },
    code: 'network_id_in_use',
    message: 'held',
    network_id: 2880,
  });

  it('parses the renet refusal from stderr, prefixed or not', async () => {
    const { parseNetworkIdConflict } = await import('../network-id-discovery.js');
    expect(parseNetworkIdConflict({ stderr: `noise\n${inUse}\n` })).toEqual({
      code: 'network_id_in_use',
      networkId: 2880,
      holder: { kind: 'repo', name: 'x-guid', datastore: WK_DATASTORE_PATH },
    });
    expect(parseNetworkIdConflict({ stderr: `[relay] ${inUse}` })?.code).toBe('network_id_in_use');
    expect(parseNetworkIdConflict({ stderr: 'renet exited with code 1' })).toBeUndefined();
  });

  it('a mismatch adopts the persisted ID without allocating', async () => {
    const { nextNetworkIdAfterConflict } = await import('../network-id-discovery.js');
    const allocate = vi.fn();
    const id = await nextNetworkIdAfterConflict(
      { code: 'network_id_mismatch', networkId: 2816, persistedNetworkId: 2880 },
      { machine: 'm' },
      allocate
    );
    expect(id).toBe(2880);
    expect(allocate).not.toHaveBeenCalled();
  });

  it.each([
    ['the call fails', { success: false }],
    ['the call says nothing', { success: true, stdout: '' }],
    ['the answer is no list', { success: true, stdout: '{"error":"no datastore"}' }],
  ])('a machine that does not say its numbers is no empty machine: %s', async (_what, answer) => {
    h.responses.network_used = answer;
    const { targetFloor } = await import('../network-id-discovery.js');
    await expect(targetFloor({ machine: 'm' })).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      exitCode: 6,
      retryable: true,
      next: { options: [{ run: 'rdc machine health m' }] },
    });
  });

  it('a machine that says it uses none has answered', async () => {
    h.responses.network_used = { success: true, stdout: '[]' };
    const { targetFloor } = await import('../network-id-discovery.js');
    await expect(targetFloor({ machine: 'm' })).resolves.toEqual([]);
  });

  it('after a refusal nothing is tried again on a machine that does not say its numbers', async () => {
    const { nextNetworkIdAfterConflict } = await import('../network-id-discovery.js');
    const allocate = vi.fn();
    const id = await nextNetworkIdAfterConflict(
      { code: 'network_id_in_use', networkId: 2880 },
      { machine: 'm' },
      allocate
    );
    expect(id).toBeUndefined();
    expect(allocate).not.toHaveBeenCalled();
  });

  it('an ID in use allocates past the holder and the machine used set', async () => {
    h.responses.network_used = { success: true, stdout: used([2816]) };
    const { nextNetworkIdAfterConflict } = await import('../network-id-discovery.js');
    const allocate = vi.fn(() => Promise.resolve(2944));
    await nextNetworkIdAfterConflict(
      { code: 'network_id_in_use', networkId: 2880 },
      { machine: 'm' },
      allocate
    );
    expect(allocate).toHaveBeenCalledWith([2816, 2880]);
  });

  function refusal(networkId: number): string {
    return JSON.stringify({ code: 'network_id_in_use', message: 'held', network_id: networkId });
  }

  async function withRepoState(
    body: (setRepositories: ReturnType<typeof vi.fn>) => Promise<void>
  ): Promise<void> {
    h.responses.network_used = { success: true, stdout: '[]' };
    const { configService } = await import('../config-resources.js');
    const keySpy = vi.spyOn(configService, 'getRepositoryKey').mockResolvedValue('z');
    const setRepositories = vi.fn();
    const stateSpy = vi.spyOn(configService, 'getResourceState').mockResolvedValue({
      getRepositories: () => ({ z: { repositoryGuid: GUID, networkId: 2880 } }),
      setRepositories,
    } as never);
    try {
      await body(setRepositories);
    } finally {
      keySpy.mockRestore();
      stateSpy.mockRestore();
    }
  }

  // The allocator hands out the first multiple of 64 above everything in the floor.
  const allocateAbove = (floor: number[]): Promise<number> =>
    Promise.resolve(Math.max(0, ...floor) + 64);

  const NEW = { repoKey: 'z', guid: GUID, target: { machine: 'm' } };
  const refused = (stderr: string, more: object = {}) => ({
    ...{ success: false, exitCode: 17, durationMs: 1, stderr },
    ...more,
  });
  const taken = (id: number, holder?: object) =>
    refused(JSON.stringify({ code: 'network_id_in_use', message: 'x', network_id: id, holder }));
  const good = { success: true, exitCode: 0, durationMs: 1 };

  it('something new goes past every ID that the machine refuses, and its entry has the last one', async () => {
    const { startWithFreeNetworkId } = await import('../network-id-discovery.js');
    await withRepoState(async (setRepositories) => {
      const run = vi
        .fn()
        .mockResolvedValueOnce(refused(refusal(2816)))
        .mockResolvedValueOnce(refused(refusal(2880)))
        .mockResolvedValueOnce(good);
      const result = await startWithFreeNetworkId(NEW, run, allocateAbove);
      expect(run.mock.calls.map((c) => c[0])).toEqual([undefined, 2880, 2944]);
      expect(setRepositories).toHaveBeenLastCalledWith({
        z: { repositoryGuid: GUID, networkId: 2944 },
      });
      expect(result).toMatchObject({ success: true, networkId: 2944 });
    });
  });

  it('it stops at the attempt cap with the last refusal, in words', async () => {
    const { startWithFreeNetworkId, sayNetworkIdTaken, MAX_NETWORK_ID_ATTEMPTS } = await import(
      '../network-id-discovery.js'
    );
    await withRepoState(async () => {
      let next = 2816;
      const run = vi.fn(() => {
        next += 64;
        return Promise.resolve(taken(next - 64, { kind: 'repo', name: 'other', datastore: '' }));
      });
      const result = await startWithFreeNetworkId(NEW, run, allocateAbove);
      expect(run).toHaveBeenCalledTimes(MAX_NETWORK_ID_ATTEMPTS);
      const { error } = sayNetworkIdTaken(result, NEW);
      expect(error).toContain('repo other');
      expect(error).not.toContain('{');
    });
  });

  it.each([
    ['the app itself has it', taken(2816, { kind: 'repo', name: GUID.toUpperCase() })],
    ['there was a job, whose steps are owed', { ...taken(2816), jobId: 'j1' }],
    [
      'the ID is another one than the app had',
      refused('{"code":"network_id_mismatch","network_id":2816,"persisted_network_id":2880}'),
    ],
    ['it is no refusal of an ID', refused('disk full')],
  ])('it does not start again when %s', async (_why, answer) => {
    const { startWithFreeNetworkId } = await import('../network-id-discovery.js');
    // Another number could be had, so only the answer itself keeps it from a second start.
    await withRepoState(async (setRepositories) => {
      const run = vi.fn().mockResolvedValue(answer);
      expect(await startWithFreeNetworkId(NEW, run, allocateAbove)).toBe(answer);
      expect(run).toHaveBeenCalledTimes(1);
      expect(setRepositories).not.toHaveBeenCalled();
    });
  });

  it.each([
    [{ kind: 'repo', name: 'shop' }, 'repo shop'],
    [{ kind: 'job', name: 'j18-ab' }, 'a running job (j18-ab)'],
    [{ kind: 'job', name: '' }, 'a running job'],
    [{ kind: 'grant', name: '/mnt/x' }, 'limits or rights that belong to /mnt/x'],
    [{ kind: 'grant' }, 'limits or rights of another repository'],
    [{ kind: 'something', name: 'else' }, 'something else'],
    [{ kind: 'something' }, 'something else on the machine'],
    [undefined, 'something else on the machine'],
  ])('the holder %j is %s, and the start goes on with the next ID', async (holder, words) => {
    const { holderWords, parseNetworkIdConflict, startWithFreeNetworkId } = await import(
      '../network-id-discovery.js'
    );
    const refusedOnce = taken(2816, holder);
    const conflict = parseNetworkIdConflict(refusedOnce);
    expect(conflict && holderWords(conflict)).toBe(words);
    await withRepoState(async () => {
      const run = vi.fn().mockResolvedValueOnce(refusedOnce).mockResolvedValueOnce(good);
      expect(await startWithFreeNetworkId(NEW, run, allocateAbove)).toMatchObject({
        success: true,
      });
    });
  });
});

describe('the text of a refused start', () => {
  const said = async (holder: object | undefined, message: string) => {
    const { networkIdConflictMessage, parseNetworkIdConflict } = await import(
      '../network-id-discovery.js'
    );
    const stderr = JSON.stringify({ code: 'network_id_in_use', message, network_id: 2816, holder });
    const conflict = parseNetworkIdConflict({ stderr });
    if (!conflict) throw new Error('no conflict');
    return networkIdConflictMessage(conflict, 'shop', 'm1');
  };
  const HUB = 'shop was not started: the environment of a hub user runs on its network 2816.';
  const OLD = 'network ID 2816 is in use (holder: hub-user alice, datastore /mnt/x/hub/alice)';

  it('for a hub user it is that of the machine', async () => {
    expect(await said({ kind: 'hub-user', name: '', datastore: '' }, HUB)).toBe(HUB);
  });

  it.each([
    ['names the user', { kind: 'hub-user', name: 'alice', datastore: '/mnt/x/hub/alice' }, OLD],
    ['names the user in one place', { kind: 'hub-user', name: 'alice' }, HUB],
    ['was read without the name', { kind: 'hub-user', name: '' }, OLD.replace(' alice', '')],
    ['has no sentence', { kind: 'hub-user', name: '' }, ''],
  ])('an older renet that %s: rdc has a sentence of its own', async (_what, holder, message) => {
    const text = await said(holder, message);
    expect(text).toMatch(/"shop" was not started: the environment of a hub user .* network 2816/);
    expect(text).toContain('dashboard of the hub');
    expect(text).not.toMatch(/alice|reconcile/);
  });

  it.each([
    [{ kind: 'repo', name: 'mail' }, 'repo mail'],
    [{ kind: 'job', name: 'j1' }, 'a running job (j1)'],
    [{ kind: 'grant', name: '/mnt/x' }, 'limits or rights that belong to /mnt/x'],
    [{ kind: 'unit', name: 'u' }, 'unit u'],
    [undefined, 'something else on the machine'],
  ])('the holder %j keeps its text', async (holder, words) => {
    expect(await said(holder, HUB)).toBe(
      `Network ID 2816 for repository "shop" is already held by ${words} on machine "m1". Run \`rdc config reconcile\` to adopt the IDs the machine records.`
    );
  });

  it('something new is told of a hub user without the name', async () => {
    const { sayNetworkIdTaken } = await import('../network-id-discovery.js');
    const holder = { kind: 'hub-user', name: 'alice', datastore: '' };
    const stderr = JSON.stringify({
      code: 'network_id_in_use',
      message: OLD,
      network_id: 2816,
      holder,
    });
    const failed = { success: false, exitCode: 17, durationMs: 1, stderr };
    const { error } = sayNetworkIdTaken(failed, {
      repoKey: 'shop:new',
      guid: 'g',
      target: { machine: 'm1' },
    });
    expect(error).toContain('by the environment of a hub user');
    expect(error).not.toContain('alice');
  });
});

describe('parseNetworkUsed', () => {
  it('reads the claims line and tolerates log noise', async () => {
    const { parseNetworkUsed } = await import('../network-id-discovery.js');
    expect(parseNetworkUsed(`info line\n${used([2816, 2880])}\n`)).toEqual([2816, 2880]);
    expect(parseNetworkUsed('[]')).toEqual([]);
    expect(parseNetworkUsed('no json')).toBeUndefined();
  });
});
