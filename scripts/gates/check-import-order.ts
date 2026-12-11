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

interface BiomeOverride {
  includes?: string[];
  assist?: {
    enabled?: boolean;
    actions?: { source?: { organizeImports?: string | { level?: string } } };
  };
}

/** Whether an override turns organizeImports off for its files, by any of the three spellings the biome schema allows: `{ level: 'off' }`, the plain string `'off'`, or `assist.enabled: false`. */
function overrideTurnsOff(o: BiomeOverride): boolean {
  if (o.assist?.enabled === false) return true;
  const org = o.assist?.actions?.source?.organizeImports;
  return (typeof org === 'string' ? org : org?.level) === 'off';
}

/** The exact paths a biome config turns organizeImports off for: `--only=source/organizeImports` forces the action on every file and ignores those overrides, so the gate must honour them itself (persist-unification.test.ts keeps its config-redirect import first on purpose; review 6b2e53f5.1). */
export function organizeImportsOff(config: { overrides?: BiomeOverride[] }): Set<string> {
  const off = new Set<string>();
  for (const o of config.overrides ?? []) {
    if (!overrideTurnsOff(o)) continue;
    for (const inc of o.includes ?? []) off.add(inc);
  }
  return off;
}

/** The exemptions the gate accepts, pinned here so a PR cannot widen them by editing biome.json alone (review bc52d577.2): a new organizeImports-off override needs an edit of this list, which review sees. */
export const PINNED_OFF: Record<string, string> = {
  'packages/cli/tests/**/*.ts':
    'CLI tests keep vi.mock hoisting order and config-redirect imports first',
  'packages/cli/src/services/__tests__/persist-unification.test.ts':
    'its config-redirect import must stay first on purpose (review 6b2e53f5.1)',
};

/** Every glob a biome config turns organizeImports off for that is not in `pinned`. */
export function unpinnedOff(
  config: { overrides?: BiomeOverride[] },
  pinned: Record<string, string> = PINNED_OFF
): string[] {
  return [...organizeImportsOff(config)].filter((g) => !Object.hasOwn(pinned, g)).sort();
}

/** The refusal text main() prints when a config turns organizeImports off outside `pinned`, or null when every exemption is pinned. */
export function pinnedOffFailure(
  config: { overrides?: BiomeOverride[] },
  pinned: Record<string, string> = PINNED_OFF
): string | null {
  const unpinned = unpinnedOff(config, pinned);
  if (unpinned.length === 0) return null;
  return [
    ...unpinned.map(
      (g) =>
        `✗ biome.json turns organizeImports off for "${g}", which is not pinned in PINNED_OFF of this gate`
    ),
    '  A new exemption needs an edit of PINNED_OFF in scripts/gates/check-import-order.ts.',
  ].join('\n');
}

/** The files a biome JSON report names for a misordered import block, leaving out the paths in `off`. */
export function misordered(report: Report, off: Set<string> = new Set()): Verdict {
  const files = (report.diagnostics ?? [])
    .filter((d) => d.category === CATEGORY)
    .map(diagnosticPath)
    .filter((f) => !off.has(f))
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
    const off = organizeImportsOff({
      overrides: [
        {
          includes: ['planted.ts'],
          assist: { actions: { source: { organizeImports: { level: 'off' } } } },
        },
      ],
    });
    if (misordered(runBiome(tmp, ['.']), off).files.length !== 0)
      fail('a file whose override turns organizeImports off was reported');
    if (misordered(runBiome(tmp, ['.']), organizeImportsOff({})).files.join() !== 'planted.ts')
      fail('with no override the planted file was not reported');
    console.log('  PASS  a file whose biome override turns organizeImports off is left alone');
    const offCfg = (g: string) => ({
      overrides: [
        { includes: [g], assist: { actions: { source: { organizeImports: { level: 'off' } } } } },
      ],
    });
    if (unpinnedOff(offCfg('src/new-exemption/**/*.ts')).join() !== 'src/new-exemption/**/*.ts')
      fail('an organizeImports-off override outside the pinned list was not named');
    if (unpinnedOff(offCfg('packages/cli/tests/**/*.ts')).length !== 0)
      fail('a pinned organizeImports-off override was refused');
    const plainOff = {
      overrides: [
        { includes: ['src/plain/**'], assist: { actions: { source: { organizeImports: 'off' } } } },
      ],
    };
    if (unpinnedOff(plainOff).join() !== 'src/plain/**')
      fail('the plain-string spelling of organizeImports off was not named');
    const assistOff = { overrides: [{ includes: ['src/assist/**'], assist: { enabled: false } }] };
    if (unpinnedOff(assistOff).join() !== 'src/assist/**')
      fail('assist.enabled false was not named');
    if (
      !pinnedOffFailure(offCfg('src/new-exemption/**/*.ts'))?.includes('src/new-exemption/**/*.ts')
    )
      fail('the refusal text main() prints did not name the unpinned glob');
    if (pinnedOffFailure(offCfg('packages/cli/tests/**/*.ts')) !== null)
      fail('the refusal text main() prints fired for a pinned override');
    console.log(
      '  PASS  an organizeImports-off override outside the pinned list is named in every spelling, a pinned one is honoured'
    );
    if (biomeMissingMessage('/nonexistent/biome', false) === null)
      fail('a missing biome binary produced no message');
    if (biomeMissingMessage(BIOME, true) !== null)
      fail('a present biome binary produced a message');
    console.log('  PASS  a missing biome binary is a loud failure, a present one is not');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function main(): void {
  if (dispatchSelftest('check-import-order', selftest, ' (5 controls)')) return;
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'biome.json'), 'utf8'));
  const pinFailure = pinnedOffFailure(config);
  if (pinFailure !== null) {
    console.error(pinFailure);
    process.exit(1);
  }
  const off = organizeImportsOff(config);
  const { files, checked } = misordered(runBiome(ROOT, ['.']), off);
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
