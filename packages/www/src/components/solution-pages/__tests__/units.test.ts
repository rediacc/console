import { describe, expect, it } from 'vitest';
import { keepUnits } from '../units';

describe('keepUnits', () => {
  it('joins a number to its unit with a no-break space', () => {
    expect(keepUnits('53 to 56 s start to finish')).toBe('53 to 56 s start to finish');
    expect(keepUnits('About 12 s, 64 ms, 2 GiB, 4 MiB, 69 %')).toBe(
      'About 12 s, 64 ms, 2 GiB, 4 MiB, 69 %'
    );
  });

  it('leaves words that only start like a unit alone', () => {
    expect(keepUnits('2 servers in 3 hours')).toBe('2 servers in 3 hours');
    expect(keepUnits(undefined)).toBeUndefined();
  });
});
