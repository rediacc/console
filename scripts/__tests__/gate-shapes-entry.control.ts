/**
 * Control for the entry guard of scripts/lib/gate-shapes-selftest.ts.
 *
 * THE DEFECT THIS PINS. The selftest compared `import.meta.filename` with `process.argv[1]` as raw
 * strings, so a launch through a symlinked directory evaluated false, ran no case and exited 0
 * with no output. Here the selftest is launched through a symlink and must print its PASS lines;
 * the old comparison is evaluated beside it as the control that the fixture reproduces the defect.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const SCRIPTS = path.resolve(import.meta.dirname, '..');
const TSX = path.resolve(SCRIPTS, '../node_modules/.bin/tsx');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-shapes-entry-'));
let failed = 0;
const check = (name: string, ok: boolean): void => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
};

try {
  fs.symlinkSync(SCRIPTS, path.join(tmp, 'linked'));
  const real = path.join(SCRIPTS, 'lib/gate-shapes-selftest.ts');
  const viaLink = path.join(tmp, 'linked/lib/gate-shapes-selftest.ts');
  check(
    'the fixture defeats a raw argv[1] comparison',
    fs.realpathSync(viaLink) === real && viaLink !== real
  );
  // The old comparison, evaluated: a probe launched through a symlinked directory sees the two raw strings differ.
  fs.mkdirSync(path.join(tmp, 'probe'));
  fs.writeFileSync(
    path.join(tmp, 'probe/old-compare.mts'),
    'console.log(String(import.meta.filename === process.argv[1]));\n'
  );
  fs.symlinkSync(path.join(tmp, 'probe'), path.join(tmp, 'probe-linked'));
  const old = spawnSync(TSX, [path.join(tmp, 'probe-linked/old-compare.mts')], {
    encoding: 'utf8',
  });
  check(
    'the old raw argv[1] comparison is false through a symlinked directory',
    old.status === 0 && old.stdout.trim() === 'false'
  );
  const direct = spawnSync(TSX, [path.join(tmp, 'probe/old-compare.mts')], { encoding: 'utf8' });
  check(
    'the old raw argv[1] comparison is true on the direct path (control)',
    direct.status === 0 && direct.stdout.trim() === 'true'
  );
  const run = spawnSync(TSX, [viaLink], { encoding: 'utf8' });
  check('a launch through a symlinked directory exits 0', run.status === 0);
  check(
    'a launch through a symlinked directory runs its cases',
    /controls passed/.test(run.stdout)
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed === 0 ? 0 : 1);
