/**
 * Recording a machine identity reached over a trusted path (Design F3): the ed25519 fingerprint of
 * the pinned lines goes to the account server with the path; no token or no key skips; a refusal is
 * returned with the server's code, never thrown.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fingerprint, identityFingerprint } from '../../../utils/host-keys.js';

const h = vi.hoisted(() => ({ token: true }));

vi.mock('../subscription-auth.js', () => ({
  getSubscriptionTokenState: () => (h.token ? { kind: 'ready' } : { kind: 'missing' }),
}));
vi.mock('../account-client.js', () => ({ accountServerFetch: vi.fn() }));

const { recordTrustedIdentity, SSH_IDENTITY_MISMATCH } = await import('../machine-identity.js');

const ED = 'AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl';
const RSA = 'AAAAB3NzaC1yc2EAAAADAQABAAABAQC7';
const LINES = `10.0.0.1 ssh-rsa ${RSA}\n10.0.0.1 ssh-ed25519 ${ED}`;

beforeEach(() => {
  h.token = true;
});

describe('identityFingerprint', () => {
  it('prefers the ed25519 key, else the first key, else undefined', () => {
    expect(identityFingerprint(LINES)).toBe(fingerprint(ED));
    expect(identityFingerprint(`h ssh-rsa ${RSA}`)).toBe(fingerprint(RSA));
    expect(identityFingerprint('')).toBeUndefined();
  });
});

describe('recordTrustedIdentity', () => {
  it('posts the machine, the identity fingerprint and the trusted path', async () => {
    const post = vi.fn().mockResolvedValue({});
    const out = await recordTrustedIdentity('vm-1', LINES, 'rdc-provision', post);
    expect(out).toEqual({ kind: 'recorded', fingerprint: fingerprint(ED) });
    expect(post).toHaveBeenCalledWith({
      machineRef: 'vm-1',
      fingerprint: fingerprint(ED),
      trustedPath: 'rdc-provision',
    });
  });

  it('skips without an account token, and without a pinned key', async () => {
    const post = vi.fn();
    h.token = false;
    expect((await recordTrustedIdentity('vm-1', LINES, 'rdc-provision', post)).kind).toBe(
      'skipped'
    );
    h.token = true;
    expect((await recordTrustedIdentity('vm-1', '', 'rdc-provision', post)).kind).toBe('skipped');
    expect(post).not.toHaveBeenCalled();
  });

  it('returns a refusal with the server code instead of throwing', async () => {
    const post = vi
      .fn()
      .mockRejectedValue(
        Object.assign(new Error('a different host key is recorded'), {
          code: SSH_IDENTITY_MISMATCH,
        })
      );
    expect(await recordTrustedIdentity('vm-1', LINES, 'rdc-provision', post)).toEqual({
      kind: 'refused',
      reason: 'a different host key is recorded',
      code: SSH_IDENTITY_MISMATCH,
    });
  });
});
