/**
 * Controls for scripts/ci-runner/lease-seed.ts rewriteDirPrefix (run with `npx tsx`), the rewrite that points a copied typecheck stamp at the lease (reviews 3f69305a.1 and .3).
 *
 * The cases: a plain checkout path, a path holding a backslash and a double quote (JSON-escaped in the stamp), a longer directory that only ends in the checkout path, a `$` in the replacement, a tsbuildinfo relative prefix, and controls that a plain path and a different path behave.
 */
import process from 'node:process';
import { rewriteDirPrefix, rewriteRelativePrefix } from '../lease-seed';

let failed = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}

const stamp = (...paths: string[]): string => JSON.stringify({ inputs: paths });

check(
  'a plain checkout path is rewritten in keys and in an argument',
  rewriteDirPrefix(
    stamp('/w/main/a.ts', '--tsBuildInfoFile=/w/main/x.tsbuildinfo'),
    '/w/main',
    '/w/lease'
  ) === stamp('/w/lease/a.ts', '--tsBuildInfoFile=/w/lease/x.tsbuildinfo')
);

const odd = '/w/odd"dir\\here';
check(
  'a path with a double quote and a backslash is matched in its JSON-escaped form',
  rewriteDirPrefix(stamp(`${odd}/a.ts`), odd, '/w/lease') === stamp('/w/lease/a.ts')
);
// Control: a path with no escaped character takes the same route and still rewrites, so the assertion above is not satisfied by a rewrite that matches everything.
check(
  'control: a plain path is rewritten through the same escaped route',
  rewriteDirPrefix(stamp('/w/main/a.ts'), '/w/main', '/w/lease') === stamp('/w/lease/a.ts')
);
check(
  'control: a different path is left in place',
  rewriteDirPrefix(stamp(`${odd}/a.ts`), '/w/other', '/w/lease') === stamp(`${odd}/a.ts`)
);

const relOdd = '../od"d\\main';
check(
  'a tsbuildinfo relative prefix with a quote and a backslash is rewritten in its JSON-escaped form',
  rewriteRelativePrefix(stamp(`${relOdd}/a.ts`), relOdd, '../lease') === stamp('../lease/a.ts')
);
check(
  'control: a relative prefix that does not start at a quote is left alone',
  rewriteRelativePrefix(stamp(`x${relOdd}/a.ts`), relOdd, '../lease') === stamp(`x${relOdd}/a.ts`)
);

check(
  'a directory that only ends in the checkout path is left alone',
  rewriteDirPrefix(stamp('/other/w/main/a.ts', '/w/main2/a.ts'), '/w/main', '/w/lease') ===
    stamp('/other/w/main/a.ts', '/w/main2/a.ts')
);

check(
  'a dollar sign in the lease path is written as it is',
  rewriteDirPrefix(stamp('/w/main/a.ts'), '/w/main', '/w/$&lease') === stamp('/w/$&lease/a.ts')
);

process.exit(failed === 0 ? 0 : 1);
