/** A focused control scrolls clear of the pinned rows and the phone's bar (focus-room.ts), by the smallest move. */
import { describe, expect, it } from 'vitest';
import { clearance } from '../focus-room';

const header = { top: 0, bottom: 57 };
const names = { top: 57, bottom: 290 };

describe('the scroll that clears a focused control', () => {
  it('is none when nothing covers it', () => {
    expect(clearance({ top: 300, bottom: 344 }, [header, names], 660)).toBe(0);
  });

  it('goes up past the lowest pinned row that overlaps it', () => {
    expect(clearance({ top: 73, bottom: 89 }, [header, names], 800)).toBe(-225);
    expect(clearance({ top: 40, bottom: 56 }, [header], 800)).toBe(-25);
  });

  it('goes down past the bar, also when only its last line is under it', () => {
    expect(clearance({ top: 652, bottom: 696 }, [header], 652)).toBe(52);
    expect(clearance({ top: 620, bottom: 664 }, [header], 660)).toBe(12);
  });
});
