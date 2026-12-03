#!/usr/bin/env tsx
/**
 * Writes packages/shared/src/cli-contract/data/animations.generated.json, the static half of every run-animation spec (D2 of agent/plans/PLAN-run-animations.md), from the generated CLI contract: per proxy-capable leaf the command path, `destructive`, the resource bindings and the sensitive argument names.
 *
 * Usage:
 *   npx tsx scripts/gen/gen-animation-specs.ts            write the file
 *   npx tsx scripts/gen/gen-animation-specs.ts --check    write nothing; exit 0 when the committed file equals the render, 1 when it differs or is missing
 *
 * `--contract <path>` and `--out <path>` replace the two default paths, so a test can run the script against a contract copy.
 * The generated-artifacts pre-commit hook runs `--check` (`animation-specs` in .ci/config/generated-artifacts.json).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  deriveAnimationStatics,
  renderAnimationStatics,
} from '../../packages/shared/src/cli-contract/animation-spec.ts';
import type { CliContract } from '../../packages/shared/src/cli-contract/types.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DATA = `${ROOT}packages/shared/src/cli-contract/data/`;

/** The `--check` exit for a stale or missing file, `commit.stale_exit` of `animation-specs` in .ci/config/generated-artifacts.json. */
const STALE_EXIT = 1;

function flagValue(args: string[], name: string, fallback: string): string {
  const at = args.indexOf(name);
  if (at === -1) return fallback;
  const value = args[at + 1];
  if (!value || value.startsWith('--')) {
    console.error(`${name} needs a path`);
    process.exit(2);
  }
  return value;
}

const args = process.argv.slice(2);
const contractPath = flagValue(args, '--contract', `${DATA}contract.json`);
const outPath = flagValue(args, '--out', `${DATA}animations.generated.json`);

const contract = JSON.parse(readFileSync(contractPath, 'utf8')) as CliContract;
const rendered = renderAnimationStatics(deriveAnimationStatics(contract));

if (args.includes('--check')) {
  const committed = existsSync(outPath) ? readFileSync(outPath, 'utf8') : null;
  if (committed !== rendered) {
    console.error(
      `${outPath} is ${committed === null ? 'missing' : 'stale'}. Run: npx tsx scripts/gen/gen-animation-specs.ts`
    );
    process.exit(STALE_EXIT);
  }
  console.log(`${outPath} is current`);
} else {
  writeFileSync(outPath, rendered);
  console.log(`wrote ${outPath}`);
}
