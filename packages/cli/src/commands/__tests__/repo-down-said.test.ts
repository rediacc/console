/** A stop holds for minutes only while autostart is on. Nothing else would tell. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const warned = vi.hoisted(() => [] as string[]);
vi.mock('../../services/core/output.js', () => ({
  outputService: { warn: (line: string) => void warned.push(line) },
}));

import { readAutostart, warnOfAutostart } from '../repo-down-said.js';

const line = (autostart: unknown) =>
  `Stopping...\n${JSON.stringify({ down_result: { autostart } })}\n`;

beforeEach(() => void (warned.length = 0));

describe('the end of repo down', () => {
  it.each([true, false, null])('reads %s from the line of the machine', (autostart) => {
    expect(readAutostart(line(autostart))).toBe(autostart);
  });

  it.each([undefined, '', 'Services stopped', line('yes'), '{"down_result":null}'])(
    'an older renet, or one that says something else (%j), says nothing',
    (stdout) => {
      expect(readAutostart(stdout)).toBeUndefined();
    }
  );

  it('with autostart on: the machine starts it again, and the command that keeps it down', () => {
    warnOfAutostart({ ref: 'shop:test', machine: 'box1' }, true);
    expect(warned).toEqual([
      expect.stringMatching(
        /"box1" starts "shop:test" again.*rdc repo admin autostart disable shop:test$/
      ),
    ]);
  });

  it.each([false, null, undefined])('with %s nothing is said', (autostart) => {
    warnOfAutostart({ ref: 'shop', machine: 'box1' }, autostart);
    expect(warned).toEqual([]);
  });
});
