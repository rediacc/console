/** A focused control scrolls clear of the pinned rows and the phone's bar (focus-room.ts), by the smallest move. */
import { describe, expect, it } from 'vitest';
import { clearance, standsWith } from '../focus-room';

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

describe('what can cover a control', () => {
  const button = {} as Element;
  const part = (own: boolean, row: boolean | null) =>
    ({
      contains: () => own,
      closest: () => (row === null ? null : { contains: () => row }),
    }) as unknown as Element;

  it("is not the pinned cell it stands in, nor that cell's neighbours", () => {
    expect(standsWith(part(true, true), button)).toBe(true);
    expect(standsWith(part(false, true), button)).toBe(true);
  });

  it('is another row, and the site header, which stands in no table', () => {
    expect(standsWith(part(false, false), button)).toBe(false);
    expect(standsWith(part(false, null), button)).toBe(false);
  });
});
