/** Dates are printed in one fixed form, whatever language and time zone the machine has. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { utcTime } from '../utc-time.js';

afterEach(() => vi.unstubAllEnvs());

describe('utcTime', () => {
  it('prints an ISO time in UTC under a German system in another time zone', () => {
    vi.stubEnv('LC_ALL', 'de_DE.UTF-8');
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(utcTime('2026-12-24T16:05:09.123+01:00')).toBe('2026-12-24T15:05:09Z');
    expect(utcTime(Date.UTC(2027, 0, 2))).toBe('2027-01-02T00:00:00Z');
  });

  it('returns a value that is no date as it was given', () => {
    expect(utcTime('unknown')).toBe('unknown');
    expect(utcTime('')).toBe('');
    expect(utcTime(Number.NaN)).toBe('NaN');
  });
});
