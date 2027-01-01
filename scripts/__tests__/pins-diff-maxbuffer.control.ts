/**
 * Control for scripts/pins/pins.ts writeOut: the `git diff` calls that build each repo's .patch
 * must go through a spawn carrying a maxBuffer above Node's 1 MiB spawnSync default, which would
 * cut a larger patch short without an error (review 5fd8ab50.1). writeOut routes both diffs
 * through gitPatch, so the control holds writeOut to gitPatch and gitPatch's spawn to a maxBuffer;
 * the pins selftest (test_gate_pin_cli.py) drives gitPatch on a real 2 MiB diff.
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

const section = (start: string, end: string): string => {
  const a = src.indexOf(start);
  const b = src.indexOf(end, a);
  assert.ok(a > -1 && b > a, `${path.basename(file)} has no ${start} ... ${end} section`);
  return src.slice(a, b);
};

const writeOut = section('function writeOut(', 'const REGEN_CMD');
assert.ok(
  !writeOut.includes("spawnSync('git'"),
  'writeOut spawns git directly instead of through gitPatch'
);
const diffs = writeOut
  .split('gitPatch(')
  .slice(1)
  .filter((c) => c.slice(0, c.indexOf(')')).includes("'diff'"));
assert.equal(diffs.length, 2, 'writeOut should hold exactly the two gitPatch diff calls');
process.stdout.write('  PASS  writeOut builds both patches through gitPatch\n');

const helper = section('function gitPatch(', 'function writeOut(');
const at = helper.indexOf("spawnSync('git'");
assert.ok(at > -1, 'gitPatch does not spawn git');
const spawn = helper.slice(at, helper.indexOf('});', at));
assert.match(spawn, /maxBuffer:\s*\d/, 'the gitPatch spawn lacks maxBuffer');
process.stdout.write('  PASS  the gitPatch git spawn sets maxBuffer\n');
