/** Nobody is asked for a passkey where no person of this terminal sent the command: the account server hears of nothing. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ isAgent: false, askForRun: vi.fn(async () => 'approved') }));
vi.mock('../agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../agent-guard.js')>()),
  isAgentEnvironment: () => m.isAgent,
}));
vi.mock('../../services/approval/relayed-tap.js', () => ({ askForRun: m.askForRun }));
vi.mock('../../services/executor/proxy-slice-store.js', () => ({
  openActiveRemote: async () => ({ remote: { storageKeyId: 'device-1' } }),
}));

import { createOutputState, runInRequestContext } from '../../services/core/request-context.js';
import { setPersonAtTerminal } from '../command-policy.js';
import { askPersonForRun } from '../relayed-ask.js';

const ask = () => askPersonForRun({} as never);

describe('askPersonForRun', () => {
  beforeEach(() => {
    m.isAgent = false;
    m.askForRun.mockClear();
    setPersonAtTerminal(() => true);
  });

  it('asks the person at a terminal, in the name of this device', async () => {
    expect(await ask()).toBe('approved');
    expect(m.askForRun).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ requester: expect.objectContaining({ id: 'device-1' }) })
    );
  });

  it('asks nobody for an AI, without a terminal, and inside a command service', async () => {
    m.isAgent = true;
    expect(await ask()).toBeUndefined();
    m.isAgent = false;
    setPersonAtTerminal(() => false);
    expect(await ask()).toBeUndefined();
    setPersonAtTerminal(() => true);
    const request = { output: createOutputState(), stdout: [], stderr: [] };
    expect(await runInRequestContext(request, ask)).toBeUndefined();
    expect(m.askForRun).not.toHaveBeenCalled();
  });
});
