/**
 * A transfer that put a copy aside says so: which copy, what is there now, why, and the way back. For `repo push`,
 * `repo pull` and a move, from the one result line renet prints, whenever a ticket is read.
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const out = vi.hoisted(() => ({
  warned: [] as string[],
  printed: [] as unknown[],
  tracked: [] as unknown[],
  broken: false,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    success: vi.fn(),
    info: vi.fn(),
    warn: (line: string) => {
      if (out.broken) throw new Error('the output is closed');
      out.warned.push(line);
    },
    print: (value: unknown) => out.printed.push(value),
  },
}));
vi.mock('../../services/telemetry/telemetry.js', () => ({
  telemetryService: { trackError: (error: unknown) => out.tracked.push(error) },
}));

import { JOB_PLANS } from '../../services/jobs/plans.js';
import { planStep, resolveStepHandler, type StepContext } from '../../services/jobs/steps.js';
import { reportPushStats } from '../repo-push-stats.js';

const GUID = '11111111-1111-4111-8111-111111111111';
const GB = 1024 ** 3;
const putAside = {
  name: GUID,
  datastore: WK_DATASTORE_PATH,
  written: '2026-12-24T22:10:00.5Z',
  allocated: 41 * GB,
  why: 'other-sender',
  now: { written: '2026-12-25T02:00:00Z', allocated: 43 * GB },
};
const stats = {
  repository: 'shop',
  destination: GUID,
  destinationType: 'machine',
  size: 1,
  transferredAt: '',
  method: 'rsync',
  duration: '1s',
  transferMode: 'full',
  transferredBytes: 1,
  transferMs: 1,
};

beforeEach(() => Object.assign(out, { warned: [], printed: [], tracked: [], broken: false }));

const line = (key: string, result: unknown) =>
  `[backup] Transferring {x\n[backup] ${JSON.stringify({ [key]: result })}\n[backup] done`;

async function step(params: Record<string, string>, output: string | undefined): Promise<void> {
  const { params: planned } = planStep('reportTransfer', params);
  const handler = await resolveStepHandler('reportTransfer');
  await handler({ machine: 'm1', params: planned, output } as unknown as StepContext);
}

const push = (extra: object, format: 'table' | 'json' = 'table') =>
  reportPushStats(
    'shop',
    'm2',
    'machine',
    {
      success: true,
      exitCode: 0,
      durationMs: 1,
      stdout: line('push_result', { ...stats, ...extra }),
    },
    format
  );

describe('a copy that was put aside is said', () => {
  it('by a push: both copies with size and last write, the reason and the way back', () => {
    push({ putAside });
    expect(out.warned).toEqual([
      'A copy of "shop" on m2 was put aside and not deleted: it was not sent from here, or this side was put back to an ' +
        'earlier state since, so it may be the newer one. Put aside: 41.0 GB, last written 2026-12-24T22:10:00Z. In its ' +
        'place now: 43.0 GB, last written 2026-12-25T02:00:00Z. It stays until a person deletes it. To go back to it, run ' +
        `on m2: sudo renet repository put-aside --restore --name ${GUID} --datastore ${WK_DATASTORE_PATH}`,
    ]);
  });

  it.each([
    ['no-record', /can happen once, at the first transfer after an update of rdc/],
    ['other-image', /sent from another image than the one here today/],
    ['a reason of a later renet', /deleted: nothing proves that it is older/],
  ])('with the reason %s', (why, sentence) => {
    push({ putAside: { ...putAside, why } });
    expect(out.warned).toEqual([expect.stringMatching(sentence)]);
  });

  it.each([true, {}, { ...putAside, now: undefined }, { ...putAside, written: 5 }])(
    'also when its details cannot be read: %j',
    (raw) => {
      push({ putAside: raw });
      expect(out.warned).toEqual([expect.stringMatching(/"shop" on m2 was put aside.*--list$/)]);
    }
  );

  it('in a structured output as a warning and as data', () => {
    push({ putAside }, 'json');
    expect(out.printed).toEqual([expect.objectContaining({ putAside })]);
    expect(out.warned).toHaveLength(1);
  });

  it('by a pull, on the machine it arrived on', async () => {
    await step({ repo: 'shop', format: 'table' }, line('pull_result', { size: 5, putAside }));
    expect(out.warned).toEqual([expect.stringMatching(/"shop" on m1 was put aside/)]);
    expect(out.printed).toEqual([]);
  });

  it('by a pull in a structured output, with its result', async () => {
    await step({ repo: 'shop', format: 'json' }, line('pull_result', { size: 5, putAside }));
    expect(out.printed).toEqual([{ size: 5, putAside }]);
    expect(out.warned).toHaveLength(1);
  });

  it.each(['migrate_result', 'push_result'])('by a move, on its target: %s', async (key) => {
    await step({ repo: 'shop', target: 'm2' }, line(key, { phases: [], putAside }));
    expect(out.warned).toEqual([expect.stringMatching(/"shop" on m2 was put aside/)]);
    expect(out.printed).toEqual([]);
  });

  it('and a report that fails does not stop what follows it', async () => {
    out.broken = true;
    await step({ repo: 'shop' }, line('pull_result', { putAside }));
    expect(out.tracked).toHaveLength(1);
  });
});

describe('control', () => {
  it('nothing was put aside, or renet says nothing about it', async () => {
    push({});
    await step({ repo: 'shop', format: 'table' }, line('pull_result', { size: 5 }));
    await step({ repo: 'shop', format: 'json' }, 'Successfully pulled\n{"size": 5}\nnull {}');
    await step({ repo: 'shop' }, undefined);
    expect([out.warned, out.printed, out.tracked]).toEqual([[], [], []]);
  });

  it('every command that transfers a repository owes the report', () => {
    for (const command of ['repo push', 'repo pull', 'repo migrate']) {
      expect(JOB_PLANS[command].steps, command).toContain('reportTransfer');
    }
  });
});
