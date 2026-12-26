import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installJobDeps } from './job-deps.js';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const mockGetDatastore = vi.hoisted(() => vi.fn());
const mockListDatastoreState = vi.hoisted(() => vi.fn());
const mockSetDatastoreState = vi.hoisted(() => vi.fn());
const mockForgetDatastore = vi.hoisted(() => vi.fn());
const mockRequireHost = vi.hoisted(() => vi.fn());

vi.mock('../../services/config/config-datastores.js', () => ({
  assertCreatableName: vi.fn(),
  at: (state: Record<string, unknown>, ref: string) => state[ref],
  forgetDatastore: mockForgetDatastore,
  getDatastore: mockGetDatastore,
  listDatastoreState: mockListDatastoreState,
  listDatastores: vi.fn().mockResolvedValue({}),
  parseDatastoreRef: (ref: string) => {
    const [name, tag] = ref.split(':');
    return { name, tag };
  },
  recordDatastore: vi.fn(),
  reposInDatastore: vi.fn().mockResolvedValue([]),
  requireDatastoreHost: mockRequireHost,
  setDatastoreState: mockSetDatastoreState,
}));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getCurrent: vi.fn().mockResolvedValue({}) },
}));

const mockExecute = vi.hoisted(() => vi.fn());
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: mockExecute }),
}));

vi.mock('../../services/executor/local-executor.js', () => ({
  parseCapturedJson: (raw: string) => JSON.parse(raw),
}));

vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn().mockResolvedValue(undefined),
  CMD: { DATASTORE_ATTACH: 'datastore attach', DATASTORE_DETACH: 'datastore detach' },
}));

vi.mock('../_validate.js', () => ({ assertMachineExists: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../utils/prompt.js', () => ({ askConfirm: vi.fn().mockResolvedValue(true) }));

const mockWarn = vi.hoisted(() => vi.fn());
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: mockWarn, print: vi.fn() },
}));

const mockResolveCsi = vi.hoisted(() => vi.fn());
const mockEnableCsi = vi.hoisted(() => vi.fn());
vi.mock('../../services/cluster/csi-worker-enable.js', () => ({
  resolveWorkerCsi: mockResolveCsi,
  enableCsiOnWorker: mockEnableCsi,
}));

const mockGetCluster = vi.hoisted(() => vi.fn());
vi.mock('../../services/config/config-cluster-ops.js', () => ({ getCluster: mockGetCluster }));

vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return {
    ...actual,
    getOutputFormat: () => 'table',
    handleError: (e: unknown) => {
      throw e;
    },
  };
});

/**
 * `rdc datastore attach` on a cluster datastore: the client-side CSI hops (W4) and the paths around them.
 * Review findings ea51eccb.1 (a pending attach skipped the hops silently) and .3 (a cluster lookup
 * failure refused the attach).
 */
const { registerDatastoreCommands } = await import('../datastore.js');

async function run(...argv: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerDatastoreCommands(program);
  await program.parseAsync(['node', 'rdc', 'datastore', ...argv]);
}
const runAttach = () => run('attach', 'tier1', '--to', 'agent-1');

const attachParams = () =>
  mockExecute.mock.calls.map((c) => c[0]).find((c) => c.functionName === 'datastore_attach')
    ?.params;

let restoreJobDeps: () => void;
beforeEach(() => {
  vi.clearAllMocks();
  // clearAllMocks keeps implementations; a test that rejects the lookup must not leak it into the next one.
  mockGetCluster.mockReset();
  restoreJobDeps = installJobDeps((options) => mockExecute(options));
  mockGetDatastore.mockResolvedValue({ name: 'tier1', cluster: 'prod' });
  mockListDatastoreState.mockResolvedValue({});
  mockSetDatastoreState.mockResolvedValue(undefined);
  mockResolveCsi.mockResolvedValue(true);
  mockEnableCsi.mockResolvedValue({ enabled: true });
  mockExecute.mockResolvedValue({ success: true, stdout: '' });
});
afterEach(() => {
  restoreJobDeps();
  process.exitCode = 0;
});

