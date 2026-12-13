import { describe, expect, it } from 'vitest';
import { SOLUTION_PAGES } from '../../../config/solution-pages';
import { buildConstellation, slugsForRole } from '../constellation';

/** The solution page template's "Explore Other Solutions": the page's own arm opens across the top. */
describe('related constellation preset', () => {
  const copy = slugsForRole('copy');
  const layout = buildConstellation('related', copy, false, 'copy');
  const focusAnchor = layout.anchors.find((a) => a.role === 'copy');

  it('places every node of the focus arm above the centre and its anchor', () => {
    expect(focusAnchor).toBeDefined();
    expect(layout.arms.copy).toHaveLength(copy.length);
    for (const node of layout.arms.copy) {
      expect(node.y).toBeLessThan(layout.centre.y);
      expect(node.y).toBeLessThan(focusAnchor?.y ?? 0);
    }
  });

  it('spreads the arm over most of the width, first node on the left', () => {
    const xs = layout.arms.copy.map((n) => n.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(layout.width * 0.5);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  });

  it('ties each focus node to the anchor (a fan) and keeps the other anchors below the centre', () => {
    for (const node of layout.arms.copy) {
      expect(
        layout.edges.some(
          (e) =>
            e.x1 === Math.round(focusAnchor?.x ?? -1) &&
            e.y1 === Math.round(focusAnchor?.y ?? -1) &&
            e.x2 === Math.round(node.x) &&
            e.y2 === Math.round(node.y)
        )
      ).toBe(true);
      expect(node.flip).toBe(true);
    }
    for (const anchor of layout.anchors.filter((a) => a.role !== 'copy')) {
      expect(anchor.y).toBeGreaterThan(layout.centre.y);
    }
  });

  it('keeps every node inside the frame for each role a page can have', () => {
    for (const role of ['copy', 'test', 'recover', 'property'] as const) {
      const l = buildConstellation('related', slugsForRole(role), false, role);
      for (const n of [...l.anchors, ...Object.values(l.arms).flat()]) {
        expect(n.x).toBeGreaterThan(0);
        expect(n.x).toBeLessThan(l.width);
        expect(n.y).toBeGreaterThan(0);
        expect(n.y).toBeLessThan(l.height);
      }
    }
  });

  it('leaves the compact preset as it was (no focus)', () => {
    const before = buildConstellation('compact', copy, false);
    const withFocus = buildConstellation('compact', copy, false, 'copy');
    expect(withFocus).toEqual(before);
    expect(Object.keys(SOLUTION_PAGES).length).toBeGreaterThan(0);
  });
});
