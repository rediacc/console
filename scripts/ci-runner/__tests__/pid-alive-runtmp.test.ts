/**
 * Controls for the runtmp sweep's liveness probe (run with `npx tsx`): a run dir stamped with pid 0 names no process, so it is swept, while the dir of a live pid is kept.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { stamp, sweepDead } from '../../lib/runtmp.ts';

let failed = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pid-alive-rt-'));
try {
  const prefix = 'pidalive-';
  const zero = path.join(base, `${stamp(prefix, 0)}x`);
  const live = path.join(base, `${stamp(prefix, process.pid)}x`);
  fs.mkdirSync(zero);
  fs.mkdirSync(live);
  sweepDead(prefix, base);
  check('a run dir stamped with pid 0 is swept', !fs.existsSync(zero));
  check('control: the dir of a live pid is kept', fs.existsSync(live));
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}
process.exit(failed === 0 ? 0 : 1);
