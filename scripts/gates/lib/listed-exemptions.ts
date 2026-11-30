/**
 * The shrink-only exemption file of a gate: `{ "entries": [ ... ] }` under .ci/config, a `BLOCKER:` reason on
 * every entry, and a CEILING in the gate's source equal to the entry count. check-account-no-raw-fetch and
 * check-account-live-state-leases share it; check:ci-shape-duplication counted the third copy of each piece
 * (with check-account-page-reachability) on 2026-11-30.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { validateBlockerQuality } from '../../lib/blocker-validator.js';
import { NC, RED } from '../../lib/console.js';
import { REPO_ROOT } from '../../lib/repo-root.js';

/**
 * Read the exemption file the gate names, or the one `envVar` points at (the control seam). A missing file
 * exits 1: an absent list is not an empty one.
 */
export function loadListFile(envVar: string, defaultRel: string): { raw: unknown; rel: string } {
  const abs = process.env[envVar]
    ? path.resolve(process.env[envVar] as string)
    : path.join(REPO_ROOT, defaultRel);
  const rel = path.relative(REPO_ROOT, abs);
  if (!fs.existsSync(abs)) {
    console.error(
      `${RED}✗${NC} ${rel} is missing; it must exist, even with no entries ({ "entries": [] }).`
    );
    process.exit(1);
  }
  return { raw: JSON.parse(fs.readFileSync(abs, 'utf8')) as unknown, rel };
}

/** The `entries` array, or the one problem saying the file has the wrong shape. */
export function entriesOf(raw: unknown, file: string): unknown[] | string {
  const list = raw && typeof raw === 'object' ? (raw as { entries?: unknown }).entries : undefined;
  return Array.isArray(list) ? list : `${file}: expected { "entries": [ ... ] }`;
}

/**
 * The entry's reason when it starts `BLOCKER:` and passes the shared quality validator, else the problem.
 * `want` finishes the sentence "reason must start with BLOCKER: and ...".
 */
export function blockerReason(
  id: string,
  raw: unknown,
  file: string,
  want: string
): { reason: string } | { problem: string } {
  const reason = typeof raw === 'string' ? raw.trim() : '';
  if (!reason.startsWith('BLOCKER:'))
    return { problem: `${file} ${id}: "reason" must start with "BLOCKER:" and ${want}` };
  const bad = validateBlockerQuality(id, reason.slice('BLOCKER:'.length).trim(), file);
  return bad ? { problem: bad.message } : { reason };
}

/** The shrink-only ratchet: more entries than CEILING fails with `fix`, fewer fails until CEILING is lowered. */
export function ceilingProblems(
  count: number,
  ceiling: number,
  file: string,
  gate: string,
  fix: string
): string[] {
  if (count > ceiling)
    return [
      `${file} holds ${count} entries, above the ceiling of ${ceiling}. The list is shrink-only: ${fix}. Do not add it to the exemption file.`,
    ];
  if (count < ceiling)
    return [
      `${file} holds ${count} entries and the ceiling is still ${ceiling}. Lower CEILING in ${gate} to ${count}, so the freed slots cannot be refilled.`,
    ];
  return [];
}

/** The problem when `kind` is not one of `kinds`, else null. */
export function kindProblem(kind: unknown, kinds: readonly string[], where: string): string | null {
  return kinds.includes(kind as string)
    ? null
    : `${where}: "kind" must be one of ${kinds.join(', ')}`;
}

/** Print every problem and the run's shape line to stderr, then exit 1. */
export function exitWithProblems(problems: readonly string[], shape: string): never {
  for (const p of problems) console.error(`${RED}✗${NC} ${p}`);
  console.error(`  (${shape})`);
  process.exit(1);
}
