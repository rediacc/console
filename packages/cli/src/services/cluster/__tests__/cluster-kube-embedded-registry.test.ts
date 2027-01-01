import { createEmptyRdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installJobDeps } from '../../../commands/__tests__/job-deps.js';
import type { ClusterConfig, MachineConfig } from '../../../types/index.js';
import { configService } from '../../config/config-resources.js';
import { auditService } from '../../core/audit.js';
import { outputService } from '../../core/output.js';
import { localExecutorService } from '../../executor/local-executor.js';
import { installK8s } from '../cluster-kube.js';

const k8sCluster: ClusterConfig = {
  provider: 'kvm',
  pools: [
    { name: 'cp', role: 'k8s-server', count: 1 },
    { name: 'w', role: 'k8s-agent', count: 1 },
  ],
};

const memberIps: Record<string, string> = {
  'prod-cp-1': '192.168.111.11',
  'prod-w-1': '192.168.111.12',
};

function stubEnvironment(): void {
  vi.spyOn(outputService, 'info').mockReturnValue(undefined);
  vi.spyOn(outputService, 'success').mockReturnValue(undefined);
  const cfg = createEmptyRdcConfig();
  cfg.resources = { machines: {}, clusters: { prod: k8sCluster } };
  vi.spyOn(configService, 'getCurrent').mockResolvedValue(cfg);
  vi.spyOn(configService, 'getLocalMachine').mockImplementation((name: string) =>
    Promise.resolve({ ip: memberIps[name] ?? '10.0.0.1', user: 'root' } as MachineConfig)
  );
  let net = 3072;
  vi.spyOn(configService, 'allocateNetworkId').mockImplementation(() => {
    const v = net;
    net += 64;
    return Promise.resolve(v);
  });
  vi.spyOn(auditService, 'recordOperation').mockReturnValue(undefined);
}

function execMock() {
  return vi.spyOn(localExecutorService, 'execute').mockImplementation((opts) => {
    if (opts.functionName === 'network_used') {
      return Promise.resolve({ success: true, stdout: '[]' } as never);
    }
    if (opts.functionName === 'kube_join_token') {
      return Promise.resolve({
        success: true,
        stdout: '{"token":"K10abcdef::server:0123456789abcdef"}',
      } as never);
    }
    return Promise.resolve({ success: true } as never);
  });
}

function installParams(exec: ReturnType<typeof execMock>): Record<string, unknown> | undefined {
  return exec.mock.calls.map((c) => c[0]).find((c) => c.functionName === 'kube_install')?.params as
    | Record<string, unknown>
    | undefined;
}

let restoreJobDeps: () => void;
beforeEach(() => {
  restoreJobDeps = installJobDeps((options) => localExecutorService.execute(options));
});

afterEach(() => {
  restoreJobDeps();
  vi.restoreAllMocks();
});

describe('installK8s --embedded-registry dispatch', () => {
  it('passes embedded_registry to kube_install when the option is set', async () => {
    stubEnvironment();
    const exec = execMock();

    await installK8s('prod', k8sCluster, k8sCluster.pools, { embeddedRegistry: true });

    expect(installParams(exec)).toMatchObject({
      role: 'server',
      bind_ip: '192.168.111.11',
      embedded_registry: true,
    });
  });

  it('leaves embedded_registry out of kube_install when the option is absent or false', async () => {
    stubEnvironment();
    const exec = execMock();
    await installK8s('prod', k8sCluster, k8sCluster.pools, {});
    expect(installParams(exec)).not.toHaveProperty('embedded_registry');

    vi.restoreAllMocks();
    stubEnvironment();
    const second = execMock();
    await installK8s('prod', k8sCluster, k8sCluster.pools, { embeddedRegistry: false });
    expect(installParams(second)).not.toHaveProperty('embedded_registry');
  });

  it('never passes embedded_registry to the agent join', async () => {
    stubEnvironment();
    const exec = execMock();
    await installK8s('prod', k8sCluster, k8sCluster.pools, { embeddedRegistry: true });
    const join = exec.mock.calls.map((c) => c[0]).find((c) => c.functionName === 'kube_join');
    expect(join?.params).not.toHaveProperty('embedded_registry');
  });
});
