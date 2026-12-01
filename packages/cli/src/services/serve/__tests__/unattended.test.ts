/**
 * The executor side of an unattended window (PLAN-ai-security-fixes-mobile Design C1-C2, C4, C5; box UW2): only
 * auto-safe fixes run, an `auto-with-backup` fix is held, a data-loss hold survives the window, the CEK is gone after
 * the end, continue waits for the running task within the 2-hour cap, and a machine key's sealed copy opens only with
 * the machine's private key.
 */
import { cekHandoffEncrypt, exportAesKey, importAesKey } from '@rediacc/shared/config-crypto';
import { describe, expect, it, vi } from 'vitest';
import { AI_HOLD_DATA_LOSS } from '../../ai/autonomy.js';
import { openMachineKeyCopy } from '../machine-key.js';
import {
  admitUnattended,
  HEARTBEAT_INTERVAL_MS,
  type HeartbeatAnswer,
  UNATTENDED_HOLD_NOT_AUTO_SAFE,
  UNATTENDED_HOLD_WINDOW_ENDED,
  type UnattendedCall,
  UnattendedRun,
} from '../unattended.js';

const MIN = 60_000;
const ENDS = 8 * 60 * MIN;

const restart: UnattendedCall = {
  finding: {
    code: 'container.restart-loop',
    subject: 'shop/web',
    fix: { action: 'restart-container', class: 'auto-safe', window_only: false },
  },
};
const backupFirst: UnattendedCall = {
  finding: {
    code: 'repo.disk.high',
    subject: 'shop',
    fix: { action: 'trim-prune', class: 'auto-with-backup', window_only: false },
  },
};
const operatorOnly: UnattendedCall = {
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

function cek(): Promise<CryptoKey> {
  return importAesKey(crypto.getRandomValues(new Uint8Array(32)));
}

async function harness(calls: UnattendedCall[]) {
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
    cek: await cek(),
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
    expect(admitUnattended({ finding: { code: 'advisory.exposed', subject: 'x' } })).toMatchObject({
      run: false,
      code: UNATTENDED_HOLD_NOT_AUTO_SAFE,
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
    const h = await harness([restart, backupFirst, lossy]);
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
    const h = await harness([restart]);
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

  it('keeps the data-loss hold after the window ends and drops the CEK', async () => {
    const h = await harness([lossy]);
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
    const h = await harness([restart]);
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
    const h = await harness([restart]);
    await h.run.tick();
    h.at(ENDS + MIN);
    h.beat({ state: 'ending', stopNewWork: true });
    await h.run.tick();
    expect(h.run.hasKey()).toBe(false);
  });

  it('drops the key when the server marks the window stopped', async () => {
    const h = await harness([restart]);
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
      cek: await cek(),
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

describe('openMachineKeyCopy', () => {
  it('opens the owner-sealed copy with the machine private key only', async () => {
    const machine = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair;
    const raw = crypto.getRandomValues(new Uint8Array(32));
    const wrappedCek = await cekHandoffEncrypt(raw, machine.publicKey);
    const key = await openMachineKeyCopy(
      { id: 'k1', publicKey: 'pk', wrappedCek },
      machine.privateKey
    );
    expect([...(await exportAesKey(key))]).toEqual([...raw]);
    const other = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair;
    await expect(
      openMachineKeyCopy({ id: 'k1', publicKey: 'pk', wrappedCek }, other.privateKey)
    ).rejects.toThrow();
  });
});
