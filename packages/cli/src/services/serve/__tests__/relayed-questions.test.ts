/**
 * A command that asks a question ends at it with nothing changed, neither on a machine nor in the config, so a person can be shown the
 * question and the command can be sent again with an approval that answers it. That approval answers this one question: another
 * one, or the same one twice, ends the command, and nothing is changed then either. The real command tree and the real
 * dispatch run; only the machine and the save of the config are faked.
 */

import { questionDigest } from '@rediacc/shared/approval';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { beforeAll, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-relayed-questions-`);
  for (const name of ['XDG_CONFIG_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME']) {
    process.env[name] = scratch;
  }
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});
// The command service never runs under an AI agent, and a test may.
vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

import { askConfirm } from '../../../utils/prompt.js';
import {
  bindConfigWriteback,
  createOutputState,
  runInRequestContext,
} from '../../core/request-context.js';
import { RENET_FUNCTION_ACCESS } from '../../executor/renet-function-access.js';
import type { ExecuteOptions } from '../../executor/types.js';
import { dispatchCommand, prepareCommand } from '../command-dispatch.js';

const ORIGINAL = '11111111-1111-4111-8111-111111111111';
const COPY = '22222222-2222-4222-8222-222222222222';
const config = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000bc',
  version: 1,
  credentials: { ssh: { privateKey: 'KEY' } },
  resources: {
    machines: {
      m1: { ip: '10.1.1.1', user: 'root', port: 22 },
      spare: { ip: '10.1.1.2', user: 'root', port: 22 },
    },
    repositories: {
      shop: {
        grand: 'latest',
        placement: { machine: 'm1' },
        tags: {
          latest: { repositoryGuid: ORIGINAL },
          trial: { repositoryGuid: COPY, grandGuid: ORIGINAL, parentGuid: ORIGINAL },
        },
      },
    },
  },
  state: { repos: { shop: { latest: { networkId: 2816 }, trial: { networkId: 2880 } } } },
  encryption: { mode: 'plaintext' },
} as unknown as RdcConfig;

type Case = [string, Record<string, unknown>, Record<string, unknown>];

/** Each command whose question this service can put, as a person would send it. */
const ASKING: Case[] = [
  ['machine prune', {}, { name: 'm1' }],
  ['machine remove', {}, { name: 'spare' }],
  ['repo delete', {}, { ref: 'shop:trial' }],
  ['repo down', { all: true, machine: 'm1' }, {}],
  ['repo exact-browse enable', {}, { ref: 'shop' }],
  ['repo promote', {}, { 'fork-ref': 'shop:trial' }],
  ['repo prune', { offline: true, apply: true }, { ref: 'shop' }],
];

/** Runs a command as the service does; answers how it ended, and everything that it changed. */
async function run(
  [pathKey, params, positionals]: Case,
  oneQuestion?: { digest?: string }
): Promise<{ question?: string; said: string; changed: string[] }> {
  const changed: string[] = [];
  const own = structuredClone(config);
  bindConfigWriteback(own, {
    write: () => {
      changed.push('config');
      return Promise.resolve();
    },
  } as never);
  const { result, stdout, stderr } = await dispatchCommand({
    prepared: {
      ...prepareCommand(pathKey, { ...params }, positionals, undefined, false),
      proof: { sealed: true, approved: true },
      ...(oneQuestion ? { oneQuestion } : {}),
    },
    executor: {
      execute: (call: ExecuteOptions) => {
        const access = (RENET_FUNCTION_ACCESS as Record<string, string>)[call.functionName];
        // A look at what would go changes nothing.
        const isLook = Object.entries(call.params ?? {}).some(
          ([name, value]) => /dry_?run|preview/i.test(name) && Boolean(value)
        );
        if (access !== 'read-only' && !isLook) changed.push(call.functionName);
        return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: '{}' });
      },
    },
    onEvent: () => undefined,
    config: own,
    agent: false,
  });
  return {
    changed,
    ...(result.confirmQuestion === undefined ? {} : { question: result.confirmQuestion }),
    said: [result.error, stdout, stderr].join('\n'),
  };
}

describe.each(ASKING)('%s %j', (...command) => {
  let question = '';
  beforeAll(async () => {
    const asked = await run(command);
    expect(asked.changed).toEqual([]);
    question = asked.question ?? '';
  });

  it('ends at its question with nothing changed', () => {
    expect(question).toMatch(/\?/);
  });

  it('ends again, with nothing changed, where the approval is for another question', async () => {
    const digest = await questionDigest(`${question} `);
    const other = await run(command, { digest });
    expect(other.changed).toEqual([]);
    expect(other.question).toBeUndefined();
    expect(other.said).toContain('asks something else');
  });

  it('goes on where the approval is for this question', async () => {
    const answered = await run(command, { digest: await questionDigest(question) });
    expect(answered.question).toBeUndefined();
    expect(answered.said).not.toContain('asks something else');
    expect(answered.changed.length).toBeGreaterThan(0);
  });
});

describe('the one question of an approved run', () => {
  const ask = (oneQuestion: { digest?: string } | undefined, questions: string[]) =>
    runInRequestContext(
      { output: createOutputState(), stdout: [], stderr: [], ...(oneQuestion && { oneQuestion }) },
      async () => {
        const answers: boolean[] = [];
        for (const question of questions) answers.push(await askConfirm(question));
        return answers;
      }
    );

  it('is answered once, and a second one is not, not even the same', async () => {
    const digest = () => questionDigest('Delete mail?');
    expect(await ask({ digest: await digest() }, ['Delete mail?'])).toEqual([true]);
    await expect(ask({ digest: await digest() }, ['Delete mail?', 'Delete mail?'])).rejects.toThrow(
      'asks something else'
    );
    await expect(ask({ digest: await digest() }, ['Delete shop?', 'Delete mail?'])).rejects.toThrow(
      'asks something else'
    );
  });
});
