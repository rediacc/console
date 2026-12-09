/**
 * check:ci-import-order -- every import block is in the order biome's organizeImports action writes.
 *
 * WHY THIS GATE EXISTS. `biome.json` turns the `source/organizeImports` assist action on, but the assist
 * is not a lint rule: `biome lint` never runs it, and `biome format` does not either. No script ran
 * `biome check`, so a misordered import block went unreported until someone ran `fix:imports` by hand
 * (measured 2026-12-07: 134 files carried one). This gate runs ONLY that action over the whole tree and
 * is red on any file it would rewrite.
 *
 * THE RULE. `biome check --only=source/organizeImports .` reports no `assist/source/organizeImports`
 * diagnostic. The repair is `biome check --only=source/organizeImports --write -- <file>`, named files
 * only (a bare `--write` over the tree is an operator decision).
 *
 * THE CONTROL. `--selftest` writes a misordered and an ordered block into a scratch directory with its own
 * minimal biome config and requires the first to be reported and the second not. The scan itself refuses to
 * pass when biome checked fewer than MIN_FILES files, so an empty or moved include set is not a clean tree.
 *
 * ---- gate ----
 * step: Import order
 * needs: node
 * lane: quality-code
 * selftest: true
 * why: biome's organizeImports assist runs in no script, so misordered imports were never reported
 * ---- end gate ----
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dispatchSelftest, selftestFailer } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const BIOME = path.join(ROOT, 'node_modules', '.bin', 'biome');
const CATEGORY = 'assist/source/organizeImports';
/** Anti-vacuity floor: biome's include set covers about 7,000 files today. */
const MIN_FILES = 1000;

interface Diagnostic {
  category?: string;
  location?: { path?: string | { file?: string } };
}
interface Report {
  summary?: { unchanged?: number; errors?: number };
  diagnostics?: Diagnostic[];
}

export interface Verdict {
  files: string[];
  checked: number;
}

function diagnosticPath(d: Diagnostic): string {
  const p = d.location?.path;
  if (typeof p === 'string') return p;
  return p?.file ?? '(unknown file)';
}

/** The files a biome JSON report names for a misordered import block. */
export function misordered(report: Report): Verdict {
  const files = (report.diagnostics ?? [])
    .filter((d) => d.category === CATEGORY)
    .map(diagnosticPath)
    .sort((a, b) => Number(a > b) - Number(a < b));
  const checked = (report.summary?.unchanged ?? 0) + (report.summary?.errors ?? 0);
  return { files, checked };
}

/** A missing biome binary is a loud failure with the fix in the message, never a spawn stack trace. */
export function biomeMissingMessage(biome: string, exists: boolean): string | null {
  return exists
    ? null
    : `✗ biome is not installed at ${biome}; the gate cannot judge import order without it. Fix: npm install && npm run install:natives`;
}

function runBiome(cwd: string, args: string[]): Report {
  const missing = biomeMissingMessage(BIOME, fs.existsSync(BIOME));
  if (missing) {
    console.error(missing);
    process.exit(1);
  }
  const res = spawnSync(
    BIOME,
    [
      'check',
      '--only=source/organizeImports',
      '--reporter=json',
      '--max-diagnostics=none',
      ...args,
    ],
    { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
  );
  if (res.error) throw res.error;
  try {
    return JSON.parse(res.stdout) as Report;
  } catch {
    throw new Error(
      `biome printed no JSON report (rc ${res.status}): ${(res.stderr || res.stdout).slice(0, 400)}`
    );
  }
}

function selftest(): void {
  const fail = selftestFailer((m) => `  FAIL  ${m}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'import-order-control-'));
  try {
    fs.writeFileSync(
      path.join(tmp, 'biome.json'),
      JSON.stringify({
        formatter: { enabled: false },
        linter: { enabled: false },
        assist: { actions: { source: { organizeImports: { level: 'on' } } } },
      })
    );
    fs.writeFileSync(
      path.join(tmp, 'ordered.ts'),
      "import fs from 'node:fs';\nimport { b } from './b';\n\nconsole.log(fs, b);\n"
    );
    fs.writeFileSync(
      path.join(tmp, 'planted.ts'),
      "import { b } from './b';\nimport fs from 'node:fs';\n\nconsole.log(fs, b);\n"
    );
    const both = misordered(runBiome(tmp, ['.']));
    if (both.checked < 2) fail(`the control scan saw ${both.checked} file(s), expected 2`);
    if (both.files.join() !== 'planted.ts')
      fail(`expected exactly planted.ts to be reported, got [${both.files.join(', ')}]`);
    console.log('  PASS  a misordered import is reported and an ordered one is not');
    const clean = misordered(runBiome(tmp, ['ordered.ts']));
    if (clean.files.length !== 0) fail('an ordered import block was reported');
    console.log('  PASS  CONTROL: an ordered file alone is accepted');
    if (biomeMissingMessage('/nonexistent/biome', false) === null)
      fail('a missing biome binary produced no message');
    if (biomeMissingMessage(BIOME, true) !== null) fail('a present biome binary produced a message');
    console.log('  PASS  a missing biome binary is a loud failure, a present one is not');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function main(): void {
  if (dispatchSelftest('check-import-order', selftest, ' (3 controls)')) return;
  const { files, checked } = misordered(runBiome(ROOT, ['.']));
  if (checked < MIN_FILES) {
    console.error(
      `✗ VACUOUS: biome checked ${checked} file(s), below the floor of ${MIN_FILES}; the include set in biome.json moved or collapsed.`
    );
    process.exit(1);
  }
  if (files.length > 0) {
    for (const f of files) console.error(`✗ ${f}  imports are not in organizeImports order`);
    console.error(
      `\n  ${files.length} file(s). Repair with: npx biome check --only=source/organizeImports --write -- <file>...`
    );
    process.exit(1);
  }
  console.log(`✓ import order: ${checked} file(s) checked, none misordered`);
}

if (isEntryPoint(import.meta.filename)) main();
