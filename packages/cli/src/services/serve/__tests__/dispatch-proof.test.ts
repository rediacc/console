/**
 * The proof of a dispatched request, which decides whether a command may take a password from it
 * (`machine add --password`): the command reads exactly what the route proved, and nothing stands in
 * for a proof, not a value on the secret channel either.
 */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { currentRequestContext } from '../../core/request-context.js';
import type { DispatchArgs } from '../command-dispatch.js';

const seen: { proof: unknown; value: string }[] = [];
const agents: unknown[] = [];
vi.mock('../../../cli.js', () => ({
  createCli: () => {
    const program = new Command();
    program
      .command('probe')
      .requiredOption('--value <v>')
      .action(({ value }: { value: string }) => {
        agents.push(currentRequestContext()?.agent);
        seen.push({ proof: currentRequestContext()?.proof, value });
      });
    return program;
  },
}));

const { dispatchCommand } = await import('../command-dispatch.js');

const dispatch = (extra: Partial<DispatchArgs['prepared']>, more: Partial<DispatchArgs> = {}) =>
  dispatchCommand({
    prepared: {
      entry: { pathKey: 'probe' } as DispatchArgs['prepared']['entry'],
      argv: ['probe', '--value', 'token'],
      ...extra,
    },
    executor: { execute: () => Promise.reject(new Error('no machine call')) },
    onEvent: () => undefined,
    ...more,
  });

beforeEach(() => {
  seen.length = 0;
  agents.length = 0;
});

describe('the proof of a request', () => {
  it.each([
    { sealed: true, approved: false },
    { sealed: true, approved: true },
    { sealed: false, approved: true },
  ])('%j reaches the command as the route set it', async (proof) => {
    await dispatch({ proof });
    expect(seen).toEqual([{ proof, value: 'token' }]);
  });

  it('a value on the secret channel proves nothing', async () => {
    await dispatch({ secrets: new Map([['token', 'the value']]) });
    expect(seen).toEqual([{ proof: undefined, value: 'the value' }]);
  });

  it('control: a request with neither has none', async () => {
    await dispatch({});
    expect(seen).toEqual([{ proof: undefined, value: 'token' }]);
  });
});

describe('who has made a request', () => {
  // `false` is the word that a person did, and nothing said is not that word.
  it.each([true, false, undefined])(
    'agent %s reaches the command as it was said',
    async (agent) => {
      await dispatch({}, { agent });
      expect(agents).toEqual([agent]);
    }
  );
});
