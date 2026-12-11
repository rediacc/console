/**
 * check:ci-account-provider-assets -- every identity provider id the account server knows has a logo entry in
 * `private/account/web/src/assets/providers/manifest.json` and the asset file beside it.
 *
 * WHY. The sign-in and link buttons are logo-only (PLAN-settings-ui-components SU4, R5): a provider with no asset renders an
 * empty square. The ids come from `IdentityProviderId` in the server's provider types, so a new provider fails here
 * until its logo and manifest row (source URL, guideline link, minimum size, clear space) land.
 *
 * Wired by SU8e (package.json, ci-runner manifest, workflow step); the gate header below carries its contract fields.
 *
 * ---- gate ----
 * step: Check account provider logo assets
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * ---- end gate ----
 */

import fs from 'node:fs';
import path from 'node:path';
import { dispatchSelftest, selftestFailer } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const TYPES = 'private/account/src/services/identity/providers/types.ts';
const DIR = 'private/account/web/src/assets/providers';
const FIELDS = ['file', 'sourceUrl', 'guidelineUrl', 'minSizePx', 'clearSpace'] as const;
/** The fewest provider ids the types file may yield: google, github, microsoft, gitlab (4 measured 2026-12-11). */
export const MIN_IDS = 4;

/** The ids in `export type IdentityProviderId = 'a' | 'b';`, or [] when the type moved. */
export function providerIds(typesSource: string): string[] {
  const m = /export type IdentityProviderId\s*=\s*([^;]+);/.exec(typesSource);
  return [...(m?.[1] ?? '').matchAll(/'([a-z0-9_-]+)'/g)].map((x) => x[1] as string);
}

/** One message per missing or incomplete entry, and one per missing asset file. */
export function judge(
  ids: string[],
  manifest: { logos?: Record<string, Record<string, unknown>> },
  exists: (file: string) => boolean
): string[] {
  const out: string[] = [];
  if (ids.length < MIN_IDS)
    out.push(`VACUOUS: ${ids.length} provider id(s) read, below the floor of ${MIN_IDS}.`);
  for (const id of ids) {
    const e = manifest.logos?.[id];
    if (!e) {
      out.push(`${id}: no manifest entry`);
      continue;
    }
    for (const f of FIELDS) if (!e[f]) out.push(`${id}: manifest field "${f}" is empty`);
    if (typeof e.file === 'string' && !exists(e.file))
      out.push(`${id}: asset ${e.file} is missing`);
  }
  return out;
}

function selftest(): void {
  const fail = selftestFailer((m) => `  FAIL  ${m}`);
  const full = { file: 'a.svg', sourceUrl: 'u', guidelineUrl: 'g', minSizePx: 16, clearSpace: 'c' };
  const ids = ['google', 'github', 'microsoft', 'gitlab'];
  const logos = Object.fromEntries(ids.map((i) => [i, { ...full }]));
  if (judge(ids, { logos }, () => true).length !== 0) fail('CONTROL: a complete set was refused');
  console.log('  PASS  a complete set is accepted');
  if (judge(ids, { logos }, (f) => f !== 'a.svg').length !== ids.length)
    fail('a removed asset was not caught for every id using it');
  console.log('  PASS  a removed asset is caught');
  const { gitlab: _gone, ...rest } = logos;
  if (!judge(ids, { logos: rest }, () => true).some((m) => m.startsWith('gitlab')))
    fail('a missing manifest entry was not caught');
  console.log('  PASS  a missing manifest entry is caught');
  const thin = { ...logos, google: { ...full, sourceUrl: '' } };
  if (!judge(ids, { logos: thin }, () => true).some((m) => m.includes('sourceUrl')))
    fail('an empty manifest field was not caught');
  console.log('  PASS  an empty manifest field is caught');
  if (!judge([], { logos }, () => true).some((m) => m.startsWith('VACUOUS')))
    fail('an empty id list was not refused as VACUOUS');
  console.log('  PASS  an empty id list is refused as VACUOUS');
  if (providerIds("export type IdentityProviderId = 'a' | 'b';").length !== 2)
    fail('the id reader missed a union member');
  console.log('  PASS  the id reader reads a union');
}

function main(): void {
  if (dispatchSelftest('check-account-provider-assets', selftest, ' (6 controls)')) return;
  const ids = providerIds(fs.readFileSync(path.join(ROOT, TYPES), 'utf-8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, DIR, 'manifest.json'), 'utf-8'));
  const problems = judge(ids, manifest, (f) => fs.existsSync(path.join(ROOT, DIR, f)));
  if (problems.length > 0) {
    for (const p of problems) console.error(`✗ ${p}`);
    process.exit(1);
  }
  console.log(
    `✓ provider assets: ${ids.length} provider id(s), each with a manifest entry and an asset`
  );
}

if (isEntryPoint(import.meta.filename)) main();
