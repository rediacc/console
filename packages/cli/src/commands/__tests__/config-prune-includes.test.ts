/**
 * `config prune` and the apps that a backup strategy names: a person is asked before one leaves the list, and without
 * a person it stays.
 */
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const w = vi.hoisted(() => ({
  here: true,
  answer: true as boolean,
  asked: [] as string[],
  applied: [] as object[],
  said: [] as string[],
}));
const kept = [{ strategy: 'daily', value: 'shop' }];
const analysis = (options: { dropIncludes?: boolean }) => ({
  ...{
    staleCerts: [],
    expiredArchives: [],
    lastKeyArchives: [],
    graceArchives: [],
    orphanRepos: [],
    orphanStateRepos: [],
  },
  ...{ goneMachineRepos: [], goneMachineState: [], droppedRefs: [], followedRefs: [] },
  keptRefs: options.dropIncludes ? [] : kept,
  warnings: [],
});
vi.mock('../../services/config/config-prune.js', async (orig) => ({
  classifyArchives: (await orig<typeof import('../../services/config/config-prune.js')>())
    .classifyArchives,
  analyzeConfigPrune: (options: object) => Promise.resolve(analysis(options)),
  applyConfigPrune: (options: object) => {
    w.applied.push(options);
    return Promise.resolve(analysis(options));
  },
}));
vi.mock('../../utils/person-here.js', () => ({
  personIsHere: () => w.here,
  personConfirms: (question: string) => {
    if (!w.here) return Promise.resolve(undefined);
    w.asked.push(question);
    return Promise.resolve(w.answer);
  },
}));
vi.mock('../../services/core/output.js', () => {
  const say = (line: string) => void w.said.push(line);
  return { outputService: { info: say, warn: say, success: say } };
});
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));
const { registerPruneCommand } = await import('../config-prune-cmd.js');

async function prune(...args: string[]): Promise<void> {
  const config = new Command('config').exitOverride();
  registerPruneCommand(config);
  await config.parseAsync(['prune', ...args], { from: 'user' });
}
beforeEach(
  () => void Object.assign(w, { here: true, answer: true, asked: [], applied: [], said: [] })
);
afterEach(() => void (process.exitCode = 0));

describe('an app would leave a backup strategy', () => {
  it('a person is asked, with the app, the strategy and what it means, and the answer is what happens', async () => {
    for (const answer of [true, false]) {
      Object.assign(w, { answer, asked: [], applied: [] });
      await prune();
      expect(w.asked).toEqual([expect.stringMatching(/"shop" \(daily\).*not backed up/s)]);
      expect(w.applied).toEqual([expect.objectContaining({ dropIncludes: answer })]);
    }
  });

  it.each([
    [false, []],
    [true, ['--dry-run']],
  ])('nobody is asked (person %s, %j), and it stays', async (here, args) => {
    w.here = here;
    await prune(...args);
    expect(w.asked).toEqual([]);
    for (const options of w.applied) expect(options).not.toMatchObject({ dropIncludes: true });
  });

  it.each(['--certs-only', '--archives-only', '--gone-machine-repos'])(
    'nobody is asked with %s, which changes no strategy',
    async (flag) => {
      await prune(flag);
      expect(w.asked).toEqual([]);
    }
  );

  it('--refs-only beside --gone-machine-repos does change them, so a person is asked', async () => {
    await prune('--gone-machine-repos', '--refs-only');
    expect(w.asked).toHaveLength(1);
  });
});
