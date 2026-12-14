import { describe, expect, it } from 'vitest';
import { type KeyContext, keyAction } from '../IndustriesFlyout';

const closed: KeyContext = { open: false, onEntry: true, index: -1, count: 4, rtl: false };
const onEntry: KeyContext = { ...closed, open: true };
const onItem = (index: number, rtl = false): KeyContext => ({
  open: true,
  onEntry: false,
  index,
  count: 4,
  rtl,
});

describe('the Industries side menu keyboard', () => {
  it('opens from the entry on the forward arrow only, and leaves other keys to the menu', () => {
    expect(keyAction('ArrowRight', closed)).toEqual({ kind: 'open' });
    expect(keyAction('ArrowLeft', { ...closed, rtl: true })).toEqual({ kind: 'open' });
    expect(keyAction('ArrowDown', closed)).toBeNull();
    expect(keyAction('Escape', closed)).toBeNull();
    expect(keyAction('ArrowRight', { ...closed, onEntry: false })).toBeNull();
  });

  it('closes the side menu first on Escape, wherever focus is', () => {
    expect(keyAction('Escape', onEntry)).toEqual({ kind: 'close' });
    expect(keyAction('Escape', onItem(2))).toEqual({ kind: 'close' });
    expect(keyAction('Escape', { ...onEntry, onEntry: false })).toEqual({ kind: 'close' });
  });

  it('moves inside the side menu, wrapping, and goes back on the back arrow', () => {
    expect(keyAction('ArrowRight', onEntry)).toEqual({ kind: 'focus', index: 0 });
    expect(keyAction('ArrowDown', onItem(3))).toEqual({ kind: 'focus', index: 0 });
    expect(keyAction('ArrowUp', onItem(0))).toEqual({ kind: 'focus', index: 3 });
    expect(keyAction('Home', onItem(2))).toEqual({ kind: 'focus', index: 0 });
    expect(keyAction('End', onItem(0))).toEqual({ kind: 'focus', index: 3 });
    expect(keyAction('ArrowRight', onItem(1))).toEqual({ kind: 'focus', index: 1 });
    expect(keyAction('ArrowLeft', onItem(1))).toEqual({ kind: 'close' });
    expect(keyAction('ArrowRight', onItem(1, true))).toEqual({ kind: 'close' });
  });

  it('leaves the role cards to the menu while the side menu is open', () => {
    const onCard = { ...onEntry, onEntry: false };
    expect(keyAction('ArrowDown', onCard)).toBeNull();
    expect(keyAction('Tab', onItem(1))).toBeNull();
    expect(keyAction('ArrowDown', onEntry)).toBeNull();
  });
});
