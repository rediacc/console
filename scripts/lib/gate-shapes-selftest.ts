/**
 * Controls for gate-shapes.ts: flagValue (the value after `--flag`, undefined when the flag is
 * absent or is the last token, the first occurrence wins) and shrinkOnlyRefusal (null on a
 * shrink, the rendered refusal on growth, the missing-baseline refusal when the baseline is
 * absent, and an existing baseline by default).
 *
 *   npx tsx scripts/lib/gate-shapes-selftest.ts
 */
import { type ControlCase, summarizeControls } from './controls.js';
import { exitWithMainIfEntryPoint } from './entry-point.js';
import { flagValue, shrinkOnlyRefusal } from './gate-shapes.js';

const CTX = { baselineLabel: 'the test baseline', noun: 'entry' };

export function flagValueCases(): ControlCase[] {
  return [
    {
      name: 'a present flag returns the next token',
      ok: flagValue(['--a', 'x', '--b', 'y'], '--b') === 'y',
    },
    { name: 'an absent flag returns undefined', ok: flagValue(['--a', 'x'], '--b') === undefined },
    {
      name: 'a flag that is the last token has no value',
      ok: flagValue(['--a', 'x', '--b'], '--b') === undefined,
    },
    {
      name: 'a repeated flag returns the first occurrence',
      ok: flagValue(['--a', '1', '--a', '2'], '--a') === '1',
    },
    { name: 'an empty argv returns undefined', ok: flagValue([], '--a') === undefined },
    {
      name: 'the next token is returned even when it is another flag',
      ok: flagValue(['--a', '--b'], '--a') === '--b',
    },
    {
      name: 'shrinkOnlyRefusal is null when the set only shrank',
      ok: shrinkOnlyRefusal(['a', 'b'], ['a'], CTX) === null,
    },
    {
      name: 'shrinkOnlyRefusal is null when the set is unchanged',
      ok: shrinkOnlyRefusal(['a'], ['a'], CTX) === null,
    },
    {
      name: 'shrinkOnlyRefusal names the new entry when the set grew',
      ok: /\bz\b/.test(shrinkOnlyRefusal(['a'], ['a', 'z'], CTX) ?? ''),
    },
    {
      name: 'shrinkOnlyRefusal refuses a swapped entry, not only a larger set',
      ok: shrinkOnlyRefusal(['a'], ['b'], CTX) !== null,
    },
    {
      name: 'shrinkOnlyRefusal defaults to an existing baseline: shrink is null',
      ok: shrinkOnlyRefusal(['a', 'b'], ['a'], { ...CTX, baselineExists: undefined }) === null,
    },
    {
      name: 'shrinkOnlyRefusal with baselineExists false refuses even a shrink',
      ok: shrinkOnlyRefusal(['a', 'b'], ['a'], { ...CTX, baselineExists: false }) !== null,
    },
  ];
}

exitWithMainIfEntryPoint(import.meta.filename, () => summarizeControls(flagValueCases()));
