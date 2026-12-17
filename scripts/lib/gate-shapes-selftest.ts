/**
 * Controls for flagValue (gate-shapes.ts): the value after `--flag`, undefined when the flag is
 * absent or is the last token, and the first occurrence wins.
 *
 *   npx tsx scripts/lib/gate-shapes-selftest.ts
 */
import process from 'node:process';
import { type ControlCase, summarizeControls } from './controls.js';
import { flagValue } from './gate-shapes.js';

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
  ];
}

if (process.argv[1] && import.meta.filename === process.argv[1])
  process.exit(summarizeControls(flagValueCases()));
