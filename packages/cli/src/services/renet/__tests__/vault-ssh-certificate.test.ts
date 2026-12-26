/**
 * The renet vault carries the member pass certificate beside the pass key (PLAN-config-unlock-security.md, F4).
 *
 * Machines trust only the org cert-authority line, so renet's own SSH to another machine (push, pull,
 * replicate) needs the certificate as well as the key; a plain key's vault keeps its old shape.
 */

import { afterEach, describe, expect, it } from 'vitest';
import {
  forgetPassCertificates,
  rememberPassCertificate,
} from '../../../remote/utils/sshPassCertificates.js';
import { buildLocalVault } from '../renet-execution.js';

const PASS_KEY = '-----BEGIN OPENSSH PRIVATE KEY-----\npass\n-----END OPENSSH PRIVATE KEY-----\n';
const CERT = 'ssh-ed25519-cert-v01@openssh.com AAAAIHNzaC1lZDI1NTE5LWNlcnQtdjAx member-pass';

function opts(overrides: Partial<Parameters<typeof buildLocalVault>[0]> = {}) {
  return {
    functionName: 'backup_push',
    machineName: 'source',
    machine: { ip: '10.0.0.1', user: 'rediacc' },
    sshPrivateKey: PASS_KEY,
    sshPublicKey: 'ssh-ed25519 AAAA pass',
    sshKnownHosts: '',
    params: {},
    extraMachines: { target: { ip: '10.0.0.2', user: 'rediacc' } },
    ...overrides,
  };
}

afterEach(() => forgetPassCertificates());

describe('buildLocalVault ssh.certificate', () => {
  it('carries an explicit certificate in ssh and in every extra machine', () => {
    const vault = JSON.parse(buildLocalVault(opts({ sshCertificate: CERT })));
    expect(vault.ssh.private_key).toBe(PASS_KEY);
    expect(vault.ssh.certificate).toBe(CERT);
    expect(vault.extra_machines.target.ssh.certificate).toBe(CERT);
  });

  it('falls back to the certificate recorded for the pass key', () => {
    rememberPassCertificate(PASS_KEY, CERT);
    const vault = JSON.parse(buildLocalVault(opts()));
    expect(vault.ssh.certificate).toBe(CERT);
    expect(vault.extra_machines.target.ssh.certificate).toBe(CERT);
  });

  it('leaves a plain key vault without a certificate field', () => {
    const vault = JSON.parse(buildLocalVault(opts({ sshPrivateKey: 'plain-key' })));
    expect(vault.ssh).not.toHaveProperty('certificate');
    expect(vault.extra_machines.target.ssh).not.toHaveProperty('certificate');
    expect(Object.keys(vault.ssh)).toEqual([
      'private_key',
      'public_key',
      'known_hosts',
      'password',
    ]);
  });

  it('does not pair a recorded certificate with a different key', () => {
    rememberPassCertificate(PASS_KEY, CERT);
    const vault = JSON.parse(buildLocalVault(opts({ sshPrivateKey: 'plain-key' })));
    expect(vault.ssh).not.toHaveProperty('certificate');
  });
});
