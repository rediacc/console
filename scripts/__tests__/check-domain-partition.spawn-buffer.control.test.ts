/**
 * Planted control for the spawn buffer of check:ci-domain-partition (finding bd6c3072).
 *
 *   npx tsx scripts/__tests__/check-domain-partition.spawn-buffer.control.test.ts
 *
 * Run with tsx, not vitest: the repository root's vitest.config.mjs refuses every root run by design.
 *
 * `execFileSync` caps stdout at 1 MB unless `maxBuffer` is raised, so a `git ls-files --cached --others` listing past
 * that size died with ENOBUFS in a lease (a lease tree lists far more untracked names than the main checkout). The
 * gate is driven here with a fake `git` first on PATH whose `ls-files` prints a 2 MB listing, and the assertion is that
 * the run never reports ENOBUFS. Without the explicit `maxBuffer` the same run throws it.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GATE = path.join(REPO, 'scripts/gates/check-domain-partition.ts');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'domain-partition-enobufs-'));
const realGit = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
fs.writeFileSync(
  path.join(bin, 'git'),
  `#!/bin/sh
for a in "$@"; do
  if [ "$a" = "ls-files" ]; then
    i=0
    while [ $i -lt 40000 ]; do
      echo "scripts/gen/planted-listing-entry-number-$i.ts"
      i=$((i + 1))
    done
    exit 0
  fi
done
exec ${realGit} "$@"
`,
  { mode: 0o755 }
);

const r = spawnSync('npx', ['tsx', GATE], {
  cwd: REPO,
  encoding: 'utf8',
  maxBuffer: 1 << 28,
  env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` },
});
fs.rmSync(tmp, { recursive: true, force: true });

const text = `${r.stdout}\n${r.stderr}`;
if (r.status === null || text.trim() === '') {
  console.error(
    `FAIL: VACUOUS: the gate produced no output (status ${r.status}), so the planted listing was never read\n${r.error ?? ''}`
  );
  process.exit(1);
}
if (/ENOBUFS|maxBuffer/.test(text)) {
  console.error(
    `FAIL: a 2 MB git ls-files listing overflowed the spawn buffer\n${text.slice(0, 1500)}`
  );
  process.exit(1);
}
if (!/domain-partition|partition|scripts\//i.test(text)) {
  console.error(
    `FAIL: the gate printed nothing recognisable, so the listing may not have been read\n${text.slice(0, 1500)}`
  );
  process.exit(1);
}
console.log('  PASS  a 2 MB git ls-files listing is read without ENOBUFS');