describe('datastore attach: worker CSI', () => {
  it('asks renet to leave CSI to the client and runs the hops after a finished attach', async () => {
    await runAttach();
    expect(attachParams()).toMatchObject({ csi_by_client: true });
    expect(mockEnableCsi).toHaveBeenCalledWith(
      expect.objectContaining({ datastore: 'tier1', cluster: 'prod', machine: 'agent-1' })
    );
  });

  it('a failed enable ends with an error code and names the command that repeats it', async () => {
    mockEnableCsi.mockResolvedValue({ enabled: false, reason: 'failed', step: 'kube_csi_sign' });
    await runAttach();
    expect(process.exitCode).toBe(14);
    expect(mockSetDatastoreState).toHaveBeenCalled();
    expect(mockWarn.mock.calls.map((c) => String(c[0])).join()).toContain('csiWorkerRetry');
  });

  it.each([{ enabled: true }, { enabled: false, reason: 'control-node' }])(
    'control: %j ends with success and warns nothing',
    async (result) => {
      process.exitCode = 0;
      mockEnableCsi.mockResolvedValue(result);
      await runAttach();
      expect(process.exitCode).toBe(0);
      expect(mockWarn).not.toHaveBeenCalled();
    }
  );

  it('the repeated command enables CSI without a second attach', async () => {
    mockListDatastoreState.mockResolvedValue({ tier1: { attachedTo: 'agent-1' } });
    await runAttach();
    expect(attachParams()).toBeUndefined();
    expect(mockEnableCsi).toHaveBeenCalledOnce();
  });

  it('control: the repeated command of a datastore without a cluster starts nothing', async () => {
    mockGetDatastore.mockResolvedValue({ name: 'tier1' });
    mockListDatastoreState.mockResolvedValue({ tier1: { attachedTo: 'agent-1' } });
    await runAttach();
    expect(mockExecute).not.toHaveBeenCalled();
    expect(mockEnableCsi).not.toHaveBeenCalled();
  });

  it('a relocation to a worker enables CSI there too', async () => {
    mockListDatastoreState.mockResolvedValue({ tier1: { attachedTo: 'agent-2' } });
    mockExecute.mockResolvedValue({
      success: true,
      stdout: JSON.stringify([{ name: 'tier1', backend: 'ceph' }]),
    });
    await runAttach();
    expect(attachParams()).toMatchObject({ csi_by_client: true });
    expect(mockEnableCsi).toHaveBeenCalledWith(expect.objectContaining({ machine: 'agent-1' }));
  });

  it('a still-running attach warns that the CSI hops were skipped instead of dropping them silently', async () => {
    mockExecute.mockResolvedValue({ success: true, state: 'running', stdout: '' });
    await runAttach();
    expect(attachParams()).toMatchObject({ csi_by_client: true });
    expect(mockEnableCsi).not.toHaveBeenCalled();
    expect(mockWarn.mock.calls.map((c) => String(c[0])).join('\n')).toContain(
      'commands.datastore.attach.csiWorkerPending'
    );
  });

  it('sends no csi_by_client and runs no hops when the node needs none', async () => {
    mockResolveCsi.mockResolvedValue(false);
    await runAttach();
    expect(attachParams()).not.toHaveProperty('csi_by_client');
    expect(mockEnableCsi).not.toHaveBeenCalled();
  });

  it('a cluster lookup failure still dispatches the attach, without csi_by_client (bdd03024.3)', async () => {
    const actual = await vi.importActual<
      typeof import('../../services/cluster/csi-worker-enable.js')
    >('../../services/cluster/csi-worker-enable.js');
    mockGetCluster.mockRejectedValue(new Error('no such cluster'));
    mockResolveCsi.mockImplementation(actual.resolveWorkerCsi);
    await runAttach();
    expect(attachParams()).toBeDefined();
    expect(attachParams()).not.toHaveProperty('csi_by_client');
    expect(mockEnableCsi).not.toHaveBeenCalled();
    expect(mockWarn.mock.calls.map((c) => String(c[0])).join('\n')).toContain(
      'commands.datastore.attach.csiWorkerLookupFailed'
    );
  });
});

describe('datastore fork --attach-to: worker CSI', () => {
  const fork = () =>
    run('fork', 'tier1', '--tag', 't', '--attach-to', 'agent-1', '--writes', 'ceph');
  beforeEach(() => {
    mockRequireHost.mockResolvedValue('prod-cp-1');
    mockGetDatastore.mockResolvedValue({ cluster: 'prod', backend: { kind: 'rbd' } });
    mockExecute.mockResolvedValue({
      success: true,
      stdout: JSON.stringify([{ name: 'tier1:t', backend: 'ceph', fork: {} }]),
    });
  });

  it('enables CSI on the agent the fork lands on', async () => {
    await fork();
    expect(attachParams()).toMatchObject({ name: 'tier1:t', csi_by_client: true });
    expect(mockEnableCsi).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ datastore: 'tier1:t', cluster: 'prod', machine: 'agent-1' })
    );
  });

  it('a failed enable ends with an error code and names the command that repeats it', async () => {
    mockEnableCsi.mockResolvedValue({ enabled: false, reason: 'failed', step: 'kube_csi_sign' });
    await fork();
    expect(process.exitCode).toBe(14);
    expect(mockWarn.mock.calls.map((c) => String(c[0])).join()).toContain('csiWorkerRetry');
  });

  it('control: a machine that needs no client CSI gets a plain attach', async () => {
    mockResolveCsi.mockResolvedValue(false);
    await fork();
    expect(attachParams()).toEqual({ name: 'tier1:t', writes: 'ceph' });
    expect(mockEnableCsi).not.toHaveBeenCalled();
  });
});
