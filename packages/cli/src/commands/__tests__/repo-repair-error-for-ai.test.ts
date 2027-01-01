/** `repo repair -o json` prints its own document for an error, and that one has no value of the config for an AI either. */
import { Command } from 'commander';
import { expect, it, vi } from 'vitest';

const VALUE = 'seven quiet boats under the harbour lantern';
const mocks = vi.hoisted(() => ({ print: vi.fn(), isAi: true }));
vi.mock('../../utils/agent-environment.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => mocks.isAi,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    repairFailed: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    print: mocks.print,
  },
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () => Promise.reject(new Error(`the motto ${VALUE} was refused`)),
}));

const { setCurrentOutputFormat } = await import('../../services/core/output-format.js');
const { maskValuesOf } = await import('../../services/redact/shortened.js');
const { registerRepoRepairCommand } = await import('../repo-repair.js');

it.each([
  ['an AI', true],
  ['a person', false],
])('%s', async (_, isAi) => {
  mocks.isAi = isAi;
  mocks.print.mockClear();
  setCurrentOutputFormat('json');
  maskValuesOf({
    resources: {
      repositories: { shop: { tags: { latest: { secrets: { MOTTO: { value: VALUE } } } } } },
    },
  } as never);
  const program = new Command();
  registerRepoRepairCommand(program);
  await program.parseAsync(['repair', 'shop'], { from: 'user' });
  const { error } = mocks.print.mock.calls[0][0];
  expect(error).toContain('was refused');
  expect(error.includes('quiet boats')).toBe(!isAi);
  process.exitCode = 0;
});
