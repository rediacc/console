/**
 * Control for scripts/lib/controls.ts verdictRc: a failed count above zero returns 1 and prints the
 * failure line to stderr only; zero failures returns 0 and prints the ok line to stdout only.
 */
import process from 'node:process';
import { verdictRc } from '../lib/controls';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` -- ${detail}`}`);
  if (!ok) failed++;
}

function capture(fn: () => number): { rc: number; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  const log = console.log;
  const error = console.error;
  console.log = (...a: unknown[]) => void out.push(a.join(' '));
  console.error = (...a: unknown[]) => void err.push(a.join(' '));
  try {
    return { rc: fn(), out, err };
  } finally {
    console.log = log;
    console.error = error;
  }
}

for (const n of [1, 3]) {
  const r = capture(() => verdictRc(n, 'BAD', 'GOOD'));
  check(
    `failed=${n} returns 1 with the failure line on stderr only`,
    r.rc === 1 && r.err.join() === 'BAD' && r.out.length === 0,
    JSON.stringify(r)
  );
}
const ok = capture(() => verdictRc(0, 'BAD', 'GOOD'));
check(
  'failed=0 returns 0 with the ok line on stdout only',
  ok.rc === 0 && ok.out.join() === 'GOOD' && ok.err.length === 0,
  JSON.stringify(ok)
);

process.exit(failed > 0 ? 1 : 0);
