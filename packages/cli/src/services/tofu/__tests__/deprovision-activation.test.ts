import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => false }));
const h = vi.hoisted(() => ({
  tokenKind: 'ready',
  readId: vi.fn(),
  fetch: vi.fn(),
  warn: vi.fn(),
  destroy: vi.fn(),
  removeDns: vi.fn(() => Promise.resolve(0)),
  removeMachine: vi.fn(),
  order: [] as string[],
  known: {} as { machineCode?: string; earlierCodes?: string[] },
}));

vi.mock('node:fs', () => ({ existsSync: () => true }));
vi.mock('../../account/account-client.js', () => ({ accountServerFetch: h.fetch }));
vi.mock('../../account/license-machine.js', () => ({ readRemoteMachineId: h.readId }));
vi.mock('../../account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: h.tokenKind }),
  getSubscriptionServerUrl: () => 'https://account.example.org',
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getLocalConfig: async () => ({
      sshPrivateKey: 'key',
      ssh: {},
      machines: {
        box: { ip: '1.2.3.4', user: 'u', port: 22, infra: { baseDomain: 'example.com' } },
      },
    }),
    removeMachine: h.removeMachine,
    getCurrent: async () => ({ state: { machines: { box: h.known } } }),
  },
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), warn: h.warn, success: vi.fn() },
}));
vi.mock('../../machine/machine-connection.js', () => ({
  machineConnections: {
    acquireFor: async () => ({ sftp: {}, release: () => undefined }),
  },
}));
vi.mock('../../provision/infra-provision.js', () => ({
  pushInfraConfig: vi.fn(),
  removeMachineDnsRecords: h.removeDns,
}));
// The guard on foreign images has its own test (deprovision-images.test.ts); here every machine passes it.
vi.mock('../../repo/orphan-repos.js', () => ({
  assertImagesNamed: () => Promise.resolve({ holds: [] }),
}));
vi.mock('../../renet/machine-bootstrap.js', () => ({}));
vi.mock('../../renet/renet-execution.js', () => ({ readSSHKey: vi.fn() }));
vi.mock('../executor.js', () => ({
  TofuExecutor: class {
    destroy = h.destroy;
    cleanup = vi.fn();
    getOutputs = () => Promise.resolve({ ipv4: { value: '1.2.3.4' } });
    static resolveBinary = vi.fn();
  },
}));

import { planMachine, planMachines } from '../../account/__tests__/plan-machines-fixture.js';
import { destroyCloudMachine } from '../provision.js';

const ID = 'b'.repeat(64);

describe('destroyCloudMachine frees the place in the plan', () => {
  beforeEach(() => {
    h.tokenKind = 'ready';
    h.order.length = 0;
    h.known = {};
    h.readId.mockReset().mockImplementation(() => {
      h.order.push('read');
      return Promise.resolve(ID);
    });
    h.fetch.mockReset().mockImplementation(() => {
      h.order.push('fetch');
      return Promise.resolve(planMachines({ machines: [planMachine(ID, { state: 'removed' })] }));
    });
    h.destroy.mockReset().mockImplementation(() => {
      h.order.push('destroy');
      return Promise.resolve();
    });
    h.warn.mockClear();
    h.removeMachine.mockClear();
  });

  it('reads the code before destroy and removes the machine after it', async () => {
    await destroyCloudMachine('box');
    expect(h.order).toEqual(['read', 'destroy', 'fetch']);
    expect(h.fetch).toHaveBeenCalledWith(`/account/api/v1/licenses/machines/${ID}/remove`, {
      method: 'POST',
      body: {},
    });
    expect(h.warn).not.toHaveBeenCalled();
  });

  it('says that the DNS records may still be there when their removal was refused', async () => {
    h.removeDns.mockRejectedValueOnce(new Error('Cloudflare refused the search'));
    await destroyCloudMachine('box');
    expect(h.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/may still exist: Cloudflare refused the search/)
    );
    expect(h.removeMachine).toHaveBeenCalledExactlyOnceWith('box');
  });

  it('treats a 404 not-activated as done', async () => {
    h.fetch.mockRejectedValue(
      Object.assign(new Error('Machine is not activated'), { status: 404, code: 'NOT_FOUND' })
    );
    await destroyCloudMachine('box');
    expect(h.warn).not.toHaveBeenCalled();
  });

  it('warns on a code-less 404: the server lacks the route, the slot stays held', async () => {
    h.fetch.mockRejectedValue(
      Object.assign(
        new Error('Account server returned HTTP 404 with a non-JSON body: 404 Not Found'),
        {
          status: 404,
        }
      )
    );
    await destroyCloudMachine('box');
    expect(h.warn).toHaveBeenCalledTimes(1);
  });

  it('warns on any other failure and the deprovision still succeeds', async () => {
    h.fetch.mockRejectedValue(Object.assign(new Error('boom'), { status: 500 }));
    await expect(destroyCloudMachine('box')).resolves.toBe(true);
    expect(h.warn).toHaveBeenCalledTimes(1);
    expect(String(h.warn.mock.calls[0][0])).toContain('boom');
  });

  it('uses the codes in the settings when the machine no longer answers, the earlier one too', async () => {
    h.readId.mockRejectedValue(new Error('ssh down'));
    h.known = { machineCode: 'c'.repeat(64), earlierCodes: ['d'.repeat(64)] };
    await destroyCloudMachine('box');
    expect(h.fetch.mock.calls.map(([path]) => path)).toEqual(
      ['c', 'd'].map((c) => `/account/api/v1/licenses/machines/${c.repeat(64)}/remove`)
    );
  });

  it('a failed destroy without --force leaves the machine counted (N40)', async () => {
    h.destroy.mockRejectedValue(new Error('provider down'));
    await expect(destroyCloudMachine('box')).rejects.toThrow('provider down');
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['answers', [ID]],
    ['no longer answers', ['c'.repeat(64)]],
  ])(
    'B20: --force after a failed destroy frees the place, on a machine that %s',
    async (state, codes) => {
      h.destroy.mockRejectedValue(new Error('provider down'));
      h.known = { machineCode: 'c'.repeat(64) };
      if (state === 'answers') h.known = {};
      else h.readId.mockRejectedValue(new Error('ssh down'));
      await destroyCloudMachine('box', { force: true });
      expect(h.removeMachine).toHaveBeenCalledExactlyOnceWith('box');
      expect(h.fetch.mock.calls.map(([path]) => path)).toEqual(
        codes.map((code) => `/account/api/v1/licenses/machines/${code}/remove`)
      );
      // The server at the provider may still run, and only this line says so.
      expect(String(h.warn.mock.calls[0]?.[0])).toContain('provider down');
    }
  );

  it('says who can remove it when this login may not', async () => {
    h.fetch.mockRejectedValue(
      Object.assign(new Error('no'), { status: 403, code: 'MACHINE_ADMIN_REQUIRED' })
    );
    await destroyCloudMachine('box');
    expect(String(h.warn.mock.calls[0]?.[0])).toContain('only an owner or admin');
  });

  it('asks nothing when no code is known', async () => {
    h.readId.mockRejectedValue(new Error('ssh down'));
    await destroyCloudMachine('box');
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('skips the call when no account token exists (no activation was made)', async () => {
    h.tokenKind = 'none';
    await destroyCloudMachine('box');
    expect(h.readId).not.toHaveBeenCalled();
    expect(h.fetch).not.toHaveBeenCalled();
  });
});
