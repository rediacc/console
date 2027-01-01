/**
 * Why a served command failed. A command says it in the answer it prints, since a request always asks for JSON, and the
 * result of the run says the same: whoever reads only the result (the first login on the page, the assistant, the audit) would
 * otherwise hear of an exit code alone.
 */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from '../../../types/errors.js';
import { CliExitError } from '../../../utils/cli-exit-error.js';
import { DispatchExit, writeStdout } from '../../core/request-context.js';

const fails = vi.hoisted(() => ({ with: (): never => undefined as never }));
vi.mock('../../machine/public-address.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../machine/public-address.js')>()),
  reachableAddress: async () => fails.with(),
}));

const { dispatchCommand, prepareCommand } = await import('../command-dispatch.js');

const CONFIG = {
  schemaVersion: 3,
  id: 'cfg-reason',
  version: 1,
  resources: {
    machines: {
      m1: { ip: '10.9.9.9', user: 'u', port: 22 },
      m2: { ip: '10.9.9.8', user: 'u', port: 22 },
    },
    repositories: {
      bank: {
        placement: { machine: 'm2' },
        grand: 'latest',
        tags: { latest: { repositoryGuid: '22222222-1111-4111-8111-222222222222' } },
      },
    },
  },
} as unknown as RdcConfig;

const run = async (fail: () => never, limits?: { machines: string[] }) => {
  fails.with = fail;
  const { result, stdout } = await dispatchCommand({
    prepared: prepareCommand('machine fingerprint', { ip: '203.0.113.9' }),
    executor: { execute: () => Promise.reject(new Error('no machine call')) },
    onEvent: () => undefined,
    ...(limits && { limits, config: CONFIG }),
  });
  return { result, stdout };
};
const throwing = (error: Error) => () => {
  throw error;
};

describe('the reason of a failed command', () => {
  it('is the one the command gave, with its exit code', async () => {
    const { result, stdout } = await run(
      throwing(new CliExitError(ERROR_CODES.NETWORK_ERROR, 'Nothing answers at 203.0.113.9.'))
    );
    expect(result).toMatchObject({
      success: false,
      exitCode: 6,
      error: 'Nothing answers at 203.0.113.9.',
    });
    expect(JSON.parse(stdout)).toMatchObject({ errors: [{ message: result.error }] });
  });

  it('names nothing outside the limits of the connection, as the printed answer does not', async () => {
    const fail = throwing(
      new CliExitError(ERROR_CODES.NETWORK_ERROR, 'The app "bank" is in the way.')
    );
    const { result, stdout } = await run(fail, { machines: ['m1'] });
    expect(result.error).toMatch(/in the way/);
    expect(stdout).toMatch(/in the way/);
    expect(`${result.error}${stdout}`).not.toContain('bank');
    // Control: without limits both name it.
    const open = await run(fail);
    expect(open.result.error).toContain('bank');
    expect(open.stdout).toContain('bank');
  });

  it.each([
    ['nothing', ''],
    ['a text that is no answer', 'half {'],
    ['an answer without a reason', '{"success":false,"errors":[]}'],
  ])('is the exit code where the command printed %s', async (_what, printed) => {
    const { result } = await run(() => {
      if (printed) writeStdout(printed);
      throw new DispatchExit(3);
    });
    expect(result).toMatchObject({ success: false, error: expect.stringMatching(/\S/) });
  });
});
