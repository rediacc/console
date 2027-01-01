/** `config field set` must not be a way around the question what a repository is (`repo policy set --lineage`). */

import { getByPointer } from '@rediacc/shared/config-schema';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ agent: true, write: vi.fn(), config: {} as object }));
vi.mock('../../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => m.agent }));
vi.mock('../../../services/core/audit-log.js', () => ({ auditLog: vi.fn() }));
vi.mock('../../../services/config/synced-write.js', () => ({ updateConfigAtPointer: m.write }));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: { getCurrent: async () => m.config, getCurrentName: () => 'c' },
}));
vi.mock('../../../services/core/output.js', () => ({
  outputService: { success: vi.fn(), print: vi.fn() },
}));
vi.mock('../../../utils/errors.js', async (actual) => ({
  ...(await actual<typeof import('../../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { registerFieldCommands } = await import('../field.js');

const FAMILY = '/resources/repositories/back';
const TAG = `${FAMILY}/tags/latest`;
const COPY = `${FAMILY}/tags/copy`;
const restored = { repositoryGuid: 'r', grandGuid: 'g' };
const fork = { repositoryGuid: 'f', grandGuid: 'g', parentGuid: 'g' };

/** With the old value, so nothing but the lineage is in question. */
const set = async (pointer: string, value: unknown) => {
  const program = new Command();
  registerFieldCommands(program, program);
  const current = JSON.stringify(getByPointer(m.config, pointer) ?? null);
  const args = ['field', 'set', '--pointer', pointer, '--new', JSON.stringify(value)];
  args.push('--current', current);
  await program.parseAsync(args, { from: 'user' });
};

beforeEach(() => {
  vi.clearAllMocks();
  m.agent = true;
  m.config = {
    resources: {
      repositories: { back: { grand: 'latest', tags: { latest: restored, copy: fork } } },
    },
  };
});

describe('an agent and the lineage in the config', () => {
  it.each([
    ['the field, as a fork', `${TAG}/lineage`, 'fork'],
    ['the field, as an original', `${TAG}/lineage`, 'original'],
    ['the parent that proves a fork', `${TAG}/parentGuid`, 'g'],
    ['the whole record', TAG, { ...restored, lineage: 'fork' }],
    ['the record of a fork, pointed at the app', COPY, { ...fork, repositoryGuid: 'r' }],
    [
      'everything above it',
      FAMILY,
      { grand: 'latest', tags: { latest: { ...fork, ...restored } } },
    ],
  ])('refuses %s', async (_what, pointer, value) => {
    await expect(set(pointer, value)).rejects.toThrow('errors.agent.lineageField');
    expect(m.write).not.toHaveBeenCalled();
  });

  it('goes on taking edits that say nothing about it', async () => {
    await set(`${TAG}/immutable`, true);
    expect(m.write).toHaveBeenCalledTimes(1);
  });

  it('leaves a person free to write the field', async () => {
    m.agent = false;
    await set(`${TAG}/lineage`, 'fork');
    expect(m.write).toHaveBeenCalledTimes(1);
  });
});
