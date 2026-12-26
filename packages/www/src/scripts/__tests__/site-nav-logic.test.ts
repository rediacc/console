import { describe, expect, it } from 'vitest';
import {
  arrowTarget,
  clickAction,
  HOVER_CLOSE_MS,
  HOVER_OPEN_MS,
  hasSignedInHint,
  headingIntoPanel,
} from '../site-nav-logic';

describe('hover timing', () => {
  it('opens after about 150 ms and closes after about 300 ms', () => {
    expect(HOVER_OPEN_MS).toBe(150);
    expect(HOVER_CLOSE_MS).toBe(300);
  });
});

describe('the diagonal-safe hover path', () => {
  const panel = { left: 100, right: 900, top: 64 };

  it('holds while the pointer travels down toward the open panel', () => {
    expect(headingIntoPanel({ x: 300, y: 20 }, { x: 320, y: 30 }, panel)).toBe(true);
  });

  it('lets go when the pointer moves sideways or up along the bar', () => {
    expect(headingIntoPanel({ x: 300, y: 30 }, { x: 340, y: 30 }, panel)).toBe(false);
    expect(headingIntoPanel({ x: 300, y: 40 }, { x: 320, y: 30 }, panel)).toBe(false);
  });

  it('lets go when the line of travel misses the panel', () => {
    expect(headingIntoPanel({ x: 950, y: 20 }, { x: 1000, y: 30 }, panel)).toBe(false);
  });

  it('counts a pointer already over the panel as arrived', () => {
    expect(headingIntoPanel({ x: 0, y: 0 }, { x: 500, y: 200 }, panel)).toBe(true);
    expect(headingIntoPanel({ x: 0, y: 0 }, { x: 1200, y: 200 }, panel)).toBe(false);
  });
});

describe('arrow keys inside a panel', () => {
  it('moves forward and back, wrapping at both ends', () => {
    expect(arrowTarget('ArrowDown', -1, 3)).toBe(0);
    expect(arrowTarget('ArrowDown', 2, 3)).toBe(0);
    expect(arrowTarget('ArrowUp', 0, 3)).toBe(2);
    expect(arrowTarget('ArrowRight', 0, 3)).toBe(1);
    expect(arrowTarget('ArrowLeft', 1, 3)).toBe(0);
  });

  it('mirrors left and right in RTL', () => {
    expect(arrowTarget('ArrowLeft', 0, 3, true)).toBe(1);
    expect(arrowTarget('ArrowRight', 1, 3, true)).toBe(0);
  });

  it('jumps with Home and End and ignores other keys', () => {
    expect(arrowTarget('Home', 2, 3)).toBe(0);
    expect(arrowTarget('End', 0, 3)).toBe(2);
    expect(arrowTarget('a', 0, 3)).toBeNull();
    expect(arrowTarget('ArrowDown', -1, 0)).toBeNull();
  });
});

describe('a click on a trigger', () => {
  it('opens a closed panel, pins a hover-opened one, and closes a clicked one', () => {
    expect(clickAction(false, null)).toBe('open');
    expect(clickAction(true, 'hover')).toBe('pin');
    expect(clickAction(true, 'click')).toBe('close');
    expect(clickAction(true, 'key')).toBe('close');
  });
});

describe('the signed-in hint', () => {
  it('reads presence of the value 1 only', () => {
    expect(hasSignedInHint('a=b; rdc_signed_in=1; c=d', 'rdc_signed_in')).toBe(true);
    expect(hasSignedInHint('rdc_signed_in=1', 'rdc_signed_in')).toBe(true);
    expect(hasSignedInHint('rdc_signed_in=0', 'rdc_signed_in')).toBe(false);
    expect(hasSignedInHint('x_rdc_signed_in=1', 'rdc_signed_in')).toBe(false);
    expect(hasSignedInHint('', 'rdc_signed_in')).toBe(false);
  });
});
