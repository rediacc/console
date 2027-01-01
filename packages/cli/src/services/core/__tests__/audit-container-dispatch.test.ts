/**
 * The audit service records nothing inside a container-mode dispatch (review 2bbc575e.2): the executor holds a
 * placeholder token whose account tunnel the proxy refuses, and serve's own audit already records each command.
 * Outside a dispatch, with a ready token, the same call queues and flushes (the control).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn(() => Promise.resolve({})));

vi.mock('../../account/account-client.js', () => ({ accountServerFetch: fetchMock }));
vi.mock('../../account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
  getNamedTokenServerUrl: () => 'https://account.example.invalid',
  normalizeServerUrl: (url: string) => url,
}));

const { auditService } = await import('../audit.js');
const { withExecutorPrincipal } = await import('../../account/executor-principal.js');

const OPERATION = {
  functionName: 'machine_ping',
  machineName: 'vm1',
  success: true,
  exitCode: 0,
  durationMs: 5,
};

beforeEach(async () => {
  fetchMock.mockClear();
  await auditService.flush();
  fetchMock.mockClear();
});

describe('auditService in a container dispatch', () => {
  it('control: queues and flushes an operation outside a dispatch', async () => {
    auditService.recordOperation(OPERATION);
    await auditService.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('records nothing inside a dispatch, even with a ready token', async () => {
    withExecutorPrincipal({ tokenId: 't1' }, () => auditService.recordOperation(OPERATION));
    await auditService.flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
