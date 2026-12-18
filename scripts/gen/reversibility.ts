/**
 * Check the reversibility table (packages/cli/src/config/command-reversibility.ts) against every
 * contract command, PLAN-sma-guardrails GR7 Design 5. Exits 1, listing each problem, when a command
 * has no row, a row names no command, a row has no `touches`, a `destructive` severity carries
 * class R, an MCP-excluded command carries `aiAccess: tool`, or a hand-off row of R34 moved.
 * Exits 0 with one summary line per class and AI access otherwise.
 *
 * The commands come from COMMAND_SEVERITY (the list command-safety.test.ts holds equal to the live
 * contract) and COMMAND_METADATA (the MCP `destructive` flag and the exclusion reason). The
 * signature is read from the table's header `Signed-Off:` line; without one the 18 commands whose
 * two flags disagree are counted with the union class (`effectiveRow`).
 *
 *   npx tsx scripts/gen/reversibility.ts            check the live table
 *   npx tsx scripts/gen/reversibility.ts --plant F  check with the inputs of the JSON array in F
 *                                                   replacing or adding commands by pathKey (tests)
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMMAND_METADATA } from '../../packages/cli/src/config/command-metadata.js';
import {
  COMMAND_REVERSIBILITY,
  effectiveRow,
  flagsDisagree,
  type ReversibilityInput,
  reversibilityProblems,
  signedOffOf,
} from '../../packages/cli/src/config/command-reversibility.js';
import { COMMAND_SEVERITY } from '../../packages/cli/src/config/command-safety.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TABLE_FILE = resolve(ROOT, 'packages/cli/src/config/command-reversibility.ts');

/** Every contract command with its two flags and MCP exclusion. */
function liveInputs(): ReversibilityInput[] {
  return Object.entries(COMMAND_SEVERITY).map(([pathKey, severity]) => {
    const meta = COMMAND_METADATA[pathKey];
    return {
      pathKey,
      severity,
      ...(meta?.mcp ? { destructive: meta.mcp.destructive } : {}),
      ...(meta?.mcpExcludeReason ? { mcpExcludeReason: meta.mcpExcludeReason } : {}),
    };
  });
}

/** The live inputs with each planted input replacing its pathKey or added. */
function plantedInputs(file: string): ReversibilityInput[] {
  const planted = JSON.parse(readFileSync(file, 'utf8')) as ReversibilityInput[];
  const byKey = new Map(liveInputs().map((input) => [input.pathKey, input]));
  for (const input of planted) byKey.set(input.pathKey, input);
  return [...byKey.values()];
}

function main(argv: string[]): number {
  const plantAt = argv.indexOf('--plant');
  const plantFile = plantAt >= 0 ? argv[plantAt + 1] : undefined;
  if (plantAt >= 0 && plantFile === undefined) {
    process.stderr.write('reversibility: --plant needs a JSON file\n');
    return 2;
  }
  const inputs = plantFile ? plantedInputs(plantFile) : liveInputs();
  const problems = reversibilityProblems(inputs);
  if (problems.length > 0) {
    for (const problem of problems) process.stderr.write(`${problem}\n`);
    process.stderr.write(`reversibility: ${problems.length} problem(s)\n`);
    return 1;
  }
  const signedOff = signedOffOf(readFileSync(TABLE_FILE, 'utf8'));
  const counts = new Map<string, number>();
  for (const input of inputs) {
    const row = COMMAND_REVERSIBILITY[input.pathKey];
    if (row === undefined) continue;
    const eff = effectiveRow(row, input, signedOff);
    const key = `class ${eff.class} aiAccess ${eff.aiAccess}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const disputed = inputs.filter(flagsDisagree).length;
  process.stdout.write(
    `reversibility: ${inputs.length} commands, ${disputed} with disagreeing flags, signed ${signedOff ?? 'no (union holds)'}\n`
  );
  for (const [key, n] of [...counts].sort(([a], [b]) => a.localeCompare(b)))
    process.stdout.write(`  ${key}: ${n}\n`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
