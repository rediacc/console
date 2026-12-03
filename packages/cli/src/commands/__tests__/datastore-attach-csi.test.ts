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

vi.mock('../../services/config/config-datastores.js', () => ({
  assertCreatableName: vi.fn(),
  at: (state: Record<string, unknown>, ref: string) => state[ref],
  forgetDatastore: mockForgetDatastore,
  getDatastore: mockGetDatastore,
  listDatastoreState: mockListDatastoreState,
  listDatastores: vi.fn().mockResolvedValue([]),
  parseDatastoreRef: (ref: string) => {
    const [name, tag] = ref.split(':');
    return { name, tag };
  },
  recordDatastore: vi.fn(),
  reposInDatastore: vi.fn().mockResolvedValue([]),
  requireDatastoreHost: vi.fn(),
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

async function runAttach(): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerDatastoreCommands(program);
  await program.parseAsync(['node', 'rdc', 'datastore', 'attach', 'tier1', '--to', 'agent-1']);
}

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
