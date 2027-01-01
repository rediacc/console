import { VM_NETWORK } from '@rediacc/shared/config';
import { WK_ACCOUNT_DEV_PORT } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getCurrent: vi.fn(() => Promise.resolve(null)) },
}));

import { isOpsVmAddress, isOpsVmMachine, isOpsVmPlacement, isTestServer } from '../ops-vm.js';

describe('isOpsVmAddress', () => {
  it('reads the fleet network from the shared bridge constant', () => {
    expect(VM_NETWORK.BRIDGE_IP).toBe('192.168.111.1');
    expect(isOpsVmAddress(VM_NETWORK.BRIDGE_IP)).toBe(true);
    for (const ip of VM_NETWORK.WORKER_IPS) expect(isOpsVmAddress(ip)).toBe(true);
  });

  it('accepts every host of the ops /24', () => {
    for (const ip of ['192.168.111.0', '192.168.111.11', '192.168.111.255']) {
      expect(isOpsVmAddress(ip), ip).toBe(true);
    }
  });

  it('admits the Hyper-V NAT /24 and keeps 192.168.112, loopback and look-alikes protected', () => {
    expect(VM_NETWORK.HYPERV_NAT_NET).toBe('192.168.113.0');
    expect(isOpsVmAddress('192.168.113.5')).toBe(true);
    for (const ip of ['127.0.0.1', '192.168.112.5', '192.168.113.5.example.com']) {
      expect(isOpsVmAddress(ip), ip).toBe(false);
    }
  });

  it('refuses addresses just outside the range', () => {
    for (const ip of ['192.168.110.11', '192.168.112.11', '192.168.11.11', '192.169.111.11']) {
      expect(isOpsVmAddress(ip), ip).toBe(false);
    }
  });

  it('refuses malformed and look-alike addresses', () => {
    for (const ip of [
      '192.168.111.256',
      '192.168.111.011',
      '192.168.111.',
      '192.168.111',
      '192.168.111.11.example.com',
      'ops-worker',
      '::ffff:192.168.111.11',
      ' 192.168.111.11',
      '',
    ]) {
      expect(isOpsVmAddress(ip), JSON.stringify(ip)).toBe(false);
    }
  });

  it('refuses everything when there is no active config', async () => {
    await expect(isOpsVmMachine('ops-worker')).resolves.toBe(false);
    await expect(isOpsVmMachine(undefined)).resolves.toBe(false);
    await expect(isOpsVmPlacement({ machine: 'ops-worker' })).resolves.toBe(false);
    await expect(isOpsVmPlacement({ datastore: 'ops-pool' })).resolves.toBe(false);
    await expect(isOpsVmPlacement(undefined)).resolves.toBe(false);
  });
});

describe('isTestServer', () => {
  it('is one on this computer or in the network of the ops VMs, and no other', () => {
    for (const url of [
      `http://localhost:${WK_ACCOUNT_DEV_PORT}`,
      'http://127.0.0.1',
      `http://192.168.111.1:${WK_ACCOUNT_DEV_PORT}`,
    ]) {
      expect(isTestServer(url), url).toBe(true);
    }
    for (const url of [
      undefined,
      '',
      'localhost',
      'https://eu.example.com',
      'https://localhost.example.com',
      'http://192.168.111.1.example.com',
    ]) {
      expect(isTestServer(url), String(url)).toBe(false);
    }
  });
});
