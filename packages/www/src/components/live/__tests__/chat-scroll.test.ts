import { describe, expect, it } from 'vitest';
import { followTarget } from '../chat-scroll';

function list(scrollHeight: number, clientHeight: number): HTMLElement {
  // A plain stand-in: the tests run without a DOM, and no running picture means "the end".
  return { scrollHeight, clientHeight, querySelectorAll: () => [] } as unknown as HTMLElement;
}

describe('followTarget', () => {
  it('follows the scripted target until the visitor scrolls', () => {
    expect(followTarget(list(500, 300), false, false)).toBe(200);
  });
  it('keeps a visitor who scrolled to the end at the end, never back up', () => {
    expect(followTarget(list(560, 300), true, true)).toBe(260);
  });
  it('leaves a visitor who scrolled away from the end where they are', () => {
    expect(followTarget(list(560, 300), true, false)).toBeNull();
  });
});
