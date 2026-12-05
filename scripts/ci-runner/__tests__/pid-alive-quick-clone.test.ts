/**
 * Controls for the quick-clone lock liveness probe (run with `npx tsx`): a lock recording pid 0, a negative pid or a non-number is stale and taken over, while a live holder is kept.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { acquireLock, pidAlive } from '../quick-clone.ts';

let failed = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}

check('control: the live process.pid is alive', pidAlive(process.pid));
check('pid 0 is not alive', !pidAlive(0));
check('pid -1 is not alive', !pidAlive(-1));
check('NaN is not alive', !pidAlive(Number.NaN));
check('a fractional pid is not alive', !pidAlive(1.5));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pid-alive-qc-'));
try {
  const note = (): void => undefined;
  for (const bad of [0, -1]) {
    const lock = path.join(dir, `lock-${bad}`);
    fs.writeFileSync(lock, JSON.stringify({ pid: bad, at: new Date().toISOString() }));
    check(`a lock recording pid ${bad} is taken over`, await acquireLock(lock, note, 0, 1));
  }
  const live = path.join(dir, 'lock-live');
  fs.writeFileSync(live, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
  check('control: a lock held by a live pid is kept', !(await acquireLock(live, note, 0, 1)));
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(failed === 0 ? 0 : 1);
