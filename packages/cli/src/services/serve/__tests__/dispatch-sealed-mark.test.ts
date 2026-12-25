/**
 * The `sealed` mark of a dispatched request, which decides whether a command may take a password from it
 * (`machine add --password`): set for a request that came over the sealed channel and for one whose
 * values are on the secret channel, and absent for every other.
 */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { currentRequestContext } from '../../core/request-context.js';
import type { DispatchArgs } from '../command-dispatch.js';

const seen: { sealed: boolean | undefined; value: string }[] = [];
vi.mock('../../../cli.js', () => ({
  createCli: () => {
    const program = new Command();
    program
      .command('probe')
      .requiredOption('--value <v>')
      .action(({ value }: { value: string }) => {
        seen.push({ sealed: currentRequestContext()?.sealed, value });
      });
    return program;
  },
}));

const { dispatchCommand } = await import('../command-dispatch.js');

const dispatch = (extra: Partial<DispatchArgs>, secrets?: ReadonlyMap<string, string>) =>
  dispatchCommand({
    prepared: {
      entry: { pathKey: 'probe' } as DispatchArgs['prepared']['entry'],
      argv: ['probe', '--value', 'token'],
      ...(secrets ? { secrets } : {}),
    },
    executor: { execute: () => Promise.reject(new Error('no machine call')) },
    onEvent: () => undefined,
    ...extra,
  });

beforeEach(() => {
  seen.length = 0;
});

describe('the sealed mark', () => {
  it('is set for a request that came over the sealed channel', async () => {
    await dispatch({ sealed: true });
    expect(seen).toEqual([{ sealed: true, value: 'token' }]);
  });

  it('is set when the values are on the secret channel', async () => {
    await dispatch({}, new Map([['token', 'the value']]));
    expect(seen).toEqual([{ sealed: true, value: 'the value' }]);
  });

  it.each([
    ['no secret', undefined],
    ['an empty secret channel', new Map<string, string>()],
  ])('control: a clear request with %s has none', async (_name, secrets) => {
    await dispatch({}, secrets);
    expect(seen).toEqual([{ sealed: undefined, value: 'token' }]);
  });
});
