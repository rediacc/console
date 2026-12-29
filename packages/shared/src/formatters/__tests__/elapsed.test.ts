import { describe, expect, it } from 'vitest';
import { formatElapsed, formatElapsedSeconds } from '../elapsed.js';

describe('how long something took', () => {
  it.each([
    [-5, '0 ms'],
    [0, '0 ms'],
    [448.6, '449 ms'],
    [999.6, '1.0s'],
    [7_640, '7.6s'],
    [9_949, '9.9s'],
    [9_960, '10s'],
    [59_400, '59s'],
    [59_600, '1m 00s'],
    [185_000, '3m 05s'],
    [3_725_000, '62m 05s'],
  ])('%d ms is %s', (ms, text) => expect(formatElapsed(ms)).toBe(text));

  it('counts full seconds while it runs', () => {
    expect([0, 7_640, 61_000].map(formatElapsedSeconds)).toEqual(['0s', '7s', '1m 01s']);
  });
});
