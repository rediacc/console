import { createEmptyRdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installJobDeps } from '../../../commands/__tests__/job-deps.js';
import type { ClusterConfig, MachineConfig } from '../../../types/index.js';
import { configService } from '../../config/config-resources.js';
import { auditService } from '../../core/audit.js';
import { outputService } from '../../core/output.js';
import { localExecutorService } from '../../executor/local-executor.js';
import { enableCsiOnWorker, needsWorkerCsi, resolveWorkerCsi } from '../csi-worker-enable.js';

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

/** What the worker reports as its hostname; k3s registers the node under it in lower case. */
let hostname: string;
vi.mock('../../machine/machine-status.js', () => ({
  fetchMachineStatus: (machine: string) =>
    hostname === 'down'
      ? Promise.reject(new Error(`${machine} is unreachable`))
      : Promise.resolve({ system: { hostname } }),
}));

const csiCalls = (exec: ReturnType<typeof execMock>) =>
  exec.mock.calls.map((c) => c[0]).filter((c) => c.functionName?.startsWith('kube_csi_'));

let restoreJobDeps: () => void;
beforeEach(() => {
  hostname = 'Rediacc12';
  restoreJobDeps = installJobDeps((options) => localExecutorService.execute(options));
});
afterEach(() => {
  restoreJobDeps();
  vi.restoreAllMocks();
});

describe('enableCsiOnWorker', () => {
  it('names the node by its hostname, and runs csr on the worker, sign on the control node, then install on the worker, carrying the CSR and the grant', async () => {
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
    expect(calls[0].params).toMatchObject({ node: 'rediacc12', cluster: 'prod' });
    expect(calls[1].params).toMatchObject({ node: 'rediacc12', datastore: 'data', csr: CSR });
    // Exactly these: no mount_path, since the worker's kubelet root is read on the node from its joined k3s unit.
    expect(calls[2].params).toEqual({ node: 'rediacc12', cluster: 'prod', grant: GRANT });
  });

  it.each(['down', 'unknown', ''])(
    'a worker that does not tell its name (%j) gets no hop, and the step is named',
    async (answer) => {
      stub();
      hostname = answer;
      const exec = execMock();
      const warn = vi.spyOn(outputService, 'warn').mockReturnValue(undefined);
      const res = await enableCsiOnWorker({
        datastore: 'data',
        cluster: 'prod',
        machine: 'agent-1',
      });
      expect(res).toMatchObject({ enabled: false, reason: 'failed', step: 'node_name' });
      expect(csiCalls(exec)).toEqual([]);
      expect(String(warn.mock.calls[0][0])).toContain('node_name');
    }
  );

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

  it('warns naming kube_csi_csr and runs no later hop when the worker cannot make its CSR', async () => {
    stub();
    const exec = execMock('kube_csi_csr');
    const warn = vi.spyOn(outputService, 'warn').mockReturnValue(undefined);
    const res = await enableCsiOnWorker({ datastore: 'data', cluster: 'prod', machine: 'agent-1' });
    expect(res).toMatchObject({ enabled: false, reason: 'failed', step: 'kube_csi_csr' });
    expect(csiCalls(exec).map((c) => c.functionName)).toEqual(['kube_csi_csr']);
    expect(String(warn.mock.calls[0][0])).toContain('kube_csi_csr');
  });

  it('warns naming kube_csi_node_install when the last hop fails', async () => {
    stub();
    const exec = execMock('kube_csi_node_install');
    const warn = vi.spyOn(outputService, 'warn').mockReturnValue(undefined);
    const res = await enableCsiOnWorker({ datastore: 'data', cluster: 'prod', machine: 'agent-1' });
    expect(res).toMatchObject({ enabled: false, reason: 'failed', step: 'kube_csi_node_install' });
    expect(csiCalls(exec)).toHaveLength(3);
    expect(String(warn.mock.calls[0][0])).toContain('kube_csi_node_install');
  });

  it('a cluster the config cannot resolve warns instead of throwing, in both lookups', async () => {
    stub();
    const warn = vi.spyOn(outputService, 'warn').mockReturnValue(undefined);
    expect(await resolveWorkerCsi('data', 'missing', 'agent-1')).toBe(false);
    const res = await enableCsiOnWorker({
      datastore: 'data',
      cluster: 'missing',
      machine: 'agent-1',
    });
    // bdd03024.1/.2: the pre-attach lookup warns without claiming an attach, the post-attach one names its own step.
    expect(res).toMatchObject({ enabled: false, reason: 'failed', step: 'cluster_lookup' });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[0][0])).toContain('Could not look up the cluster');
    expect(String(warn.mock.calls[0][0])).not.toContain('is attached to');
    expect(String(warn.mock.calls[1][0])).toContain('cluster_lookup');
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
