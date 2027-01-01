/**
 * Control for scripts/gates/check-ci-parity.ts loadScripts: a tracked listing past Node's 1 MiB
 * execFileSync default must be read whole.
 *
 * THE DEFECT THIS PINS. `git ls-files` on this tree printed 1,048,884 bytes on 2026-12-03, and the
 * spawn behind loadScripts carried no maxBuffer, so the "manifest and CI surface agree" leg of
 * `npm run gen:gates -- --check` died with `spawnSync git ENOBUFS` and no finding (fixed in 08861a0c34).
 *
 * The probe runs in a child so the fake `git` first on PATH reaches the gate's own spawn. The fake
 * prints 60,000 lines of about 40 bytes (over 2 MiB). The pass condition is that every line arrives:
 * a truncated read or a throw both fail it.
 *
 * `--gate <path>` names a gate module to probe instead of the real one, so the pre-fix source can be
 * run through the same probe to show the control goes red without the fix. The ambient environment
 * never picks the module: a stray GATE_UNDER_TEST is ignored, and the second case below pins that.
 *
 * Run: npx tsx scripts/__tests__/check-ci-parity.spawn-buffer.control.ts [--gate <path>]
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const gateFlag = process.argv.indexOf('--gate');
if (gateFlag > -1 && !process.argv[gateFlag + 1]) {
  console.error('--gate needs a path to a gate module; refusing to fall back to the real gate');
  process.exit(2);
}
const GATE =
  gateFlag > -1 && process.argv[gateFlag + 1]
    ? path.resolve(process.argv[gateFlag + 1])
    : path.resolve(import.meta.dirname, '../gates/check-ci-parity.ts');
const TSX = path.resolve(import.meta.dirname, '../../node_modules/.bin/tsx');
const LINES = 60_000;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-parity-spawn-buffer-'));
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
const fakeGit = path.join(bin, 'git');
fs.writeFileSync(
  fakeGit,
  `#!/bin/sh
i=0
while [ "$i" -lt ${LINES} ]; do
  echo "padding/directory/tracked-file-number-$i.txt"
  i=$((i + 1))
done
`,
  { mode: 0o755 }
);
const probePath = path.join(tmp, 'probe.ts');
fs.writeFileSync(
  probePath,
  `import { loadScripts } from ${JSON.stringify(GATE)};
const u = loadScripts(${JSON.stringify(tmp)});
console.log(JSON.stringify({ size: u.tracked.size, last: u.tracked.has('padding/directory/tracked-file-number-${LINES - 1}.txt') }));
`
);

let failed = 0;
// An ambient GATE_UNDER_TEST naming a missing module must not redirect the probe: the child run
// still has to probe the real gate and pass.
if (!process.argv.includes('--nested')) {
  const amb = spawnSync(TSX, [import.meta.filename, '--nested'], {
    encoding: 'utf-8',
    env: { ...process.env, GATE_UNDER_TEST: '/nonexistent/ambient-gate.ts' },
    maxBuffer: 64 * 1024 * 1024,
  });
  const ok = amb.status === 0;
  console.log(`${ok ? 'PASS' : 'FAIL'} an ambient GATE_UNDER_TEST does not redirect the probe`);
  if (!ok) failed++;
}
try {
  const r = spawnSync(TSX, [probePath], {
    encoding: 'utf-8',
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}` },
    maxBuffer: 64 * 1024 * 1024,
  });
  const out = r.stdout.trim().split('\n').pop() ?? '';
  let parsed: { size?: number; last?: boolean } = {};
  try {
    parsed = JSON.parse(out);
  } catch {
    /* a crash leaves no JSON; the assertions below report it */
  }
  const ok = r.status === 0 && parsed.size === LINES && parsed.last === true;
  console.log(
    `${ok ? 'PASS' : 'FAIL'} loadScripts reads a ${LINES}-line (over 1 MiB) tracked listing whole`
  );
  if (!ok) {
    failed++;
    console.log(`  status=${r.status} stdout=${out} stderr=${r.stderr.trim().split('\n')[0]}`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed === 0 ? 0 : 1);
