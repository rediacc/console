/**
 * The per-phase details of `repo migrate` (PLAN-detached-jobs J4, operator ruling 2026-10-30: "keep the per-phase
 * details"). renet records each phase's bytes and duration and the downtime window in the job's `migrate_result`
 * line; the reportMigrateResult step prints them in the foreground and, through the log replay, from `rdc job wait`.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractMigrateResult, renderMigrateResult } from '../../commands/repo-migrate.js';
import { awayOf, awaySince, sayAway } from '../../commands/repo-migrate-away.js';
import { outputService } from '../core/output.js';
import type { JobStatus } from '../executor/job-client.js';
import type { RenetEvent } from '../executor/types.js';
import { type JobWaitDeps, waitForJob } from '../jobs/job-wait.js';
import type { ClaimExec } from '../jobs/run-job.js';
import { planStep, resolveStepHandler, toTicketSteps } from '../jobs/steps.js';
import { type Ticket, TicketStore } from '../jobs/ticket-store.js';
import { telemetryService } from '../telemetry/telemetry.js';

const RESULT_LINE = JSON.stringify({
  migrate_result: {
    phases: [
      { name: 'bulk', transferMode: 'full', transferredBytes: 1_073_741_824, transferMs: 41_000 },
      { name: 'cutover', transferMode: 'delta', transferredBytes: 52_428_800, transferMs: 6_200 },
    ],
    downtimeMs: 9_500,
  },
});

let info: ReturnType<typeof vi.spyOn>;

function printed(): string[] {
  return info.mock.calls.map((c: unknown[]) => String(c[0]));
}

beforeEach(() => {
  info = vi.spyOn(outputService, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('migrate_result line', () => {
  it('is found between log lines and behind a relay prefix', () => {
    const output = `[repository_migrate] pushing\n[repository_migrate] ${RESULT_LINE}\ndone`;
    expect(extractMigrateResult(output)?.downtimeMs).toBe(9_500);
  });

  it('is absent from output that has none, or a malformed one', () => {
    expect(extractMigrateResult(undefined)).toBeUndefined();
    expect(extractMigrateResult('{"migrate_result": {"phases": 3}}\nplain')).toBeUndefined();
  });
});

describe('renderMigrateResult', () => {
  it('prints both transfers and the downtime with real numbers', () => {
    renderMigrateResult(RESULT_LINE);
    const lines = printed();
    expect(lines[0]).toBe('  Transferred 1.0 GB in 41s, and the app kept running');
    expect(lines[1]).toBe('  Cutover (DOWNTIME): 50.0 MB in 6.2s');
    expect(lines[2]).toBe(
      '  Stop and last copy: 9.5s, and the app is away until it has started on the new machine'
    );
    expect(lines.some((l) => l.includes('...'))).toBe(false);
  });

  it('says nothing of a stop after a first copy: nothing was stopped', () => {
    const phases = [{ name: 'bulk', transferredBytes: 1024, transferMs: 5 }];
    renderMigrateResult(
      JSON.stringify({ migrate_result: { phases, downtimeMs: 0, firstCopyOnly: true } })
    );
    expect(printed()).toEqual(['  Transferred 1.0 KB in 5 ms, and the app kept running']);
  });

  it('omits a transfer whose bytes renet could not measure, and prints nothing without a result', () => {
    renderMigrateResult(
      JSON.stringify({
        migrate_result: {
          phases: [
            { name: 'bulk', transferredBytes: -1, transferMs: 0 },
            { name: 'cutover', transferredBytes: -1, transferMs: 0 },
          ],
          downtimeMs: 2_000,
        },
      })
    );
    expect(printed().some((l) => l.includes('Transferred'))).toBe(false);
    expect(printed().join()).toContain('Stop and last copy: 2.0s');

    info.mockClear();
    renderMigrateResult('no result here');
    expect(info).not.toHaveBeenCalled();
  });
});

describe('the time an app was away', () => {
  const at = (startBegan: number, started: number) => ({ copied: 1000, startBegan, started });
  const result = extractMigrateResult(RESULT_LINE);
  const stop = { ran: true, downForMs: 9_600 };

  it('is the stop, the last copy and the start, and the parts add up', () => {
    const away = awayOf('shop', result, at(1400, 21_000), stop);
    expect(away).toEqual({
      ...{ repository: 'shop', downtimeMs: 9_500, awayMs: 29_500 },
      ...{ stopMs: 3_300, lastCopyMs: 6_200, waitedMs: 0, startMs: 20_000 },
    });
    sayAway(away);
    expect(printed()).toEqual([
      '  "shop" was away for 30s: stopping 3.3s, last copy 6.2s, start 20s',
    ]);
  });

  it('names the time in which nobody started it', () => {
    const away = awayOf('shop', result, at(31_000, 51_000), stop);
    expect(away).toMatchObject({ awayMs: 59_500, waitedMs: 30_000, startMs: 20_000 });
    sayAway(away);
    expect(printed()[0]).toContain('waiting for the start 30s, start 20s');
  });

  it('is never below zero by a clock that runs ahead, and is not said without a measured stop', () => {
    expect(awayOf('shop', result, at(500, 2500), stop)).toMatchObject({
      waitedMs: 0,
      startMs: 2000,
    });
    expect(awayOf('shop', undefined, at(1000, 2000), stop)).toBeUndefined();
    sayAway(undefined);
    expect(printed()).toEqual([]);
  });
});

describe('an app that an earlier attempt had stopped', () => {
  const at = { copied: 1000, startBegan: 1400, started: 21_000 };
  const result = extractMigrateResult(RESULT_LINE);

  it('was away since that stop, and the parts add up', () => {
    const away = awayOf('shop:test', result, at, { ran: true, downForMs: 529_500 });
    expect(away).toMatchObject({ awayMs: 549_500, earlierMs: 520_000, downtimeMs: 9_500 });
    expect(away).not.toHaveProperty('isAtLeast');
    const { earlierMs = 0, stopMs = 0, lastCopyMs = 0, waitedMs = 0, startMs = 0 } = away ?? {};
    expect(earlierMs + stopMs + lastCopyMs + waitedMs + startMs).toBe(away?.awayMs);
    sayAway(away);
    expect(printed()[0]).toContain('stopped by an earlier attempt');
  });

  it('was away for at least that long when the machine has no time for it', () => {
    const away = awayOf('shop:test', result, at, {});
    expect(away).toMatchObject({ isAtLeast: true, awayMs: 29_500 });
    sayAway(away);
    expect(printed()).toEqual([
      '  "shop:test" was away for at least 30s: stopping 3.3s, last copy 6.2s, start 20s',
    ]);
  });

  it('and whose disk was aside already is counted from the word of the machine', () => {
    expect(awaySince('shop', { ran: true, downForMs: 60_000 }, 5000)).toEqual({
      ...{ repository: 'shop', awayMs: 65_000, startMs: 5000 },
    });
    expect(awaySince('shop', { ran: true }, 5000)).toBeUndefined();
    expect(awaySince('shop', {}, 5000)).toBeUndefined();
    sayAway(awaySince('shop', { ran: true, downForMs: 25_000 }, 5000));
    expect(printed()).toEqual(['  "shop" was away for 30s: start 5.0s']);
  });

  it('that did not run before the move was not taken away', () => {
    expect(awayOf('shop', result, at, { ran: false })).toBeUndefined();
  });
});

describe('malformed phase entries', () => {
  const wrap = (phases: unknown[], downtimeMs: unknown = 1_000) =>
    JSON.stringify({ migrate_result: { phases, downtimeMs } });

  it('drops entries with missing, null, non-finite, negative or unknown fields', () => {
    const result = extractMigrateResult(
      wrap([
        { name: 'bulk', transferMs: 5 },
        { name: 'bulk', transferredBytes: null, transferMs: 5 },
        { name: 'bulk', transferredBytes: 10, transferMs: 'x' },
        { name: 'cutover', transferredBytes: 10, transferMs: -4 },
        { name: 'cutover', transferredBytes: -7, transferMs: 4 },
        { name: 'other', transferredBytes: 10, transferMs: 4 },
        null,
        { name: 'cutover', transferredBytes: 10, transferMs: 4 },
      ])
    );
    expect(result?.phases).toEqual([{ name: 'cutover', transferredBytes: 10, transferMs: 4 }]);
  });

  it('drops only the downtime when it is non-finite or negative, keeping the phase stats', () => {
    const bulk = { name: 'bulk', transferredBytes: 2048, transferMs: 1500 };
    expect(extractMigrateResult(wrap([bulk], null))).toEqual({
      phases: [bulk],
      downtimeMs: undefined,
    });
    expect(extractMigrateResult(wrap([bulk], -1))?.downtimeMs).toBeUndefined();
    renderMigrateResult(wrap([bulk], -1));
    expect(printed().some((l) => l.includes('Transferred'))).toBe(true);
    expect(printed().some((l) => l.includes('Downtime'))).toBe(false);
  });

  it('renders without throwing and omits the lines of dropped phases', () => {
    expect(() =>
      renderMigrateResult(wrap([{ name: 'bulk', transferredBytes: null, transferMs: null }]))
    ).not.toThrow();
    expect(printed().some((l) => l.includes('NaN') || l.includes('Transferred'))).toBe(false);
    expect(printed()).toContain(
      '  Stop and last copy: 1.0s, and the app is away until it has started on the new machine'
    );
  });

  it('never throws out of the report step when the output sink fails', () => {
    info.mockImplementation(() => {
      throw new Error('sink');
    });
    const trackError = vi.spyOn(telemetryService, 'trackError').mockImplementation(() => {});
    expect(() => renderMigrateResult(RESULT_LINE)).not.toThrow();
    expect(trackError).toHaveBeenCalledWith(expect.objectContaining({ message: 'sink' }), {
      operation: 'repo.migrate.report_result',
    });
  });

  it('prints a genuine zero-byte cutover (renet reports 0 when nothing was left to send, -1 when unmeasured)', () => {
    renderMigrateResult(wrap([{ name: 'cutover', transferredBytes: 0, transferMs: 300 }]));
    expect(printed()[0]).toBe('  Cutover (DOWNTIME): 0 B in 300 ms');
  });
});

describe('rdc job wait reads the result later', () => {
  let base: string;
  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), 'rdc-migrate-phases-'));
  });
  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  it('a ticket that finished while away replays the log and prints the phases once', async () => {
    const store = new TicketStore('rediacc', base);
    store.append('starting', 'r1', {
      machine: 'm1',
      verb: 'repo migrate',
      repo: 'web',
      startedAt: '2026-01-01T00:00:00Z',
      steps: toTicketSteps([planStep('reportMigrateResult')]),
    });
    store.append('started', 'r1', { jobId: 'j1a2b-0123abcd', via: { kind: 'ssh' } });
    store.append('finished', 'r1', { state: 'succeeded', exitCode: 0 });

    const claim: ClaimExec = async ({ steps }) =>
      steps.map((name) => ({ name, result: 'claimed' as const }));
    const replay = vi.fn((_c: unknown, _id: string, onEvent: (e: RenetEvent) => void) => {
      onEvent({ type: 'output', msg: 'pushing' } as RenetEvent);
      onEvent({ type: 'output', msg: RESULT_LINE } as RenetEvent);
      return Promise.resolve();
    });
    const deps: JobWaitDeps = {
      withConnection: (_m, fn) => fn({}),
      follow: async () => false,
      readStatus: async () => ({}) as JobStatus,
      replay,
      steps: {
        claim,
        resolve: resolveStepHandler,
        observer: { configName: 'rediacc' },
        warn: vi.fn(),
      },
    };

    const outcome = await waitForJob(store, store.find('j1a2b-0123abcd') as Ticket, deps, {
      onEvent: () => {},
    });

    expect(outcome.kind === 'finished' && outcome.steps.ran).toEqual(['reportMigrateResult']);
    expect(replay).toHaveBeenCalledTimes(1);
    expect(printed()).toContain(
      '  Stop and last copy: 9.5s, and the app is away until it has started on the new machine'
    );
    expect(printed()).toContain('  Cutover (DOWNTIME): 50.0 MB in 6.2s');
  });
});
