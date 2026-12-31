import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ execute: vi.fn(), named: vi.fn(), covers: vi.fn() }));

vi.mock('../../services/core/output.js', () => ({
  outputService: { print: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), success: vi.fn() },
}));
vi.mock('../../services/core/outside-names.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  coverage: () => m.covers,
}));
vi.mock('../../services/executor/executor-factory.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getExecutor: () => ({ execute: m.execute }),
}));
vi.mock('../../services/repo/repo-location.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  machineNamedDatastores: m.named,
}));
vi.mock('../../utils/guid-resolver.js', () => ({
  createGuidResolver: () => (name: string) => (name === 'g-other' ? name : `name-of-${name}`),
  loadGuidMap: vi.fn(async () => ({})),
}));

import { outputService } from '../../services/core/output.js';
import { resolveStepHandler } from '../../services/jobs/steps.js';

const NEEDS = 'needs-secrets';
const answer = (states: Record<string, string | undefined>) => ({
  success: true,
  exitCode: 0,
  stdout: JSON.stringify({
    repositories: Object.entries(states).map(([name, state]) => ({ name, state })),
  }),
});

/** The warnings of the step, and that it says nothing else and ends well. */
async function warned(params: Record<string, string>): Promise<string[]> {
  const handler = await resolveStepHandler('warnWhatStaysDown');
  await handler({ jobId: 'job-1', machine: 'm1', state: 'succeeded', params });
  expect(outputService.error).not.toHaveBeenCalled();
  expect(outputService.print).not.toHaveBeenCalled();
  return vi.mocked(outputService.warn).mock.calls.map(([line]) => line);
}

beforeEach(() => {
  vi.clearAllMocks();
  m.covers.mockReturnValue(true);
  m.named.mockResolvedValue({ attached: [{ name: 'ds-a', path: '/ds/a' }], detached: [] });
  m.execute.mockImplementation(async ({ datastore }: { datastore?: string }) =>
    datastore ? answer({ ga: NEEDS, gb: undefined }) : answer({ g0: NEEDS, g1: undefined })
  );
});

describe('what stays down after a restart although autostart is on', () => {
  it('of one app: why, and the command that starts it', async () => {
    const said = await warned({ machine: 'm1', guid: 'ga', datastore: '/ds/a' });
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/name-of-ga.*secrets.*rdc repo up name-of-ga$/);
    expect(m.execute.mock.calls.map(([{ datastore }]) => datastore)).toEqual(['/ds/a']);
  });

  it.each([
    ['one that the machine can start', { machine: 'm1', guid: 'g1' }],
    ['another app of the machine', { machine: 'm1', guid: 'g9' }],
  ])('says nothing of %s', async (_what, params) => {
    expect(await warned(params)).toEqual([]);
  });

  it('of all: each one, in every datastore', async () => {
    const said = await warned({ machine: 'm1' });
    expect(said.map((line) => /rdc repo up (.*)$/.exec(line)?.[1])).toEqual([
      'name-of-g0',
      'name-of-ga',
    ]);
  });

  it('names no app that the connection does not cover', async () => {
    m.covers.mockImplementation((guid: string) => guid === 'ga');
    const said = await warned({ machine: 'm1' });
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('name-of-ga');
  });

  it('gives no command for an app that is not in this config', async () => {
    m.execute.mockResolvedValue(answer({ 'g-other': NEEDS }));
    const said = await warned({ machine: 'm1', guid: 'g-other' });
    expect(said[0]).toContain('g-other');
    expect(said[0]).not.toContain('rdc repo up');
  });

  it('says so when the machine gives no answer, and does not fail', async () => {
    m.execute.mockResolvedValue({ success: false, exitCode: 1, error: 'no answer' });
    const said = await warned({ machine: 'm1' });
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('no answer');
  });
});
