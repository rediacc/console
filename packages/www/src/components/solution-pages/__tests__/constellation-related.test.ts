import { describe, expect, it } from 'vitest';
import { SOLUTION_PAGES } from '../../../config/solution-pages';
import { buildConstellation, relatedSlugs, slugsForRole } from '../constellation';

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

/** The related node set: the page's group plus neighbours of every other arm, so no anchor stands alone. */
describe('relatedSlugs', () => {
  it.each(['copy', 'test', 'recover', 'property'] as const)(
    'a %s page shows its group and two or three nodes on every other arm',
    (role) => {
      const slugs = relatedSlugs(role);
      expect(slugs).toEqual(expect.arrayContaining(slugsForRole(role)));
      expect(new Set(slugs).size).toBe(slugs.length);
      for (const arm of ['copy', 'test', 'recover'] as const) {
        const on = slugsForRole(arm).filter((s) => slugs.includes(s));
        if (arm === role) expect(on).toEqual(slugsForRole(arm));
        else {
          expect(on.length).toBeGreaterThanOrEqual(2);
          expect(on.length).toBeLessThanOrEqual(3);
        }
      }
      for (const s of slugs) expect(SOLUTION_PAGES[s]).toBeDefined();
    }
  );

  /** Neighbours below their anchor, inside the frame, labels under the dots, at least 120 apart. */
  const hangs = (l: ReturnType<typeof buildConstellation>, arm: 'copy' | 'test' | 'recover') => {
    const anchorY = l.anchors.find((a) => a.role === arm)?.y ?? Number.POSITIVE_INFINITY;
    const nodes = l.arms[arm];
    const xs = nodes.map((n) => n.x).sort((a, b) => a - b);
    return {
      count: nodes.length,
      below: nodes.every((n) => n.y > anchorY && n.y < l.height && !n.flip),
      minGap: Math.min(...xs.slice(1).map((x, i) => x - (xs[i] as number))),
    };
  };
  /** The closest two points of the figure (anchors and nodes). */
  const closest = (l: ReturnType<typeof buildConstellation>) => {
    const all = [...l.anchors, ...Object.values(l.arms).flat()];
    return Math.min(
      ...all.flatMap((a, i) => all.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y)))
    );
  };

  it.each([
    ['copy', ['test', 'recover']],
    ['test', ['copy', 'recover']],
    ['property', ['copy', 'test', 'recover']],
  ] as const)(
    'a %s page hangs the neighbours below their anchors, inside the frame and apart',
    (role, arms) => {
      const l = buildConstellation('related', relatedSlugs(role), false, role);
      for (const arm of arms) {
        const h = hangs(l, arm);
        expect(h.count).toBeGreaterThanOrEqual(2);
        expect(h.below).toBe(true);
        expect(h.minGap).toBeGreaterThanOrEqual(120);
      }
      // No node sits on another node or an anchor.
      expect(closest(l)).toBeGreaterThan(60);
    }
  );

  it('mirrors the neighbours in RTL', () => {
    const ltr = buildConstellation('related', relatedSlugs('copy'), false, 'copy');
    const rtl = buildConstellation('related', relatedSlugs('copy'), true, 'copy');
    expect(rtl.arms.test.map((n) => n.x)).toEqual(ltr.arms.test.map((n) => ltr.width - n.x));
  });
});
