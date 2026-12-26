import { describe, expect, it } from 'vitest';
import { chipScrollBy } from '../chip-scroll';

describe('the current recent chip on a phone', () => {
  it('scrolls a chip cut at the row end into the middle of the row', () => {
    // A 358px row at x 16; the second chip starts at x 310 and is 200px wide (cut at the edge).
    const by = chipScrollBy({ left: 310, width: 200 }, { left: 16, width: 358 });
    expect(310 - by + 100).toBeCloseTo(16 + 179);
    expect(by).toBeGreaterThan(0);
  });

  it('scrolls back towards the start for a chip left of the middle', () => {
    expect(chipScrollBy({ left: 16, width: 120 }, { left: 16, width: 358 })).toBeLessThan(0);
  });
});
