/**
 * Control for scripts/lib/controls.ts summarizeControls: its return value is an exit status, so it is 0 or 1, never the failure count. A count that is a multiple of 256 would exit 0 through process.exit (review 52c7a847.1).
 */
import process from 'node:process';
import { summarizeControls } from '../lib/controls';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` -- ${detail}`}`);
  if (!ok) failed++;
}

const quiet = { log: () => undefined, err: () => undefined };
const bad = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `c${i}`, ok: false }));

// 256 and 512 are the counts that would wrap to exit 0 if the failure count were returned.
for (const n of [1, 2, 255, 256, 512]) {
  const rc = summarizeControls(bad(n), quiet);
  check(`${n} failing controls return 1`, rc === 1, `rc=${rc}`);
}
check('passing controls return 0', summarizeControls([{ name: 'a', ok: true }], quiet) === 0);
check('no controls return 1', summarizeControls([], quiet) === 1);

process.exit(failed > 0 ? 1 : 0);
