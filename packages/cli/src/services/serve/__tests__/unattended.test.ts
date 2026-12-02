/**
 * The executor side of an unattended window (PLAN-ai-security-fixes-mobile Design C1-C2, C4, C5; box UW2;
 * PLAN-config-unlock-security E7): only auto-safe fixes on the slice's machines run, an `auto-with-backup` fix and a
 * call on another machine are held, a data-loss hold survives the window, the slice payload is gone after the end,
 * at the slice's own expiry and on a 410, and continue waits for the running task within the 2-hour cap.
 */
import type { UnattendedSlicePayload } from '@rediacc/shared/config-crypto';
import { describe, expect, it, vi } from 'vitest';
import { AI_HOLD_DATA_LOSS } from '../../ai/autonomy.js';
import {
  admitUnattended,
  HEARTBEAT_INTERVAL_MS,
  type HeartbeatAnswer,
  UNATTENDED_HOLD_NOT_AUTO_SAFE,
  UNATTENDED_HOLD_OUT_OF_SCOPE,
  UNATTENDED_HOLD_WINDOW_ENDED,
  type UnattendedCall,
  UnattendedRun,
} from '../unattended.js';
import { AccountCallError } from '../unattended-account.js';

const MIN = 60_000;
const ENDS = 8 * 60 * MIN;

const restart: UnattendedCall = {
  dataLoss: 'none',
  machine: 'm1',
  finding: {
    code: 'container.restart-loop',
    subject: 'shop/web',
    fix: { action: 'restart-container', class: 'auto-safe', window_only: false },
  },
};
const backupFirst: UnattendedCall = {
  dataLoss: 'none',
  machine: 'm1',
  finding: {
    code: 'repo.disk.high',
    subject: 'shop',
    fix: { action: 'trim-prune', class: 'auto-with-backup', window_only: false },
  },
};
const operatorOnly: UnattendedCall = {
  dataLoss: 'none',
  machine: 'm1',
  finding: {
    code: 'service.failed',
    subject: 'shop/cron',
    fix: { action: 'restart-service', class: 'operator-only', window_only: false },
  },
};
const lossy: UnattendedCall = { ...restart, dataLoss: 'possible' };

function answer(over: Partial<HeartbeatAnswer> = {}): HeartbeatAnswer {
  return {
    state: 'open',
    endChoice: null,
    endsAt: new Date(ENDS).toISOString(),
    removeBy: new Date(ENDS + 120 * MIN).toISOString(),
    stopNewWork: false,
    dropKey: false,
    ...over,
  };
}

/** A payload as a run holds it once opened; the seal and the leaf keys are the window and machine-key tests' part. */
function payload(expiresAt = ENDS + 24 * 60 * MIN): UnattendedSlicePayload {
  return {
    v: 1,
    sliceId: 'slice-1',
    orgId: 'org-1',
    kind: 'window',
    scope: { machines: ['m1'], repos: [] },
    configs: [],
    expiresAt,
    approvedBy: 'user-alice',
  };
}

function harness(calls: UnattendedCall[], expiresAt?: number) {
  let t = 0;
  let beat = answer();
  let running = false;
  const holds: Array<{ code: string; finding: string }> = [];
  const applied: string[] = [];
  const deps = {
    heartbeat: vi.fn(() => Promise.resolve(beat)),
    runChecks: vi.fn(() => Promise.resolve(calls)),
    applyFix: vi.fn((call: UnattendedCall) => {
      applied.push(call.finding.code);
      return Promise.resolve();
    }),
    holds: {
      hold: vi.fn((e: { code: string; finding: string }) => {
        holds.push(e);
        return Promise.resolve();
      }),
    },
    taskRunning: () => running,
    removeContainer: vi.fn(() => Promise.resolve()),
    now: () => t,
  };
  const run = new UnattendedRun({
    mode: 'window',
    payload: payload(expiresAt),
    checkIntervalMs: 15 * MIN,
    deps,
  });
  return {
    run,
    deps,
    holds,
    applied,
    at: (ms: number) => {
      t = ms;
    },
    beat: (b: Partial<HeartbeatAnswer>) => {
      beat = answer(b);
    },
    task: (r: boolean) => {
      running = r;
    },
  };
}

