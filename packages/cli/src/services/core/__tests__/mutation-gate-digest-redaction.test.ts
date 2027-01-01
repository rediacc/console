/**
 * An agent's digest-mismatch refusal must not reveal any part of the stored digest;
 * a person keeps the expected prefix.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const agentEnvMock = vi.fn<() => boolean>();

vi.mock('../../../utils/agent-guard.js', async () => {
  const actual = await vi.importActual<typeof import('../../../utils/agent-guard.js')>(
    '../../../utils/agent-guard.js'
  );
  return { ...actual, isAgentEnvironment: () => agentEnvMock() };
});

import { digestForPointer } from '../../../schema/fingerprint.js';
import { evaluateMutations, PreconditionMismatchError } from '../mutation-gate.js';

const POINTER = '/credentials/cfDnsApiToken';
const config = {
  schemaVersion: 2 as const,
  id: '00000000-0000-0000-0000-000000000001',
  version: 1,
  credentials: { cfDnsApiToken: 'old-cf-token' },
  resources: {},
  encryption: { mode: 'plaintext' as const },
};
const WRONG = 'deadbeef'.repeat(8);

function mismatchReason(): string {
  try {
    evaluateMutations([{ pointer: POINTER, previousValue: 'old-cf-token', newValue: 'new' }], {
      previousConfig: config,
      knowledge: { [POINTER]: WRONG },
    });
  } catch (error) {
    if (error instanceof PreconditionMismatchError) return error.failures[0].reason;
    throw error;
  }
  throw new Error('expected a PreconditionMismatchError');
}

describe('mutation gate digest mismatch message', () => {
  const stored = digestForPointer(config, POINTER) as string;
  beforeEach(() => agentEnvMock.mockReturnValue(false));
  afterEach(() => vi.clearAllMocks());

  it('agent message carries no stored digest prefix', () => {
    agentEnvMock.mockReturnValue(true);
    const reason = mismatchReason();
    expect(reason).toContain('digest mismatch');
    expect(reason).not.toContain(stored.slice(0, 8));
    expect(reason).not.toContain('expected');
  });

  it('person message keeps the expected prefix (control)', () => {
    const reason = mismatchReason();
    expect(reason).toContain(`expected ${stored.slice(0, 8)}…`);
    expect(reason).toContain(`got ${WRONG.slice(0, 8)}…`);
  });
});
