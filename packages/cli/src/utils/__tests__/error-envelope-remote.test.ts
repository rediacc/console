import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// outputService is what the error renderer writes to. We capture every call so the assertions can read what the user/agent would have seen.
const stdoutChunks: string[] = [];
const stderrChunks: string[] = [];

const mockOutputService = {
  getCommandName: vi.fn(() => 'test cmd'),
  getWarnings: vi.fn(() => []),
  getDurationMs: vi.fn(() => 0),
  error: vi.fn((s: string) => {
    stderrChunks.push(s);
  }),
};

vi.mock('../../services/core/output.js', () => ({ outputService: mockOutputService }));

// Telemetry is a no-op in tests (the real service awaits flushes that hang).
vi.mock('../../services/telemetry/telemetry.js', () => ({
  telemetryService: {
    trackError: vi.fn(),
    shutdown: vi.fn().mockResolvedValue(undefined),
  },
}));

const { handleError, setOutputFormat, ValidationError } = await import('../errors.js');
const { ERROR_CODES } = await import('../../types/errors.js');
const { refusalError } = await import('../command-policy-refusal.js');

// process.exit is called inside handleError. Stub it to throw so tests can observe the renderer's output without aborting the test runner.
const exitMock = vi.spyOn(process, 'exit').mockImplementation(() => {
  throw new Error('process.exit called');
});

const stdoutWriteMock = vi
  .spyOn(process.stdout, 'write')
  .mockImplementation((chunk: string | Uint8Array) => {
    stdoutChunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
    return true;
  });

/**
 * The remote-config adapter's errors carry a specific code, not GENERAL_ERROR. The eu live test (2026-09-26) showed
 * a device whose key a CEK rotation had outdated told "re-enroll" under GENERAL_ERROR, which an agent cannot tell
 * from a crash.
 */
function named(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

function envelopeFor(error: Error) {
  stdoutChunks.length = 0;
  setOutputFormat('json');
  expect(() => handleError(error)).toThrow(/process\.exit/);
  return JSON.parse(stdoutChunks.join('')).errors[0];
}

describe('error envelope: remote-config errors', () => {
  beforeEach(() => {
    exitMock.mockClear();
    stdoutWriteMock.mockClear();
  });

  afterEach(() => {
    setOutputFormat('table');
  });

  it('a stale key slot is AUTH_REQUIRED, not retryable, and its guidance is its own remedy', () => {
    const got = envelopeFor(named('RemoteStaleSlotError', 'Re-enroll with: rdc vault enable'));
    expect(got.code).toBe(ERROR_CODES.AUTH_REQUIRED);
    expect(got.retryable).toBe(false);
    expect(got.guidance).toContain('rdc vault enable');
  });

  it('an unreachable server is NETWORK_ERROR and retryable', () => {
    const got = envelopeFor(named('RemoteUnreachableError', 'Config server x is unreachable'));
    expect(got.code).toBe(ERROR_CODES.NETWORK_ERROR);
    expect(got.retryable).toBe(true);
  });

  it('CONTROL: an unrelated error is still GENERAL_ERROR', () => {
    expect(envelopeFor(new Error('plain failure')).code).toBe(ERROR_CODES.GENERAL_ERROR);
  });
});

describe('error envelope: refusals of the account server', () => {
  const refusal = (error: Error, code: string) =>
    envelopeFor(Object.assign(error, { status: 403, code }));

  it('keeps the code of the server, and whose matter it is', () => {
    const got = refusal(new Error('New work waits on all machines'), 'ACCOUNT_OVER_PLAN');
    expect(got).toMatchObject({
      code: 'ACCOUNT_OVER_PLAN',
      origin: 'user',
      message: 'New work waits on all machines',
      retryable: false,
    });
    expect(exitMock).toHaveBeenLastCalledWith(1);
  });

  it('keeps it on a refusal that rdc says in a sentence of its own, with the exit code of that', () => {
    const got = refusal(new ValidationError('Turn it on'), 'ORG_TWO_FACTOR_REQUIRED');
    expect(got.code).toBe('ORG_TWO_FACTOR_REQUIRED');
    expect(exitMock).toHaveBeenLastCalledWith(2);
  });

  it.each([
    'COUNTRY_CLOSED',
    'ORG_SESSION_MISMATCH',
    'SSO_REQUIRED',
    'SESSION_REBIND',
    'TERMS_ACCEPTANCE_REQUIRED',
    'TERMS_VERSION_NOT_PUBLISHED',
    'TEXT_VERSION_CHANGED',
  ])('%s, which rdc says in a sentence of its own, is the matter of the user', (code) => {
    expect(refusal(new ValidationError('In words of rdc'), code)).toMatchObject({
      code,
      origin: 'user',
    });
  });

  it.each([new Error('Refused'), new ValidationError('Refused')])(
    'a code that no table has says nothing of whose matter it is (%s)',
    (error) => {
      const got = refusal(error, 'NO_TABLE_HAS_IT');
      expect(got.code).toBe('NO_TABLE_HAS_IT');
      expect(got).not.toHaveProperty('origin');
    }
  );

  it('a refusal by the policy stays a VALIDATION_ERROR, with the code of the decision in its details', () => {
    const decision = { code: 'POLICY_DENIED', reason: 'the policy says no' } as const;
    const got = envelopeFor(
      refusalError(decision as never, { pathKey: 'repo delete' } as never, { isOpsVm: false })
    );
    expect(got).toMatchObject({
      code: ERROR_CODES.VALIDATION_ERROR,
      origin: 'user',
      details: ['POLICY_DENIED', 'the policy says no'],
    });
  });

  it('CONTROL: a code of Node, and a status without a code, are no refusal of the server', () => {
    const node = Object.assign(new Error('connect'), { code: 'ECONNREFUSED' });
    expect(envelopeFor(node).code).toBe(ERROR_CODES.GENERAL_ERROR);
    const plain = Object.assign(new Error('HTTP 502'), { status: 502 });
    expect(envelopeFor(plain).code).toBe(ERROR_CODES.GENERAL_ERROR);
  });
});

describe('error envelope: SSH connect failures', () => {
  it('keeps NETWORK_ERROR and carries the named errorCode', async () => {
    const { SshConnectError } = await import('../../remote/sftp/connect-error.js');
    const error = new SshConnectError({
      kind: 'unreachable',
      host: '10.0.0.1',
      port: 22,
      timeoutMs: 5000,
      cause: 'x',
    });
    const entry = envelopeFor(error);
    expect(entry.code).toBe(ERROR_CODES.NETWORK_ERROR);
    expect(entry.errorCode).toBe('EGRESS_UNREACHABLE');
  });
});
