/**
 * `runConfig` (run-config.ts): a request that carries a slice is cut to it or refused, and never
 * falls through to the session's whole config.
 */

import { describe, expect, it, vi } from 'vitest';
import type { ServeDeps } from '../deps.js';
import { runConfig } from '../run-config.js';
import { setSealedContext } from '../sealed-channel.js';
import { type SessionPrincipal, SliceRequiredError } from '../sessions.js';

const PRINCIPAL = {
  orgId: 'org-1',
  teamId: null,
  userId: 'u-1',
  userEmail: 'u@example.com',
  orgRole: 'owner',
} as SessionPrincipal;

function sliced(): Request {
  const request = new Request('http://executor.test/v1/run');
  setSealedContext(request, {
    sessionId: 's-1',
    n: 1,
    slice: { pointers: [] } as unknown as NonNullable<
      Parameters<typeof setSealedContext>[1]['slice']
    >,
  });
  return request;
}

describe('runConfig', () => {
  it('refuses a slice that names no session, and loads no whole config for it', async () => {
    const loadConfig = vi.fn(() => Promise.resolve({}));
    const deps = {
      loadConfig,
      loadSlicedConfig: vi.fn(() => Promise.resolve({})),
      sessions: { isSealed: () => false },
    } as unknown as ServeDeps;
    await expect(runConfig(deps, sliced(), PRINCIPAL, undefined)).rejects.toBeInstanceOf(
      SliceRequiredError
    );
    expect(loadConfig).not.toHaveBeenCalled();
  });

  it('control: a slice with its session opens through the sliced loader', async () => {
    const loadSlicedConfig = vi.fn(() => Promise.resolve({ marker: 'sliced' }));
    const loadConfig = vi.fn(() => Promise.resolve({}));
    const deps = {
      loadConfig,
      loadSlicedConfig,
      sessions: { isSealed: () => true },
    } as unknown as ServeDeps;
    await expect(runConfig(deps, sliced(), PRINCIPAL, 's-1')).resolves.toEqual({
      marker: 'sliced',
    });
    expect(loadConfig).not.toHaveBeenCalled();
  });
});
