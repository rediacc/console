/**
 * Controls for scripts/ci-runner/lease-seed.ts rewriteDirPrefix (run with `npx tsx`), the rewrite that points a copied typecheck stamp at the lease (reviews 3f69305a.1 and .3).
 *
 * The cases: a plain checkout path, a path holding a backslash and a double quote (JSON-escaped in the stamp), a longer directory that only ends in the checkout path, a `$` in the replacement, and the control that the old split-and-join missed the escaped path.
 */
import process from 'node:process';
import { rewriteDirPrefix } from '../lease-seed';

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
// Control: the unescaped split the old code used finds nothing in that text, so the assertion above can fail.
check(
  'control: the unescaped split leaves the escaped path in place',
  stamp(`${odd}/a.ts`).split(`${odd}/`).join('/w/lease/') === stamp(`${odd}/a.ts`)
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
