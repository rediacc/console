import { describe, expect, it } from 'vitest';
import { careersEnabled } from '../careers-switch';
import { resellerFormOn } from '../reseller-switch';

describe('the build switches', () => {
  it('open the careers area unless somebody turns it off', () => {
    expect(['', undefined, 'true', '1'].map(careersEnabled)).toEqual([true, true, true, true]);
    expect(['false', '0'].map(careersEnabled)).toEqual([false, false]);
  });

  it('keep the reseller form closed until somebody opens it', () => {
    expect(['', 'false', '0', 'off', 'yes'].map((value) => resellerFormOn(value))).toEqual(
      Array(5).fill(false)
    );
    expect(['true', '1'].map((value) => resellerFormOn(value))).toEqual([true, true]);
  });
});