describe('admission', () => {
  it('runs only an auto-safe fix with no data loss', () => {
    expect(admitUnattended(restart)).toEqual({ run: true });
    expect(admitUnattended(backupFirst)).toMatchObject({
      run: false,
      code: UNATTENDED_HOLD_NOT_AUTO_SAFE,
    });
    expect(admitUnattended(operatorOnly)).toMatchObject({
      run: false,
      code: UNATTENDED_HOLD_NOT_AUTO_SAFE,
    });
    expect(
      admitUnattended({ dataLoss: 'none', finding: { code: 'advisory.exposed', subject: 'x' } })
    ).toMatchObject({
      run: false,
      code: UNATTENDED_HOLD_NOT_AUTO_SAFE,
    });
  });

  it('holds a call on a machine outside the slice, or naming none, before its class is read', () => {
    expect(admitUnattended(restart, false, ['m1'])).toEqual({ run: true });
    expect(admitUnattended({ ...restart, machine: 'm2' }, false, ['m1'])).toMatchObject({
      run: false,
      code: UNATTENDED_HOLD_OUT_OF_SCOPE,
    });
    expect(
      admitUnattended({ dataLoss: 'none', finding: restart.finding }, false, ['m1'])
    ).toMatchObject({
      run: false,
      code: UNATTENDED_HOLD_OUT_OF_SCOPE,
    });
  });

  it('holds a data-loss call whatever its class, and nothing new after the end', () => {
    expect(admitUnattended(lossy)).toMatchObject({ run: false, code: AI_HOLD_DATA_LOSS });
    expect(admitUnattended(lossy, true)).toMatchObject({ run: false, code: AI_HOLD_DATA_LOSS });
    expect(admitUnattended(restart, true)).toMatchObject({
      run: false,
      code: UNATTENDED_HOLD_WINDOW_ENDED,
    });
  });
});

