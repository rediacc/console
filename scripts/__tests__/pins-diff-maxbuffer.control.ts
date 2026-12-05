/**
 * Control for scripts/pins/pins.ts writeOut: the `git diff` spawns that build each repo's .patch
 * must carry a maxBuffer above Node's 1 MiB spawnSync default, which would cut a larger patch
 * short without an error (review 5fd8ab50.1).
 *
 * Run: npx tsx scripts/__tests__/pins-diff-maxbuffer.control.ts [--src <path>]
 * `--src` names a pins.ts to read instead of the real one, so the pre-fix source shows the control red.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const flag = process.argv.indexOf('--src');
const file =
  flag > -1 && process.argv[flag + 1]
    ? path.resolve(process.argv[flag + 1])
    : path.resolve(import.meta.dirname, '../pins/pins.ts');
const src = fs.readFileSync(file, 'utf8');
const body = src.slice(src.indexOf('function writeOut('), src.indexOf('const REGEN_CMD'));
const diffs = body
  .split("spawnSync('git'")
  .slice(1)
  .map((c) => c.slice(0, c.indexOf('.stdout')))
  .filter((c) => c.includes("'diff'"));

assert.equal(diffs.length, 2, 'writeOut should hold exactly the two diff spawns');
for (const c of diffs) assert.match(c, /maxBuffer:\s*\d/, 'a diff spawn lacks maxBuffer');
process.stdout.write('  PASS  every writeOut git diff spawn sets maxBuffer\n');
