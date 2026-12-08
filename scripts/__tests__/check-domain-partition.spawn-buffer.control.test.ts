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
// Cleanup on every exit path, process.exit included.
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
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

// VACUOUS guard: the planted listing must really be oversized, else the run below proves nothing about the buffer.
const MIN_PLANTED_LISTING_BYTES = 1024 * 1024;
const probe = spawnSync('git', ['ls-files'], {
  cwd: REPO,
  encoding: 'utf8',
  maxBuffer: 1 << 28,
  env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` },
});
if (probe.error || probe.status !== 0) {
  console.error(
    `FAIL: the planted git probe did not run cleanly (status ${probe.status}, signal ${probe.signal ?? 'none'}): ${probe.error?.message ?? (probe.stderr ?? '').slice(0, 500)}`
  );
  process.exit(1);
}
if ((probe.stdout ?? '').length < MIN_PLANTED_LISTING_BYTES) {
  console.error(
    `FAIL: VACUOUS: the planted git listing is ${(probe.stdout ?? '').length} bytes, floor ${MIN_PLANTED_LISTING_BYTES}; the fake git is not first on PATH, so the buffer is untested`
  );
  process.exit(1);
}

const r = spawnSync('npx', ['tsx', GATE], {
  cwd: REPO,
  encoding: 'utf8',
  maxBuffer: 1 << 28,
  env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` },
});

type Run = { status: number | null; stdout: string; stderr: string; error?: Error };

/** Overflow is judged first: a null status with partial output is the spawn error, not an empty run. */
function classify(r: Run): 'overflow' | 'vacuous' | 'unrecognised' | 'ok' {
  const text = `${r.stdout}\n${r.stderr}`;
  const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ENOBUFS' || /ENOBUFS|maxBuffer/.test(text)) return 'overflow';
  if (r.status === null || text.trim() === '') return 'vacuous';
  if (!/domain-partition|partition|scripts\//i.test(text)) return 'unrecognised';
  return 'ok';
}

const enobufs = Object.assign(new Error('spawnSync npx ENOBUFS'), { code: 'ENOBUFS' });
const cases: [string, Run, string][] = [
  [
    'ENOBUFS with partial output reports the overflow',
    { status: null, stdout: 'scripts/gen/a.ts\n', stderr: '', error: enobufs },
    'overflow',
  ],
  ['a clean empty run still reports VACUOUS', { status: 0, stdout: '', stderr: '' }, 'vacuous'],
];
for (const [name, run, want] of cases) {
  const got = classify(run);
  if (got !== want) {
    console.error(`FAIL: ${name}: classified ${got}, wanted ${want}`);
    process.exit(1);
  }
  console.log(`  PASS  ${name}`);
}

const text = `${r.stdout}\n${r.stderr}`;
const verdict = classify(r);
if (verdict === 'overflow') {
  console.error(
    `FAIL: a 2 MB git ls-files listing overflowed the spawn buffer\n${text.slice(0, 1500)}`
  );
  process.exit(1);
}
if (verdict === 'vacuous') {
  console.error(
    `FAIL: VACUOUS: the gate produced no output (status ${r.status}), so the planted listing was never read\n${r.error ?? ''}`
  );
  process.exit(1);
}
if (verdict === 'unrecognised') {
  console.error(
    `FAIL: the gate printed nothing recognisable, so the listing may not have been read\n${text.slice(0, 1500)}`
  );
  process.exit(1);
}
console.log('  PASS  a 2 MB git ls-files listing is read without ENOBUFS');