describe('UnattendedRun', () => {
  it('applies the auto-safe fix and holds the auto-with-backup and data-loss calls', async () => {
    const h = harness([restart, backupFirst, lossy]);
    await h.run.tick();
    expect(h.deps.heartbeat).toHaveBeenCalledTimes(1);
    expect(h.applied).toEqual(['container.restart-loop']);
    expect(h.holds.map((x) => [x.code, x.finding])).toEqual([
      [UNATTENDED_HOLD_NOT_AUTO_SAFE, 'repo.disk.high'],
      [AI_HOLD_DATA_LOSS, 'container.restart-loop'],
    ]);
    expect(h.deps.applyFix).toHaveBeenCalledTimes(1);
  });

  it('beats every 2 minutes and checks on the team interval', async () => {
    const h = harness([restart]);
    await h.run.tick();
    h.at(MIN);
    await h.run.tick();
    expect(h.deps.heartbeat).toHaveBeenCalledTimes(1);
    h.at(HEARTBEAT_INTERVAL_MS);
    await h.run.tick();
    expect(h.deps.heartbeat).toHaveBeenCalledTimes(2);
    expect(h.deps.runChecks).toHaveBeenCalledTimes(1);
    h.at(15 * MIN);
    await h.run.tick();
    expect(h.deps.runChecks).toHaveBeenCalledTimes(2);
  });

  it('applies a fix on a slice machine and holds the same fix on another machine', async () => {
    const h = harness([restart, { ...restart, machine: 'm2' }]);
    await h.run.tick();
    expect(h.applied).toEqual(['container.restart-loop']);
    expect(h.holds.map((x) => x.code)).toEqual([UNATTENDED_HOLD_OUT_OF_SCOPE]);
  });

  it('drops the payload once the slice expiry passes, with no heartbeat asked', async () => {
    const h = harness([restart], 30 * MIN);
    await h.run.tick();
    expect(h.run.hasKey()).toBe(true);
    h.at(30 * MIN);
    await h.run.tick();
    expect(h.run.hasKey()).toBe(false);
    expect(h.run.state()).toBe('finished');
    expect(h.deps.heartbeat).toHaveBeenCalledTimes(1);
    expect(h.deps.runChecks).toHaveBeenCalledTimes(1);
  });

  it('drops the payload when the account answers 410 for the slice, and keeps it on another failure', async () => {
    const h = harness([restart]);
    h.deps.runChecks.mockImplementationOnce(() =>
      Promise.reject(new AccountCallError('configs answered 503', 503))
    );
    await expect(h.run.tick()).rejects.toThrow(/503/);
    expect(h.run.hasKey()).toBe(true);
    h.deps.runChecks.mockImplementationOnce(() =>
      Promise.reject(new AccountCallError('configs answered 410', 410, 'EXECUTOR_SLICE_GONE'))
    );
    h.at(15 * MIN);
    await h.run.tick();
    expect(h.run.hasKey()).toBe(false);
    expect(h.deps.removeContainer).toHaveBeenCalledTimes(1);
  });

  it('keeps the data-loss hold after the window ends and drops the payload', async () => {
    const h = harness([lossy]);
    await h.run.tick();
    expect(h.run.hasKey()).toBe(true);
    h.at(ENDS + MIN);
    h.beat({ state: 'closed', endChoice: 'remove', stopNewWork: true, dropKey: true });
    await h.run.tick();
    expect(h.run.hasKey()).toBe(false);
    expect(h.run.state()).toBe('finished');
    expect(h.deps.removeContainer).toHaveBeenCalledTimes(1);
    // The hold was written to the executor's store and nothing cleared it; no fix ran.
    expect(h.holds).toEqual([expect.objectContaining({ code: AI_HOLD_DATA_LOSS })]);
    expect(h.deps.applyFix).not.toHaveBeenCalled();
    // A finished run does nothing more.
    h.at(ENDS + 10 * MIN);
    await h.run.tick();
    expect(h.deps.heartbeat).toHaveBeenCalledTimes(2);
    expect(h.deps.removeContainer).toHaveBeenCalledTimes(1);
  });

  it('starts no new work at the end, waits for the running task under continue, and stops at the cap', async () => {
    const h = harness([restart]);
    await h.run.tick();
    h.task(true);
    h.at(ENDS + MIN);
    h.beat({ state: 'ending', endChoice: 'continue', stopNewWork: true });
    await h.run.tick();
    expect(h.run.state()).toBe('ending');
    expect(h.run.hasKey()).toBe(true);
    expect(h.deps.runChecks).toHaveBeenCalledTimes(1);

    // Still running inside the cap: kept.
    h.at(ENDS + 60 * MIN);
    await h.run.tick();
    expect(h.run.hasKey()).toBe(true);
    // Past the cap: gone, even though the task still runs.
    h.at(ENDS + 121 * MIN);
    await h.run.tick();
    expect(h.run.hasKey()).toBe(false);
    expect(h.deps.removeContainer).toHaveBeenCalledTimes(1);
  });

  it('ends at once at the end when no task runs and the opener has not answered', async () => {
    const h = harness([restart]);
    await h.run.tick();
    h.at(ENDS + MIN);
    h.beat({ state: 'ending', stopNewWork: true });
    await h.run.tick();
    expect(h.run.hasKey()).toBe(false);
  });

  it('does not keep the key past the end for an opener who never answered, even with a task running', async () => {
    const h = harness([restart]);
    await h.run.tick();
    h.task(true);
    h.at(ENDS + MIN);
    h.beat({ state: 'ending', endChoice: null, stopNewWork: true });
    await h.run.tick();
    expect(h.run.hasKey()).toBe(false);
  });

  it('starts no fix on a key that end() dropped during an earlier fix', async () => {
    const h = harness([
      restart,
      { ...restart, finding: { ...restart.finding, subject: 'shop/api' } },
    ]);
    h.deps.applyFix.mockImplementationOnce(async () => {
      await h.run.end();
    });
    await h.run.tick();
    expect(h.deps.applyFix).toHaveBeenCalledTimes(1);
  });

  it('drops the key when the server marks the window stopped', async () => {
    const h = harness([restart]);
    await h.run.tick();
    h.at(20 * MIN);
    h.beat({ state: 'stopped', stopNewWork: true, dropKey: true });
    await h.run.tick();
    expect(h.run.hasKey()).toBe(false);
  });

  it('runs a machine key with no heartbeat and the same admission', async () => {
    const applied: string[] = [];
    const holds: string[] = [];
    const run = new UnattendedRun({
      mode: 'machine-key',
      payload: payload(),
      checkIntervalMs: MIN,
      deps: {
        runChecks: async () => [restart, backupFirst],
        applyFix: async (c) => void applied.push(c.finding.code),
        holds: { hold: async (e) => void holds.push(e.code) },
        taskRunning: () => false,
        removeContainer: async () => undefined,
        now: () => 0,
      },
    });
    await run.tick();
    expect(applied).toEqual(['container.restart-loop']);
    expect(holds).toEqual([UNATTENDED_HOLD_NOT_AUTO_SAFE]);
    await run.end();
    expect(run.hasKey()).toBe(false);
  });
});
