import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from '../../i18n/locales/en/cli.json' with { type: 'json' };
import { setCurrentOutputFormat } from '../../services/core/output-format.js';
import type { RenetEvent } from '../../services/executor/executor-factory.js';
import type { TimelineStep } from '../../utils/timeline.js';
import type { ForkPlan } from '../repo-fork.js';
import { createForkEventHandler, printForkResult } from '../repo-fork-timeline.js';

vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    setTimelineRendered: vi.fn(),
    warn: (line: string) => out.stderr.push(line),
    print: (data: unknown) => out.stdout.push(JSON.stringify(data)),
  },
}));

const out = vi.hoisted(() => ({
  stdout: [] as string[],
  stderr: [] as string[],
}));
vi.mock('../../services/core/request-context.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/core/request-context.js')>()),
  writeStdout: (s: string) => out.stdout.push(s),
  writeStderr: (s: string) => out.stderr.push(s),
}));

function runLegs(): void {
  const steps: TimelineStep[] = [];
  const handle = createForkEventHandler(steps);
  handle({ type: 'step_start', name: 'clone' });
  handle({ type: 'step_done', name: 'clone', duration_ms: 12 });
}

describe('fork timeline progress stream', () => {
  beforeEach(() => {
    out.stdout.length = 0;
    out.stderr.length = 0;
  });
  afterEach(() => setCurrentOutputFormat('table'));

  it('table format writes the timeline to stdout (control)', () => {
    setCurrentOutputFormat('table');
    runLegs();
    expect(out.stdout.join('')).toContain('✔');
    expect(out.stderr).toEqual([]);
  });

  it.each(['json', 'yaml', 'csv'] as const)(
    '-o %s keeps stdout empty and sends progress to stderr',
    (format) => {
      setCurrentOutputFormat(format);
      runLegs();
      expect(out.stdout).toEqual([]);
      expect(out.stderr.join('')).toContain('✔');
    }
  );

  it('an output event carrying a status mark follows the same stream rule (review 6a1a3502.1)', () => {
    const handle = createForkEventHandler([]);
    setCurrentOutputFormat('table');
    handle({ type: 'output', msg: '✔ cloned' });
    expect(out.stdout.join('')).toContain('✔ cloned');
    expect(out.stderr).toEqual([]);

    out.stdout.length = 0;
    setCurrentOutputFormat('json');
    handle({ type: 'output', msg: '✗ failed' });
    handle({ type: 'output', msg: 'Error: boom' });
    expect(out.stdout).toEqual([]);
    expect(out.stderr.join('')).toContain('✗ failed');
    expect(out.stderr.join('')).toContain('Error: boom');
  });

  it('an output event with no status mark prints nothing', () => {
    createForkEventHandler([])({ type: 'output', msg: 'plain chatter' });
    expect(out.stdout).toEqual([]);
    expect(out.stderr).toEqual([]);
  });
});

describe('a fork that is held', () => {
  /** What a fork prints for the events that renet sent while it was made. */
  function answer(format: 'json' | 'table', events: RenetEvent[]): Record<string, unknown> {
    out.stdout.length = 0;
    out.stderr.length = 0;
    setCurrentOutputFormat(format);
    const plan: Pick<ForkPlan, 'forkKey' | 'repositoryGuid' | 'parent' | 'options' | 'routeHeld'> =
      { forkKey: 'mail:try', repositoryGuid: 'g-2', parent: 'mail', options: { machine: 'm1' } };
    const handle = createForkEventHandler([], plan);
    for (const event of events) handle(event);
    printForkResult(plan as ForkPlan);
    return out.stdout.length > 0
      ? (JSON.parse(out.stdout.join('')) as Record<string, unknown>)
      : {};
  }
  afterEach(() => setCurrentOutputFormat('table'));
  const held: RenetEvent = { type: 'run_data', key: 'routeHeld', value: true };

  it('is said on stderr, and as a field in JSON', () => {
    expect(answer('json', [held])).toMatchObject({ repository: 'mail:try', routeHeld: true });
    expect(out.stderr).toEqual(['commands.repo.fork.routeHeld']);
    answer('table', [held]);
    expect(out.stdout).toEqual([]);
    expect(out.stderr).toEqual(['commands.repo.fork.routeHeld']);
  });

  it('control: another value of the run says nothing', () => {
    const other: RenetEvent = { type: 'run_data', key: 'networkId', value: 2816 };
    expect(answer('json', [other, { ...held, value: false }])).not.toHaveProperty('routeHeld');
    expect(out.stderr).toEqual([]);
  });

  it('the English lines state a fact and name no command, since an AI reads them too', () => {
    const repo = catalog.commands.repo;
    for (const line of [repo.fork.routeHeld, repo.route.statusHeld]) {
      expect(line).toContain('no address');
      expect(line).not.toMatch(/rdc |renet |lift|--/);
    }
  });
});
