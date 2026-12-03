import { createEmptyRdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installJobDeps } from '../../../commands/__tests__/job-deps.js';
import type { ClusterConfig, MachineConfig } from '../../../types/index.js';
import { configService } from '../../config/config-resources.js';
import { auditService } from '../../core/audit.js';
import { outputService } from '../../core/output.js';
import { localExecutorService } from '../../executor/local-executor.js';
import { enableCsiOnWorker, needsWorkerCsi } from '../csi-worker-enable.js';

const cluster: ClusterConfig = {
  provider: 'kvm',
  pools: [
    { name: 'cp', role: 'k8s-server', count: 1 },
    { name: 'w', role: 'k8s-agent', count: 1 },
  ],
};

const CSR = '-----BEGIN CERTIFICATE REQUEST-----\nabc\n-----END CERTIFICATE REQUEST-----\n';
const GRANT = '{"cert":"c","ca":"a","api":"https://10.0.0.1:6443"}';

function stub() {
  vi.spyOn(outputService, 'info').mockReturnValue(undefined);
  vi.spyOn(outputService, 'success').mockReturnValue(undefined);
  vi.spyOn(auditService, 'recordOperation').mockReturnValue(undefined);
  const cfg = createEmptyRdcConfig();
  cfg.resources = { machines: {}, clusters: { prod: cluster } };
  vi.spyOn(configService, 'getCurrent').mockResolvedValue(cfg);
  vi.spyOn(configService, 'getLocalMachine').mockResolvedValue({
    ip: '10.0.0.1',
    user: 'root',
  } as MachineConfig);
}

function execMock(failOn?: string) {
  return vi.spyOn(localExecutorService, 'execute').mockImplementation((opts) => {
    if (opts.functionName === failOn) {
      return Promise.resolve({ success: false, error: 'sign refused' } as never);
    }
    if (opts.functionName === 'kube_csi_csr') {
      return Promise.resolve({ success: true, stdout: CSR } as never);
    }
    if (opts.functionName === 'kube_csi_sign') {
      return Promise.resolve({ success: true, stdout: `${GRANT}\n` } as never);
    }
    return Promise.resolve({ success: true } as never);
  });
}

const csiCalls = (exec: ReturnType<typeof execMock>) =>
  exec.mock.calls.map((c) => c[0]).filter((c) => c.functionName?.startsWith('kube_csi_'));

let restoreJobDeps: () => void;
beforeEach(() => {
  restoreJobDeps = installJobDeps((options) => localExecutorService.execute(options));
});
afterEach(() => {
  restoreJobDeps();
  vi.restoreAllMocks();
});

describe('enableCsiOnWorker', () => {
  it('runs csr on the worker, sign on the control node, then install on the worker, carrying the CSR and the grant', async () => {
    stub();
    const exec = execMock();
    const res = await enableCsiOnWorker({ datastore: 'data', cluster: 'prod', machine: 'agent-1' });
    expect(res).toEqual({ enabled: true });
    const calls = csiCalls(exec);
    expect(calls.map((c) => [c.functionName, c.machineName])).toEqual([
      ['kube_csi_csr', 'agent-1'],
      ['kube_csi_sign', 'prod-cp-1'],
      ['kube_csi_node_install', 'agent-1'],
    ]);
    expect(calls[0].params).toMatchObject({ node: 'agent-1', cluster: 'prod' });
    expect(calls[1].params).toMatchObject({ node: 'agent-1', datastore: 'data', csr: CSR });
    expect(calls[2].params).toMatchObject({ node: 'agent-1', cluster: 'prod', grant: GRANT });
  });

  it('warns naming the step and does not run the next hop when sign is refused', async () => {
    stub();
    const exec = execMock('kube_csi_sign');
    const warn = vi.spyOn(outputService, 'warn').mockReturnValue(undefined);
    const res = await enableCsiOnWorker({ datastore: 'data', cluster: 'prod', machine: 'agent-1' });
    expect(res).toMatchObject({ enabled: false, reason: 'failed', step: 'kube_csi_sign' });
    expect(csiCalls(exec).map((c) => c.functionName)).toEqual(['kube_csi_csr', 'kube_csi_sign']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('kube_csi_sign');
  });

  it('skips every hop on the control node', async () => {
    stub();
    const exec = execMock();
    const res = await enableCsiOnWorker({
      datastore: 'data',
      cluster: 'prod',
      machine: 'prod-cp-1',
    });
    expect(res).toEqual({ enabled: false, reason: 'control-node' });
    expect(csiCalls(exec)).toEqual([]);
  });

  it('needsWorkerCsi is false for the control node and true for a worker', async () => {
    stub();
    expect(await needsWorkerCsi('prod', 'prod-cp-1')).toBe(false);
    expect(await needsWorkerCsi('prod', 'agent-1')).toBe(true);
  });
});
