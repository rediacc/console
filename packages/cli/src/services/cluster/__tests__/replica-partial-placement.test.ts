/** A replica placement that stops part-way says what is placed, what is not, and what to run next. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRun, mockRecord } = vi.hoisted(() => ({
  mockRun: vi.fn(),
  mockRecord: vi.fn(),
}));

vi.mock('../cluster-job.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../cluster-job.js')>()),
  runClusterPhase: mockRun,
}));
vi.mock('../cluster-target.js', () => ({
  resolveExecutionTarget: vi.fn(() => Promise.resolve({ machineName: 'cp1', cluster: 'prod' })),
}));
vi.mock('../../config/config-cluster-ops.js', () => ({
  getCluster: vi.fn(() =>
    Promise.resolve({ pools: [{ name: 'w', role: 'hyperconverged', count: 2 }] })
  ),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getCurrent: vi.fn(() => Promise.resolve({ state: {} })),
    setStateBucket: mockRecord,
    getLocalMachine: vi.fn((name: string) => Promise.resolve({ ip: `10.0.0.${name.slice(-1)}` })),
    getRepositoryKey: (ref: string) => Promise.resolve(ref),
    getRepository: vi.fn(() => Promise.resolve({ repositoryGuid: 'guid-sqldb' })),
  },
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn() },
}));

const { replicateRepo } = await import('../repo-replicate-ops.js');

const base = {
  repo: 'sqldb',
  cluster: 'prod',
  datastore: 'ds-data',
  image: 'postgres:16',
  port: 5432,
};

describe('a replica placement that stops part-way', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRecord.mockResolvedValue(undefined);
    mockRun.mockResolvedValue({ result: { success: true }, pending: true, unfinished: [] });
  });

  it('reports the partial state when the first job fails', async () => {
    mockRun.mockRejectedValue(new Error('Replica step "replica_fork" failed on cp1: no space'));

    const error = await replicateRepo({ ...base, replicas: 2 }).then(
      () => {
        throw new Error('expected replicateRepo to reject, but it resolved');
      },
      (e: unknown) => e as Error
    );

    expect(error.message).toContain('no space');
    expect(error.message).toContain('Nothing was rolled back');
    expect(error.message).toContain('rdc repo replicate sqldb --replicas 2');
  });
});
