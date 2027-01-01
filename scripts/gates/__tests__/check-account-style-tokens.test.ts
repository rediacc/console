/**
 * The shrink-only baseline of scripts/gates/check-account-style-tokens.ts cannot be swapped on a real run
 * (review finding fb3ff65b.1). Before the fix, ACCOUNT_STYLE_TOKENS_BASELINE pointed the gate at any file:
 * an empty or padded one passed new findings, and `--write-baseline` drained into it.
 *
 *   npx tsx scripts/gates/__tests__/check-account-style-tokens.test.ts
 *
 * Folded into the gate's `--selftest` after scripts/__tests__/check-account-style-tokens.control.ts, whose
 * stale-entry case is the other direction: a swap INSIDE a SUBMODULE_PRESENCE_ROOT mirror is honoured.
 * Run with tsx, not vitest: the repository root's vitest.config.mjs refuses every root run by design.
 *
 * Each case drives the gate's REAL invocation over the real tree with the variable set, no mirror:
 *   copy     an exact copy of the committed baseline: before the fix the gate read it and passed (rc 0)
 *   empty    `{ "findings": [] }`: refused before the scan, so no finding is judged against it
 *   outside  a mirror named, the file outside it: refused
 *   write    `--write-baseline` with the swap: refused, and the swapped file is left byte for byte
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const GATE = 'scripts/gates/check-account-style-tokens.ts';
const BASELINE = path.join(REPO, '.ci/config/account-style-tokens.json');
const REFUSED = 'ACCOUNT_STYLE_TOKENS_BASELINE is set on a real run';
const OUTSIDE = 'lies outside the SUBMODULE_PRESENCE_ROOT mirror';

let failures = 0;
let passed = 0;
function check(label: string, ok: boolean, detail: string): void {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (ok) passed++;
  else {
    failures++;
    console.log(
      detail
        .split('\n')
        .slice(-15)
        .map((l) => `        ${l}`)
        .join('\n')
    );
  }
}

function gate(
  env: Record<string, string>,
  args: string[] = []
): { rc: number | null; out: string } {
  const base = { ...process.env };
  delete base.SUBMODULE_PRESENCE_ROOT;
  delete base.ACCOUNT_STYLE_TOKENS_BASELINE;
  const r = spawnSync('npx', ['tsx', GATE, ...args], {
    cwd: REPO,
    encoding: 'utf8',
    env: { ...base, ...env, FORCE_COLOR: '0' },
    timeout: 300_000,
  });
  return {
    rc: r.status,
    out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error) : ''}`,
  };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'style-tokens-swap-'));
try {
  const copy = path.join(tmp, 'copy.json');
  fs.copyFileSync(BASELINE, copy);
  const r1 = gate({ ACCOUNT_STYLE_TOKENS_BASELINE: copy });
  check(
    'a swapped copy of the committed baseline on a real run is refused, not read',
    r1.rc === 1 && r1.out.includes(REFUSED) && !r1.out.includes('baselined in'),
    `rc=${r1.rc}\n${r1.out}`
  );

  const empty = path.join(tmp, 'empty.json');
  fs.writeFileSync(empty, '{ "findings": [] }\n');
  const r2 = gate({ ACCOUNT_STYLE_TOKENS_BASELINE: empty });
  check(
    'an empty swapped baseline is refused before any finding is judged against it',
    r2.rc === 1 && r2.out.includes(REFUSED) && !r2.out.includes('new style-token finding'),
    `rc=${r2.rc}\n${r2.out}`
  );

  const mirror = path.join(tmp, 'mirror');
  fs.mkdirSync(mirror);
  const r3 = gate({ ACCOUNT_STYLE_TOKENS_BASELINE: copy, SUBMODULE_PRESENCE_ROOT: mirror });
  check(
    'a swapped baseline outside the named mirror is refused',
    r3.rc === 1 && r3.out.includes(OUTSIDE),
    `rc=${r3.rc}\n${r3.out}`
  );

  const before = fs.readFileSync(empty, 'utf8');
  const r4 = gate({ ACCOUNT_STYLE_TOKENS_BASELINE: empty }, ['--write-baseline']);
  check(
    '--write-baseline with a swapped baseline is refused and writes nothing',
    r4.rc === 1 && r4.out.includes(REFUSED) && fs.readFileSync(empty, 'utf8') === before,
    `rc=${r4.rc}\n${r4.out}`
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures > 0) {
  console.error(
    `✗ ${failures} baseline-swap control(s) failed: the shrink-only baseline of ${GATE} can be replaced from the environment.`
  );
  process.exit(1);
}
console.log(
  `✓ ${passed} baseline-swap controls passed: on a real run ACCOUNT_STYLE_TOKENS_BASELINE is refused and the committed baseline cannot be swapped or drained into another file.`
);
